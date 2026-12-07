// Command typegen 用 go/ast 解析 Go 包的 DTO 与事件常量，
// 生成 web/src/generated/types.ts（前后端共享契约）与 samples.json。
//
// 源码目录可重复（-src），默认 internal/domain + internal/api：领域契约与
// api 层 JSON DTO 合并到同一份产物。只有列入 typeOrder 的结构会输出，
// 包内其它类型（Server / Deps / Updater 等内部实现）不参与。
//
// 用法：
//
//	go run ./cmd/typegen                       # 写入 generated 文件
//	go run ./cmd/typegen -check                # 只读校验漂移（CI / 验收用）
//	go run ./cmd/typegen -src internal/domain -src internal/api
package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"motie/internal/config"
)

var (
	checkOnly = flag.Bool("check", false, "只读校验已生成文件是否漂移")
	outDir    = flag.String("out", defaultOutDir(), "生成目录（web/src/generated）")
)

// srcList 是可重复的 -src：首次 Set 时丢弃默认值，之后逐次追加。
type srcList struct {
	paths []string
	set   bool
}

func (s *srcList) String() string { return strings.Join(s.paths, ",") }

func (s *srcList) Set(v string) error {
	if strings.TrimSpace(v) == "" {
		return fmt.Errorf("空的源码目录")
	}
	if !s.set {
		s.paths = nil
		s.set = true
	}
	s.paths = append(s.paths, v)
	return nil
}

/* 默认解析领域契约 + api 层 DTO；可用 -src 覆盖（可重复）。 */
var srcs = srcList{paths: []string{"internal/domain", "internal/api"}}

func init() {
	flag.Var(&srcs, "src", "Go 源码目录（可重复，默认 internal/domain,internal/api）")
}

func defaultOutDir() string {
	wd, err := os.Getwd()
	if err != nil {
		return "web/src/generated"
	}
	return filepath.Join(wd, "web", "src", "generated")
}

/* ---------- ast 解析 ---------- */

type fieldInfo struct {
	Name string // TS 属性名（json tag 首段；无 tag 用 Go 字段名）
	Type string // Go 类型表达式（源码形态）
	Anon string // 匿名嵌入字段（如 ServerMeta）
}

type structInfo struct {
	Name   string
	Fields []fieldInfo
}

type eventConst struct {
	GoName string // EventConfigChanged
	Value  string // config.changed
}

/* parsePackage 解析单个 Go 包目录的全部 struct 与 Event* 常量。 */
func parsePackage(srcDir string) (map[string]structInfo, []eventConst, error) {
	fset := token.NewFileSet()
	pkgs, err := parser.ParseDir(fset, srcDir, nil, 0)
	if err != nil {
		return nil, nil, fmt.Errorf("解析 %s：%w", srcDir, err)
	}
	structs := map[string]structInfo{}
	var events []eventConst

	for _, pkg := range pkgs {
		for _, file := range pkg.Files {
			ast.Inspect(file, func(n ast.Node) bool {
				switch x := n.(type) {
				case *ast.TypeSpec:
					st, ok := x.Type.(*ast.StructType)
					if !ok {
						return true
					}
					si := structInfo{Name: x.Name.Name}
					for _, f := range st.Fields.List {
						tag := ""
						if f.Tag != nil {
							tag = strings.Trim(f.Tag.Value, "`")
						}
						if len(f.Names) == 0 { // 匿名嵌入
							si.Fields = append(si.Fields, fieldInfo{Anon: exprString(f.Type)})
							continue
						}
						name := jsonName(f.Names[0].Name, tag)
						si.Fields = append(si.Fields, fieldInfo{Name: name, Type: exprString(f.Type)})
					}
					structs[si.Name] = si
				case *ast.ValueSpec:
					for i, v := range x.Values {
						lit, ok := v.(*ast.BasicLit)
						if !ok || lit.Kind != token.STRING || i >= len(x.Names) {
							continue
						}
						goName := x.Names[i].Name
						if !strings.HasPrefix(goName, "Event") {
							continue
						}
						events = append(events, eventConst{
							GoName: goName,
							Value:  strings.Trim(lit.Value, `"`),
						})
					}
				}
				return true
			})
		}
	}
	sort.Slice(events, func(i, j int) bool { return events[i].GoName < events[j].GoName })
	return structs, events, nil
}

/* jsonName 取 tag 中 json:"..." 的名字；缺省回退 Go 字段名。 */
func jsonName(goName, tag string) string {
	for _, part := range strings.FieldsFunc(tag, func(r rune) bool { return r == ' ' }) {
		if strings.HasPrefix(part, "json:") {
			v := strings.Trim(strings.TrimPrefix(part, "json:"), `"`)
			v = strings.Split(v, ",")[0]
			if v != "" && v != "-" {
				return v
			}
		}
	}
	return goName
}

func exprString(e ast.Expr) string {
	var b bytes.Buffer
	_ = formatNode(&b, e)
	return b.String()
}

