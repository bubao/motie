/**
 * 字体管理的纯规则（从 FontManager.jsx 抽出）。
 *
 * 组件只负责状态、IPC / IndexedDB 与渲染；标签解析、筛选排序、当前来源文案、
 * 导入校验、发布文件名派生等无副作用计算集中在此，便于单测。
 * 上限值与 Go 端 fonts 服务保持一致（见 internal/api 的字体处理器）。
 */

/* 本地字体可导入的扩展名 */
export const FONT_EXT_RE = /\.(ttf|otf|woff2?)$/i;
/* 单文件体积上限 */
export const MAX_FONT_SIZE = 20 * 1024 * 1024;
/* 展示名长度上限 */
export const MAX_NAME = 30;
/* 标签上限与 Go 端 maxTagRunes/maxFontTags 一致 */
export const FONT_TAG_LIMITS = { per: 20, total: 8 };

/* Blob MIME → 发布扩展名 */
export const FONT_TYPE_EXT = {
	'font/ttf': '.ttf',
	'font/otf': '.otf',
	'font/woff': '.woff',
	'font/woff2': '.woff2'
};

/* 解析标签输入：中 / 英文逗号、空白分隔；截断到总条数与单条长度上限 */
export function parseTags(text) {
	return String(text || '')
		.split(/[,，\s]+/)
		.map(function (t) { return t.trim(); })
		.filter(Boolean)
		.slice(0, FONT_TAG_LIMITS.total)
		.map(function (t) { return t.slice(0, FONT_TAG_LIMITS.per); });
}

/* 标签筛选后的全部标签（去重，按出现顺序） */
export function collectTags(fonts) {
	var seen = {};
	var out = [];
	fonts.forEach(function (f) {
		(f.tags || []).forEach(function (t) {
			if (!seen[t]) { seen[t] = true; out.push(t); }
		});
	});
	return out;
}

/* 搜索 + 排序后的可见列表：sortBy = user（导入序）/ name / size / enabled */
export function filterAndSortFonts(fonts, options) {
	var q = String(options.q || '').trim().toLowerCase();
	var tagFilter = options.tagFilter;
	var sortBy = options.sortBy;
	var list = fonts.filter(function (f) {
		if (tagFilter && (f.tags || []).indexOf(tagFilter) < 0) return false;
		if (!q) return true;
		return f.name.toLowerCase().indexOf(q) >= 0;
	});
	var sorted = list.slice();
	if (sortBy === 'name') {
		sorted.sort(function (a, b) { return a.name.localeCompare(b.name, 'zh'); });
	} else if (sortBy === 'size') {
		sorted.sort(function (a, b) { return (b.size || 0) - (a.size || 0); });
	} else if (sortBy === 'enabled') {
		sorted.sort(function (a, b) { return ((b.disabled ? 0 : 1) - (a.disabled ? 0 : 1)) || a.name.localeCompare(b.name, 'zh'); });
	}
	return sorted;
}

/* 当前生效来源的展示名与分组标签（FontCurrent 消费） */
export function fontSourceInfo(source, fonts) {
	var current = source || { type: 'default' };
	if (current.type === 'local') {
		var hit = fonts.filter(function (f) { return f.id === current.id; })[0];
		return { name: hit ? hit.name : '本地字体', tag: '本地' };
	}
	if (current.type === 'system') return { name: current.name || '系统字体', tag: '系统' };
	if (current.type === 'url') return { name: '网络字体', tag: '网络' };
	return { name: '系统默认字体', tag: '系统' };
}

/* 预览字样输入框的字体栈：默认系统楷体；系统 / 本地 / 网络走注入 */
export function previewFontStack(source) {
	var s = source || { type: 'default' };
	if (s.type === 'system' && s.name) return "'" + s.name + "', var(--font-kai)";
	return s.type === 'default' ? 'var(--font-kai)' : "'ziti', var(--font-kai)";
}

/* 导入前校验（online / browser 两条分支同口径）：仅扩展名与体积 */
export function validateFontFile(name, size) {
	if (!FONT_EXT_RE.test(String(name || ''))) return { ok: false, reason: '格式不支持' };
	if (Number(size) > MAX_FONT_SIZE) return { ok: false, reason: '超过 20MB' };
	return { ok: true };
}

/* 发布到服务端 font/ 的文件名：取自展示名（非法字符转 _），回退用 id，限长 40 */
export function publishFileName(fontName, fontId, blobType) {
	var ext = blobType && FONT_TYPE_EXT[blobType] ? FONT_TYPE_EXT[blobType] : '.ttf';
	var fromName = String(fontName || '').trim().replace(/[^A-Za-z0-9._-]/g, '_').replace(/\.[A-Za-z0-9]+$/, '');
	if (!fromName || /^_+$/.test(fromName)) fromName = String(fontId || 'font').replace(/[^A-Za-z0-9._-]/g, '');
	var base = (fromName || 'font').slice(0, 40);
	return base + ext;
}
