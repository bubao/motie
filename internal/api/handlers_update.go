package api

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"
)

/* 更新相关写接口：检查之外的「下载安装」「重启生效」两步。
 * 设计见 doc/desktop-architecture.md §12。 */

/* handleUpdateInstall 下载并就地替换指定版本（前端「下载并安装」按钮触发）。
 * version 必须等于 /api/update/latest 的 latest，防止装错版本。 */
func (s *Server) handleUpdateInstall(w http.ResponseWriter, r *http.Request) {
	if s.deps.Update == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "update service unavailable"})
		return
	}
	var req struct {
		Version string `json:"version"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&req); err != nil || strings.TrimSpace(req.Version) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "缺少 version 参数"})
		return
	}
	info, err := s.deps.Update.Latest(r.Context())
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	if info.Assets == nil || info.Assets.BinaryURL == "" {
		/* 422：请求本身合法但当前平台无可安装资产，重试无益 */
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "该平台没有可自动安装的发布包，请前往发布页手动下载"})
		return
	}
	if req.Version != info.Latest {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "版本与最新发布不一致，请重新检查更新"})
		return
	}
	res, err := s.installer.Install(r.Context(), *info.Assets, req.Version)
	if err != nil {
		/* 按错误分类映射状态码：网络问题 502（可重试）/ 归档与校验问题 422 / 本地 IO 500 */
		writeJSON(w, installErrorStatus(err), map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, res)
}

/* handleUpdateRestart 安装完成后重开应用使新版本生效：
 * 先写响应，再异步触发统一收尾（避开 http.Server.Shutdown 等待在途请求）；
 * helper 脚本已在后台等旧进程退出后完成平台收尾并重开。 */
func (s *Server) handleUpdateRestart(w http.ResponseWriter, r *http.Request) {
	if s.deps.Update == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "update service unavailable"})
		return
	}
	if s.onShutdown == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "shutdown hook unavailable"})
		return
	}
	if err := s.startRestartHelper(); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	go func() {
		// 留出响应写出与前端 window.close() 的时间窗
		time.Sleep(500 * time.Millisecond)
		s.onShutdown()
	}()
}

/* handleUpdateHistory 列出版本历史（最近若干正式 Release），供设置「更新」页查看；
 * 失败按 502 处理（与 latest 同口径：上游问题，可稍后重试）。 */
func (s *Server) handleUpdateHistory(w http.ResponseWriter, r *http.Request) {
	if s.deps.Update == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "update service unavailable"})
		return
	}
	history, err := s.deps.Update.History(r.Context())
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, history)
}
