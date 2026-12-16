package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	cookietap "github.com/mokeyjay/CookieTap"
	"github.com/mokeyjay/CookieTap/internal/gateway"
)

func env(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}
func main() {
	if err := run(); err != nil {
		slog.Error(err.Error())
		os.Exit(1)
	}
}
func run() error {
	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "token":
			data := make([]byte, 32)
			if _, err := rand.Read(data); err != nil {
				return fmt.Errorf("Token 生成失败")
			}
			fmt.Println("tap_" + base64.RawURLEncoding.EncodeToString(data))
			return nil
		case "version":
			fmt.Println(cookietap.Version)
			return nil
		case "healthcheck":
			c := http.Client{Timeout: 2 * time.Second}
			response, err := c.Get("http://" + env("TAP_HEALTH_ADDRESS", "127.0.0.1:8787") + "/healthz")
			if err != nil {
				return fmt.Errorf("服务不可用")
			}
			defer response.Body.Close()
			if response.StatusCode != 200 {
				return fmt.Errorf("健康检查失败")
			}
			return nil
		}
	}
	flags := flag.NewFlagSet("cookietap", flag.ContinueOnError)
	listen := flags.String("listen", env("TAP_LISTEN", "127.0.0.1:8787"), "监听地址")
	var port string
	flags.StringVar(&port, "port", "", "监听端口（1–65535，覆盖 listen 中的端口）")
	flags.StringVar(&port, "p", "", "监听端口的简写")
	// 调用日志已改由扩展本地保存；保留旧参数避免已有启动命令报错。
	legacyAuditDB := flags.String("audit-db", "", "已废弃：调用日志改由浏览器扩展保存，此参数将被忽略")
	hostsFlag := flags.String("allowed-hosts", env("TAP_ALLOWED_HOSTS", ""), "允许的 Host，逗号分隔；* 表示不限制；留空时回环监听只接受回环 Host")
	grace, err := time.ParseDuration(env("TAP_GRACE_WINDOW", "3s"))
	if err != nil {
		return fmt.Errorf("TAP_GRACE_WINDOW 无效")
	}
	timeout, err := time.ParseDuration(env("TAP_PULL_TIMEOUT", "5s"))
	if err != nil {
		return fmt.Errorf("TAP_PULL_TIMEOUT 无效")
	}
	graceFlag := flags.Duration("grace-window", grace, "断线闪断窗口")
	timeoutFlag := flags.Duration("pull-timeout", timeout, "浏览器拉取超时")
	if err = flags.Parse(os.Args[1:]); err != nil {
		return err
	}
	if flags.NArg() != 0 {
		return fmt.Errorf("不支持的命令")
	}
	if port != "" {
		number, parseErr := strconv.Atoi(port)
		host, _, splitErr := net.SplitHostPort(*listen)
		if parseErr != nil || number < 1 || number > 65535 || splitErr != nil {
			return fmt.Errorf("--port 须为 1–65535，--listen 须包含主机与端口")
		}
		*listen = net.JoinHostPort(host, strconv.Itoa(number))
	}
	if *graceFlag < 0 || *graceFlag > time.Minute || *timeoutFlag <= 0 || *timeoutFlag > time.Minute {
		return fmt.Errorf("超时配置应在 0 至 1 分钟范围内，pull-timeout 必须大于 0")
	}
	hosts, err := allowedHosts(*listen, *hostsFlag)
	if err != nil {
		return err
	}
	if *legacyAuditDB != "" || os.Getenv("TAP_AUDIT_DB") != "" {
		slog.Warn("TAP_AUDIT_DB / --audit-db 已废弃并被忽略：调用日志改由浏览器扩展保存，服务端只输出到标准日志")
	}
	app, err := gateway.New(gateway.Config{Token: os.Getenv("TAP_TOKEN"), Grace: *graceFlag, PullTimeout: *timeoutFlag, Logger: slog.Default()})
	if err != nil {
		return err
	}
	defer app.Close()
	server := &http.Server{Addr: *listen, Handler: hostGuard(hosts, app), ReadHeaderTimeout: 5 * time.Second, WriteTimeout: *graceFlag + *timeoutFlag + 10*time.Second, IdleTimeout: 75 * time.Second, MaxHeaderBytes: 16 << 10}
	// 先确认监听成功，再打印启动日志，避免占用端口时误报已启动。
	listener, err := net.Listen("tcp", *listen)
	if err != nil {
		if errors.Is(err, syscall.EADDRINUSE) {
			return fmt.Errorf("监听地址 %s 已被占用，请先停止占用进程；也可设置 TAP_LISTEN=127.0.0.1:8788 更换端口后重试", *listen)
		}
		return fmt.Errorf("无法监听 %s：%w", *listen, err)
	}
	defer listener.Close()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	done := make(chan error, 1)
	go func() { done <- server.Serve(listener) }()
	slog.Info("CookieTap 已启动", "listen", *listen, "version", cookietap.Version)
	select {
	case err = <-done:
		if err != http.ErrServerClosed {
			return fmt.Errorf("HTTP 服务启动失败：%w", err)
		}
	case <-ctx.Done():
		app.Close()
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		return server.Shutdown(shutdown)
	}
	return nil
}
