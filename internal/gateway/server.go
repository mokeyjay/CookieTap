package gateway

import (
	"context"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"reflect"
	"regexp"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode/utf8"

	"github.com/coder/websocket"
	"golang.org/x/sync/singleflight"
)

type Config struct {
	Token              string
	Grace, PullTimeout time.Duration
	// Logger 非空时把每条调用记录输出为运维日志。
	Logger *slog.Logger
	// 本地 MCP 复用网关调度，由钩子补充连接认证、逐请求签名和每密钥注册证明。
	AuthenticateLocal func(context.Context, *websocket.Conn, *Message) error
	WrapLocalRequest  func(string, string, map[string]any) (any, error)
	VerifyLocalKey    func(string, string, string, Key) bool
	// LocalKeyDeadline 返回等待某个密钥首次注册的截止时间：中继刚启动时扩展尚未重连，不能立即判为无效。
	LocalKeyDeadline func(hash string) time.Time
}
type route struct {
	Key        Key
	BrowserID  string
	Revision   uint64
	LocalNonce string
}
type browserState struct {
	Browser
	Client        *client
	Paused, Ready bool
	Disconnected  time.Time
}
type client struct {
	stateEpoch atomic.Uint64
	conn       *websocket.Conn
	ctx        context.Context
	cancel     context.CancelFunc
	serial     uint64
	localNonce string
	sendMu, mu sync.Mutex
	pending    map[string]chan Message
}

func (c *client) send(v any) error {
	c.sendMu.Lock()
	defer c.sendMu.Unlock()
	ctx, cancel := context.WithTimeout(c.ctx, 3*time.Second)
	defer cancel()
	data, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return c.conn.Write(ctx, websocket.MessageText, data)
}

type Server struct {
	cfg      Config
	ctx      context.Context
	cancel   context.CancelFunc
	mu       sync.RWMutex
	browsers map[string]*browserState
	keys     map[string]*route
	revoked  map[string]bool // 曾注册、后被扩展撤销的密钥，无需再等待注册
	changed  chan struct{}
	serial   atomic.Uint64
	flights  singleflight.Group
}

func New(cfg Config) (*Server, error) {
	if cfg.Token == "" && cfg.AuthenticateLocal == nil {
		return nil, fmt.Errorf("TAP_TOKEN 必填")
	}
	if cfg.PullTimeout <= 0 {
		cfg.PullTimeout = 5 * time.Second
	}
	if cfg.Grace < 0 {
		return nil, fmt.Errorf("闪断窗口不能为负数")
	}
	ctx, cancel := context.WithCancel(context.Background())
	return &Server{cfg: cfg, ctx: ctx, cancel: cancel, browsers: map[string]*browserState{}, keys: map[string]*route{}, revoked: map[string]bool{}, changed: make(chan struct{})}, nil
}
func (s *Server) notify() { close(s.changed); s.changed = make(chan struct{}) }
func (s *Server) Close() {
	s.cancel()
	s.mu.Lock()
	clients := []*client{}
	for _, b := range s.browsers {
		if b.Client != nil {
			clients = append(clients, b.Client)
			b.Client = nil
			b.Ready = false
		}
	}
	s.keys = map[string]*route{}
	s.notify()
	s.mu.Unlock()
	for _, c := range clients {
		c.cancel()
		c.conn.CloseNow()
	}
}
func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	w.Header().Set("Pragma", "no-cache")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if r.URL.Path == "/ws/client" {
		s.handleWS(w, r)
		return
	}
	if r.URL.Path == "/healthz" && r.Method == "GET" {
		if origin := r.Header.Get("Origin"); origin != "" {
			if !ExtensionOrigin(origin) {
				writeError(w, problem(403, "ORIGIN_DENIED", "不允许网页探测服务"))
				return
			}
			// 仅无凭证的就绪检查允许扩展跨域，Cookie 接口仍拒绝所有 Origin。
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
		}
		writeJSON(w, 200, map[string]any{"ok": true, "service": "CookieTap", "protocol": 1})
		return
	}
	if r.Header.Get("Origin") != "" {
		writeError(w, problem(403, "ORIGIN_DENIED", "不允许浏览器网页访问此接口"))
		return
	}
	if r.URL.Path == "/api/v1/set" {
		if r.Method != "POST" {
			w.Header().Set("Allow", "POST")
			writeError(w, problem(405, "METHOD_NOT_ALLOWED", "此接口仅支持 POST"))
			return
		}
		s.setCookie(w, r)
		return
	}
	if r.Method != "GET" {
		w.Header().Set("Allow", "GET")
		writeError(w, problem(405, "METHOD_NOT_ALLOWED", "仅支持 GET"))
		return
	}
	switch r.URL.Path {
	case "/healthz":
		writeJSON(w, 200, map[string]bool{"ok": true})
	case "/api/v1/status":
		s.status(w, r)
	case "/api/v1/pull":
		s.pull(w, r)
	default:
		writeError(w, problem(404, "NOT_FOUND", "接口不存在"))
	}
}

