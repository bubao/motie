/**
 * core/sheet-geometry 纯函数回归（Preview 抽取后的行为等价守护）。
 */
import { describe, it, expect } from 'vitest';
import {
	PX_PER_MM, mmNum, mmPx, mmFloorPx, dateStamp, allRendered, strokePos,
	ZOOM_MIN, ZOOM_MAX, ZOOM_STEP, clampZoom, nextZoom, PAGE_GAP_PX,
	computeVisiblePages, countModeCells, findCellByKey, nextEditableKey
} from '../web/src/core/index.js';

/* 构造最小版式：pages[].lines[] 为普通行（cells）或 english 词行（words） */
function hanLine(cells) {
	return { eng: false, cells: cells };
}
function engLine(words) {
	return { eng: true, words: words };
}
function layoutOf(pages) {
	return { pages: pages, gridMm: 20, ratio: 1, gapMm: 5, cellGapMm: 1, cols: 8, pageTitleScale: 42 };
}

const layout = layoutOf([
	{
		title: '第一页', srcFrom: 0, srcTo: 2,
		lines: [
			hanLine([
				{ role: 'model', char: '天', kind: 'han' },
				{ role: 'blank', kind: 'blank' },
				{ role: 'trace', char: '地', src: 9, kind: 'han' }
			]),
			engLine([{ role: 'model', chars: ['H', 'i'], offset: 0 }])
		]
	},
	{
		title: '', srcFrom: 3, srcTo: 4,
		lines: [hanLine([{ role: 'model', char: '一', kind: 'han' }, { role: 'model', char: '二', kind: 'han' }])]
	}
]);

describe('core/sheet-geometry：毫米换算', function () {
	it('按 96dpi 换算并区分 round / floor', function () {
		expect(PX_PER_MM).toBeCloseTo(96 / 25.4, 10);
		expect(mmNum(210)).toBeCloseTo(793.7007874, 6);
		expect(mmPx(210)).toBe('794px');
		expect(mmFloorPx(210)).toBe('793px');
		expect(mmFloorPx(25.4)).toBe('96px');
		expect(mmPx('abc')).toBe('0px'); /* 非法值按 0 处理 */
	});
});

describe('core/sheet-geometry：杂项纯函数', function () {
	it('dateStamp 输出 YYYY-MM-DD（本地时区）', function () {
		expect(dateStamp(new Date(2026, 11, 3))).toBe('2026-12-03');
		expect(dateStamp(new Date(2026, 0, 9))).toBe('2026-01-09');
	});

	it('allRendered 标记全部页', function () {
		expect(allRendered(3)).toEqual({ 0: true, 1: true, 2: true });
		expect(allRendered(0)).toEqual({});
	});

	it('strokePos 翻转 y 轴并按 CharScale 居中', function () {
		expect(strokePos({ x: 0, y: 1 }, 0.5)).toEqual({ x: 0.25, y: 0.25 });
		expect(strokePos({ x: 0.5, y: 0.5 }, 1)).toEqual({ x: 0.5, y: 0.5 });
		/* 非法缩放退回默认 0.725 */
		expect(strokePos({ x: 0, y: 0 }, 'abc').x).toBeCloseTo(0.1375, 6);
	});
});

describe('core/sheet-geometry：缩放', function () {
	it('常量与 ui/ZoomBar 契约一致', function () {
		expect(ZOOM_MIN).toBe(0.3);
		expect(ZOOM_MAX).toBe(2.5);
		expect(ZOOM_STEP).toBe(0.1);
	});

	it('clampZoom 收敛到范围内', function () {
		expect(clampZoom(10)).toBe(ZOOM_MAX);
		expect(clampZoom(0.05)).toBe(ZOOM_MIN);
		expect(clampZoom(1.4)).toBe(1.4);
	});

	it('nextZoom 百分位对齐且边界不再变化', function () {
		expect(nextZoom(1, ZOOM_STEP)).toBe(1.1);
		expect(nextZoom(1, -ZOOM_STEP)).toBe(0.9);
		expect(nextZoom(ZOOM_MAX, ZOOM_STEP)).toBe(ZOOM_MAX);
		expect(nextZoom(ZOOM_MIN, -ZOOM_STEP)).toBe(ZOOM_MIN);
	});
});

