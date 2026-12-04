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
}

type PullResponse struct {
	Browser Browser  `json:"browser"`
	Results []Result `json:"results"`
}

type Message struct {
	LocalNonce   string        `json:"-"`
	Type         string        `json:"type"`
	ReqID        string        `json:"reqId,omitempty"`
	Token        string        `json:"token,omitempty"`
	BrowserID    string        `json:"browserId,omitempty"`
	BrowserAlias string        `json:"browserAlias,omitempty"`
	Paused       bool          `json:"paused"`
	Keys         []Key         `json:"keys,omitempty"`
	KeyID        string        `json:"keyId,omitempty"`
	PolicyIDs    []string      `json:"policyIds,omitempty"`
	Results      []Result      `json:"results"`
	Input        *CookieInput  `json:"input,omitempty"`
	Cookie       *CookieRecord `json:"cookie,omitempty"`
	Error        *APIError     `json:"error,omitempty"`
	KeyHashes    []string      `json:"keyHashes,omitempty"`
	KeyName      string        `json:"keyName,omitempty"`
	Status       string        `json:"status,omitempty"`
	From         int64         `json:"from,omitempty"`
	To           int64         `json:"to,omitempty"`
	Limit        int           `json:"limit,omitempty"`
	Offset       int           `json:"offset,omitempty"`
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
