package gateway

import "time"

// AuditLog 是一次调用的审计记录，不含 Cookie 值与密钥原文。
// 网关只负责生成记录：能归属到浏览器的记录推送给该浏览器的扩展，由扩展本地保存；
// 网关本身不落盘，可选地输出到运维日志。
type AuditLog struct {
	Timestamp       int64    `json:"timestamp"`
	BrowserID       string   `json:"browserId,omitempty"`
	BrowserAlias    string   `json:"browserAlias,omitempty"`
	KeyHash         string   `json:"keyHash,omitempty"`
	KeyName         string   `json:"keyName,omitempty"`
	MatchedPolicies []string `json:"matchedPolicies"`
	ReturnedCookies []string `json:"returnedCookies"`
	CallerIP        string   `json:"callerIp"`
	UserAgent       string   `json:"userAgent"`
	Status          string   `json:"status"`
	LatencyMS       int64    `json:"latencyMs"`
	Operation       string   `json:"operation,omitempty"`
}

func (s *Server) record(row AuditLog) {
	if row.Timestamp == 0 {
		row.Timestamp = time.Now().UnixMilli()
	}
	if row.MatchedPolicies == nil {
		row.MatchedPolicies = []string{}
	}
	if row.ReturnedCookies == nil {
		row.ReturnedCookies = []string{}
	}
	if s.cfg.Logger != nil {
		s.cfg.Logger.Info("调用记录", "operation", row.Operation, "status", row.Status, "browser", row.BrowserID, "key", row.KeyName, "policies", row.MatchedPolicies, "cookies", row.ReturnedCookies, "ip", row.CallerIP, "latencyMs", row.LatencyMS)
	}
	if row.BrowserID == "" {
		return
	}
	s.mu.RLock()
	var c *client
	if b := s.browsers[row.BrowserID]; b != nil {
		c = b.Client
	}
	s.mu.RUnlock()
	if c == nil {
		return
	}
	// 推送不阻塞调用方响应；连接已断开时直接丢弃。
	go func() { _ = c.send(map[string]any{"type": "audit.append", "log": row}) }()
}
