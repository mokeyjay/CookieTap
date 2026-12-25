package gateway

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
)

type Browser struct {
	ID    string `json:"id"`
	Alias string `json:"alias"`
}

type Policy struct {
	UpdatedAt     int64  `json:"updatedAt"`
	ID            string `json:"id"`
	Name          string `json:"name"`
	IsJSONExtract bool   `json:"isJsonExtract"`
	AllowWrite    bool   `json:"allowWrite"`
	// 用反向字段：旧版扩展不上报时默认视为启用。
	Disabled bool `json:"disabled,omitempty"`
}

// PolicyInfo 是状态接口公开的策略摘要，不含匹配条件。
type PolicyInfo struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Type       string `json:"type"`
	Enabled    bool   `json:"enabled"`
	AllowWrite bool   `json:"allowWrite"`
}

// PolicyStatus 说明单条策略的读取结果，用于区分“没有 Cookie”与“配置有问题”。
type PolicyStatus struct {
	PolicyID   string `json:"policyId"`
	PolicyName string `json:"policyName"`
	Status     string `json:"status"`
}

type Key struct {
	LocalProof string   `json:"localProof,omitempty"`
	ID         string   `json:"keyId"`
	Hash       string   `json:"keyHash"`
	Name       string   `json:"name"`
	ExpiresAt  int64    `json:"expiresAt,omitempty"`
	Policies   []Policy `json:"policySummary"`
}

// Value 保留原 JSON 类型；数组节点绝不展开为多个协议结果。
type Result struct {
	PolicyID   string          `json:"policyId"`
	PolicyName string          `json:"policyName"`
	Type       string          `json:"type"`
	Name       string          `json:"name"`
	Domain     string          `json:"domain"`
	Path       string          `json:"path"`
	Value      json.RawMessage `json:"value"`
	CookieAttributes
}

type CookieAttributes struct {
	ExpirationDate *float64 `json:"expirationDate"`
	Size           int      `json:"size"`
	HTTPOnly       bool     `json:"httpOnly"`
	Secure         bool     `json:"secure"`
	Session        bool     `json:"session"`
	HostOnly       bool     `json:"hostOnly"`
	SameSite       string   `json:"sameSite"`
	StoreID        string   `json:"storeId,omitempty"`
	PartitionKey   string   `json:"partitionKey,omitempty"`
}

type PullResponse struct {
	Browser Browser  `json:"browser"`
	Results []Result `json:"results"`
	// 旧版扩展不返回策略状态，此时省略。
	Policies []PolicyStatus `json:"policies,omitempty"`
}

type Message struct {
	LocalNonce   string         `json:"-"`
	Type         string         `json:"type"`
	ReqID        string         `json:"reqId,omitempty"`
	Token        string         `json:"token,omitempty"`
	BrowserID    string         `json:"browserId,omitempty"`
	BrowserAlias string         `json:"browserAlias,omitempty"`
	Paused       bool           `json:"paused"`
	Keys         []Key          `json:"keys,omitempty"`
	KeyID        string         `json:"keyId,omitempty"`
	PolicyIDs    []string       `json:"policyIds,omitempty"`
	Results      []Result       `json:"results"`
	Policies     []PolicyStatus `json:"policies,omitempty"`
	Input        *CookieInput   `json:"input,omitempty"`
	Cookie       *CookieRecord  `json:"cookie,omitempty"`
	Error        *APIError      `json:"error,omitempty"`
	KeyHashes    []string       `json:"keyHashes,omitempty"`
}

type APIError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	HTTP    int    `json:"-"`
}

func (e *APIError) Error() string { return e.Code }
func problem(status int, code, message string) *APIError {
	return &APIError{Code: code, Message: message, HTTP: status}
}
func Hash(secret string) string {
	sum := sha256.Sum256([]byte(secret))
	return hex.EncodeToString(sum[:])
}
