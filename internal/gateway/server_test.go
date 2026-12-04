package gateway

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/mokeyjay/CookieTap/internal/audit"
)

const secret = "ct_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG"

func fixture(t *testing.T) (*Server, *httptest.Server, Key) {
	t.Helper()
	app, err := New(Config{Token: "test-token", Grace: 150 * time.Millisecond, PullTimeout: 180 * time.Millisecond})
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewServer(app)
	t.Cleanup(func() { app.Close(); ts.Close() })
	return app, ts, Key{ID: "key-1", Name: "测试密钥", Hash: Hash(secret), Policies: []Policy{{ID: "p1", Name: "策略", IsJSONExtract: true}}}
}
func send(t *testing.T, c *websocket.Conn, v any) {
	t.Helper()
	data, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	if err = c.Write(ctx, websocket.MessageText, data); err != nil {
		t.Fatal(err)
	}
}
func receive(t *testing.T, c *websocket.Conn) map[string]json.RawMessage {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_, data, err := c.Read(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]json.RawMessage
	if err = json.Unmarshal(data, &m); err != nil {
		t.Fatal(err)
	}
	return m
}
func connect(t *testing.T, ts *httptest.Server, id string, keys []Key) *websocket.Conn {
	t.Helper()
	c, _, err := websocket.Dial(context.Background(), "ws"+strings.TrimPrefix(ts.URL, "http")+"/ws/client", nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.CloseNow() })
	send(t, c, Message{Type: "auth", Token: "test-token", BrowserID: id, BrowserAlias: id})
	if string(receive(t, c)["type"]) != `"auth.ok"` {
		t.Fatal("认证失败")
	}
	send(t, c, Message{Type: "keys.register", ReqID: "register", Keys: keys})
	m := receive(t, c)
	if string(m["errors"]) != "[]" {
		t.Fatalf("注册失败：%s", m["errors"])
	}
	return c
}

type httpResult struct {
	status int
	body   []byte
}

