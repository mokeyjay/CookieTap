package gateway

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/mokeyjay/CookieTap/internal/audit"
)

type CookieInput struct {
	URL            string   `json:"url"`
	Name           string   `json:"name"`
	Value          *string  `json:"value"`
	Domain         *string  `json:"domain,omitempty"`
	Path           *string  `json:"path,omitempty"`
	Secure         *bool    `json:"secure,omitempty"`
	HTTPOnly       *bool    `json:"httpOnly,omitempty"`
	SameSite       *string  `json:"sameSite,omitempty"`
	ExpirationDate *float64 `json:"expirationDate,omitempty"`
}
type CookieRecord struct {
	Name   string `json:"name"`
	Value  string `json:"value"`
	Domain string `json:"domain"`
	Path   string `json:"path"`
	CookieAttributes
}
type SetRequest struct {
	PolicyID string       `json:"policyId,omitempty"`
	Policy   string       `json:"policy,omitempty"`
	Cookie   *CookieInput `json:"cookie"`
}
type SetResponse struct {
	Browser Browser       `json:"browser"`
	Cookie  *CookieRecord `json:"cookie"`
}

func (s *Server) setCookie(w http.ResponseWriter, r *http.Request) {
	started := time.Now()
	hash, entry, e := s.identify(r)
	row := audit.Log{KeyHash: hash, Operation: "set", Status: "unauthorized", UserAgent: r.UserAgent()}
	row.CallerIP, _, _ = net.SplitHostPort(r.RemoteAddr)
	if entry != nil {
		row.BrowserID, row.KeyName = entry.BrowserID, entry.Key.Name
		s.mu.RLock()
		row.BrowserAlias = s.browsers[entry.BrowserID].Alias
		s.mu.RUnlock()
	}
	var input SetRequest
	var selected Policy
	if e == nil {
		media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if err != nil || media != "application/json" || len(r.URL.Query()) > 0 {
			e = problem(400, "INVALID_PARAM", "请使用 application/json，请求参数放在 JSON 中")
		} else {
			decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10))
			decoder.DisallowUnknownFields()
			if decoder.Decode(&input) != nil || decoder.Decode(new(any)) != io.EOF || !validCookieInput(input) {
				e = problem(400, "INVALID_COOKIE", "Cookie 参数无效或请求超过限制")
			}
		}
	}
	if e == nil {
		selector := input.PolicyID
		if selector == "" {
			selector = input.Policy
		}
		for _, policy := range entry.Key.Policies {
			if policy.ID == selector {
				selected = policy
				break
			}
		}
		if selected.ID == "" && input.PolicyID == "" {
			for _, policy := range entry.Key.Policies {
				if policy.Name == selector {
					if selected.ID != "" {
						e = problem(400, "INVALID_PARAM", "策略名称不唯一，请使用策略 ID")
						break
					}
					selected = policy
				}
			}
		}
		if e == nil && (selected.ID == "" || !selected.AllowWrite) {
			e = problem(403, "POLICY_DENIED", "策略不属于此密钥，或尚未允许写入 Cookie")
		}
	}
	var response SetResponse
	if e == nil {
		response, e = s.exchangeSet(r.Context(), hash, entry, selected, input.Cookie)
	}
	row.LatencyMS = time.Since(started).Milliseconds()
	if e == nil {
		row.Status = "ok"
		row.MatchedPolicies = []string{selected.Name}
		row.ReturnedCookies = []string{response.Cookie.Name}
	} else if e.HTTP == 400 || e.HTTP == 401 || e.HTTP == 403 {
		row.Status = "unauthorized"
	} else if e.HTTP == 504 {
		row.Status = "timeout"
	} else if e.Code == "BROWSER_PAUSED" || e.Code == "BROWSER_OFFLINE" {
		row.Status = "offline"
	} else {
		row.Status = "error"
	}
	if s.cfg.Audit.Add(row) != nil {
		writeError(w, problem(500, "AUDIT_ERROR", "审计保存失败，写入状态可能已改变，请先读取确认"))
		return
	}
	if e != nil {
		writeError(w, e)
		return
	}
	writeJSON(w, 200, response)
}

