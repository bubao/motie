package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"unicode/utf8"

	"motie/internal/domain"
	"motie/internal/files"
)

/* ---------- 工作区文件（受控子树相对路径） ---------- */

func (s *Server) handleFilesGet(w http.ResponseWriter, r *http.Request) {
	if s.deps.Files == nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "files service unavailable"})
		return
	}
	p := r.URL.Query().Get("path")
	if p == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing path"})
		return
	}
	f, err := s.deps.Files.Read(p)
	if err != nil {
		/* 对外只给固定文案：os 错误文本可能带绝对路径等内部细节 */
		status, msg := http.StatusInternalServerError, "读取文件失败"
		if os.IsNotExist(err) {
			status, msg = http.StatusNotFound, "文件不存在或已被移除"
		} else if errors.Is(err, files.ErrUnsafePath) {
			status, msg = http.StatusBadRequest, "路径非法"
		}
		writeJSON(w, status, map[string]string{"error": msg})
		return
	}
	writeJSON(w, http.StatusOK, f)
}

func (s *Server) handleFilesPut(w http.ResponseWriter, r *http.Request) {
	if s.deps.Files == nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "files service unavailable"})
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, domain.MaxWorkspaceFileSize)
	var f domain.WorkspaceFile
	if err := json.NewDecoder(r.Body).Decode(&f); err != nil {
		status, msg := http.StatusBadRequest, "invalid json"
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			status, msg = http.StatusRequestEntityTooLarge, "content too large"
		}
		writeJSON(w, status, map[string]string{"error": msg})
		return
	}
	if err := s.deps.Files.Write(f); err != nil {
		/* 同上：固定文案，避免把磁盘 / 权限细节泄进前端 toast */
		status, msg := http.StatusInternalServerError, "保存文件失败"
		if errors.Is(err, files.ErrUnsafePath) {
			status, msg = http.StatusBadRequest, "路径非法"
		}
		writeJSON(w, status, map[string]string{"error": msg})
		return
	}
	if s.deps.Bus != nil {
		s.deps.Bus.Publish(domain.EventFileSaved, f)
	}
	/* 内容源落盘后同步字数快照进字帖索引（仅刷 chars / updated_at，保留用户命名与收藏）。
	 * 索引失败不应让已成功的文件保存报错，静默降级。 */
	if s.deps.Library != nil {
		_ = s.deps.Library.SyncContentStats(f.Path, utf8.RuneCountInString(f.Content))
	}
	writeJSON(w, http.StatusOK, map[string]string{"ok": "true", "path": f.Path})
}

func (s *Server) handleFilesRecent(w http.ResponseWriter, r *http.Request) {
	if s.deps.Files == nil {
		writeJSON(w, http.StatusOK, []string{})
		return
	}
	writeJSON(w, http.StatusOK, s.deps.Files.ListRecent())
}
