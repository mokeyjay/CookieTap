package mcpserver

import (
	"context"
	"encoding/json"
	"net/http"
	"net/url"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	cookietap "github.com/mokeyjay/CookieTap"
	"github.com/mokeyjay/CookieTap/internal/gateway"
)

type Caller interface {
	Call(context.Context, string, string, any) (json.RawMessage, error)
}

type PullInput struct {
	Policy string `json:"policy,omitempty" jsonschema:"可选的策略 ID 或名称；留空读取当前配置密钥绑定的全部启用策略"`
}

func result(data json.RawMessage, err error) (*mcp.CallToolResult, any, error) {
	if err != nil {
		return nil, nil, err
	}
	var structured map[string]any
	if err := json.Unmarshal(data, &structured); err != nil {
		return nil, nil, err
	}
	return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: string(data)}}, StructuredContent: structured}, nil, nil
}

func New(caller Caller) *mcp.Server {
	s := mcp.NewServer(&mcp.Implementation{Name: "CookieTap", Version: cookietap.Version}, &mcp.ServerOptions{
		Instructions: "按当前 MCP 配置的访问密钥读取浏览器 Cookie。工具无法修改密钥或扩大策略范围。Cookie 是敏感凭证，仅在任务需要时读取，不要在日志或解释中展示。写入结果不确定时先读取确认，禁止盲目重试。",
	})
	readOnly := &mcp.ToolAnnotations{ReadOnlyHint: true, OpenWorldHint: new(false)}
	mcp.AddTool(s, &mcp.Tool{Name: "get_status", Description: "查询当前配置密钥关联浏览器的在线、暂停状态，以及密钥可用的策略（名称、类型、是否启用、是否允许写入）。不读取 Cookie。", Annotations: readOnly},
		func(ctx context.Context, _ *mcp.CallToolRequest, _ struct{}) (*mcp.CallToolResult, any, error) {
			return result(caller.Call(ctx, "/api/v1/status", http.MethodGet, nil))
		})
	mcp.AddTool(s, &mcp.Tool{Name: "pull_cookies", Description: "实时读取当前配置密钥授权策略匹配的 Cookie 或 JSONPath 提取结果，不缓存。可用 policy 限定策略 ID 或名称，可用策略见 get_status。返回的 policies 说明每条策略的结果：ok 有结果；no_match 没有符合条件的 Cookie，用户可能未登录；extract_failed 找到 Cookie 但未能解码或提取字段；not_authorized 需用户在扩展中授权网站；disabled 策略已停用。后两种情况请告知用户处理，不要反复重试。", Annotations: readOnly},
		func(ctx context.Context, _ *mcp.CallToolRequest, input PullInput) (*mcp.CallToolResult, any, error) {
			path := "/api/v1/pull"
			if input.Policy != "" {
				path += "?policy=" + url.QueryEscape(input.Policy)
			}
			return result(caller.Call(ctx, path, http.MethodGet, nil))
		})
	mcp.AddTool(s, &mcp.Tool{Name: "set_cookie", Description: "设置一个 Cookie。必须指定已绑定且明确允许写入的策略，仍受网站授权、匹配条件和暂停状态限制。结果不确定时先读取确认，禁止自动重试。", Annotations: &mcp.ToolAnnotations{DestructiveHint: new(true), IdempotentHint: false, OpenWorldHint: new(false)}},
		func(ctx context.Context, _ *mcp.CallToolRequest, input gateway.SetRequest) (*mcp.CallToolResult, any, error) {
			return result(caller.Call(ctx, "/api/v1/set", http.MethodPost, input))
		})
	return s
}