func request(ts *httptest.Server, path string) httpResult {
	req, _ := http.NewRequest("GET", ts.URL+path, nil)
	req.Header.Set("Authorization", "Bearer "+secret)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return httpResult{body: []byte(err.Error())}
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	return httpResult{res.StatusCode, body}
}
func async(ts *httptest.Server, path string) <-chan httpResult {
	ch := make(chan httpResult, 1)
	go func() { ch <- request(ts, path) }()
	return ch
}
func answer(t *testing.T, c *websocket.Conn, value string) {
	t.Helper()
	m := receive(t, c)
	var id string
	json.Unmarshal(m["reqId"], &id)
	send(t, c, Message{Type: "pull.res", ReqID: id, Results: []Result{{PolicyID: "p1", Type: "json_extract", Name: "session", Domain: "example.com", Path: "/", Value: json.RawMessage(value)}}})
}
func waitOffline(t *testing.T, s *Server, id string) {
	t.Helper()
	deadline := time.Now().Add(time.Second)
	for time.Now().Before(deadline) {
		s.mu.RLock()
		offline := s.browsers[id].Client == nil
		s.mu.RUnlock()
		if offline {
			return
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatal("未观察到断线")
}

func TestPullEnvelopeAndAudit(t *testing.T) {
	app, ts, key := fixture(t)
	c := connect(t, ts, "browser-a", []Key{key})
	ch := async(ts, "/api/v1/pull")
	answer(t, c, `[{"key":"access_token","value":"PRIVATE_COOKIE_VALUE"}]`)
	response := <-ch
	if response.status != 200 {
		t.Fatalf("%d %s", response.status, response.body)
	}
	var body PullResponse
	if err := json.Unmarshal(response.body, &body); err != nil {
		t.Fatal(err)
	}
	if len(body.Results) != 1 || string(body.Results[0].Value) != `[{"key":"access_token","value":"PRIVATE_COOKIE_VALUE"}]` {
		t.Fatalf("数组节点被改变：%s", response.body)
	}
	page, err := app.cfg.Audit.Query(audit.Query{BrowserID: "browser-a"})
	if err != nil || page.Total != 1 || page.Logs[0].KeyName != key.Name {
		t.Fatal(page, err)
	}
	data, _ := json.Marshal(page)
	if strings.Contains(string(data), "PRIVATE_COOKIE_VALUE") || strings.Contains(string(data), secret) {
		t.Fatal("审计泄露原值")
	}
	send(t, c, Message{Type: "keys.register", ReqID: "delete", Keys: []Key{}})
	receive(t, c)
	if got := request(ts, "/api/v1/pull"); got.status != 401 {
		t.Fatalf("删除后仍有效：%s", got.body)
	}
	if err = app.cfg.Audit.Add(audit.Log{BrowserID: "browser-b", KeyHash: key.Hash, KeyName: key.Name, Status: "ok"}); err != nil {
		t.Fatal(err)
	}
	send(t, c, Message{Type: "audit.query", ReqID: "history", BrowserID: "browser-b", KeyName: "测试", KeyHashes: []string{key.Hash}})
	history := receive(t, c)
	if string(history["total"]) != "1" {
		t.Fatal("删除后无法查询历史")
	}
	var logs []audit.Log
	if err = json.Unmarshal(history["logs"], &logs); err != nil || len(logs) != 1 || logs[0].KeyName != key.Name || logs[0].BrowserID != "browser-a" {
		t.Fatal("名称快照丢失或伪造浏览器参数突破隔离", logs, err)
	}
}
func TestEmptyAndFalseValues(t *testing.T) {
	for _, value := range []string{"null", "false", "0", `""`, "[]", "{}"} {
		t.Run(value, func(t *testing.T) {
			_, ts, key := fixture(t)
			c := connect(t, ts, "a", []Key{key})
			ch := async(ts, "/api/v1/pull")
			answer(t, c, value)
			got := <-ch
			var result PullResponse
			json.Unmarshal(got.body, &result)
			if got.status != 200 || len(result.Results) != 1 || string(result.Results[0].Value) != value {
				t.Fatalf("丢失有效值：%s", got.body)
			}
		})
	}
	t.Run("没有命中", func(t *testing.T) {
		_, ts, key := fixture(t)
		c := connect(t, ts, "a", []Key{key})
		ch := async(ts, "/api/v1/pull")
		m := receive(t, c)
		var id string
		json.Unmarshal(m["reqId"], &id)
		send(t, c, Message{Type: "pull.res", ReqID: id})
		got := <-ch
		if got.status != 200 || !strings.Contains(string(got.body), `"results":[]`) {
			t.Fatalf("空结果结构错误：%s", got.body)
		}
	})
}
func TestPauseAndRevokeCancelInflight(t *testing.T) {
	for _, action := range []string{"pause", "delete"} {
		t.Run(action, func(t *testing.T) {
			_, ts, key := fixture(t)
			c := connect(t, ts, "a", []Key{key})
			ch := async(ts, "/api/v1/pull")
			receive(t, c)
			if action == "pause" {
				send(t, c, Message{Type: "browser.state", Paused: true})
			} else {
				send(t, c, Message{Type: "keys.register", Keys: []Key{}})
			}
			receive(t, c)
			got := <-ch
			expected := 503
			if action == "delete" {
				expected = 401
			}
			if got.status != expected || strings.Contains(string(got.body), `"results"`) {
				t.Fatalf("在途撤销失败：%d %s", got.status, got.body)
			}
		})
	}
}
func TestOfflineGraceAndReconnect(t *testing.T) {
	app, ts, key := fixture(t)
	c := connect(t, ts, "a", []Key{key})
	c.CloseNow()
	waitOffline(t, app, "a")
	ch := async(ts, "/api/v1/pull")
	next := connect(t, ts, "a", []Key{key})
	answer(t, next, `"fresh"`)
	got := <-ch
	if got.status != 200 {
		t.Fatalf("重连失败：%s", got.body)
	}
	next.CloseNow()
	waitOffline(t, app, "a")
	start := time.Now()
	got = request(ts, "/api/v1/pull")
	if got.status != 503 || time.Since(start) < 80*time.Millisecond {
		t.Fatalf("未应用闪断窗口：%d", got.status)
	}
	start = time.Now()
	got = request(ts, "/api/v1/pull")
	if got.status != 503 || time.Since(start) > 100*time.Millisecond {
		t.Fatal("重复等待闪断窗口")
	}
	if got = request(ts, "/api/v1/status"); got.status != 200 || !strings.Contains(string(got.body), `"online":false`) {
		t.Fatalf("离线状态丢失：%s", got.body)
	}
}
func TestConnectionReplacement(t *testing.T) {
	_, ts, key := fixture(t)
	old := connect(t, ts, "a", []Key{key})
	next := connect(t, ts, "a", []Key{key})
	old.CloseNow()
	ch := async(ts, "/api/v1/pull")
	answer(t, next, `"new-connection"`)
	if got := <-ch; got.status != 200 {
		t.Fatalf("旧连接清理破坏新路由：%s", got.body)
	}
}
func TestAuthPolicyTimeoutAndIsolation(t *testing.T) {
	app, ts, key := fixture(t)
	connect(t, ts, "a", []Key{key})
	cases := []struct {
		path string
		code int
	}{{"/api/v1/pull?format=raw", 400}, {"/api/v1/pull?policy=other", 403}, {"/api/v1/pull", 504}}
	for _, tc := range cases {
		if got := request(ts, tc.path); got.status != tc.code {
			t.Fatalf("%s: %d %s", tc.path, got.status, got.body)
		}
	}
	for _, path := range []string{"/api/v1/status", "/ws/client"} {
		req, _ := http.NewRequest("GET", ts.URL+path, nil)
		req.Header.Set("Origin", "https://evil.example")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != 403 {
			t.Fatal("允许网页 Origin")
		}
	}
	c, _, err := websocket.Dial(context.Background(), "ws"+strings.TrimPrefix(ts.URL, "http")+"/ws/client", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer c.CloseNow()
	send(t, c, Message{Type: "auth", Token: "wrong", BrowserID: "b"})
	if string(receive(t, c)["type"]) != `"auth.err"` {
		t.Fatal("接受旧 Token")
	}
	other := connect(t, ts, "other", []Key{})
	send(t, other, Message{Type: "keys.register", Keys: []Key{key}})
	m := receive(t, other)
	if string(m["errors"]) == "[]" {
		t.Fatal("跨浏览器覆盖 Key")
	}
	send(t, other, Message{Type: "audit.query", KeyHashes: []string{key.Hash}})
	if string(receive(t, other)["total"]) != "0" {
		t.Fatal("泄露其他浏览器日志")
	}
	app.Close()
	if got := request(ts, "/api/v1/status"); got.status != 401 {
		t.Fatal("关闭后路由未清理")
	}
}
func TestSingleflight(t *testing.T) {
	_, ts, key := fixture(t)
	c := connect(t, ts, "a", []Key{key})
	var wg sync.WaitGroup
	start := make(chan struct{})
	fail := make(chan string, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			got := request(ts, "/api/v1/pull")
			if got.status != 200 {
				fail <- fmt.Sprintf("%d %s", got.status, got.body)
			}
		}()
	}
	close(start)
	m := receive(t, c)
	time.Sleep(70 * time.Millisecond)
	var id string
	json.Unmarshal(m["reqId"], &id)
	send(t, c, Message{Type: "pull.res", ReqID: id})
	wg.Wait()
	close(fail)
	for message := range fail {
		t.Error(message)
	}
}

func TestRapidPauseResumeNeverDeliversOldResult(t *testing.T) {
	_, ts, key := fixture(t)
	c := connect(t, ts, "a", []Key{key})
	ch := async(ts, "/api/v1/pull")
	message := receive(t, c)
	var id string
	json.Unmarshal(message["reqId"], &id)
	send(t, c, Message{Type: "browser.state", Paused: true})
	receive(t, c)
	send(t, c, Message{Type: "browser.state", Paused: false})
	receive(t, c)
	send(t, c, Message{Type: "pull.res", ReqID: id, Results: []Result{{PolicyID: "p1", Type: "json_extract", Value: json.RawMessage(`"stale-secret"`)}}})
	got := <-ch
	if got.status != 503 || strings.Contains(string(got.body), "stale-secret") {
		t.Fatalf("快速暂停恢复泄露旧结果：%d %s", got.status, got.body)
	}
	fresh := async(ts, "/api/v1/pull")
	answer(t, c, `"fresh"`)
	if got := <-fresh; got.status != 200 {
		t.Fatal("恢复后无法读取", string(got.body))
	}
}

func TestPolicyVersionCancelsOldPull(t *testing.T) {
	_, ts, key := fixture(t)
	c := connect(t, ts, "a", []Key{key})
	ch := async(ts, "/api/v1/pull")
	receive(t, c)
	key.Policies[0].UpdatedAt = 123
	send(t, c, Message{Type: "keys.register", Keys: []Key{key}})
	receive(t, c)
	if got := <-ch; got.status != 401 {
		t.Fatalf("策略修改后旧拉取未撤销：%d %s", got.status, got.body)
	}
	if got := request(ts, "/api/v1/status"); got.status != 200 {
		t.Fatal("策略更新意外撤销了 Key")
	}
}

func TestChinesePolicyNamesUseCharacterLimit(t *testing.T) {
	_, ts, key := fixture(t)
	key.Policies[0].Name = strings.Repeat("测", 80)
	c := connect(t, ts, "a", []Key{key})
	ch := async(ts, "/api/v1/pull?policy="+url.QueryEscape(key.Policies[0].Name))
	answer(t, c, `"value"`)
	if got := <-ch; got.status != 200 {
		t.Fatalf("中文名称被误按字节数拒绝：%d %s", got.status, got.body)
	}
}
