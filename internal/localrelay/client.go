package localrelay

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"

	cookietap "github.com/mokeyjay/CookieTap"
)

// ErrOtherVersion 表示其他版本的中继仍被使用；旧会话关闭后会自动恢复，无需重启 MCP。
var ErrOtherVersion = errors.New("本机正在运行其他版本的 CookieTap MCP，请关闭旧 MCP 客户端后重试")

type Client struct {
	cfg     Config
	key     string
	id      string
	http    *http.Client
	mu      sync.Mutex
	control descriptor
}

func NewClient(cfg Config, key string) (*Client, error) {
	if !ValidKey(key) {
		return nil, errors.New("请在 MCP 环境变量 COOKIETAP_KEY 中填写扩展生成的有效访问密钥")
	}
	cfg, err := cfg.normalized()
	if err != nil {
		return nil, err
	}
	return &Client{cfg: cfg, key: key, id: randomSecret(), http: &http.Client{
		// 须长于等待注册（15 秒）、断线宽限（3 秒）与浏览器响应（5 秒）之和。
		Transport: &http.Transport{Proxy: nil}, Timeout: 30 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}, nil
}

func (c *Client) request(ctx context.Context, control descriptor, path, method, token string, input any) (*http.Response, error) {
	var body io.Reader
	if input != nil {
		data, err := json.Marshal(input)
		if err != nil {
			return nil, err
		}
		body = bytes.NewReader(data)
	}
	r, err := http.NewRequestWithContext(ctx, method, "http://"+control.Address+path, body)
	if err != nil {
		return nil, err
	}
	r.Header.Set("Authorization", "Bearer "+token)
	r.Header.Set("User-Agent", "CookieTap-MCP/"+cookietap.Version)
	if input != nil {
		r.Header.Set("Content-Type", "application/json")
	}
	return c.http.Do(r)
}

func (c *Client) readControl() (descriptor, bool) {
	var control descriptor
	data, err := os.ReadFile(c.cfg.stateFile())
	if err != nil || len(data) > 2048 || json.Unmarshal(data, &control) != nil || control.Address != c.cfg.address() || len(control.Token) != 43 {
		return control, false
	}
	return control, true
}

func (c *Client) renew(ctx context.Context, control descriptor, release bool) bool {
	value := lease{ID: c.id, Release: release}
	if !release {
		value.Key = c.key
	}
	response, err := c.request(ctx, control, "/local/lease", http.MethodPost, control.Token, value)
	if err != nil {
		return false
	}
	defer response.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(response.Body, 4096))
	return response.StatusCode == http.StatusNoContent
}

// status 返回控制端点的状态码，无法连接时为 0。
func (c *Client) status(ctx context.Context, control descriptor, path, method string) int {
	response, err := c.request(ctx, control, path, method, control.Token, nil)
	if err != nil {
		return 0
	}
	response.Body.Close()
	return response.StatusCode
}

// awaitExit 等待已同意退出的旧中继释放端口，否则新中继会因端口占用启动失败。
func (c *Client) awaitExit(ctx context.Context, control descriptor) error {
	ticker := time.NewTicker(100 * time.Millisecond)
	defer ticker.Stop()
	for c.status(ctx, control, "/local/identity", http.MethodGet) == http.StatusOK {
		select {
		case <-ctx.Done():
			return ErrOtherVersion
		case <-ticker.C:
		}
	}
	return nil
}

// Ensure 在每次调用及后台心跳时确认租约，中继崩溃后可由任意存活客户端重新拉起。
func (c *Client) Ensure(ctx context.Context) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if control, ok := c.readControl(); ok {
		if control.Version != cookietap.Version {
			if c.status(ctx, control, "/local/identity", http.MethodGet) == http.StatusOK {
				if c.status(ctx, control, "/local/retire", http.MethodPost) != http.StatusNoContent {
					return ErrOtherVersion
				}
				if err := c.awaitExit(ctx, control); err != nil {
					return err
				}
			}
		} else if c.renew(ctx, control, false) {
			c.control = control
			return nil
		}
	}
	executable, err := os.Executable()
	if err != nil {
		return errors.New("无法确定 MCP 可执行文件位置")
	}
	cmd := exec.Command(executable, "relay")
	// 访问密钥只保存在当前 MCP 进程和有期限的中继内存租约中，不传入后台进程环境。
	for _, value := range os.Environ() {
		if !strings.HasPrefix(strings.ToUpper(value), "COOKIETAP_KEY=") {
			cmd.Env = append(cmd.Env, value)
		}
	}
	cmd.Env = append(cmd.Env, fmt.Sprintf("COOKIETAP_RELAY_PORT=%d", c.cfg.Port), "COOKIETAP_STATE_DIR="+c.cfg.StateDir,
		"COOKIETAP_IDLE_TIMEOUT="+c.cfg.IdleTimeout.String())
	detach(cmd)
	if err := cmd.Start(); err != nil {
		return errors.New("无法启动 CookieTap 本机中继")
	}
	// 等待在后台进行：中继继续独立运行，退出或端口竞争失败的子进程也能及时回收。
	go func() { _ = cmd.Wait() }()
	ticker := time.NewTicker(100 * time.Millisecond)
	defer ticker.Stop()
	for {
		if control, ok := c.readControl(); ok && control.Version == cookietap.Version && c.renew(ctx, control, false) {
			c.control = control
			return nil
		}
		select {
		case <-ctx.Done():
			return fmt.Errorf("无法连接本机中继，请检查端口 %d 是否被其他程序占用", c.cfg.Port)
		case <-ticker.C:
		}
	}
}

func (c *Client) KeepAlive(ctx context.Context) {
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			_ = c.Ensure(ctx)
		}
	}
}

func (c *Client) Close() {
	c.mu.Lock()
	defer c.mu.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	if c.control.Address != "" {
		c.renew(ctx, c.control, true)
	}
	c.http.CloseIdleConnections()
}

func (c *Client) Call(ctx context.Context, path, method string, input any) (json.RawMessage, error) {
	if err := c.Ensure(ctx); err != nil {
		return nil, err
	}
	c.mu.Lock()
	control := c.control
	c.mu.Unlock()
	response, err := c.request(ctx, control, path, method, c.key, input)
	if err != nil {
		if method == http.MethodPost {
			return nil, errors.New("SET_STATUS_UNKNOWN: 写入结果尚未确认，请先读取确认，勿直接重试")
		}
		return nil, errors.New("LOCAL_RELAY_UNAVAILABLE: 本机中继连接中断，请重试读取")
	}
	defer response.Body.Close()
	data, err := io.ReadAll(io.LimitReader(response.Body, (2<<20)+1))
	if err != nil || len(data) > 2<<20 || !json.Valid(data) {
		return nil, errors.New("本机中继响应无效；写入调用请先读取确认结果")
	}
	if response.StatusCode != http.StatusOK {
		var failure struct {
			Error struct{ Code, Message string }
		}
		if json.Unmarshal(data, &failure) != nil || failure.Error.Code == "" {
			return nil, errors.New("本机中继请求失败")
		}
		if failure.Error.Code == "INVALID_KEY" {
			return nil, errors.New("INVALID_KEY: 请确认浏览器扩展已连接本地 MCP，且 COOKIETAP_KEY 与扩展中启用、未过期的密钥一致")
		}
		return nil, fmt.Errorf("%s: %s", failure.Error.Code, failure.Error.Message)
	}
	return data, nil
}