var extensionOriginPattern = regexp.MustCompile(`^chrome-extension://[a-p]{32}$`)

// ExtensionOrigin 判断 Origin 是否为 Chrome / Edge 扩展：扩展 ID 固定为 32 位 a-p，
// 不允许路径、端口、用户信息或查询串。网关与本机中继共用此规则。
func ExtensionOrigin(origin string) bool { return extensionOriginPattern.MatchString(origin) }

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	encoder := json.NewEncoder(w)
	// 响应不是 HTML；保留 & < > 原样，避免模型照抄转义后的 Cookie 值。
	encoder.SetEscapeHTML(false)
	_ = encoder.Encode(v)
}
func writeError(w http.ResponseWriter, e *APIError) { writeJSON(w, e.HTTP, map[string]any{"error": e}) }
func validHash(v string) bool {
	data, err := hex.DecodeString(v)
	return err == nil && len(data) == 32 && v == strings.ToLower(v)
}
func (s *Server) handleWS(w http.ResponseWriter, r *http.Request) {
	if o := r.Header.Get("Origin"); o != "" {
		if !ExtensionOrigin(o) {
			writeError(w, problem(403, "ORIGIN_DENIED", "只接受浏览器扩展连接"))
			return
		}
	}
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{InsecureSkipVerify: true})
	if err != nil {
		return
	}
	defer conn.CloseNow()
	conn.SetReadLimit(8192)
	if s.cfg.AuthenticateLocal != nil {
		conn.SetReadLimit(32 << 10)
	}
	ctx, cancel := context.WithTimeout(s.ctx, 5*time.Second)
	defer cancel()
	_, data, err := conn.Read(ctx)
	if err != nil {
		return
	}
	var auth Message
	if json.Unmarshal(data, &auth) != nil || auth.BrowserID == "" || len(auth.BrowserID) > 128 || utf8.RuneCountInString(auth.BrowserAlias) > 128 {
		return
	}
	provided, expected := Hash(auth.Token), Hash(s.cfg.Token)
	authorized := auth.Type == "auth" && s.cfg.Token != "" && subtle.ConstantTimeCompare([]byte(provided), []byte(expected)) == 1
	code := "INVALID_TAP_TOKEN"
	if auth.Type == "auth.local" && s.cfg.AuthenticateLocal != nil {
		code = "LOCAL_KEY_REQUIRED"
		authorized = s.cfg.AuthenticateLocal(ctx, conn, &auth) == nil
	}
	if !authorized {
		ctx, cancel = context.WithTimeout(s.ctx, time.Second)
		_ = writeSocket(ctx, conn, map[string]any{"type": "auth.err", "error": map[string]string{"code": code, "message": "浏览器接入凭证无效"}})
		cancel()
		_ = conn.Close(websocket.StatusPolicyViolation, code)
		return
	}
	ctx, cancel = context.WithCancel(s.ctx)
	c := &client{conn: conn, ctx: ctx, cancel: cancel, serial: s.serial.Add(1), localNonce: auth.LocalNonce, pending: map[string]chan Message{}}
	defer cancel()
	conn.SetReadLimit(2 << 20)
	s.mu.Lock()
	b := s.browsers[auth.BrowserID]
	if b == nil {
		if len(s.browsers) >= 128 {
			s.mu.Unlock()
			return
		}
		b = &browserState{Browser: Browser{ID: auth.BrowserID}, Disconnected: time.Now()}
		s.browsers[b.ID] = b
	}
	old := b.Client
	b.Alias = auth.BrowserAlias
	b.Paused = auth.Paused
	b.Client = c
	b.Ready = false
	s.notify()
	s.mu.Unlock()
	if old != nil {
		old.cancel()
		old.conn.CloseNow()
	}
	defer func() {
		s.mu.Lock()
		if b.Client == c {
			b.Client = nil
			b.Ready = false
			b.Disconnected = time.Now()
			s.notify()
		}
		s.mu.Unlock()
	}()
	if c.send(map[string]any{"type": "auth.ok"}) != nil {
		return
	}
	for {
		readCtx, readCancel := context.WithTimeout(c.ctx, 65*time.Second)
		_, data, err = conn.Read(readCtx)
		readCancel()
		if err != nil {
			return
		}
		var m Message
		if json.Unmarshal(data, &m) != nil {
			return
		}
		switch m.Type {
		case "ping":
			if c.send(map[string]string{"type": "pong"}) != nil {
				return
			}
		case "keys.register":
			if err = s.register(b, c, m); err != nil {
				if c.send(map[string]any{"type": "keys.registered", "reqId": m.ReqID, "acceptedKeyHashes": []string{}, "errors": []string{err.Error()}}) != nil {
					return
				}
			} else {
				hashes := []string{}
				for _, k := range m.Keys {
					hashes = append(hashes, k.Hash)
				}
				if c.send(map[string]any{"type": "keys.registered", "reqId": m.ReqID, "acceptedKeyHashes": hashes, "errors": []string{}}) != nil {
					return
				}
			}
		case "browser.state":
			s.mu.Lock()
			if b.Client == c {
				if b.Paused != m.Paused {
					c.stateEpoch.Add(1)
				}
				b.Paused = m.Paused
				s.notify()
			}
			s.mu.Unlock()
			if c.send(map[string]any{"type": "browser.state.ok", "reqId": m.ReqID}) != nil {
				return
			}
		case "pull.res", "set.res":
			c.mu.Lock()
			ch := c.pending[m.ReqID]
			c.mu.Unlock()
			if ch != nil {
				select {
				case ch <- m:
				default:
				}
			}
		case "audit.query":
			// 日志已改由扩展本地保存；旧版扩展仍可能查询，返回空结果避免断开连接。
			if c.send(map[string]any{"type": "audit.res", "reqId": m.ReqID, "total": 0, "logs": []any{}}) != nil {
				return
			}
		default:
			return
		}
	}
}

