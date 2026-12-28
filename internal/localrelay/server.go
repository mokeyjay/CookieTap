package localrelay

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"

	cookietap "github.com/mokeyjay/CookieTap"
	"github.com/mokeyjay/CookieTap/internal/gateway"
)

const DefaultPort = 17877

// registrationWait 覆盖扩展的最长重连间隔（5 秒）、健康检查与握手时间。
const registrationWait = 15 * time.Second

type Config struct {
	Port        int
	StateDir    string
	IdleTimeout time.Duration
	LeaseTTL    time.Duration
}

type descriptor struct {
	Address string `json:"address"`
	Token   string `json:"token"`
	Version string `json:"version"`
	PID     int    `json:"pid"`
}

type lease struct {
	ID      string `json:"id"`
	Key     string `json:"key"`
	Release bool   `json:"release,omitempty"`
	expires time.Time
	since   time.Time // 该密钥开始被持续租用的时间
}

type Server struct {
	cfg     Config
	control descriptor
	gateway *gateway.Server
	mu      sync.Mutex
	leases  map[string]lease
	idleAt  time.Time
	closing bool
}

func (c Config) normalized() (Config, error) {
	if c.Port == 0 {
		c.Port = DefaultPort
	}
	if c.Port < 1 || c.Port > 65535 {
		return c, errors.New("COOKIETAP_RELAY_PORT 必须为 1–65535")
	}
	if c.StateDir == "" {
		base, err := os.UserConfigDir()
		if err != nil {
			return c, errors.New("无法确定本机配置目录，请设置 COOKIETAP_STATE_DIR")
		}
		c.StateDir = filepath.Join(base, "CookieTap", "mcp")
	}
	if c.IdleTimeout == 0 {
		c.IdleTimeout = 30 * time.Second
	}
	if c.LeaseTTL == 0 {
		c.LeaseTTL = 20 * time.Second
	}
	if c.IdleTimeout < time.Second || c.LeaseTTL < time.Second {
		return c, errors.New("中继空闲时间和租约时间不能短于 1 秒")
	}
	return c, nil
}

func (c Config) address() string { return fmt.Sprintf("127.0.0.1:%d", c.Port) }
func (c Config) stateFile() string {
	return filepath.Join(c.StateDir, fmt.Sprintf("relay-%d.json", c.Port))
}

func NewServer(cfg Config) (*Server, error) {
	cfg, err := cfg.normalized()
	if err != nil {
		return nil, err
	}
	s := &Server{cfg: cfg, leases: make(map[string]lease), idleAt: time.Now(), control: descriptor{
		Address: cfg.address(), Token: randomSecret(), Version: cookietap.Version, PID: os.Getpid(),
	}}
	// 调用日志由网关推送给扩展保存，本机中继不再落盘。
	s.gateway, err = gateway.New(gateway.Config{AuthenticateLocal: s.authenticate, WrapLocalRequest: s.wrapRequest, VerifyLocalKey: verifyKey, LocalKeyDeadline: s.registrationDeadline, Grace: 3 * time.Second, PullTimeout: 5 * time.Second})
	if err != nil {
		return nil, err
	}
	return s, nil
}

// registrationDeadline 从密钥首次租用起计时，避免配置错误的密钥每次调用都重复等待。
func (s *Server) registrationDeadline(hash string) time.Time {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, value := range s.leases {
		if gateway.Hash(value.Key) == hash {
			return value.since.Add(registrationWait)
		}
	}
	return time.Time{}
}

