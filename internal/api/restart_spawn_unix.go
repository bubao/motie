//go:build !windows

package api

import (
	"os/exec"
	"syscall"
)

/* spawnDetached 后台启动脚本并彻底脱离内核进程组（Setsid），
 * 避免内核退出时脚本被连带终止；Wait 交独立 goroutine 回收。 */
func spawnDetached(name string, args ...string) error {
	cmd := exec.Command(name, args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}
