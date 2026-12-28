package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestAllowedHostsDefaults(t *testing.T) {
	for _, listen := range []string{"127.0.0.1:8787", "[::1]:8787", "localhost:8787"} {
		hosts, err := allowedHosts(listen, "")
		if err != nil || hosts == nil || !hosts["localhost"] || !hosts["127.0.0.1"] || !hosts["::1"] {
			t.Fatal("回环监听默认只接受回环 Host", listen, hosts, err)
		}
	}
	for _, listen := range []string{"0.0.0.0:8787", ":8787", "192.168.1.2:8787"} {
		if hosts, err := allowedHosts(listen, ""); err != nil || hosts != nil {
			t.Fatal("非回环监听默认不限制 Host", listen, hosts, err)
		}
	}
	if hosts, err := allowedHosts("127.0.0.1:8787", "*"); err != nil || hosts != nil {
		t.Fatal("* 表示不限制", hosts, err)
	}
	hosts, err := allowedHosts("0.0.0.0:8787", " Tap.Example.COM , localhost ")
	if err != nil || !hosts["tap.example.com"] || !hosts["localhost"] || len(hosts) != 2 {
		t.Fatal("自定义列表应规范化", hosts, err)
	}
	for _, bad := range []string{"tap.example.com:443", " , "} {
		if _, err := allowedHosts("127.0.0.1:8787", bad); err == nil {
			t.Fatal("无效配置必须拒绝启动", bad)
		}
	}
}

func TestHostGuard(t *testing.T) {
	hosts, _ := allowedHosts("127.0.0.1:8787", "")
	handler := hostGuard(hosts, http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	for host, status := range map[string]int{
		"127.0.0.1:8787":        http.StatusOK,
		"localhost:8787":        http.StatusOK,
		"LOCALHOST.":            http.StatusOK,
		"[::1]:8787":            http.StatusOK,
		"evil.example:8787":     http.StatusForbidden,
		"127.0.0.1.nip.io:8787": http.StatusForbidden,
		"":                      http.StatusForbidden,
	} {
		r := httptest.NewRequest(http.MethodGet, "http://placeholder/healthz", nil)
		r.Host = host
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != status {
			t.Fatal(host, w.Code, w.Body.String())
		}
	}
}

func TestHealthProbeWithCustomHosts(t *testing.T) {
	hosts, _ := allowedHosts("0.0.0.0:8787", "tap.example.com")
	handler := hostGuard(hosts, http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	for _, test := range []struct {
		host, path string
		status     int
	}{
		{"127.0.0.1:8787", "/healthz", http.StatusOK},
		{"127.0.0.1:8787", "/api/v1/status", http.StatusForbidden},
		{"evil.example", "/healthz", http.StatusForbidden},
		{"tap.example.com", "/api/v1/status", http.StatusOK},
	} {
		r := httptest.NewRequest(http.MethodGet, "http://placeholder"+test.path, nil)
		r.Host = test.host
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != test.status {
			t.Fatal(test, w.Code)
		}
	}
}
