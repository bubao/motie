package main

import (
	"io/fs"
	"strings"
	"testing"
	"testing/fstest"
)

/* 空壳产物（仅 .gitkeep）必须被拦截并指向修复命令；完整产物放行。 */
func TestCheckEmbeddedAssets(t *testing.T) {
	t.Run("空壳", func(t *testing.T) {
		err := checkEmbeddedAssets(fstest.MapFS{"dist/.gitkeep": &fstest.MapFile{}})
		if err == nil {
			t.Fatal("缺少 index.html / lite 时应报错")
		}
		if !strings.Contains(err.Error(), "make build-frontend") {
			t.Errorf("错误信息应给出修复命令，实际：%v", err)
		}
	})

	t.Run("缺 lite", func(t *testing.T) {
		sub, err := fs.Sub(fstest.MapFS{
			"dist/index.html": &fstest.MapFile{Data: []byte("<html></html>")},
		}, "dist")
		if err != nil {
			t.Fatal(err)
		}
		err = checkEmbeddedAssets(sub)
		if err == nil || !strings.Contains(err.Error(), "lite/index.html") {
			t.Fatalf("应指出缺失 lite/index.html，实际：%v", err)
		}
	})

	t.Run("完整", func(t *testing.T) {
		sub, err := fs.Sub(fstest.MapFS{
			"dist/index.html":      &fstest.MapFile{Data: []byte("<html></html>")},
			"dist/lite/index.html": &fstest.MapFile{Data: []byte("<html></html>")},
		}, "dist")
		if err != nil {
			t.Fatal(err)
		}
		if err := checkEmbeddedAssets(sub); err != nil {
			t.Fatalf("产物完整时不应报错：%v", err)
		}
	})
}

/* 单实例交接的版本闸：版本一致或未知放行；已知且不一致必须拒绝，
 * 避免新版窗口被静默接到旧内核（用户看到旧界面却以为打包未生效）。 */
func TestCheckInstanceVersion(t *testing.T) {
	cases := []struct {
		name    string
		current string
		running string
		wantErr bool
	}{
		{"同版本放行", "0.0.5", "0.0.5", false},
		{"不一致拒绝", "0.0.5", "0.0.3", true},
		{"当前版本未知放行", "", "0.0.3", false},
		{"旧实例未自报版本放行", "0.0.5", "", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := checkInstanceVersion(tc.current, tc.running)
			if tc.wantErr && err == nil {
				t.Fatal("版本不一致时应报错")
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("不应报错：%v", err)
			}
			if tc.wantErr && (!strings.Contains(err.Error(), "0.0.3") || !strings.Contains(err.Error(), "0.0.5")) {
				t.Errorf("错误信息应同时给出版本号，实际：%v", err)
			}
		})
	}
}
