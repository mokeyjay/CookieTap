//go:build !windows

package localrelay

import (
	"os/exec"
	"syscall"
)

func detach(cmd *exec.Cmd) {
	// 与启动它的 MCP 分离，关闭一个宿主不会中断其他宿主共用的中继。
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
}
