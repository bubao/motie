// 版本历史：列出 GitHub Releases 最近若干版（tag / 日期 / notes），供设置「更新」页
// 展示完整发布记录（对齐 hpic UpdateModal 的 history tab；后者实现见
// /Users/bubao/WorkSpace/note/hpic/frontend/src/components/UpdateModal.tsx）。
package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"
)

/* updateHistoryPerPage 单次拉取条数：GitHub 按发布时间倒序返回，30 条足够回看且
 * 与 latest 的轻量口径一致；不引入分页参数（设置页按需加载一次即可）。 */
const updateHistoryPerPage = 30

/*
History 返回最近发布记录（不含预发布），缓存策略同 Latest：

	成功 10 分钟内复用；失败负缓存 updateErrorCacheTTL；无任何 Release 时返回空列表
	且计入成功缓存（非错误）。未认证 API 限流与 latest 同风险，靠短缓存兜底。
*/
func (u *Updater) History(ctx context.Context) ([]UpdateHistoryEntry, error) {
	u.mu.Lock()
	if u.cachedHistory != nil && time.Since(u.cachedHistoryAt) < updateCacheTTL {
		out := u.cachedHistory
		u.mu.Unlock()
		return out, nil
	}
	if u.historyErrCache != nil && time.Since(u.historyErrAt) < updateErrorCacheTTL {
		f := *u.historyErrCache
		u.mu.Unlock()
		return f.entries, f.err
	}
	u.mu.Unlock()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		fmt.Sprintf("%s/repos/%s/releases?per_page=%d", u.apiBase, u.repo, updateHistoryPerPage), nil)
	if err != nil {
		return u.cacheHistoryFailure(nil, fmt.Errorf("查询版本历史失败: %w", err))
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "motie-desktop")

	resp, err := u.client.Do(req)
	if err != nil {
		return u.cacheHistoryFailure(nil, fmt.Errorf("查询版本历史失败: %w", err))
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		/* 仓库还没有任何 Release：空历史，不是错误（不进负缓存） */
		u.mu.Lock()
		u.cachedHistory = []UpdateHistoryEntry{}
		u.cachedHistoryAt = time.Now()
		u.mu.Unlock()
		return []UpdateHistoryEntry{}, nil
	}
	if resp.StatusCode != http.StatusOK {
		return u.cacheHistoryFailure(nil, fmt.Errorf("查询版本历史失败: GitHub 返回 %s", resp.Status))
	}

	var payload []struct {
		TagName     string `json:"tag_name"`
		PublishedAt string `json:"published_at"`
		Prerelease  bool   `json:"prerelease"`
		Body        string `json:"body"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return u.cacheHistoryFailure(nil, fmt.Errorf("解析版本历史失败: %w", err))
	}

	out := make([]UpdateHistoryEntry, 0, len(payload))
	for _, r := range payload {
		if r.Prerelease {
			continue /* 与 latest 一样只认正式版，避免历史被预发布刷屏 */
		}
		out = append(out, UpdateHistoryEntry{
			Version:     strings.TrimPrefix(strings.TrimSpace(r.TagName), "v"),
			PublishedAt: r.PublishedAt,
			Notes:       r.Body,
		})
	}

	u.mu.Lock()
	u.cachedHistory = out
	u.cachedHistoryAt = time.Now()
	u.mu.Unlock()
	return out, nil
}

/* cacheHistoryFailure 写入历史失败负缓存并返回 (entries, err)。 */
func (u *Updater) cacheHistoryFailure(entries []UpdateHistoryEntry, err error) ([]UpdateHistoryEntry, error) {
	u.mu.Lock()
	u.historyErrCache = &cachedHistoryFailure{entries: entries, err: err}
	u.historyErrAt = time.Now()
	u.mu.Unlock()
	return entries, err
}
