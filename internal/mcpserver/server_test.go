package mcpserver

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type fakeCaller struct {
	path, method string
	input        any
	err          error
}

func (f *fakeCaller) Call(_ context.Context, path, method string, input any) (json.RawMessage, error) {
	f.path, f.method, f.input = path, method, input
	return json.RawMessage(`{"browser":{"id":"browser-a","alias":"测试浏览器"},"results":[{"value":["a","b"]}]}`), f.err
}

func TestToolsAndBoundCredentialContract(t *testing.T) {
	ctx := context.Background()
	caller := &fakeCaller{}
	serverTransport, clientTransport := mcp.NewInMemoryTransports()
	serverSession, err := New(caller).Connect(ctx, serverTransport, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer serverSession.Close()
	client := mcp.NewClient(&mcp.Implementation{Name: "test"}, nil)
	session, err := client.Connect(ctx, clientTransport, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer session.Close()
	tools, err := session.ListTools(ctx, nil)
	if err != nil || len(tools.Tools) != 3 {
		t.Fatal(tools, err)
	}
	for _, tool := range tools.Tools {
		schema, _ := json.Marshal(tool.InputSchema)
		if strings.Contains(string(schema), `"key"`) || strings.Contains(string(schema), `"token"`) {
			t.Fatal("工具不得暴露覆盖配置密钥的参数", string(schema))
		}
	}
	response, err := session.CallTool(ctx, &mcp.CallToolParams{Name: "pull_cookies", Arguments: map[string]any{"policy": "策略 / a&b"}})
	if err != nil || response.IsError || caller.path != "/api/v1/pull?policy=%E7%AD%96%E7%95%A5+%2F+a%26b" || caller.method != http.MethodGet {
		t.Fatal(response, err, caller.path)
	}
	if !strings.Contains(response.Content[0].(*mcp.TextContent).Text, `"value":["a","b"]`) || response.StructuredContent == nil {
		t.Fatal("必须保留 results 包裹及数组值，并返回结构化内容", response)
	}
	caller.err = errors.New("POLICY_DENIED: 策略不属于此密钥")
	response, err = session.CallTool(ctx, &mcp.CallToolParams{Name: "get_status", Arguments: map[string]any{}})
	if err != nil || !response.IsError || !strings.Contains(response.Content[0].(*mcp.TextContent).Text, "POLICY_DENIED") {
		t.Fatal("业务失败必须作为 MCP 工具错误返回", response, err)
	}
	caller.err = nil
	response, err = session.CallTool(ctx, &mcp.CallToolParams{Name: "set_cookie", Arguments: map[string]any{
		"policyId": "p1", "cookie": map[string]any{"url": "https://example.com/", "name": "session", "value": ""},
	}})
	if err != nil || response.IsError || caller.path != "/api/v1/set" || caller.method != http.MethodPost {
		t.Fatal("写入必须原样交由已有网关校验", response, err)
	}
}
