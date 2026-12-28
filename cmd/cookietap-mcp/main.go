package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	cookietap "github.com/mokeyjay/CookieTap"
	"github.com/mokeyjay/CookieTap/internal/localrelay"
	"github.com/mokeyjay/CookieTap/internal/mcpserver"
)

func main() {
	if err := run(); err != nil {
		// stdout 仅允许 MCP 消息，启动错误及诊断统一写入 stderr。
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run() error {
	if len(os.Args) == 2 && (os.Args[1] == "--version" || os.Args[1] == "version") {
		fmt.Println(cookietap.Version)
		return nil
	}
	if len(os.Args) > 2 || len(os.Args) == 2 && os.Args[1] != "relay" {
		return errors.New("使用 cookie-tap 启动 MCP；请通过 COOKIETAP_KEY 环境变量提供密钥")
	}
	cfg := localrelay.Config{StateDir: os.Getenv("COOKIETAP_STATE_DIR")}
	if value := os.Getenv("COOKIETAP_RELAY_PORT"); value != "" {
		port, err := strconv.Atoi(value)
		if err != nil || port < 1 || port > 65535 {
			return errors.New("COOKIETAP_RELAY_PORT 必须为 1–65535")
		}
		cfg.Port = port
	}
	if value := os.Getenv("COOKIETAP_IDLE_TIMEOUT"); value != "" {
		duration, err := time.ParseDuration(value)
		if err != nil || duration < time.Second || duration > time.Hour {
			return errors.New("COOKIETAP_IDLE_TIMEOUT 必须为 1 秒至 1 小时的时间长度")
		}
		cfg.IdleTimeout = duration
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if len(os.Args) == 2 {
		return localrelay.Run(ctx, cfg)
	}
	client, err := localrelay.NewClient(cfg, os.Getenv("COOKIETAP_KEY"))
	if err != nil {
		return err
	}
	if err = client.Ensure(ctx); errors.Is(err, localrelay.ErrOtherVersion) {
		// 旧会话关闭后心跳会自动接管；此时退出只会迫使用户手动重载 MCP。
		fmt.Fprintln(os.Stderr, err)
	} else if err != nil {
		return err
	}
	defer client.Close()
	heartbeatCtx, cancelHeartbeat := context.WithCancel(ctx)
	defer cancelHeartbeat()
	go client.KeepAlive(heartbeatCtx)
	return mcpserver.New(client).Run(ctx, &mcp.StdioTransport{})
}
