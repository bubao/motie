package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

func newHistoryUpdater(t *testing.T, srv *httptest.Server) *Updater {
	t.Helper()
	u := NewUpdater("bubao/motie", "0.0.6")
	u.apiBase = srv.URL
	u.client = srv.Client()
	return u
}

func TestUpdaterHistory(t *testing.T) {
	var calls atomic.Int64
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.URL.Path != "/repos/bubao/motie/releases" {
			t.Errorf("unexpected path: %s", r.URL.Path)
		}
		if got := r.URL.Query().Get("per_page"); got != "30" {
			t.Errorf("per_page = %q, want 30", got)
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode([]map[string]any{
			{"tag_name": "v0.9.0", "published_at": "2026-11-20T00:00:00Z", "prerelease": false, "body": "- 修复 A"},
			{"tag_name": "v0.8.0-rc.1", "published_at": "2026-11-10T00:00:00Z", "prerelease": true, "body": "预发布不进历史"},
			{"tag_name": "v0.8.0", "published_at": "2026-11-01T00:00:00Z", "prerelease": false, "body": "- 新增 B"},
		})
	}))
	defer srv.Close()

	u := newHistoryUpdater(t, srv)
	list, err := u.History(context.Background())
	if err != nil {
		t.Fatalf("History() error = %v", err)
	}
	/* 预发布被过滤，其余保持 GitHub 的倒序 */
	if len(list) != 2 || list[0].Version != "0.9.0" || list[1].Version != "0.8.0" {
		t.Fatalf("History() = %+v", list)
	}
	if list[0].PublishedAt == "" || list[0].Notes == "" {
		t.Fatalf("字段丢失: %+v", list[0])
	}
	/* 成功缓存：再调一次不应重打 API */
	if _, err := u.History(context.Background()); err != nil {
		t.Fatal(err)
	}
	if calls.Load() != 1 {
		t.Fatalf("缓存未命中: calls=%d", calls.Load())
	}
}

func TestUpdaterHistoryNoReleases(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.NotFound(w, r)
	}))
	defer srv.Close()

	u := newHistoryUpdater(t, srv)
	list, err := u.History(context.Background())
	if err != nil {
		t.Fatalf("无 Release 应视为空历史而非错误: %v", err)
	}
	if list == nil || len(list) != 0 {
		t.Fatalf("应返回空列表（非 nil）: %#v", list)
	}
}

func TestUpdaterHistoryFailureCached(t *testing.T) {
	var calls atomic.Int64
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		http.Error(w, "boom", http.StatusInternalServerError)
	}))
	defer srv.Close()

	u := newHistoryUpdater(t, srv)
	_, err := u.History(context.Background())
	if err == nil || err.Error() == "" {
		t.Fatal("期望错误")
	}
	_, _ = u.History(context.Background()) /* 负缓存内复用同一错误 */
	if calls.Load() != 1 {
		t.Fatalf("失败未走负缓存: calls=%d", calls.Load())
	}
}
