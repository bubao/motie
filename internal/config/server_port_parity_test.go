package config

import (
	"encoding/json"
	"os"
	"regexp"
	"strconv"
	"testing"
)

// TestServerPortCrossEndParity 校验内核运行期常量在各端的镜像一致：
// Go internal/config 的 DefaultPort / DefaultBind / AppName 是单一真相源，
// web/src/generated/meta.json 由 cmd/typegen 从该源头生成；
// web/src/ipc/client.ts 与 vite.config.mjs 只读 meta.json，不得再写死端口
// （vite 曾用正则从 config.go 抠端口，Go 侧注释或声明顺序一变就会取错）；
// native_macos/main.swift 编译期无法读 JSON，其默认地址仍写字面量，在此断言与 Go 同值。
func TestServerPortCrossEndParity(t *testing.T) {
	meta := readBootMeta(t, "../../web/src/generated/meta.json")
	if meta.DefaultPort != DefaultPort {
		t.Errorf("meta.json defaultPort = %d，与 Go DefaultPort = %d 不一致", meta.DefaultPort, DefaultPort)
	}
	if meta.BindAddr != DefaultBind {
		t.Errorf("meta.json bindAddr = %q，与 Go DefaultBind = %q 不一致", meta.BindAddr, DefaultBind)
	}
	if meta.AppName != AppName() {
		t.Errorf("meta.json appName = %q，与 Go AppName() = %q 不一致", meta.AppName, AppName())
	}

	clientTS := readFile(t, "../../web/src/ipc/client.ts")
	if regexp.MustCompile(`DEFAULT_BACKEND_PORT\s*=\s*\d`).Match(clientTS) {
		t.Error("client.ts 出现硬编码默认端口，应改读 web/src/generated/meta.json")
	}

	vite := readFile(t, "../../vite.config.mjs")
	if regexp.MustCompile(`127\.0\.0\.1:\d+`).Match(vite) {
		t.Error("vite.config.mjs 出现 127.0.0.1:<端口> 字面量，应改读 web/src/generated/meta.json")
	}
	if regexp.MustCompile(`DefaultPort\s*=\s*`).Match(vite) {
		t.Error("vite.config.mjs 仍在解析 Go 源码取端口，应改用 web/src/generated/meta.json")
	}

	swiftPort := parseIntFromSource(t, "../../native_macos/main.swift",
		regexp.MustCompile(`defaultServerURL\s*=\s*URL\(string:\s*"http://127\.0\.0\.1:(\d+)/"\)`))
	if swiftPort != DefaultPort {
		t.Errorf("native_macos defaultServerURL 端口 = %d，与 Go DefaultPort = %d 不一致", swiftPort, DefaultPort)
	}
}

type bootMeta struct {
	AppName     string `json:"appName"`
	DefaultPort int    `json:"defaultPort"`
	BindAddr    string `json:"bindAddr"`
}

func readBootMeta(t *testing.T, file string) bootMeta {
	t.Helper()
	data, err := os.ReadFile(file)
	if err != nil {
		t.Fatalf("读取 %s：%v（请先运行 go run ./cmd/typegen）", file, err)
	}
	var meta bootMeta
	if err := json.Unmarshal(data, &meta); err != nil {
		t.Fatalf("解析 %s：%v", file, err)
	}
	return meta
}

func readFile(t *testing.T, file string) []byte {
	t.Helper()
	data, err := os.ReadFile(file)
	if err != nil {
		t.Fatalf("读取 %s：%v", file, err)
	}
	return data
}

func parseIntFromSource(t *testing.T, file string, re *regexp.Regexp) int {
	t.Helper()
	data := readFile(t, file)
	m := re.FindSubmatch(data)
	if m == nil {
		t.Fatalf("%s 未匹配 %s", file, re.String())
	}
	v, err := strconv.Atoi(string(m[1]))
	if err != nil {
		t.Fatalf("%s 解析端口失败：%v", file, err)
	}
	return v
}
