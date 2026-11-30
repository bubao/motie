package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

func TestCompareVersions(t *testing.T) {
	cases := []struct {
		a, b string
		want int
	}{
		{"0.1.0", "0.0.9", 1},
		{"v0.2.0", "0.1.9", 1},
		{"1.0.0", "1.0.0", 0},
		{"0.0.1", "0.0.1", 0},
		{"2.0.0", "10.0.0", -1}, // 数值比较而非字典序
		{"1.0", "1.0.0", 0},
		/* SemVer：预发布版本低于同名正式版（对齐 slidev） */
		{"1.0.1-beta", "1.0.1", -1},
		{"1.0.1", "1.0.1-beta", 1},
		{"v0.2.0-alpha.1", "v0.2.0-alpha.2", -1},
		{"v0.2.0-1", "v0.2.0-alpha", -1}, // 数字标识 < 字母数字标识
		{"1.0.1+build.5", "1.0.1", 0},    // build metadata 不参与比较
		{"dev", "v9.9.9", 0},             // 无法解析保守视为相等
		{"v0.1.0", "nightly", 0},
	}
	for _, c := range cases {
		if got := compareVersions(c.a, c.b); got != c.want {
			t.Errorf("compareVersions(%q, %q) = %d, want %d", c.a, c.b, got, c.want)
		}
	}
}

func TestUpdaterLatest(t *testing.T) {
	var calls atomic.Int64
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.URL.Path != "/repos/bubao/motie/releases/latest" {
			t.Errorf("unexpected path: %s", r.URL.Path)
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{
			"tag_name":     "v0.9.0",
			"html_url":     "https://github.com/bubao/motie/releases/tag/v0.9.0",
			"published_at": "2026-11-20T00:00:00Z",
		})
	}))
	defer srv.Close()

	u := NewUpdater("bubao/motie", "0.0.1")
	u.apiBase = srv.URL
	u.client = srv.Client()

	info, err := u.Latest(context.Background())
	if err != nil {
		t.Fatalf("Latest: %v", err)
	}
	if info.Current != "0.0.1" || info.Latest != "0.9.0" || !info.Newer {
		t.Errorf("unexpected info: %+v", info)
	}
	if info.URL == "" || info.PublishedAt == "" {
		t.Errorf("missing url/published_at: %+v", info)
	}

	// 缓存命中：10 分钟内不再请求
	if _, err := u.Latest(context.Background()); err != nil {
		t.Fatalf("cached Latest: %v", err)
	}
	if got := calls.Load(); got != 1 {
		t.Errorf("calls = %d, want 1 (cache miss only)", got)
	}
}

// TestUpdaterLatestNegativeCache 验证失败结果按短 TTL 负缓存复用同一错误，
// 不反复请求 GitHub（对齐 slidev §11）。
func TestUpdaterLatestNegativeCache(t *testing.T) {
	var calls atomic.Int64
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		http.Error(w, "boom", http.StatusInternalServerError)
	}))
	defer srv.Close()

	u := NewUpdater("bubao/motie", "0.0.1")
	u.apiBase = srv.URL
	u.client = srv.Client()

	first, err1 := u.Latest(context.Background())
	if err1 == nil {
		t.Fatal("首次失败应返回 error")
	}
	second, err2 := u.Latest(context.Background())
	if err2 == nil || err2.Error() != err1.Error() {
		t.Fatalf("负缓存应复用同一错误：%v vs %v", err1, err2)
	}
	if second.Current != first.Current {
		t.Errorf("负缓存 info 应一致：%+v vs %+v", first, second)
	}
	if got := calls.Load(); got != 1 {
		t.Fatalf("calls = %d，want 1（负缓存命中不应再请求）", got)
	}
}

func TestUpdaterLatestServerError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "boom", http.StatusInternalServerError)
	}))
	defer srv.Close()

	u := NewUpdater("bubao/motie", "0.0.1")
	u.apiBase = srv.URL
	u.client = srv.Client()

	if _, err := u.Latest(context.Background()); err == nil {
		t.Fatal("expected error on 500")
	}
}

func TestUpdaterLatestNotFoundIsNotError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.NotFound(w, r)
	}))
	defer srv.Close()

	u := NewUpdater("bubao/motie", "0.0.1")
	u.apiBase = srv.URL
	u.client = srv.Client()

	info, err := u.Latest(context.Background())
	if err != nil {
		t.Fatalf("404 should not be an error: %v", err)
	}
	if info.Newer || info.Latest != "" || info.Current != "0.0.1" {
		t.Errorf("unexpected info: %+v", info)
	}
}

func TestHandleUpdateLatestUnavailable(t *testing.T) {
	s := New(Deps{})
	rr := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/update/latest", nil)
	s.mux.ServeHTTP(rr, req)
	if rr.Code != http.StatusServiceUnavailable {
		t.Errorf("status = %d, want 503", rr.Code)
	}
}