func formatNode(b *bytes.Buffer, e ast.Expr) error {
	switch x := e.(type) {
	case *ast.Ident:
		b.WriteString(x.Name)
	case *ast.StarExpr:
		b.WriteByte('*')
		return formatNode(b, x.X)
	case *ast.SelectorExpr:
		if x.X != nil {
			if id, ok := x.X.(*ast.Ident); ok {
				b.WriteString(id.Name + ".")
			}
		}
		b.WriteString(x.Sel.Name)
	case *ast.ArrayType:
		if x.Len == nil {
			b.WriteString("[]")
		} else {
			fmt.Fprintf(b, "[%v]", x.Len)
		}
		return formatNode(b, x.Elt)
	case *ast.MapType:
		b.WriteString("map[")
		if err := formatNode(b, x.Key); err != nil {
			return err
		}
		b.WriteString("]")
		return formatNode(b, x.Value)
	default:
		return fmt.Errorf("不支持的类型表达式 %T", e)
	}
	return nil
}

/* ---------- TS 生成 ---------- */

var scalarTS = map[string]string{
	"string":  "string",
	"int":     "number",
	"int64":   "number",
	"float64": "number",
	"bool":    "boolean",
}

func tsType(goType string, structs map[string]structInfo) string {
	if t, ok := scalarTS[goType]; ok {
		return t
	}
	if strings.HasPrefix(goType, "*") {
		return tsType(strings.TrimPrefix(goType, "*"), structs)
	}
	if strings.HasPrefix(goType, "[]") {
		return tsType(strings.TrimPrefix(goType, "[]"), structs) + "[]"
	}
	if _, ok := structs[goType]; ok {
		return goType
	}
	return "unknown /* " + goType + " */"
}

/* emitInterface 生成单个 interface；匿名嵌入输出为 extends。 */
func emitInterface(sb *strings.Builder, si structInfo, structs map[string]structInfo) {
	var embeds []string
	for _, f := range si.Fields {
		if f.Anon != "" {
			embeds = append(embeds, f.Anon)
		}
	}
	fmt.Fprintf(sb, "export interface %s", si.Name)
	if len(embeds) > 0 {
		fmt.Fprintf(sb, " extends %s", strings.Join(embeds, ", "))
	}
	sb.WriteString(" {\n")
	for _, f := range si.Fields {
		if f.Anon != "" {
			continue
		}
		opt := ""
		fmt.Fprintf(sb, "\t%s%s: %s;\n", f.Name, opt, tsType(f.Type, structs))
	}
	sb.WriteString("}\n\n")
}

/* typeOrder 是输出白名单与顺序：被依赖的嵌套结构在前。
 * domain 段为配置 / 文件 / 字体 / 字帖契约，api 段为更新契约。
 * 不在此清单中的类型（含已废弃的 PrintRequest、从未存在的 PDFExportRequest）不输出。 */
var typeOrder = []string{
	/* internal/domain */
	"PageSize", "Margin", "FontSource", "Config", "ServerMeta", "WorkspaceFile",
	"FontEntry", "DocumentEntry", "FontLibrary", "ConfigResponse",
	/* internal/api（更新检查 / 安装） */
	"UpdateInfo", "UpdateAssets", "InstallResult", "UpdateHistoryEntry",
}

func genTypesTS(structs map[string]structInfo, events []eventConst) ([]byte, error) {
	var sb strings.Builder
	sb.WriteString("// 由 cmd/typegen 从 internal/domain + internal/api 生成，请勿手改（修改 Go 结构后运行 go run ./cmd/typegen）。\n")
	sb.WriteString("// 契约镜像：zitie.config 键名（Page/Margin/FontSource 为嵌套对象）。\n\n")
	for _, name := range typeOrder {
		si, ok := structs[name]
		if !ok {
			/* 白名单过期：名字写错 / 结构已删时不再静默跳过，否则契约会悄悄缺接口 */
			return nil, fmt.Errorf("typeOrder 中的 %s 在源码中不存在（白名单与 Go 结构已漂移）", name)
		}
		emitInterface(&sb, si, structs)
	}
	if len(events) > 0 {
		sb.WriteString("export const EVENTS = {\n")
		for _, e := range events {
			short := strings.TrimPrefix(e.GoName, "Event")
			fmt.Fprintf(&sb, "\t%s: '%s',\n", short, e.Value)
		}
		sb.WriteString("} as const;\n\n")
		sb.WriteString("export type EventName = typeof EVENTS[keyof typeof EVENTS];\n")
	}
	out := []byte(sb.String())
	/* 未映射的标量 / 未入白名单的嵌套结构在 tsType 里会退化为带注释的 unknown 字面量；
	 * 生成期直接扫描该标记并硬失败，避免 types.ts 悄悄出现 any 化字段。 */
	if i := bytes.Index(out, []byte("unknown /*")); i >= 0 {
		end := bytes.Index(out[i:], []byte("*/"))
		got := string(out[i:])
		if end >= 0 {
			got = string(out[i : i+end+2])
		}
		return nil, fmt.Errorf("types.ts 出现未映射类型 %s：请补 scalarTS 映射或把该结构加入 typeOrder", got)
	}
	return out, nil
}

