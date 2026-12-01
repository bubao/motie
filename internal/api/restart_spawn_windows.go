//go:build windows

package api

import (
	"os/exec"
)

/* spawnDetached 后台启动脚本（Windows 无进程组语义，直接 Start 即可），
 * Wait 交独立 goroutine 回收。 */
func spawnDetached(name string, args ...string) error {
	cmd := exec.Command(name, args...)
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}
