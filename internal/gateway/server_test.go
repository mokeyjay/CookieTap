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
var (
	auditMu      sync.Mutex
	auditPending = map[*websocket.Conn][]AuditLog{}
)

// receive 读取下一条非日志推送的消息；途中收到的日志推送暂存，供 receiveAudit 按序取出。
func receive(t *testing.T, c *websocket.Conn) map[string]json.RawMessage {
	t.Helper()
	for {
		m := read(t, c)
		if string(m["type"]) != `"audit.append"` {
			return m
		}
		var row AuditLog
		if err := json.Unmarshal(m["log"], &row); err != nil {
			t.Fatal(err)
		}
		auditMu.Lock()
		auditPending[c] = append(auditPending[c], row)
		auditMu.Unlock()
	}
}
func receiveAudit(t *testing.T, c *websocket.Conn) AuditLog {
	t.Helper()
	auditMu.Lock()
	if rows := auditPending[c]; len(rows) > 0 {
		auditPending[c] = rows[1:]
		auditMu.Unlock()
		return rows[0]
	}
	auditMu.Unlock()
	for {
		m := read(t, c)
		if string(m["type"]) == `"audit.append"` {
			var row AuditLog
			if err := json.Unmarshal(m["log"], &row); err != nil {
				t.Fatal(err)
			}
			return row
		}
	}
}
func read(t *testing.T, c *websocket.Conn) map[string]json.RawMessage {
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
	_, ts, key := fixture(t)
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
	row := receiveAudit(t, c)
	if row.KeyName != key.Name || row.BrowserID != "browser-a" || row.Status != "ok" || row.Operation != "pull" || len(row.ReturnedCookies) != 1 {
		t.Fatal(row)
	}
	data, _ := json.Marshal(row)
	if strings.Contains(string(data), "PRIVATE_COOKIE_VALUE") || strings.Contains(string(data), secret) {
		t.Fatal("审计泄露原值")
	}
	send(t, c, Message{Type: "keys.register", ReqID: "delete", Keys: []Key{}})
	receive(t, c)
	if got := request(ts, "/api/v1/pull"); got.status != 401 {
		t.Fatalf("删除后仍有效：%s", got.body)
	}
	// 旧版扩展仍会发送 audit.query，网关应返回空结果而不是断开连接。
	send(t, c, Message{Type: "audit.query", ReqID: "history"})
	if history := receive(t, c); string(history["total"]) != "0" || string(history["logs"]) != "[]" {
		t.Fatal(history)
	}
	send(t, c, Message{Type: "ping"})
	if string(receive(t, c)["type"]) != `"pong"` {
		t.Fatal("查询后连接被断开")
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
	if got := <-ch; got.status != 503 || !strings.Contains(string(got.body), "BROWSER_CHANGED") {
		t.Fatalf("策略修改后旧拉取应作废并提示重试：%d %s", got.status, got.body)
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

func TestPolicyListAndOutcomes(t *testing.T) {
	_, ts, key := fixture(t)
	key.Policies = append(key.Policies, Policy{ID: "p2", Name: "停用", AllowWrite: true, Disabled: true})
	c := connect(t, ts, "a", []Key{key})
	got := request(ts, "/api/v1/status")
	var status struct{ Policies []PolicyInfo }
	if json.Unmarshal(got.body, &status) != nil || len(status.Policies) != 2 ||
		status.Policies[0] != (PolicyInfo{ID: "p1", Name: "策略", Type: "json_extract", Enabled: true}) ||
		status.Policies[1] != (PolicyInfo{ID: "p2", Name: "停用", Type: "cookie", AllowWrite: true}) {
		t.Fatalf("策略列表错误：%s", got.body)
	}
	reply := func(message Message) httpResult {
		ch := async(ts, "/api/v1/pull")
		request := receive(t, c)
		json.Unmarshal(request["reqId"], &message.ReqID)
		message.Type = "pull.res"
		send(t, c, message)
		return <-ch
	}
	// 名称以注册信息为准，不采信回包。
	got = reply(Message{Policies: []PolicyStatus{{PolicyID: "p1", PolicyName: "伪造", Status: "no_match"}, {PolicyID: "p2", Status: "disabled"}}})
	var pulled PullResponse
	if got.status != 200 || json.Unmarshal(got.body, &pulled) != nil || len(pulled.Policies) != 2 ||
		pulled.Policies[0] != (PolicyStatus{PolicyID: "p1", PolicyName: "策略", Status: "no_match"}) {
		t.Fatalf("策略状态错误：%d %s", got.status, got.body)
	}
	if got = reply(Message{}); got.status != 200 || strings.Contains(string(got.body), `"policies"`) {
		t.Fatalf("旧版扩展应省略策略状态：%d %s", got.status, got.body)
	}
	for _, bad := range [][]PolicyStatus{{{PolicyID: "other", Status: "ok"}}, {{PolicyID: "p1", Status: "unknown"}}, {{PolicyID: "p1", Status: "ok"}, {PolicyID: "p1", Status: "ok"}}} {
		if got = reply(Message{Policies: bad}); got.status != 502 {
			t.Fatalf("应拒绝无效策略状态：%d %s", got.status, got.body)
		}
	}
	if got = reply(Message{Error: &APIError{Code: "RESULT_LIMIT"}}); got.status != 502 || !strings.Contains(string(got.body), "RESULT_LIMIT") {
		t.Fatalf("超限原因丢失：%d %s", got.status, got.body)
	}
}

func TestRevokedKeyDuringPullIsInvalid(t *testing.T) {
	_, ts, key := fixture(t)
	c := connect(t, ts, "a", []Key{key})
	ch := async(ts, "/api/v1/pull")
	receive(t, c)
	send(t, c, Message{Type: "keys.register", Keys: []Key{}})
	receive(t, c)
	if got := <-ch; got.status != 401 || !strings.Contains(string(got.body), "INVALID_KEY") {
		t.Fatalf("读取途中撤销密钥应返回 INVALID_KEY：%d %s", got.status, got.body)
	}
}

func TestCookieValueIsNotHTMLEscaped(t *testing.T) {
	_, ts, key := fixture(t)
	c := connect(t, ts, "a", []Key{key})
	ch := async(ts, "/api/v1/pull")
	var id string
	json.Unmarshal(receive(t, c)["reqId"], &id)
	// 扩展使用 JSON.stringify，不转义这些字符；直接发送原文，避免 Go 编码器先行转义。
	raw := `{"type":"pull.res","reqId":"` + id + `","results":[{"policyId":"p1","type":"json_extract","value":"a=1&b=<2>"}]}`
	if err := c.Write(context.Background(), websocket.MessageText, []byte(raw)); err != nil {
		t.Fatal(err)
	}
	if got := <-ch; got.status != 200 || !strings.Contains(string(got.body), `"a=1&b=<2>"`) {
		t.Fatalf("Cookie 值不应被转义：%d %s", got.status, got.body)
	}
}