func validCookieInput(input SetRequest) bool {
	c := input.Cookie
	if (input.PolicyID == "" && input.Policy == "") || (input.PolicyID != "" && input.Policy != "") || len(input.PolicyID) > 128 || utf8.RuneCountInString(input.Policy) > 128 || c == nil || c.Value == nil || c.Name == "" || len(c.Name) > 256 || len(c.Name)+len(*c.Value) > 4096 || len(c.URL) > 4096 {
		return false
	}
	u, err := url.Parse(c.URL)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Hostname() != "" && u.User == nil && u.RawQuery == "" && u.Fragment == "" && (c.Path == nil || len(*c.Path) <= 4096) && (c.Domain == nil || len(*c.Domain) <= 256)
}

func (s *Server) exchangeSet(ctx context.Context, hash string, entry *route, policy Policy, input *CookieInput) (SetResponse, *APIError) {
	var response SetResponse
	if ctx.Err() != nil {
		return response, problem(408, "REQUEST_CANCELLED", "请求已取消，未执行写入")
	}
	c, info, e := s.ready(ctx, hash, entry)
	if e != nil {
		return response, e
	}
	epoch := c.stateEpoch.Load()
	id := fmt.Sprintf("set-%d", s.serial.Add(1))
	reply := make(chan Message, 1)
	c.mu.Lock()
	if len(c.pending) >= 64 {
		c.mu.Unlock()
		return response, problem(429, "BUSY", "浏览器在途请求过多")
	}
	c.pending[id] = reply
	c.mu.Unlock()
	defer func() { c.mu.Lock(); delete(c.pending, id); c.mu.Unlock() }()
	s.mu.RLock()
	e = s.currentLocked(hash, entry, c, epoch)
	s.mu.RUnlock()
	if e != nil {
		return response, e
	}
	if ctx.Err() != nil {
		return response, problem(408, "REQUEST_CANCELLED", "请求已取消，未执行写入")
	}
	unknown := func(status int) *APIError {
		return problem(status, "SET_STATUS_UNKNOWN", "写入结果尚未确认，请先读取 Cookie 确认，勿直接重试")
	}
	// 写入请求不合并、不重发；分发后超时或断线无法承诺未发生写入。
	if s.sendRequest(c, hash, map[string]any{"type": "set.req", "reqId": id, "keyId": entry.Key.ID, "policyId": policy.ID, "input": input}) != nil {
		return response, unknown(502)
	}
	timer := time.NewTimer(s.cfg.PullTimeout)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return response, unknown(504)
	case <-c.ctx.Done():
		return response, unknown(502)
	case <-timer.C:
		return response, unknown(504)
	case message := <-reply:
		if message.Error != nil {
			switch message.Error.Code {
			case "INVALID_KEY":
				return response, problem(401, "INVALID_KEY", "密钥已被撤销或已过期")
			case "BROWSER_PAUSED":
				return response, problem(503, "BROWSER_PAUSED", "浏览器已暂停")
			case "POLICY_DENIED":
				return response, problem(403, "POLICY_DENIED", "Cookie 不满足策略或未允许写入")
			case "HOST_PERMISSION_REQUIRED":
				return response, problem(403, "HOST_PERMISSION_REQUIRED", "浏览器尚未授予目标网站权限")
			case "INVALID_COOKIE":
				return response, problem(400, "INVALID_COOKIE", "Cookie 属性或值无效")
			case "BROWSER_CHANGED":
				return response, problem(409, "BROWSER_CHANGED", "浏览器状态已改变，写入已取消")
			default:
				return response, problem(502, "SET_FAILED", "浏览器未能设置 Cookie")
			}
		}
		s.mu.RLock()
		e = s.currentLocked(hash, entry, c, epoch)
		s.mu.RUnlock()
		if e != nil {
			return response, unknown(409)
		}
		cookie := message.Cookie
		if message.Type != "set.res" || cookie == nil || cookie.Name != input.Name || cookie.Value != *input.Value || len(cookie.Domain) > 256 || !strings.HasPrefix(cookie.Path, "/") {
			return response, unknown(502)
		}
		return SetResponse{Browser: info, Cookie: cookie}, nil
	}
}
