/**
 * core/font-rules 纯函数回归（FontManager 抽取后的行为等价守护）。
 */
import { describe, it, expect } from 'vitest';
import {
	FONT_EXT_RE, MAX_FONT_SIZE, MAX_NAME, FONT_TAG_LIMITS, FONT_TYPE_EXT,
	parseTags, collectTags, filterAndSortFonts, fontSourceInfo, previewFontStack,
	validateFontFile, publishFileName
} from '../web/src/core/index.js';

describe('core/font-rules：常量', function () {
	it('上限值与 Go 端 / UI 展示一致', function () {
		expect(MAX_FONT_SIZE).toBe(20 * 1024 * 1024);
		expect(MAX_NAME).toBe(30);
		expect(FONT_TAG_LIMITS).toEqual({ per: 20, total: 8 });
		expect(FONT_TYPE_EXT['font/woff2']).toBe('.woff2');
	});

	it('FONT_EXT_RE 接受常见字体扩展名，拒绝其它类型', function () {
		for (const n of ['a.ttf', 'b.otf', 'c.woff', 'd.WOFF2', 'e.ttf']) {
			expect(FONT_EXT_RE.test(n)).toBe(true);
		}
		for (const n of ['a.exe', 'a', 'a.ttf.bak', 'a.jpg']) {
			expect(FONT_EXT_RE.test(n)).toBe(false);
		}
	});
});

describe('core/font-rules：parseTags', function () {
	it('中 / 英文逗号与空白分隔，去重前截断到总条数与单条长度', function () {
		expect(parseTags('楷体, 宋体，黑体')).toEqual(['楷体', '宋体', '黑体']);
		expect(parseTags('')).toEqual([]);
		expect(parseTags(null)).toEqual([]);
	});

	it('单条超长按 per 截断', function () {
		expect(parseTags('x'.repeat(25))).toEqual(['x'.repeat(20)]);
	});

	it('超过总条数只保留前 total 条', function () {
		const tags = Array.from({ length: 10 }, (_, i) => 't' + i).join(',');
		expect(parseTags(tags)).toEqual(['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7']);
	});
});

describe('core/font-rules：collectTags', function () {
	it('去重并按出现顺序收集', function () {
		expect(collectTags([{ tags: ['a', 'b'] }, { tags: ['b', 'c'] }, {}])).toEqual(['a', 'b', 'c']);
		expect(collectTags([])).toEqual([]);
	});
});

describe('core/font-rules：filterAndSortFonts', function () {
	const fonts = [
		{ id: 'f1', name: 'Beta', size: 100, tags: ['serif'], disabled: false },
		{ id: 'f2', name: 'alpha', size: 300, tags: ['kai'], disabled: true },
		{ id: 'f3', name: 'Gamma', size: 200, tags: ['serif', 'kai'], disabled: false }
	];

	it('不筛选时保持导入序', function () {
		expect(filterAndSortFonts(fonts, {}).map((f) => f.id)).toEqual(['f1', 'f2', 'f3']);
	});

	it('标签筛选 + 搜索关键字', function () {
		expect(filterAndSortFonts(fonts, { tagFilter: 'serif' }).map((f) => f.id)).toEqual(['f1', 'f3']);
		expect(filterAndSortFonts(fonts, { q: 'GAM' }).map((f) => f.id)).toEqual(['f3']);
		expect(filterAndSortFonts(fonts, { tagFilter: 'kai', q: 'gam' }).map((f) => f.id)).toEqual(['f3']);
	});

	it('按名称 / 体积 / 启用态排序', function () {
		expect(filterAndSortFonts(fonts, { sortBy: 'name' }).map((f) => f.id)).toEqual(['f2', 'f1', 'f3']);
		expect(filterAndSortFonts(fonts, { sortBy: 'size' }).map((f) => f.id)).toEqual(['f2', 'f3', 'f1']);
		/* 启用的排前；同组内按名称 */
		expect(filterAndSortFonts(fonts, { sortBy: 'enabled' }).map((f) => f.id)).toEqual(['f1', 'f3', 'f2']);
	});
});

describe('core/font-rules：来源文案', function () {
	const fonts = [{ id: 'f1', name: '方正楷体' }];

	it('local 命中取展示名，未命中回退', function () {
		expect(fontSourceInfo({ type: 'local', id: 'f1' }, fonts)).toEqual({ name: '方正楷体', tag: '本地' });
		expect(fontSourceInfo({ type: 'local', id: 'nope' }, fonts)).toEqual({ name: '本地字体', tag: '本地' });
	});

	it('system / url / default 各有固定文案', function () {
		expect(fontSourceInfo({ type: 'system', name: 'PingFang SC' }, fonts)).toEqual({ name: 'PingFang SC', tag: '系统' });
		expect(fontSourceInfo({ type: 'url', url: 'https://x/y.woff2' }, fonts)).toEqual({ name: '网络字体', tag: '网络' });
		expect(fontSourceInfo({ type: 'default' }, fonts)).toEqual({ name: '系统默认字体', tag: '系统' });
		expect(fontSourceInfo(undefined, fonts)).toEqual({ name: '系统默认字体', tag: '系统' });
	});

	it('previewFontStack 默认走系统楷体，注入走 ziti', function () {
		expect(previewFontStack({ type: 'default' })).toBe('var(--font-kai)');
		expect(previewFontStack({ type: 'system', name: 'PingFang SC' })).toBe("'PingFang SC', var(--font-kai)");
		expect(previewFontStack({ type: 'url', url: 'u' })).toBe("'ziti', var(--font-kai)");
		expect(previewFontStack({ type: 'local', id: 'f1' })).toBe("'ziti', var(--font-kai)");
	});
});

describe('core/font-rules：validateFontFile', function () {
	it('扩展名与体积双校验，online / browser 同口径', function () {
		expect(validateFontFile('a.ttf', 100)).toEqual({ ok: true });
		expect(validateFontFile('a.woff2', MAX_FONT_SIZE)).toEqual({ ok: true });
		expect(validateFontFile('a.exe', 100)).toEqual({ ok: false, reason: '格式不支持' });
		expect(validateFontFile('noext', 100)).toEqual({ ok: false, reason: '格式不支持' });
		expect(validateFontFile('a.ttf', MAX_FONT_SIZE + 1)).toEqual({ ok: false, reason: '超过 20MB' });
	});
});

describe('core/font-rules：publishFileName', function () {
	it('非法字符转下划线并去掉原扩展名', function () {
		expect(publishFileName('My Font', 'f1', 'font/woff2')).toBe('My_Font.woff2');
		expect(publishFileName('name.with.dots', 'f1', 'font/otf')).toBe('name.with.otf');
	});

	it('纯非法字符回退到 id', function () {
		expect(publishFileName('中文 字体', 'f1', 'font/ttf')).toBe('f1.ttf');
	});

	it('限长 40；未知 MIME 退回 .ttf；空名空 id 退回 font', function () {
		expect(publishFileName('a'.repeat(50), 'f1', 'font/ttf')).toBe('a'.repeat(40) + '.ttf');
		expect(publishFileName('x', 'f1', 'application/octet-stream')).toBe('x.ttf');
		expect(publishFileName('', '', 'font/woff')).toBe('font.woff');
	});
});
