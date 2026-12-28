package localrelay

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/mokeyjay/CookieTap/internal/gateway"
)

const testKey = "ct_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG"

func fixture(t *testing.T) (*Server, *httptest.Server) {
	t.Helper()
	s, err := NewServer(Config{StateDir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewUnstartedServer(s)
	s.control.Address = ts.Listener.Addr().String()
	ts.Start()
	t.Cleanup(func() { s.Close(); ts.Close() })
	return s, ts
}

func frame(t *testing.T, conn *websocket.Conn, input any) map[string]any {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if input != nil {
		data, _ := json.Marshal(input)
		if err := conn.Write(ctx, websocket.MessageText, data); err != nil {
			t.Fatal(err)
		}
	}
	_, data, err := conn.Read(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var output map[string]any
	if err := json.Unmarshal(data, &output); err != nil {
		t.Fatal(err)
	}
	return output
}

func dial(t *testing.T, ts *httptest.Server) *websocket.Conn {
	t.Helper()
	conn, _, err := websocket.Dial(context.Background(), "ws"+strings.TrimPrefix(ts.URL, "http")+"/ws/client", nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { conn.CloseNow() })
	return conn
}

func TestMutualKeyAuthenticationAndReplay(t *testing.T) {
	s, ts := fixture(t)
	s.leases["client"] = lease{ID: "client", Key: testKey, expires: time.Now().Add(time.Minute)}
	hello := gateway.Message{Type: "auth.local", BrowserID: "browser-a", KeyHashes: []string{gateway.Hash(testKey)}}
	conn := dial(t, ts)
	challenge := frame(t, conn, hello)
	nonce, _ := challenge["nonce"].(string)
	hash := gateway.Hash(testKey)
	if challenge["type"] != "auth.challenge" || challenge["proof"] != Proof(testKey, "server", nonce, hash, hello.BrowserID) {
		t.Fatal("中继必须先证明持有同一访问密钥", challenge)
	}
	proof := Proof(testKey, "browser", nonce, hash, hello.BrowserID)
	if reply := frame(t, conn, map[string]string{"type": "auth.proof", "proof": proof}); reply["type"] != "auth.ok" {
		t.Fatal(reply)
	}
	for _, malicious := range []string{proof, Proof(testKey, "server", nonce, hash, hello.BrowserID)} {
		other := dial(t, ts)
		fresh := frame(t, other, hello)
		if fresh["nonce"] == nonce {
			t.Fatal("每个握手必须生成新随机数")
		}
		if reply := frame(t, other, map[string]string{"type": "auth.proof", "proof": malicious}); reply["type"] != "auth.err" {
			t.Fatal("必须拒绝旧证明与反射证明", reply)
		}
	}
}

func TestNoMatchingKeyAndExpiredLeaseDenied(t *testing.T) {
	for _, expired := range []bool{false, true} {
		s, ts := fixture(t)
		if expired {
			s.leases["expired"] = lease{Key: testKey, expires: time.Now().Add(-time.Second)}
		}
		conn := dial(t, ts)
		reply := frame(t, conn, gateway.Message{Type: "auth.local", BrowserID: "browser-a", KeyHashes: []string{gateway.Hash(testKey)}})
		if reply["type"] != "auth.err" {
			t.Fatal("没有有效 MCP 租约时不能连接浏览器", reply)
		}
	}
}

func TestControlEndpointsArePrivate(t *testing.T) {
	s, _ := fixture(t)
	for _, test := range []struct{ host, origin, token string }{
		{"evil.example", "", s.control.Token},
		{s.control.Address, "https://evil.example", s.control.Token},
		{s.control.Address, "chrome-extension://test", s.control.Token},
		{s.control.Address, "", "wrong-token"},
	} {
		r := httptest.NewRequest(http.MethodPost, "http://"+test.host+"/local/lease", strings.NewReader(`{"id":"`+randomSecret()+`","key":"`+testKey+`"}`))
		r.Header.Set("Origin", test.origin)
		r.Header.Set("Authorization", "Bearer "+test.token)
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		if w.Code != http.StatusForbidden && w.Code != http.StatusUnauthorized {
			t.Fatal("控制端点必须拒绝网页来源、错误 Host 和错误凭证", w.Code)
		}
	}
	if len(s.leases) != 0 {
		t.Fatal("拒绝请求不得注册访问密钥")
	}
	for _, path := range []string{"/healthz", "/local/identity"} {
		r := httptest.NewRequest(http.MethodGet, "http://"+s.control.Address+path, nil)
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		if strings.Contains(w.Body.String(), s.control.Token) || strings.Contains(w.Body.String(), testKey) {
			t.Fatal("公开响应不能包含凭证")
		}
	}
}

func TestSpoofedKeyRegistrationCannotRouteAnotherKey(t *testing.T) {
	s, ts := fixture(t)
	s.leases["client"] = lease{Key: testKey, expires: time.Now().Add(time.Minute)}
	conn := dial(t, ts)
	hello := gateway.Message{Type: "auth.local", BrowserID: "browser-a", KeyHashes: []string{gateway.Hash(testKey)}}
	challenge := frame(t, conn, hello)
	nonce := challenge["nonce"].(string)
	frame(t, conn, map[string]string{"type": "auth.proof", "proof": Proof(testKey, "browser", nonce, gateway.Hash(testKey), hello.BrowserID)})
	otherSecret := "ct_" + strings.Repeat("b", 43)
	key := gateway.Key{ID: "key-b", Hash: gateway.Hash(otherSecret), Policies: []gateway.Policy{{ID: "p1", Name: "测试"}}}
	key.LocalProof = Proof(testKey, "registration", nonce, key.Hash+":"+key.ID, hello.BrowserID)
	frame(t, conn, gateway.Message{Type: "keys.register", Keys: []gateway.Key{key}})
	r, _ := http.NewRequest(http.MethodGet, ts.URL+"/api/v1/status", nil)
	r.Header.Set("Authorization", "Bearer "+otherSecret)
	response, err := ts.Client().Do(r)
	if err != nil {
		t.Fatal(err)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusUnauthorized {
		t.Fatal("持有一个 key 的客户端不得冒充其他 key 的浏览器", response.StatusCode)
	}
	key.LocalProof = Proof(otherSecret, "registration", nonce, key.Hash+":"+key.ID, hello.BrowserID)
	frame(t, conn, gateway.Message{Type: "keys.register", Keys: []gateway.Key{key}})
	response, err = ts.Client().Do(r)
	if err != nil {
		t.Fatal(err)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatal("正确的每密钥注册证明应通过", response.StatusCode)
	}
}

func TestRequestProofIsBoundToTargetKeyAndConnection(t *testing.T) {
	s, _ := fixture(t)
	s.leases["client"] = lease{Key: testKey, expires: time.Now().Add(time.Minute)}
	request := map[string]any{"type": "set.req", "reqId": "set-1", "keyId": "key-a", "input": map[string]string{"value": "测试值"}}
	wrapped, err := s.wrapRequest(gateway.Hash(testKey), "connection-a", request)
	if err != nil {
		t.Fatal(err)
	}
	value := wrapped.(map[string]any)
	payload := value["payload"].(string)
	if value["proof"] != RequestProof(testKey, "connection-a", payload) ||
		value["proof"] == RequestProof(testKey, "connection-b", payload) ||
		value["proof"] == RequestProof("another-key", "connection-a", payload) {
		t.Fatal("签名必须限定目标 key、连接和完整请求体")
	}
	if _, err := s.wrapRequest(gateway.Hash("another-key"), "connection-a", request); err == nil {
		t.Fatal("中继不得为未配置的其他 key 签名")
	}
}

func TestLeaseRenewalReleaseAndShutdownRace(t *testing.T) {
	s, ts := fixture(t)
	client := &Client{http: ts.Client(), id: randomSecret(), key: testKey}
	if !client.renew(context.Background(), s.control, false) {
		t.Fatal("租约注册失败")
	}
	s.mu.Lock()
	value := s.leases[client.id]
	s.mu.Unlock()
	if value.Key != testKey || !value.expires.After(time.Now()) {
		t.Fatal("租约未保存有效的密钥和期限")
	}
	if !client.renew(context.Background(), s.control, true) {
		t.Fatal("租约释放失败")
	}
	s.mu.Lock()
	count := len(s.leases)
	s.closing = true
	s.mu.Unlock()
	if count != 0 || client.renew(context.Background(), s.control, false) {
		t.Fatal("中继退出过程中不能接受新租约")
	}
}

func TestHealthOriginMatchesGateway(t *testing.T) {
	s, _ := fixture(t)
	for _, test := range []struct {
		origin string
		status int
	}{
		{"", http.StatusOK},
		{"chrome-extension://abcdefghijklmnopabcdefghijklmnop", http.StatusOK},
		{"chrome-extension://", http.StatusForbidden},
		{"chrome-extension://short", http.StatusForbidden},
		{"chrome-extension://user@abcdefghijklmnopabcdefghijklmnop", http.StatusForbidden},
		{"chrome-extension://abcdefghijklmnopabcdefghijklmnop/x", http.StatusForbidden},
		{"https://evil.example", http.StatusForbidden},
	} {
		r := httptest.NewRequest(http.MethodGet, "http://"+s.control.Address+"/healthz", nil)
		if test.origin != "" {
			r.Header.Set("Origin", test.origin)
		}
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		if w.Code != test.status || w.Code != http.StatusOK && w.Header().Get("Access-Control-Allow-Origin") != "" {
			t.Fatal(test.origin, w.Code, w.Header().Get("Access-Control-Allow-Origin"))
		}
		if test.status == http.StatusOK && test.origin != "" && w.Header().Get("Access-Control-Allow-Origin") != test.origin {
			t.Fatal("扩展就绪检查缺少 CORS 许可", test.origin)
		}
	}
}

// connectBrowser 模拟扩展完成一次本地握手并注册密钥。
func connectBrowser(t *testing.T, ts *httptest.Server, keys ...gateway.Key) *websocket.Conn {
	t.Helper()
	hash := gateway.Hash(testKey)
	conn := dial(t, ts)
	challenge := frame(t, conn, gateway.Message{Type: "auth.local", BrowserID: "browser-a", KeyHashes: []string{hash}})
	nonce, _ := challenge["nonce"].(string)
	if reply := frame(t, conn, map[string]string{"type": "auth.proof", "proof": Proof(testKey, "browser", nonce, hash, "browser-a")}); reply["type"] != "auth.ok" {
		t.Fatal(reply)
	}
	for i := range keys {
		keys[i].LocalProof = Proof(testKey, "registration", nonce, keys[i].Hash+":"+keys[i].ID, "browser-a")
	}
	frame(t, conn, gateway.Message{Type: "keys.register", Keys: keys})
	return conn
}

func callAsync(ts *httptest.Server, path string) chan int {
	done := make(chan int, 1)
	go func() {
		r, _ := http.NewRequest(http.MethodGet, ts.URL+path, nil)
		r.Header.Set("Authorization", "Bearer "+testKey)
		response, err := ts.Client().Do(r)
		if err != nil {
			done <- 0
			return
		}
		response.Body.Close()
		done <- response.StatusCode
	}()
	return done
}

func localKey() gateway.Key {
	return gateway.Key{ID: "key-a", Hash: gateway.Hash(testKey), Policies: []gateway.Policy{{ID: "p1", Name: "测试"}}}
}

func TestCallWaitsForInitialRegistration(t *testing.T) {
	s, ts := fixture(t)
	client := &Client{http: ts.Client(), id: randomSecret(), key: testKey}
	if !client.renew(context.Background(), s.control, false) {
		t.Fatal("租约注册失败")
	}
	done := callAsync(ts, "/api/v1/status")
	select {
	case code := <-done:
		t.Fatal("扩展尚未连接时不应立即失败", code)
	case <-time.After(200 * time.Millisecond):
	}
	conn := connectBrowser(t, ts, localKey())
	if code := <-done; code != http.StatusOK {
		t.Fatal("扩展注册后等待中的调用应成功", code)
	}
	// 撤销后立即失败，不再等待。
	frame(t, conn, gateway.Message{Type: "keys.register"})
	started := time.Now()
	if code := <-callAsync(ts, "/api/v1/status"); code != http.StatusUnauthorized || time.Since(started) > time.Second {
		t.Fatal("已撤销的密钥应立即拒绝", code, time.Since(started))
	}
}

func TestRegistrationDeadlineIsAnchoredToFirstLease(t *testing.T) {
	s, ts := fixture(t)
	started := time.Now().Add(-time.Minute)
	s.leases["old"] = lease{ID: "old", Key: testKey, expires: time.Now().Add(time.Minute), since: started}
	client := &Client{http: ts.Client(), id: randomSecret(), key: testKey}
	if !client.renew(context.Background(), s.control, false) || !s.leases[client.id].since.Equal(started) {
		t.Fatal("同一密钥的新租约和续约必须沿用最初时间")
	}
	begin := time.Now()
	if code := <-callAsync(ts, "/api/v1/status"); code != http.StatusUnauthorized || time.Since(begin) > time.Second {
		t.Fatal("超过等待期后应立即返回", code)
	}
}

func TestReconnectDuringCallIsNotReportedAsRevoked(t *testing.T) {
	s, ts := fixture(t)
	s.leases["client"] = lease{ID: "client", Key: testKey, expires: time.Now().Add(time.Minute), since: time.Now()}
	connectBrowser(t, ts, localKey()).CloseNow()
	time.Sleep(100 * time.Millisecond)
	done := callAsync(ts, "/api/v1/pull")
	time.Sleep(100 * time.Millisecond)
	conn := connectBrowser(t, ts, localKey())
	request := frame(t, conn, nil)
	if request["type"] != "local.request" {
		t.Fatal("重连后应继续派发等待中的读取", request)
	}
	payload, _ := base64.RawURLEncoding.DecodeString(request["payload"].(string))
	var signed gateway.Message
	_ = json.Unmarshal(payload, &signed)
	frame(t, conn, gateway.Message{Type: "pull.res", ReqID: signed.ReqID})
	if code := <-done; code != http.StatusOK {
		t.Fatal("重连不应被误报为密钥撤销", code)
	}
}

func TestRetireOnlyWhenIdle(t *testing.T) {
	s, ts := fixture(t)
	client := &Client{http: ts.Client(), id: randomSecret(), key: testKey}
	retire := func(control descriptor) int {
		return client.status(context.Background(), control, "/local/retire", http.MethodPost)
	}
	if code := retire(descriptor{Address: s.control.Address, Token: "wrong"}); code != http.StatusUnauthorized {
		t.Fatal("退出请求必须携带控制凭证", code)
	}
	client.renew(context.Background(), s.control, false)
	if code := retire(s.control); code != http.StatusConflict || s.closing {
		t.Fatal("仍有会话使用时不能退出", code)
	}
	client.renew(context.Background(), s.control, true)
	if code := retire(s.control); code != http.StatusNoContent || !s.closing {
		t.Fatal("空闲中继应同意退出", code)
	}
	if client.renew(context.Background(), s.control, false) {
		t.Fatal("同意退出后不能再接受新会话")
	}
}
