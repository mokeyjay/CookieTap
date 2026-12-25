package gateway

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/coder/websocket"
)

const setBody = `{"policyId":"p1","cookie":{"url":"https://example.com/","name":"session","value":"WRITE_PRIVATE_VALUE","httpOnly":true}}`

func requestSet(ts *httptest.Server, body string) httpResult {
	req, _ := http.NewRequest("POST", ts.URL+"/api/v1/set", strings.NewReader(body))
	req.Header.Set("Authorization", "Bearer "+secret)
	req.Header.Set("Content-Type", "application/json")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return httpResult{body: []byte(err.Error())}
	}
	defer res.Body.Close()
	data, _ := io.ReadAll(res.Body)
	return httpResult{res.StatusCode, data}
}

func TestCancelledSetDoesNotDispatch(t *testing.T) {
	app, ts, key := fixture(t)
	key.Policies[0].AllowWrite = true
	c := connect(t, ts, "a", []Key{key})
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	app.mu.RLock()
	entry := app.keys[key.Hash]
	app.mu.RUnlock()
	value := "unused"
	_, e := app.exchangeSet(httptest.NewRequest("POST", "/api/v1/set", nil).WithContext(ctx), key.Hash, entry, key.Policies[0], &CookieInput{URL: "https://example.com/", Name: "session", Value: &value})
	if e == nil || e.Code != "REQUEST_CANCELLED" {
		t.Fatal(e)
	}
	send(t, c, Message{Type: "ping"})
	if string(receive(t, c)["type"]) != `"pong"` {
		t.Fatal("取消的请求仍被分发")
	}
}
func asyncSet(ts *httptest.Server, bodies ...string) <-chan httpResult {
	ch := make(chan httpResult, 1)
	body := setBody
	if len(bodies) > 0 {
		body = bodies[0]
	}
	go func() { ch <- requestSet(ts, body) }()
	return ch
}
func answerSet(t *testing.T, c *websocket.Conn) {
	m := receive(t, c)
	if string(m["type"]) != `"set.req"` {
		t.Fatal(m)
	}
	if string(m["policyId"]) != `"p1"` {
		t.Fatal("写入策略选择不正确", m)
	}
	var id string
	json.Unmarshal(m["reqId"], &id)
	send(t, c, Message{Type: "set.res", ReqID: id, Cookie: &CookieRecord{Name: "session", Value: "WRITE_PRIVATE_VALUE", Domain: "example.com", Path: "/", CookieAttributes: CookieAttributes{Size: 26, HTTPOnly: true, Secure: true, HostOnly: true, Session: true, SameSite: "lax"}}})
}
func TestSetPolicyPermissionAndAudit(t *testing.T) {
	_, ts, key := fixture(t)
	c := connect(t, ts, "a", []Key{key})
	if got := requestSet(ts, setBody); got.status != 403 {
		t.Fatal(got)
	}
	key.Policies[0].AllowWrite = true
	send(t, c, Message{Type: "keys.register", Keys: []Key{key}})
	receive(t, c)
	first, second := asyncSet(ts, strings.Replace(setBody, `"policyId":"p1"`, `"policy":"策略"`, 1)), asyncSet(ts)
	answerSet(t, c)
	answerSet(t, c)
	for _, ch := range []<-chan httpResult{first, second} {
		got := <-ch
		if got.status != 200 || !strings.Contains(string(got.body), `"httpOnly":true`) {
			t.Fatal(got.status, string(got.body))
		}
	}
	// 首次因未允许写入被拒，随后两次写入成功，共三条推送给浏览器 a。
	rows := []AuditLog{receiveAudit(t, c), receiveAudit(t, c), receiveAudit(t, c)}
	ok := 0
	for _, row := range rows {
		data, _ := json.Marshal(row)
		if row.Operation != "set" || row.BrowserID != "a" || strings.Contains(string(data), "WRITE_PRIVATE_VALUE") {
			t.Fatal(rows)
		}
		if row.Status == "ok" {
			ok++
		}
	}
	if ok != 2 {
		t.Fatal(rows)
	}
	if got := requestSet(ts, `{"policyId":"outside","cookie":{"url":"https://example.com/","name":"session","value":"x"}}`); got.status != 403 {
		t.Fatal(got)
	}
}
func TestSetInvalidBodyAndUnknownOutcome(t *testing.T) {
	_, ts, key := fixture(t)
	key.Policies[0].AllowWrite = true
	key.Policies = append(key.Policies, Policy{ID: "p2", Name: key.Policies[0].Name, AllowWrite: true})
	c := connect(t, ts, "a", []Key{key})
	if got := requestSet(ts, strings.Replace(setBody, `"policyId":"p1"`, `"policy":"策略"`, 1)); got.status != 400 || !strings.Contains(string(got.body), "不唯一") {
		t.Fatal(got)
	}
	for _, body := range []string{`{}`, setBody + `{}`, strings.Replace(setBody, `"httpOnly":true`, `"extra":true`, 1)} {
		if got := requestSet(ts, body); got.status != 400 {
			t.Fatal(got.status, string(got.body))
		}
	}
	ch := asyncSet(ts)
	receive(t, c)
	got := <-ch
	if got.status != 504 || !strings.Contains(string(got.body), "SET_STATUS_UNKNOWN") {
		t.Fatal(got.status, string(got.body))
	}
	send(t, c, Message{Type: "browser.state", Paused: true})
	receive(t, c)
	if got = requestSet(ts, setBody); got.status != 503 || !strings.Contains(string(got.body), "BROWSER_PAUSED") {
		t.Fatal(got)
	}
}

func TestHealthCORSDoesNotExposeCookieAPIs(t *testing.T) {
	_, ts, _ := fixture(t)
	for _, test := range []struct {
		path, origin string
		status       int
	}{
		{"/healthz", "", 200},
		{"/healthz", "chrome-extension://abcdefghijklmnopabcdefghijklmnop", 200},
		{"/healthz", "https://evil.test", 403},
		{"/healthz", "chrome-extension://abcdefghijklmnopabcdefghijklmnop/x", 403},
		{"/healthz", "chrome-extension://abcdefghijklmnopabcdefghijklmnop?x", 403},
		{"/healthz", "chrome-extension://user@abcdefghijklmnopabcdefghijklmnop", 403},
		{"/healthz", "chrome-extension://short", 403},
		{"/healthz", "chrome-extension://", 403},
		{"/api/v1/pull", "chrome-extension://abcdefghijklmnopabcdefghijklmnop", 403},
		{"/api/v1/set", "chrome-extension://abcdefghijklmnopabcdefghijklmnop", 403},
	} {
		req, _ := http.NewRequest("GET", ts.URL+test.path, nil)
		req.Header.Set("Origin", test.origin)
		response, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		data, _ := io.ReadAll(response.Body)
		response.Body.Close()
		if response.StatusCode != test.status {
			t.Fatal(test, response.StatusCode, string(data))
		}
		if test.status == 200 && test.origin != "" && response.Header.Get("Access-Control-Allow-Origin") != test.origin {
			t.Fatal("扩展就绪检查缺少 CORS 许可")
		}
		if test.status != 200 && response.Header.Get("Access-Control-Allow-Origin") != "" {
			t.Fatal("Cookie 接口不得允许跨域")
		}
	}
}