func writeSocket(ctx context.Context, conn *websocket.Conn, value any) error {
	data, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return conn.Write(ctx, websocket.MessageText, data)
}
func (s *Server) register(b *browserState, c *client, m Message) error {
	if len(m.Keys) > 256 {
		return fmt.Errorf("每个浏览器最多 256 个密钥")
	}
	seen := map[string]bool{}
	ids := map[string]bool{}
	for _, k := range m.Keys {
		if k.ID == "" || len(k.ID) > 128 || utf8.RuneCountInString(k.Name) > 128 || !validHash(k.Hash) || seen[k.Hash] || ids[k.ID] || len(k.Policies) == 0 || len(k.Policies) > 64 {
			return fmt.Errorf("密钥或策略元数据无效")
		}
		seen[k.Hash] = true
		ids[k.ID] = true
		pids := map[string]bool{}
		for _, p := range k.Policies {
			if p.ID == "" || len(p.ID) > 128 || utf8.RuneCountInString(p.Name) > 128 || pids[p.ID] {
				return fmt.Errorf("策略元数据无效")
			}
			pids[p.ID] = true
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if b.Client != c {
		return fmt.Errorf("连接已被替换")
	}
	for _, k := range m.Keys {
		if previous := s.keys[k.Hash]; previous != nil && previous.BrowserID != b.ID {
			return fmt.Errorf("密钥已关联其他浏览器")
		}
	}
	count := len(s.keys)
	for _, r := range s.keys {
		if r.BrowserID == b.ID {
			count--
		}
	}
	if count+len(m.Keys) > 4096 {
		return fmt.Errorf("服务端密钥数量超过上限")
	}
	for hash, registered := range s.keys {
		if registered.BrowserID == b.ID && !seen[hash] {
			delete(s.keys, hash)
			if s.cfg.LocalKeyDeadline != nil && len(s.revoked) < 4096 {
				s.revoked[hash] = true
			}
		}
	}
	for _, k := range m.Keys {
		delete(s.revoked, k.Hash)
		if previous := s.keys[k.Hash]; previous != nil && reflect.DeepEqual(previous.Key, k) {
			continue
		}
		s.keys[k.Hash] = &route{Key: k, BrowserID: b.ID, Revision: s.serial.Add(1), LocalNonce: c.localNonce}
	}
	b.Ready = true
	s.notify()
	return nil
}
func (s *Server) identify(r *http.Request) (string, *route, *APIError) {
	header := r.Header.Get("Authorization")
	parts := strings.Fields(header)
	if len(parts) != 2 || parts[0] != "Bearer" || len(parts[1]) != 46 || !strings.HasPrefix(parts[1], "ct_") {
		return "", nil, problem(401, "INVALID_KEY", "密钥无效或尚未注册")
	}
	s.awaitRegistration(r.Context(), Hash(parts[1]))
	return s.lookup(parts[1])
}

// awaitRegistration 等待本地密钥首次注册；已注册、已撤销或超过截止时间时立即返回。
func (s *Server) awaitRegistration(ctx context.Context, hash string) {
	if s.cfg.LocalKeyDeadline == nil {
		return
	}
	timer := time.NewTimer(time.Until(s.cfg.LocalKeyDeadline(hash)))
	defer timer.Stop()
	for {
		s.mu.RLock()
		done := s.keys[hash] != nil || s.revoked[hash]
		changed := s.changed
		s.mu.RUnlock()
		if done {
			return
		}
		select {
		case <-changed:
		case <-timer.C:
			return
		case <-ctx.Done():
			return
		case <-s.ctx.Done():
			return
		}
	}
}

func (s *Server) lookup(secret string) (string, *route, *APIError) {
	hash := Hash(secret)
	s.mu.RLock()
	entry := s.keys[hash]
	s.mu.RUnlock()
	if entry == nil || entry.Key.ExpiresAt > 0 && entry.Key.ExpiresAt <= time.Now().UnixMilli() {
		return hash, nil, problem(401, "INVALID_KEY", "密钥无效或已过期")
	}
	if s.cfg.VerifyLocalKey != nil && !s.cfg.VerifyLocalKey(secret, entry.LocalNonce, entry.BrowserID, entry.Key) {
		return hash, nil, problem(401, "INVALID_KEY", "密钥注册证明无效")
	}
	return hash, entry, nil
}
func (s *Server) status(w http.ResponseWriter, r *http.Request) {
	_, entry, e := s.identify(r)
	if e != nil {
		writeError(w, e)
		return
	}
	s.mu.RLock()
	b := s.browsers[entry.BrowserID]
	online := b.Client != nil && b.Ready
	state := "offline"
	if online {
		state = "online"
	} else if time.Since(b.Disconnected) < s.cfg.Grace {
		state = "reconnecting"
	}
	if b.Paused {
		state = "paused"
	}
	policies := make([]PolicyInfo, 0, len(entry.Key.Policies))
	for _, p := range entry.Key.Policies {
		kind := "cookie"
		if p.IsJSONExtract {
			kind = "json_extract"
		}
		policies = append(policies, PolicyInfo{ID: p.ID, Name: p.Name, Type: kind, Enabled: !p.Disabled, AllowWrite: p.AllowWrite})
	}
	response := map[string]any{"online": online, "paused": b.Paused, "browser": map[string]string{"id": b.ID, "alias": b.Alias, "state": state}, "policies": policies}
	s.mu.RUnlock()
	writeJSON(w, 200, response)
}

// acquire 等待浏览器就绪。本地模式每次重连都会更换注册证明，路由随之替换；
// 授权内容未变时改用新路由继续，避免把重连误报为密钥撤销。
func (s *Server) acquire(r *http.Request, hash string, entry *route) (*route, *client, Browser, *APIError) {
	for {
		c, info, e := s.ready(r.Context(), hash, entry)
		if e == nil || e.Code != "BROWSER_CHANGED" || s.cfg.VerifyLocalKey == nil {
			return entry, c, info, e
		}
		_, next, err := s.lookup(strings.TrimPrefix(strings.Join(strings.Fields(r.Header.Get("Authorization")), " "), "Bearer "))
		if err != nil {
			return entry, c, info, err
		}
		if next.BrowserID != entry.BrowserID {
			return entry, c, info, e
		}
		before, after := entry.Key, next.Key
		before.LocalProof, after.LocalProof = "", ""
		if !reflect.DeepEqual(before, after) {
			return entry, c, info, e
		}
		entry = next
	}
}
func (s *Server) ready(ctx context.Context, hash string, entry *route) (*client, Browser, *APIError) {
	for {
		s.mu.RLock()
		b := s.browsers[entry.BrowserID]
		changed := s.changed
		current := s.keys[hash]
		var c *client
		var info Browser
		var remaining time.Duration
		var paused bool
		if b != nil {
			info = b.Browser
			paused = b.Paused
			if b.Ready {
				c = b.Client
			}
			remaining = time.Until(b.Disconnected.Add(s.cfg.Grace))
		}
		s.mu.RUnlock()
		if e := routeProblem(current, entry); e != nil {
			return nil, info, e
		}
		if paused {
			return nil, info, problem(503, "BROWSER_PAUSED", "浏览器已暂停")
		}
		if c != nil {
			return c, info, nil
		}
		if remaining <= 0 {
			return nil, info, problem(503, "BROWSER_OFFLINE", "浏览器离线")
		}
		timer := time.NewTimer(remaining)
		select {
		case <-ctx.Done():
			timer.Stop()
			return nil, info, problem(503, "BROWSER_OFFLINE", "请求已取消")
		case <-s.ctx.Done():
			timer.Stop()
			return nil, info, problem(503, "BROWSER_OFFLINE", "服务端已关闭")
		case <-changed:
			timer.Stop()
		case <-timer.C:
			return nil, info, problem(503, "BROWSER_OFFLINE", "浏览器离线")
		}
	}
}
func (s *Server) pull(w http.ResponseWriter, r *http.Request) {
	started := time.Now()
	hash, entry, e := s.identify(r)
	row := AuditLog{KeyHash: hash, Operation: "pull", Status: "unauthorized", UserAgent: r.UserAgent()}
	row.CallerIP, _, _ = net.SplitHostPort(r.RemoteAddr)
	if entry != nil {
		row.BrowserID = entry.BrowserID
		// 名称随调用留快照，密钥删除或改名后仍可识别历史记录。
		row.KeyName = entry.Key.Name
		s.mu.RLock()
		row.BrowserAlias = s.browsers[entry.BrowserID].Alias
		s.mu.RUnlock()
	}
	var response PullResponse
	var servingClient *client
	var servingEpoch uint64
	if e == nil {
		for name, values := range r.URL.Query() {
			if name != "policy" || len(values) != 1 || utf8.RuneCountInString(values[0]) > 128 {
				e = problem(400, "INVALID_PARAM", "只支持单个 policy 筛选参数")
				break
			}
		}
	}
	policies := []string{}
	if e == nil {
		filter := r.URL.Query().Get("policy")
		for _, p := range entry.Key.Policies {
			if filter == "" || filter == p.ID || filter == p.Name {
				policies = append(policies, p.ID)
			}
		}
		if len(policies) == 0 {
			e = problem(403, "POLICY_DENIED", "策略不在密钥授权范围内")
		}
		sort.Strings(policies)
	}
	if e == nil {
		var c *client
		var info Browser
		entry, c, info, e = s.acquire(r, hash, entry)
		if e == nil {
			servingClient = c
			servingEpoch = c.stateEpoch.Load()
			policyToken, _ := json.Marshal(policies)
			flightKey := fmt.Sprintf("%s:%d:%d:%d:%s", hash, entry.Revision, c.serial, servingEpoch, policyToken)
			ch := s.flights.DoChan(flightKey, func() (any, error) { return s.exchange(hash, entry, c, info, policies, servingEpoch) })
			select {
			case <-r.Context().Done():
				return
			case result := <-ch:
				if result.Err != nil {
					e = result.Err.(*APIError)
				} else {
					response = result.Val.(PullResponse)
					s.mu.RLock()
					e = s.currentLocked(hash, entry, c, servingEpoch)
					s.mu.RUnlock()
				}
			}
		}
	}
	if e != nil {
		switch e.Code {
		case "INVALID_KEY", "POLICY_DENIED", "INVALID_PARAM":
			row.Status = "unauthorized"
		case "BROWSER_OFFLINE", "BROWSER_PAUSED", "BROWSER_CHANGED":
			row.Status = "offline"
		case "PULL_TIMEOUT":
			row.Status = "timeout"
		default:
			row.Status = "error"
		}
	} else {
		row.Status = "ok"
		if len(response.Results) == 0 {
			row.Status = "empty"
		}
		policySeen, nameSeen := map[string]bool{}, map[string]bool{}
		for _, item := range response.Results {
			if !policySeen[item.PolicyName] {
				row.MatchedPolicies = append(row.MatchedPolicies, item.PolicyName)
				policySeen[item.PolicyName] = true
			}
			if !nameSeen[item.Name] {
				row.ReturnedCookies = append(row.ReturnedCookies, item.Name)
				nameSeen[item.Name] = true
			}
		}
	}
	row.LatencyMS = time.Since(started).Milliseconds()
	s.record(row)
	if e == nil {
		s.mu.RLock()
		e = s.currentLocked(hash, entry, servingClient, servingEpoch)
		s.mu.RUnlock()
	}
	if e != nil {
		writeError(w, e)
	} else {
		writeJSON(w, 200, response)
	}
}

// routeProblem 区分密钥失效与授权内容变化：后者只需重新请求，不能让调用方误以为密钥已失效。
func routeProblem(current, entry *route) *APIError {
	if current == nil || entry.Key.ExpiresAt > 0 && entry.Key.ExpiresAt <= time.Now().UnixMilli() {
		return problem(401, "INVALID_KEY", "密钥已被撤销或已过期")
	}
	if current != entry {
		return problem(503, "BROWSER_CHANGED", "密钥或策略刚刚修改，请重新请求")
	}
	return nil
}
func (s *Server) currentLocked(hash string, entry *route, c *client, epoch uint64) *APIError {
	if e := routeProblem(s.keys[hash], entry); e != nil {
		return e
	}
	b := s.browsers[entry.BrowserID]
	if b.Paused {
		return problem(503, "BROWSER_PAUSED", "浏览器已暂停")
	}
	if c.stateEpoch.Load() != epoch {
		return problem(503, "BROWSER_CHANGED", "浏览器读取状态已改变，请重新请求")
	}
	if b.Client != c || !b.Ready {
		return problem(503, "BROWSER_OFFLINE", "浏览器连接已改变")
	}
	return nil
}

var policyOutcomes = map[string]bool{"ok": true, "no_match": true, "extract_failed": true, "not_authorized": true, "disabled": true}

func (s *Server) exchange(hash string, entry *route, c *client, info Browser, policies []string, epoch uint64) (any, error) {
	ctx, cancel := context.WithTimeout(s.ctx, s.cfg.PullTimeout)
	defer cancel()
	id := fmt.Sprintf("pull-%d", s.serial.Add(1))
	reply := make(chan Message, 1)
	c.mu.Lock()
	if len(c.pending) >= 64 {
		c.mu.Unlock()
		return nil, problem(429, "BUSY", "浏览器在途请求过多")
	}
	c.pending[id] = reply
	c.mu.Unlock()
	defer func() { c.mu.Lock(); delete(c.pending, id); c.mu.Unlock() }()
	if s.sendRequest(c, hash, map[string]any{"type": "pull.req", "reqId": id, "keyId": entry.Key.ID, "policyIds": policies}) != nil {
		return nil, problem(503, "BROWSER_OFFLINE", "浏览器连接中断")
	}
	for {
		s.mu.RLock()
		e := s.currentLocked(hash, entry, c, epoch)
		changed := s.changed
		s.mu.RUnlock()
		if e != nil {
			return nil, e
		}
		select {
		case <-changed:
			continue
		case <-ctx.Done():
			return nil, problem(504, "PULL_TIMEOUT", "浏览器响应超时")
		case <-c.ctx.Done():
			return nil, problem(503, "BROWSER_OFFLINE", "浏览器连接中断")
		case m := <-reply:
			if m.Error != nil {
				switch m.Error.Code {
				case "INVALID_KEY":
					return nil, problem(401, "INVALID_KEY", "扩展已撤销该密钥")
				case "BROWSER_PAUSED":
					return nil, problem(503, "BROWSER_PAUSED", "浏览器已暂停")
				case "BROWSER_CHANGED":
					return nil, problem(503, "BROWSER_CHANGED", "浏览器读取状态已改变，请重新请求")
				case "RESULT_LIMIT":
					return nil, problem(502, "RESULT_LIMIT", "结果超过 1000 条或 1 MB 上限，请用 policy 参数只读取一条策略，或缩小策略范围")
				default:
					return nil, problem(502, "EXTENSION_ERROR", "扩展读取失败")
				}
			}
			if len(m.Results) > 1000 {
				return nil, problem(502, "RESULT_LIMIT", "结果超过 1000 条上限，请缩小策略范围")
			}
			allowed := map[string]Policy{}
			for _, p := range entry.Key.Policies {
				for _, id := range policies {
					if p.ID == id {
						allowed[p.ID] = p
					}
				}
			}
			for i := range m.Results {
				item := &m.Results[i]
				p, ok := allowed[item.PolicyID]
				expected := "cookie"
				if p.IsJSONExtract {
					expected = "json_extract"
				}
				if !ok || item.Type != expected || len(item.Value) == 0 || !json.Valid(item.Value) || len(item.Name) > 256 || len(item.Domain) > 256 || len(item.Path) > 4096 {
					return nil, problem(502, "INVALID_RESPONSE", "扩展响应格式不符合契约")
				}
				if expected == "cookie" {
					var value string
					if json.Unmarshal(item.Value, &value) != nil {
						return nil, problem(502, "INVALID_RESPONSE", "原始 Cookie 值必须为字符串")
					}
				}
				item.PolicyName = p.Name
			}
			if m.Results == nil {
				m.Results = []Result{}
			}
			statuses := make([]PolicyStatus, 0, len(m.Policies))
			for _, item := range m.Policies {
				p, ok := allowed[item.PolicyID]
				if !ok || !policyOutcomes[item.Status] {
					return nil, problem(502, "INVALID_RESPONSE", "扩展响应格式不符合契约")
				}
				delete(allowed, item.PolicyID)
				statuses = append(statuses, PolicyStatus{PolicyID: p.ID, PolicyName: p.Name, Status: item.Status})
			}
			return PullResponse{Browser: info, Results: m.Results, Policies: statuses}, nil
		}
	}
}

func (s *Server) sendRequest(c *client, hash string, request map[string]any) error {
	var value any = request
	if s.cfg.WrapLocalRequest != nil {
		var err error
		value, err = s.cfg.WrapLocalRequest(hash, c.localNonce, request)
		if err != nil {
			return err
		}
	}
	return c.send(value)
}