/* ---------- JSON 样本 ---------- */

func sampleValue(name string, structs map[string]structInfo) any {
	if v, ok := sampleOverrides[name]; ok {
		return v
	}
	si, ok := structs[name]
	if !ok {
		return map[string]any{}
	}
	// 零值样本（由调用方决定是否替换）
	obj := map[string]any{}
	for _, f := range si.Fields {
		if f.Anon != "" {
			continue
		}
		obj[f.Name] = zeroOf(tsType(f.Type, structs))
	}
	return obj
}

func zeroOf(ts string) any {
	switch ts {
	case "string":
		return ""
	case "number":
		return 0
	case "boolean":
		return false
	default:
		if strings.HasSuffix(ts, "[]") {
			return []any{}
		}
		return map[string]any{}
	}
}

var sampleOverrides = map[string]any{
	"Config": config.DefaultConfig(),
}

/* genSamplesJSON 只取 typeOrder 中存在的结构，避免内部实现类型混入样本。 */
func genSamplesJSON(structs map[string]structInfo) []byte {
	names := make([]string, 0, len(typeOrder))
	for _, n := range typeOrder {
		if _, ok := structs[n]; ok {
			names = append(names, n)
		}
	}
	sort.Strings(names)
	all := map[string]any{}
	for _, n := range names {
		all[n] = sampleValue(n, structs)
	}
	data, _ := json.MarshalIndent(all, "", "  ")
	return append(data, '\n')
}

/* ---------- 跨端常量镜像（meta.json） ---------- */

/* genMetaJSON 输出运行期常量：供 vite dev 代理、前端探测默认端口与内核标识共用，
 * 替代原先 vite.config.mjs 用正则从 Go 源码抠端口的做法（Go 侧注释 / 声明顺序一变即取错）。
 * Swift 壳无法在编译期读本文件，其默认地址仍写字面量，由 internal/config/server_port_parity_test.go
 * 断言三端同值（见该测试注释）。 */
func genMetaJSON() []byte {
	meta := map[string]any{
		"appName":     config.AppName(),
		"defaultPort": config.DefaultPort,
		"bindAddr":    config.DefaultBind,
	}
	data, _ := json.MarshalIndent(meta, "", "  ")
	return append(data, '\n')
}

/* ---------- 主流程 ---------- */

/* mergePackages 合并多个源码目录的解析结果；同名结构视为配置错误（不静默覆盖）。 */
func mergePackages(dirs []string) (map[string]structInfo, []eventConst, error) {
	all := map[string]structInfo{}
	var events []eventConst
	for _, dir := range dirs {
		structs, evs, err := parsePackage(dir)
		if err != nil {
			return nil, nil, err
		}
		for name, si := range structs {
			if _, dup := all[name]; dup {
				return nil, nil, fmt.Errorf("结构 %s 在多个源码目录中重复定义（%s）", name, dir)
			}
			all[name] = si
		}
		events = append(events, evs...)
	}
	return all, events, nil
}

func main() {
	flag.Parse()
	structs, events, err := mergePackages(srcs.paths)
	if err != nil {
		fmt.Fprintln(os.Stderr, "typegen:", err)
		os.Exit(1)
	}
	typesTS, err := genTypesTS(structs, events)
	if err != nil {
		fmt.Fprintln(os.Stderr, "typegen:", err)
		os.Exit(1)
	}
	samples := genSamplesJSON(structs)
	meta := genMetaJSON()

	if *checkOnly {
		drifted := false
		for name, want := range map[string][]byte{"types.ts": typesTS, "samples.json": samples, "meta.json": meta} {
			got, err := os.ReadFile(filepath.Join(*outDir, name))
			if err != nil {
				fmt.Fprintf(os.Stderr, "typegen: -check 读取 %s 失败：%v\n", name, err)
				drifted = true
				continue
			}
			if !bytes.Equal(got, want) {
				fmt.Fprintf(os.Stderr, "typegen: %s 与 Go 源码漂移，请运行 go run ./cmd/typegen\n", name)
				drifted = true
			}
		}
		if drifted {
			os.Exit(1)
		}
		fmt.Println("typegen: -check 通过（types.ts / samples.json / meta.json 无漂移）")
		return
	}

	if err := os.MkdirAll(*outDir, 0o755); err != nil {
		fmt.Fprintln(os.Stderr, "typegen:", err)
		os.Exit(1)
	}
	for name, data := range map[string][]byte{"types.ts": typesTS, "samples.json": samples, "meta.json": meta} {
		if err := os.WriteFile(filepath.Join(*outDir, name), data, 0o644); err != nil {
			fmt.Fprintf(os.Stderr, "typegen: 写 %s：%v\n", name, err)
			os.Exit(1)
		}
	}
	fmt.Printf("typegen: 已生成 %s/types.ts、%s/samples.json 与 %s/meta.json\n", *outDir, *outDir, *outDir)
}
