package main

import (
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"slices"
	"strings"
)

// loopbackHosts 是监听回环地址时默认接受的 Host，用于抵御 DNS rebinding：
// 恶意域名解析到 127.0.0.1 后，浏览器发出的请求仍携带该域名作为 Host。
var loopbackHosts = []string{"localhost", "127.0.0.1", "::1"}

// allowedHosts 解析 TAP_ALLOWED_HOSTS。返回 nil 表示不限制 Host。
// 未配置时：监听回环地址只接受回环 Host；监听其他地址（远程直连）保持不限制。
func allowedHosts(listen, configured string) (map[string]bool, error) {
	configured = strings.TrimSpace(configured)
	if configured == "*" {
		return nil, nil
	}
	var names []string
	if configured != "" {
		for _, item := range strings.Split(configured, ",") {
			if item = strings.TrimSpace(item); item == "" {
				continue
			}
			if _, _, err := net.SplitHostPort(item); err == nil {
				return nil, fmt.Errorf("TAP_ALLOWED_HOSTS 只填写主机名，不含端口：%s", item)
			}
			names = append(names, item)
		}
		if len(names) == 0 {
			return nil, fmt.Errorf("TAP_ALLOWED_HOSTS 不能为空列表；不限制时填写 *")
		}
	} else {
		host, _, err := net.SplitHostPort(listen)
		if err != nil {
			return nil, fmt.Errorf("监听地址无效：%s", listen)
		}
		ip := net.ParseIP(host)
		if !strings.EqualFold(host, "localhost") && (ip == nil || !ip.IsLoopback()) {
			return nil, nil
		}
		names = loopbackHosts
	}
	allowed := make(map[string]bool, len(names))
	for _, name := range names {
		allowed[normalizeHost(name)] = true
	}
	return allowed, nil
}

func normalizeHost(host string) string {
	if name, _, err := net.SplitHostPort(host); err == nil {
		host = name
	}
	host = strings.TrimSuffix(strings.TrimPrefix(host, "["), "]")
	return strings.TrimSuffix(strings.ToLower(host), ".")
}

func hostGuard(allowed map[string]bool, next http.Handler) http.Handler {
	if allowed == nil {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host := normalizeHost(r.Host)
		// 健康检查不含敏感数据，始终接受回环 Host：自定义域名列表不应让容器探活失败。
		probe := r.Method == http.MethodGet && r.URL.Path == "/healthz" && slices.Contains(loopbackHosts, host)
		if !allowed[host] && !probe {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]string{
				"code":    "HOST_DENIED",
				"message": "Host 不在允许列表；经反向代理或自定义域名访问时，请将域名加入 TAP_ALLOWED_HOSTS",
			}})
			return
		}
		next.ServeHTTP(w, r)
	})
}
