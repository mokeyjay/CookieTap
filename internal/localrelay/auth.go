package localrelay

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"time"

	"github.com/coder/websocket"
	"github.com/mokeyjay/CookieTap/internal/gateway"
)

var keyPattern = regexp.MustCompile(`^ct_[A-Za-z0-9_-]{43}$`)
var browserPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,128}$`)

func ValidKey(key string) bool { return keyPattern.MatchString(key) }

func randomSecret() string {
	data := make([]byte, 32)
	if _, err := rand.Read(data); err != nil {
		panic("系统随机数不可用")
	}
	return base64.RawURLEncoding.EncodeToString(data)
}

// Proof 使用角色隔离和一次性随机数，双方均证明持有同一访问密钥，禁止反射与重放。
func Proof(key, role, nonce, hash, browserID string) string {
	mac := hmac.New(sha256.New, []byte(key))
	mac.Write([]byte(strings.Join([]string{"cookietap-local-v1", role, nonce, hash, browserID}, "\n")))
	return hex.EncodeToString(mac.Sum(nil))
}

func (s *Server) authenticate(ctx context.Context, conn *websocket.Conn, auth *gateway.Message) error {
	denied := errors.New("本地密钥校验失败")
	if !browserPattern.MatchString(auth.BrowserID) || len(auth.KeyHashes) == 0 || len(auth.KeyHashes) > 256 {
		return denied
	}
	var key, hash string
	s.mu.Lock()
	for _, candidate := range auth.KeyHashes {
		for _, lease := range s.leases {
			if time.Now().Before(lease.expires) && gateway.Hash(lease.Key) == candidate {
				key, hash = lease.Key, candidate
				break
			}
		}
		if key != "" {
			break
		}
	}
	s.mu.Unlock()
	if key == "" {
		return denied
	}
	nonce := randomSecret()
	challenge, _ := json.Marshal(map[string]string{
		"type": "auth.challenge", "nonce": nonce, "keyHash": hash,
		"proof": Proof(key, "server", nonce, hash, auth.BrowserID),
	})
	if err := conn.Write(ctx, websocket.MessageText, challenge); err != nil {
		return denied
	}
	_, data, err := conn.Read(ctx)
	var response struct {
		Type  string `json:"type"`
		Proof string `json:"proof"`
	}
	if err != nil || json.Unmarshal(data, &response) != nil || response.Type != "auth.proof" ||
		!hmac.Equal([]byte(response.Proof), []byte(Proof(key, "browser", nonce, hash, auth.BrowserID))) {
		return denied
	}
	auth.LocalNonce = nonce
	return nil
}

func RequestProof(key, nonce, payload string) string {
	mac := hmac.New(sha256.New, []byte(key))
	mac.Write([]byte(strings.Join([]string{"cookietap-local-request-v1", nonce, payload}, "\n")))
	return hex.EncodeToString(mac.Sum(nil))
}

func verifyKey(secret, nonce, browserID string, key gateway.Key) bool {
	return nonce != "" && hmac.Equal([]byte(key.LocalProof), []byte(Proof(secret, "registration", nonce, key.Hash+":"+key.ID, browserID)))
}

func (s *Server) wrapRequest(hash, nonce string, request map[string]any) (any, error) {
	var key string
	s.mu.Lock()
	for _, value := range s.leases {
		if time.Now().Before(value.expires) && gateway.Hash(value.Key) == hash {
			key = value.Key
			break
		}
	}
	s.mu.Unlock()
	if key == "" || nonce == "" {
		return nil, errors.New("此访问密钥没有有效的 MCP 租约")
	}
	// 使用签名的原始 JSON 作为唯一请求体，避免跨语言 JSON 规范化差异。
	request["issuedAt"] = time.Now().UnixMilli()
	data, err := json.Marshal(request)
	if err != nil {
		return nil, err
	}
	payload := base64.RawURLEncoding.EncodeToString(data)
	return map[string]any{"type": "local.request", "keyId": request["keyId"], "payload": payload, "proof": RequestProof(key, nonce, payload)}, nil
}
