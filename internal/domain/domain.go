// Package domain 定义桌面版的领域契约：DTO（typegen 输入）与 SSE 事件常量。
// JSON tag 与前端 zitie.config 键名保持一致（ZgType / fontURL / FontSource ...），
// 使 Go 内核与 web/src 共享同一套配置词汇，ipc 客户端可无映射透传。
package domain

/* ---------- 事件常量（kebab-case；前后端镜像同步） ----------
 * config.changed：内核保存配置后广播，前端 SSE 已消费（applyRemotePrefs）；
 * file.saved / font.added / pdf.saved：服务端在对应动作后发布，多窗口同步预留，
 * 当前前端仅登记监听、无 UI 消费。新增事件必须同步 typegen 产物与测试清单。 */

const (
	EventConfigChanged = "config.changed"
	EventFileSaved     = "file.saved"
	EventFontAdded     = "font.added"
	EventPDFSaved      = "pdf.saved"
)

// Events 全部事件名，供测试与前端订阅列表校验唯一性。
var Events = []string{
	EventConfigChanged,
	EventFileSaved,
	EventFontAdded,
	EventPDFSaved,
}

/* ---------- 纸张与边距（mm，与 sheet-layout 内置默认一致） ---------- */

/* 嵌套键小写（width/height ...），外层 Config 用 json:"Page"/"Margin"，
 * 序列化结构与前端 zitie.config 的 Page/Margin 对象完全一致。 */
type PageSize struct {
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

type Margin struct {
	Top    float64 `json:"top"`
	Right  float64 `json:"right"`
	Bottom float64 `json:"bottom"`
	Left   float64 `json:"left"`
}

/* ---------- 字体来源：default 系统默认 / url 网络地址 / local 本地字体 ---------- */

type FontSource struct {
	Type string `json:"type"`
	URL  string `json:"url,omitempty"`
	ID   string `json:"id,omitempty"`
}

/* ---------- 用户偏好 SSOT（JSON 落盘于 os.UserConfigDir()/motie/config.json） ---------- */

type Config struct {
	Theme        string     `json:"Theme"`
	Template     string     `json:"Template"`
	ZgType       string     `json:"ZgType"`
	InkColor     string     `json:"InkColor"`
	InkAlpha     float64    `json:"InkAlpha"`
	FontWeight   string     `json:"FontWeight"`
	FontURL      string     `json:"fontURL"` /* 小写：与 web/src/core/config.js 的 ConfigSchema / PREFS_KEYS / localStorage 主链一致 */
	FontSource   FontSource `json:"FontSource"`
	ResourceMode string     `json:"ResourceMode"`
	Page         PageSize   `json:"Page"`
	Margin       Margin     `json:"Margin"`
	DefaultPort  int        `json:"DefaultPort"`
	BindAddr     string     `json:"BindAddr"`
}

/* ---------- 服务元信息（单实例探测：GET /api/config 的 app == "motie"） ---------- */

type ServerMeta struct {
	App     string `json:"app"`
	Version string `json:"version,omitempty"`
	Port    int    `json:"port"`
}

// ConfigResponse 是 GET /api/config 的响应体。
type ConfigResponse struct {
	ServerMeta
	Config Config `json:"config"`
}

/* ---------- 工作区文件 ---------- */

type WorkspaceFile struct {
	Path    string `json:"path"`
	Content string `json:"content"`
	/* RFC3339 字符串，避免 typegen 处理 time.Time */
	ModTime string `json:"mod_time"`
}

/* ---------- 字体库条目（仅名称入库；系统字体不复制文件） ----------
 * 用户字体：ID 定位文件与 @font-face 地址，Size/CreatedAt 供界面展示；
 * 系统字体：只有 Name/Source，不落盘。 */

type FontEntry struct {
	ID        string   `json:"id,omitempty"`
	Name      string   `json:"name"`
	Source    string   `json:"source"` // system / user
	Path      string   `json:"path,omitempty"`
	Size      int64    `json:"size,omitempty"`
	Tags      []string `json:"tags,omitempty"` // 个人字体分类（仅用户字体）
	CreatedAt string   `json:"created_at,omitempty"`
	Enabled   bool     `json:"enabled"`
}

/* ---------- 字体库总览（GET /api/fonts） ---------- */

type FontLibrary struct {
	System []FontEntry `json:"system"`
	User   []FontEntry `json:"user"`
}

/* ---------- 字帖索引条目（SQLite documents 表一行；内容仍存 workspace/*.md|txt） ---------- */

type DocumentEntry struct {
	ID        int64  `json:"id"`
	Path      string `json:"path"` // workspace 内相对路径
	Title     string `json:"title"`
	Chars     int    `json:"chars"`
	Favorite  bool   `json:"favorite"`
	Archived  bool   `json:"archived,omitempty"`
	CreatedAt string `json:"created_at"` // RFC3339
	UpdatedAt string `json:"updated_at"` // RFC3339
}

/* ---------- 字体文件大小上限（与前端 FontManager MAX_FONT_SIZE 一致） ---------- */

const MaxFontFileSize = 20 * 1024 * 1024

/* MaxPDFSize：单次导出的总体积上限（多页 JPEG 上传 + Go 生成的 PDF），留足千页级余量。 */
const MaxPDFSize = 256 * 1024 * 1024

/* MaxWorkspaceFileSize：单个工作区内容源（PUT /api/files 的 txt / md JSON）体积上限。 */
const MaxWorkspaceFileSize = 16 * 1024 * 1024

/* MaxConfigPatchSize：设置保存 patch（PUT /api/config）体积上限，远大于实际配置体积。 */
const MaxConfigPatchSize = 1 * 1024 * 1024

/* ---------- PDF / 打印（PDF 由 Go 组装页面图像生成；打印仍由前端面板承接） ---------- */

/*
PrintRequest 已废弃（deprecated）：打印由前端 web/src/usePrint.js 直接承接
（window.print / 原生壳 webkit 消息桥），不走 REST；PDF 导出走 multipart
POST /api/pdf/build。保留该结构仅为兼容历史引用，typegen 不再输出
（见 cmd/typegen 的 typeOrder）；新代码请勿使用。
*/
type PrintRequest struct {
	HTML string `json:"html"`
}
