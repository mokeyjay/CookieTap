package main

import (
	"net"
	"os"
	"strings"
	"testing"
)

func TestRejectMissingTokenAndInvalidTimeout(t *testing.T) {
	previous := os.Args
	defer func() { os.Args = previous }()
	os.Args = []string{"cookietap"}
	t.Setenv("TAP_TOKEN", "")
	t.Setenv("TAP_AUDIT_DB", "")
	t.Setenv("TAP_GRACE_WINDOW", "3s")
	t.Setenv("TAP_PULL_TIMEOUT", "5s")
	if err := run(); err == nil || !strings.Contains(err.Error(), "TAP_TOKEN") {
		t.Fatal("缺少接入凭证时必须拒绝启动", err)
	}
	t.Setenv("TAP_TOKEN", "test-token")
	t.Setenv("TAP_PULL_TIMEOUT", "invalid")
	if err := run(); err == nil || !strings.Contains(err.Error(), "TAP_PULL_TIMEOUT") {
		t.Fatal("无效超时必须拒绝启动", err)
	}
}

func TestOccupiedListenAddress(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	previous := os.Args
	defer func() { os.Args = previous }()
	_, port, _ := net.SplitHostPort(listener.Addr().String())
	os.Args = []string{"cookietap", "--listen", "127.0.0.1:0", "--port", port}
	t.Setenv("TAP_TOKEN", "test-token")
	t.Setenv("TAP_AUDIT_DB", "")
	if err = run(); err == nil || !strings.Contains(err.Error(), "已被占用") || !strings.Contains(err.Error(), "TAP_LISTEN") {
		t.Fatal("占用地址应明确说明原因及更换端口方法", err)
	}
}

func TestInvalidPort(t *testing.T) {
	previous := os.Args
	defer func() { os.Args = previous }()
	for _, port := range []string{"0", "65536", "invalid"} {
		os.Args = []string{"cookietap", "--port", port}
		if err := run(); err == nil || !strings.Contains(err.Error(), "--port") {
			t.Fatal(port, err)
		}
	}
}