describe('core/sheet-geometry：可见页判定', function () {
	it('计入页间距：视口跨页时返回相交页集合', function () {
		/* stride = 100 + 20；top=0, view=150 → 第 0、1 页相交 */
		expect(computeVisiblePages({ pageCount: 3, pageH: 100, view: 150, top: 0 })).toEqual({ 0: true, 1: true });
		/* top=120, view=100 → 仅第 1 页 */
		expect(computeVisiblePages({ pageCount: 3, pageH: 100, view: 100, top: 120 })).toEqual({ 1: true });
	});

	it('版式未就绪（pageH≤0）退回只渲染首页', function () {
		expect(computeVisiblePages({ pageCount: 3, pageH: 0, view: 150, top: 0 })).toEqual({ 0: true });
	});

	it('PAGE_GAP_PX 与 web/src/styles 的 .rp-page 间距一致', function () {
		expect(PAGE_GAP_PX).toBe(20);
	});
});

describe('core/sheet-geometry：格位查找与导航', function () {
	it('countModeCells 跳过 english 行与空临格', function () {
		expect(countModeCells(layout)).toBe(4);
	});

	it('findCellByKey 编号与 ContentModel.replaceHanAt 口径一致', function () {
		expect(findCellByKey(layout, '0-0-0')).toEqual({ key: '0-0-0', index: 0, char: '天', role: 'model', kind: 'han' });
		/* 空临格不计入全局序号 */
		expect(findCellByKey(layout, '0-0-1')).toEqual({ key: '0-0-1', index: 1, char: undefined, role: 'blank', kind: 'blank' });
		/* 单元重复：src 回溯源字序号 */
		expect(findCellByKey(layout, '0-0-2')).toEqual({ key: '0-0-2', index: 9, char: '地', role: 'trace', kind: 'han' });
		/* english：逐字母编号 */
		expect(findCellByKey(layout, '0-1-0-0')).toEqual({ key: '0-1-0-0', index: 2, char: 'H', role: 'model', kind: 'text' });
		expect(findCellByKey(layout, '0-1-0-1')).toEqual({ key: '0-1-0-1', index: 3, char: 'i', role: 'model', kind: 'text' });
		expect(findCellByKey(layout, '1-0-0')).toEqual({ key: '1-0-0', index: 4, char: '一', role: 'model', kind: 'han' });
		expect(findCellByKey(layout, '9-9-9')).toBeNull();
	});

	it('nextEditableKey 跳过占位并在末尾停留', function () {
		expect(nextEditableKey(layout, '0-0-0')).toBe('0-0-2');
		expect(nextEditableKey(layout, '0-0-1')).toBe('0-0-2');
		expect(nextEditableKey(layout, '0-0-2')).toBe('0-1-0-0');
		expect(nextEditableKey(layout, '0-1-0-1')).toBe('1-0-0');
		expect(nextEditableKey(layout, '1-0-1')).toBeNull(); /* 最后一格 */
	});

	it('nextEditableKey 跳过控笔 / 笔画剪影格（P2）', function () {
		var shadow = layoutOf([{
			title: '', srcFrom: 0, srcTo: 2,
			lines: [hanLine([
				{ role: 'model', char: '天', kind: 'han' },
				{ role: 'model', char: '一', kind: 'stroke' },
				{ role: 'model', char: '竖', kind: 'control' },
				{ role: 'model', char: '地', kind: 'han' }
			])]
		}]);
		expect(nextEditableKey(shadow, '0-0-0')).toBe('0-0-3');
		expect(nextEditableKey(shadow, '不存在的键')).toBe('0-0-0');
		/* 末尾可编辑格再往后无目标 */
		expect(nextEditableKey(shadow, '0-0-3')).toBeNull();
	});

	it('来源格不存在时跳到首个可编辑格', function () {
		expect(nextEditableKey(layout, '不存在的键')).toBe('0-0-0');
	});
});
