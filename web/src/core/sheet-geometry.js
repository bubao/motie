/**
 * 预览几何与编辑导航的纯函数（从 Preview.jsx 抽出）。
 *
 * 组件只负责状态、DOM 与事件绑定；毫米换算、缩放步长、可见页判定、格位查找 /
 * 下一可编辑格等计算集中在此，便于单测与复用。无 React / DOM 依赖。
 */

/* 预览按 96dpi 真实像素：毫米 → px */
export const PX_PER_MM = 96 / 25.4;

export const mmNum = (value) => (Number(value) || 0) * PX_PER_MM;
export const mmPx = (value) => Math.round(mmNum(value)) + 'px';
/* 格宽向下取整：保证 cols × 格宽 ≤ 容器宽，避免末格被挤折行 */
export const mmFloorPx = (value) => Math.floor(mmNum(value)) + 'px';

/* 元信息日期（T2.2）：YYYY-MM-DD，屏幕 / 打印 / PDF 一致 */
export function dateStamp(d) {
	function pad(n) { return (n < 10 ? '0' : '') + n; }
	return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

/* 按需渲染（T2.4）：构造「全部页已渲染」标记 */
export function allRendered(n) {
	var out = {};
	for (var i = 0; i < n; i++) out[i] = true;
	return out;
}

/* 静态笔顺（B4）：字形数据 1024 参考框 → 格内位置。
 * 字形区域按 CharScale 居中（与字体渲染口径一致），medians 中点落入其中。
 * 注意：hanzi-writer 的 medians 是 y 向上坐标系，屏幕 / 打印 y 向下，需翻转。 */
export function strokePos(m, scale) {
	var s = Number(scale) || 0.725;
	return { x: (1 - s) / 2 + m.x * s, y: (1 - s) / 2 + (1 - m.y) * s };
}

/* ---- 屏幕缩放（只影响屏幕预览；打印 / PDF 始终真实纸张尺寸） ---- */

export const ZOOM_MIN = 0.3;
export const ZOOM_MAX = 2.5;
export const ZOOM_STEP = 0.1;

export const clampZoom = (v) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, v));

/* 手动缩放步进到「百分位对齐」的下一档（组件据此切换 manual 模式） */
export const nextZoom = (scale, delta) => clampZoom(Math.round((scale + delta) * 100) / 100);

/* 每页之间的屏幕间距（px）：须与 web/src/styles/main.scss .rp-page{margin-bottom} 保持一致 */
export const PAGE_GAP_PX = 20;

/* 当前视口内的页：.rp-page 非末页带 PAGE_GAP_PX 页间距，分页几何必须计入
 * （否则 afterprint 恢复按需渲染时会误判可见页 → 空白页）。
 * pageH ≤ 0（版式未就绪）时退回只渲染首页。 */
export function computeVisiblePages(options) {
	var pageCount = options.pageCount;
	var pageH = options.pageH;
	var view = options.view;
	var top = options.top;
	if (!(pageH > 0)) return { 0: true };
	var stride = pageH + PAGE_GAP_PX;
	var bottom = top + (view > 0 ? view : pageH);
	var out = {};
	for (var i = 0; i < pageCount; i++) {
		var start = i * stride;
		if (start + pageH > top && start < bottom) out[i] = true;
	}
	return out;
}

/* 控笔（C1）/ 笔画：汉字总数按版面图案格数计（其余模式用 ContentModel.total） */
export function countModeCells(layout) {
	var n = 0;
	layout.pages.forEach(function (page) {
		page.lines.forEach(function (line) {
			if (line.eng) return;
			line.cells.forEach(function (c) { if (c.role !== 'blank') n++; });
		});
	});
	return n;
}

/* 按需查找格子（P3-13）：index 为全局汉字序号，与 ContentModel.replaceHanAt 的编号一致。 */
export function findCellByKey(layout, key) {
	var n = 0;
	for (var p = 0; p < layout.pages.length; p++) {
		var page = layout.pages[p];
		for (var r = 0; r < page.lines.length; r++) {
			var line = page.lines[r];
			/* english：词单元行——逐字母编号（与 replaceCharAt 的字母序号一致） */
			if (line.words && line.words.length) {
				for (var wi = 0; wi < line.words.length; wi++) {
					var eword = line.words[wi];
					if (eword.role === 'blank') continue;
					for (var ci = 0; ci < eword.chars.length; ci++) {
						var eindex = n;
						n++;
						var ekey = p + '-' + r + '-' + wi + '-' + ci;
						if (ekey === key) return { key: key, index: eindex, char: eword.chars[ci], role: eword.role, kind: 'text' };
					}
				}
				continue;
			}
			for (var c = 0; c < line.cells.length; c++) {
				var cell = line.cells[c];
				var index = n;
				if (cell.role !== 'blank') n++;
				if (p + '-' + r + '-' + c === key) {
					/* 单元重复：渲染副本与源内容一对多，用 src 回溯源字序号 */
					return { key: key, index: cell.src != null ? cell.src : index, char: cell.char, role: cell.role, kind: cell.kind || 'text' };
				}
			}
		}
	}
	return null;
}

/* 跳到下一个可编辑格（跳过空格占位 / 补满空临格）；找不到来源格时跳到首个可编辑格 */
export function nextEditableKey(layout, fromKey) {
	var firstEditable = null;
	var seen = false;
	for (var p = 0; p < layout.pages.length; p++) {
		var page = layout.pages[p];
		for (var r = 0; r < page.lines.length; r++) {
			var line = page.lines[r];
			/* english：词单元行——逐字母取下一个可编辑位 */
			if (line.words && line.words.length) {
				for (var wi = 0; wi < line.words.length; wi++) {
					var eword = line.words[wi];
					if (eword.role === 'blank') continue;
					for (var ci = 0; ci < eword.chars.length; ci++) {
						var ekey = p + '-' + r + '-' + wi + '-' + ci;
						if (firstEditable === null) firstEditable = ekey;
						if (seen) return ekey;
						if (ekey === fromKey) seen = true;
					}
				}
				continue;
			}
			for (var c = 0; c < line.cells.length; c++) {
				var key = p + '-' + r + '-' + c;
				var cell = line.cells[c];
				var role = cell.role;
				/* 剪影格（控笔 / 笔画）不可编辑，不参与「下一个可编辑格」 */
				if (role !== 'blank' && cell.kind !== 'control' && cell.kind !== 'stroke') {
					if (firstEditable === null) firstEditable = key;
					if (seen) return key;
				}
				if (key === fromKey) seen = true;
			}
		}
	}
	return seen ? null : firstEditable;
}