func (s *Server) Close() {
	s.gateway.Close()
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	// 固定回环 Host，防止恶意域名通过 DNS rebinding 访问本机服务。
	if r.Host != s.control.Address {
		http.Error(w, "Host denied", http.StatusForbidden)
		return
	}
	if r.URL.Path == "/local/lease" {
		if r.Header.Get("Origin") != "" || r.Method != http.MethodPost ||
			subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+s.control.Token)) != 1 {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}
		var value lease
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048))
		decoder.DisallowUnknownFields()
		if decoder.Decode(&value) != nil || decoder.Decode(new(any)) != io.EOF || len(value.ID) != 43 || (!value.Release && !ValidKey(value.Key)) {
			http.Error(w, "Invalid lease", http.StatusBadRequest)
			return
		}
		s.mu.Lock()
		if s.closing {
			s.mu.Unlock()
			http.Error(w, "Relay stopping", http.StatusServiceUnavailable)
			return
		}
		if value.Release {
			delete(s.leases, value.ID)
		} else if len(s.leases) >= 128 && s.leases[value.ID].ID == "" {
			s.mu.Unlock()
			http.Error(w, "Too many clients", http.StatusTooManyRequests)
			return
		} else {
			now := time.Now()
			value.since = now
			for _, existing := range s.leases {
				if existing.Key == value.Key && existing.since.Before(value.since) {
					value.since = existing.since
				}
			}
			value.expires = now.Add(s.cfg.LeaseTTL)
			s.leases[value.ID] = value
		}
		s.idleAt = time.Now()
		s.mu.Unlock()
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.URL.Path == "/local/retire" {
		if r.Header.Get("Origin") != "" || r.Method != http.MethodPost ||
			subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+s.control.Token)) != 1 {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}
		// 升级后由新版客户端请求空闲的旧中继提前退出；仍有会话使用时拒绝。
		s.mu.Lock()
		now := time.Now()
		for _, value := range s.leases {
			if now.Before(value.expires) {
				s.mu.Unlock()
				http.Error(w, "Relay in use", http.StatusConflict)
				return
			}
		}
		s.closing = true
		s.mu.Unlock()
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.URL.Path == "/local/identity" {
		if r.Header.Get("Origin") != "" || r.Method != http.MethodGet ||
			subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+s.control.Token)) != 1 {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{"service": "CookieTap", "version": cookietap.Version})
		return
	}
	if r.URL.Path == "/healthz" {
		// 扩展仅探测公开元数据；不返回密钥、控制凭证或客户端列表。
		w.Header().Set("Content-Type", "application/json")
		if origin := r.Header.Get("Origin"); origin != "" {
			if !gateway.ExtensionOrigin(origin) {
				http.Error(w, "Origin denied", http.StatusForbidden)
				return
			}
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"ok": true, "service": "CookieTap", "protocol": 1, "localAuth": 1})
		return
	}
	s.gateway.ServeHTTP(w, r)
}

func Run(ctx context.Context, cfg Config) error {
	cfg, err := cfg.normalized()
	if err != nil {
		return err
	}
	if err = os.MkdirAll(cfg.StateDir, 0700); err != nil {
		return fmt.Errorf("无法创建本机状态目录: %w", err)
	}
	if err = os.Chmod(cfg.StateDir, 0700); err != nil {
		return err
	}
	listener, err := net.Listen("tcp", cfg.address())
	if err != nil {
		return fmt.Errorf("本机中继端口 %d 已被占用", cfg.Port)
	}
	defer listener.Close()
	s, err := NewServer(cfg)
	if err != nil {
		return err
	}
	defer s.Close()
	// 先取得端口，再原子发布私有控制文件；并发启动的其他进程只会复用胜出的中继。
	data, _ := json.Marshal(s.control)
	temp, err := os.CreateTemp(cfg.StateDir, "relay-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(temp.Name())
	if _, err = temp.Write(data); err != nil {
		temp.Close()
		return err
	}
	if err = temp.Close(); err != nil {
		return err
	}
	if err = os.Rename(temp.Name(), cfg.stateFile()); err != nil {
		return err
	}
	defer func() {
		// 只清理属于自己的描述文件，避免退出与下一次启动之间的竞争。
		if current, err := os.ReadFile(cfg.stateFile()); err == nil && string(current) == string(data) {
			_ = os.Remove(cfg.stateFile())
		}
	}()
	server := &http.Server{Handler: s, ReadHeaderTimeout: 3 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 16 << 10}
	done := make(chan error, 1)
	go func() { done <- server.Serve(listener) }()
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			s.gateway.Close()
			return server.Close()
		case err := <-done:
			return err
		case now := <-ticker.C:
			s.mu.Lock()
			for id, value := range s.leases {
				if !now.Before(value.expires) {
					delete(s.leases, id)
					s.idleAt = now
				}
			}
			idle := s.closing || len(s.leases) == 0 && now.Sub(s.idleAt) >= cfg.IdleTimeout
			if idle {
				s.closing = true
			}
			s.mu.Unlock()
			if idle {
				s.gateway.Close()
				return server.Close()
			}
		}
	}
}
