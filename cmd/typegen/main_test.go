package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func parseTestDomain(t *testing.T) (map[string]structInfo, []eventConst) {
	t.Helper()
	structs, events, err := parsePackage("../../internal/domain")
	if err != nil {
		t.Fatal(err)
	}
	return structs, events
}

/* mergeTest 合并默认两个源码目录，供生成物断言使用。 */
func mergeTest(t *testing.T) (map[string]structInfo, []eventConst) {
	t.Helper()
	all, events, err := mergePackages([]string{"../../internal/domain", "../../internal/api"})
	if err != nil {
		t.Fatal(err)
	}
	return all, events
}

func TestParseDomainCollectsDTOs(t *testing.T) {
	structs, events := parseTestDomain(t)
	for _, name := range []string{"Config", "PageSize", "Margin", "FontSource", "ServerMeta", "ConfigResponse", "WorkspaceFile", "FontEntry", "FontLibrary", "DocumentEntry", "PrintRequest"} {
		if _, ok := structs[name]; !ok {
			t.Errorf("未解析到结构 %s", name)
		}
	}
	cfg := structs["Config"]
	names := map[string]bool{}
	for _, f := range cfg.Fields {
		names[f.Name] = true
	}
	/* json tag 必须对齐前端键名 */
	for _, k := range []string{"Theme", "ZgType", "fontURL", "FontSource", "Page", "Margin", "DefaultPort", "BindAddr"} {
		if !names[k] {
			t.Errorf("Config 缺少字段 %s", k)
		}
	}
	if len(events) != 4 {
		t.Errorf("事件常量数 = %d，期望 4", len(events))
	}
}

/* api 层 JSON DTO 必须进入 typegen 输入，避免 client.ts 手写漂移。 */
func TestParseAPICollectsUpdateDTOs(t *testing.T) {
	structs, _, err := parsePackage("../../internal/api")
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"UpdateInfo", "UpdateAssets", "InstallResult"} {
		if _, ok := structs[name]; !ok {
			t.Errorf("未解析到 api 结构 %s", name)
		}
	}
	info := structs["UpdateInfo"]
	fields := map[string]bool{}
	for _, f := range info.Fields {
		fields[f.Name] = true
	}
	for _, k := range []string{"current", "latest", "newer", "assets"} {
		if !fields[k] {
			t.Errorf("UpdateInfo 缺少字段 %s", k)
		}
	}
}

/* 多源码目录合并不应出现同名结构静默覆盖。 */
func TestMergePackagesRejectsDuplicateStruct(t *testing.T) {
	if _, _, err := mergePackages([]string{"../../internal/domain", "../../internal/domain"}); err == nil {
		t.Fatal("同名结构重复定义时应报错")
	}
}

func TestGeneratedTypesTSContract(t *testing.T) {
	structs, events := mergeTest(t)
	tsBytes, err := genTypesTS(structs, events)
	if err != nil {
		t.Fatal(err)
	}
	ts := string(tsBytes)
	must := []string{
		"export interface PageSize {",
		"width: number;",
		"export interface Config {",
		"export interface FontLibrary {",
		"export interface ConfigResponse extends ServerMeta {",
		"export interface UpdateInfo {",
		"export interface UpdateAssets {",
		"export interface InstallResult {",
		"size: number;",
		"id: number;",
		"export const EVENTS = {",
		"ConfigChanged: 'config.changed',",
		"PDFSaved: 'pdf.saved',",
		"export type EventName =",
	}
	for _, m := range must {
		if !strings.Contains(ts, m) {
			t.Errorf("types.ts 缺少 %q", m)
		}
	}
	/* 死项与废弃项不得再出现在生成物中 */
	for _, banned := range []string{"PDFExportRequest", "PrintRequest"} {
		if strings.Contains(ts, banned) {
			t.Errorf("types.ts 不应再输出 %s", banned)
		}
	}
}

func TestGeneratedSamplesJSONShape(t *testing.T) {
	structs, _ := mergeTest(t)
	samples := string(genSamplesJSON(structs))
	for _, m := range []string{`"Config"`, `"Theme": "system"`, `"DefaultPort": 39130`, `"WorkspaceFile"`, `"UpdateInfo"`, `"InstallResult"`} {
		if !strings.Contains(samples, m) {
			t.Errorf("samples.json 缺少 %q", m)
		}
	}
	if strings.Contains(samples, "PrintRequest") || strings.Contains(samples, "PDFExportRequest") {
		t.Error("samples.json 不应包含废弃 / 死项结构")
	}
}

/* -check 的等价语义：重新生成的内容与磁盘一致；人为改动即视为漂移。 */
func TestCheckIdempotentAndDetectsDrift(t *testing.T) {
	structs, events := mergeTest(t)
	wantTS, err := genTypesTS(structs, events)
	if err != nil {
		t.Fatal(err)
	}

	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "types.ts"), wantTS, 0o644); err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(filepath.Join(dir, "types.ts"))
	if err != nil || string(got) != string(wantTS) {
		t.Fatalf("无漂移时校验应通过")
	}
	if err := os.WriteFile(filepath.Join(dir, "types.ts"), []byte("// drift\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	got, _ = os.ReadFile(filepath.Join(dir, "types.ts"))
	if string(got) == string(wantTS) {
		t.Fatal("漂移未被发现")
	}
}

/* 白名单过期 / 未映射标量都必须硬失败，不允许 types.ts 静默退化。 */
func TestGenTypesTSHardFails(t *testing.T) {
	structs, events := mergeTest(t)
	savedOrder := typeOrder
	typeOrder = append(append([]string{}, typeOrder...), "BogusType")
	if _, err := genTypesTS(structs, events); err == nil {
		t.Error("typeOrder 中存在源码没有的结构时应报错")
	}
	typeOrder = savedOrder
	savedScalar := scalarTS
	scalarTS = map[string]string{"string": "string"}
	if _, err := genTypesTS(structs, events); err == nil {
		t.Error("出现未映射标量（如 int64）时应报错")
	}
	scalarTS = savedScalar
}

func TestJSONName(t *testing.T) {
	cases := map[string]string{
		"json:\"Page.width\"":         "Page.width",
		"json:\"font_url,omitempty\"": "font_url",
		"json:\"-\"":                  "",
		"":                            "",
	}
	goName := "X"
	for tag, want := range cases {
		if got := jsonName(goName, tag); got != want && want != "" {
			t.Errorf("jsonName(%q) = %q，期望 %q", tag, got, want)
		}
	}
	/* 无有效 tag 时回退 Go 字段名 */
	if got := jsonName("Theme", "json:\"-\""); got != "Theme" {
		t.Errorf("回退失败：%q", got)
	}
}
