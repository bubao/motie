/**
 * 字帖库面板测试（M5 T5.1）：空态三态 / 列表渲染 / 打开 / 搜索防抖与响应防串 /
 * 行内重命名（Enter 提交、Esc 取消）/ 删除二次确认 / 收藏切换 / 另存为同名覆盖确认。
 * sharedClient 全部 mock：列表数据与写回动作可断言，不触真实 IPC。
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';

var h = vi.hoisted(function () {
	return { client: null };
});

vi.mock('../web/src/ipc/client.ts', function () {
	return {
		sharedClient: function () { return h.client; }
	};
});

import { store, setField } from '../web/src/store.js';
import { LibraryPanel } from '../web/src/ui/LibraryPanel.jsx';

afterEach(cleanup);

function doc(id, title, path, favorite) {
	return {
		id: id,
		title: title,
		path: path,
		chars: title.length * 3,
		favorite: !!favorite,
		updated_at: '2026-12-05T10:20:00.000Z'
	};
}

function makeClient(opts) {
	opts = opts || {};
	var list = Array.isArray(opts.list) ? opts.list : [];
	return {
		listRecent: vi.fn(function () { return Promise.resolve(['workspace/a.txt']); }),
		reindexLibrary: vi.fn(function () { return Promise.resolve(list.length); }),
		listDocuments: vi.fn(function () {
			if (opts.failList) return Promise.reject(new Error('boom'));
			var q = arguments[0];
			var out = q ? list.filter(function (d) { return d.title.indexOf(q) !== -1 || d.path.indexOf(q) !== -1; }) : list;
			return Promise.resolve(out);
		}),
		readFile: vi.fn(function (path) {
			if (opts.failRead) return Promise.reject(new Error('no file'));
			return Promise.resolve({ path: path, content: '春晓\n春眠不觉晓' });
		}),
		writeFile: vi.fn(function (f) {
			/* dynamic：写入反映到列表，供「保存/改名后立即可见」类用例断言 */
			if (opts.dynamic && f && f.path) {
				var name = String(f.path).replace(/^.*\//, '');
				list.push(doc(list.length + 1, name.replace(/\.(txt|md|markdown)$/, ''), f.path, false));
			}
			return Promise.resolve({ ok: true });
		}),
		renameDocument: vi.fn(function (id, title) {
			if (opts.dynamic) {
				var hit = list.filter(function (d) { return d.id === id; })[0];
				if (hit) hit.title = title;
			}
			return Promise.resolve({ ok: true });
		}),
		setDocumentFavorite: vi.fn(function () { return Promise.resolve({ ok: true }); }),
		deleteDocument: vi.fn(function () { return Promise.resolve({ ok: true }); })
	};
}

function renderPanel() {
	return render(React.createElement(Provider, { store }, React.createElement(LibraryPanel)));
}

beforeEach(function () {
	store.dispatch(setField({ key: 'Title', value: '当前内容' }));
	store.dispatch(setField({ key: 'Content', value: '锄禾日当午' }));
	h.client = makeClient({});
});

describe('ui/LibraryPanel', function () {
	it('空态：无字帖时给出导入引导（打开… / 另存为…）', async function () {
		renderPanel();
		expect(await screen.findByText('还没有字帖')).toBeTruthy();
		/* 打开…是 label+透明 file input（.rp-file-btn），非 button 角色 */
		expect(document.querySelectorAll('.rp-file-btn').length).toBeGreaterThan(0);
		expect(screen.getAllByText('另存为…').length).toBeGreaterThan(0);
	});

	it('加载失败：区分错误态并提示刷新', async function () {
		h.client = makeClient({ failList: true });
		renderPanel();
		expect(await screen.findByText('列表加载失败')).toBeTruthy();
		await waitFor(function () {
			expect(store.getState().ui.toasts.some(function (t) { return /加载失败/.test(t.text); })).toBe(true);
		});
	});

	it('列表渲染：标题 / 字数 / 路径可见，星标含 aria-pressed', async function () {
		h.client = makeClient({ list: [doc(1, '春晓', 'workspace/chunxiao.txt', false), doc(2, '静夜思', 'workspace/jingyesi.md', true)] });
		renderPanel();
		expect(await screen.findByText('春晓')).toBeTruthy();
		expect(screen.getByText('静夜思')).toBeTruthy();
		expect(screen.getByText(/workspace\/chunxiao\.txt/)).toBeTruthy();
		var stars = document.querySelectorAll('.rp-star');
		expect(stars.length).toBe(2);
		expect(stars[1].getAttribute('aria-pressed')).toBe('true');
		expect(stars[0].getAttribute('aria-pressed')).toBe('false');
	});

	it('打开：读回内容写入 Content 且标题同步', async function () {
		h.client = makeClient({ list: [doc(1, '春晓', 'workspace/chunxiao.txt', false)] });
		renderPanel();
		fireEvent.click(await screen.findByText('春晓'));
		await waitFor(function () { expect(h.client.readFile).toHaveBeenCalledWith('workspace/chunxiao.txt'); });
		await waitFor(function () {
			expect(store.getState().config.Content).toBe('春晓\n春眠不觉晓');
			expect(store.getState().config.Title).toBe('春晓');
		});
	});

	it('搜索防抖：输入停顿后才发请求且带关键词', async function () {
		h.client = makeClient({ list: [doc(1, '春晓', 'workspace/chunxiao.txt', false)] });
		renderPanel();
		await screen.findByText('春晓');
		var callsBefore = h.client.listDocuments.mock.calls.length;
		var input = document.getElementById('docsSearch');
		fireEvent.change(input, { target: { value: '春' } });
		expect(h.client.listDocuments.mock.calls.length).toBe(callsBefore);
		await waitFor(function () {
			expect(h.client.listDocuments).toHaveBeenCalledWith('春');
		});
		expect(await screen.findByText('春晓')).toBeTruthy();
	});

	it('搜索响应防串：旧词响应不得覆盖新词结果', async function () {
		var d1 = null;
		h.client = makeClient({ list: [] });
		h.client.listDocuments = vi.fn(function (q) {
			if (q === '春') return new Promise(function (res) { d1 = res; });
			return Promise.resolve([doc(9, '春晓', 'workspace/chunxiao.txt', false)]);
		});
		renderPanel();
		var input = document.getElementById('docsSearch');
		fireEvent.change(input, { target: { value: '春' } });
		await waitFor(function () { expect(h.client.listDocuments).toHaveBeenCalledWith('春'); });
		fireEvent.change(input, { target: { value: '春晓' } });
		await waitFor(function () { expect(h.client.listDocuments).toHaveBeenCalledWith('春晓'); });
		/* 旧响应后到：不得把列表改回空 */
		await act(async function () { d1([doc(7, '静夜思', 'workspace/jingyesi.md', false)]); });
		expect(screen.queryByText('静夜思')).toBeNull();
		expect(await screen.findByText('春晓')).toBeTruthy();
	});

	it('重命名：行内输入 Enter 提交、Esc 取消', async function () {
		h.client = makeClient({ list: [doc(1, '春晓', 'workspace/chunxiao.txt', false)] });
		renderPanel();
		fireEvent.click(await screen.findByRole('button', { name: '重命名「春晓」' }));
		var input = screen.getByPlaceholderText('新的字帖名');
		expect(input.value).toBe('春晓');
		fireEvent.keyDown(input, { key: 'Escape' });
		expect(screen.queryByPlaceholderText('新的字帖名')).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: '重命名「春晓」' }));
		fireEvent.change(screen.getByPlaceholderText('新的字帖名'), { target: { value: '春晓·改' } });
		fireEvent.keyDown(screen.getByPlaceholderText('新的字帖名'), { key: 'Enter' });
		await waitFor(function () { expect(h.client.renameDocument).toHaveBeenCalledWith(1, '春晓·改'); });
	});

	it('删除：需二次确认，确认后调 deleteDocument 并刷新', async function () {
		h.client = makeClient({ list: [doc(1, '春晓', 'workspace/chunxiao.txt', false)] });
		renderPanel();
		fireEvent.click(await screen.findByRole('button', { name: '删除「春晓」' }));
		expect(await screen.findByText(/不可恢复/)).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
		await waitFor(function () { expect(h.client.deleteDocument).toHaveBeenCalledWith(1); });
	});

	it('收藏：切换调用 setDocumentFavorite 并刷新列表', async function () {
		h.client = makeClient({ list: [doc(1, '春晓', 'workspace/chunxiao.txt', false)] });
		renderPanel();
		fireEvent.click(await screen.findByRole('button', { name: '收藏' }));
		await waitFor(function () { expect(h.client.setDocumentFavorite).toHaveBeenCalledWith(1, true); });
	});

	it('另存为：同名已存在时先要求确认，确认后才写入', async function () {
		h.client = makeClient({ list: [doc(1, '春晓', 'workspace/春晓.txt', false)] });
		renderPanel();
		await screen.findByText('春晓');
		var before = h.client.listDocuments.mock.calls.length;
		fireEvent.click(screen.getAllByRole('button', { name: '另存为…' })[0]);
		var input = document.getElementById('docSaveName');
		fireEvent.change(input, { target: { value: '春晓' } });
		fireEvent.keyDown(input, { key: 'Enter' });
		await screen.findByText(/覆盖原文件/);
		expect(h.client.writeFile).not.toHaveBeenCalled();
		/* 同名判定基于全量列表（无搜索词） */
		expect(h.client.listDocuments).toHaveBeenCalledWith(undefined);
		expect(h.client.listDocuments.mock.calls.length).toBeGreaterThan(before);
		fireEvent.click(screen.getByRole('button', { name: '确认覆盖' }));
		await waitFor(function () { expect(h.client.writeFile).toHaveBeenCalledWith({ path: 'workspace/春晓.txt', content: '锄禾日当午' }); });
	});

	it('另存为：搜索态下保存新名后清空搜索词，新帖立即可见', async function () {
		h.client = makeClient({ dynamic: true, list: [doc(1, '春晓', 'workspace/春晓.txt', false)] });
		renderPanel();
		await screen.findByText('春晓');
		fireEvent.change(document.getElementById('docsSearch'), { target: { value: '春晓' } });
		await waitFor(function () { expect(h.client.listDocuments).toHaveBeenCalledWith('春晓'); });
		fireEvent.click(screen.getAllByRole('button', { name: '另存为…' })[0]);
		var saveInput = document.getElementById('docSaveName');
		fireEvent.change(saveInput, { target: { value: '悯农' } });
		fireEvent.click(screen.getByRole('button', { name: '保存' }));
		await waitFor(function () { expect(document.getElementById('docsSearch').value).toBe(''); });
		expect(await screen.findByText('悯农')).toBeTruthy();
	});

	it('重命名：新标题不匹配搜索词时清空搜索，条目仍可见', async function () {
		h.client = makeClient({ dynamic: true, list: [doc(1, '春晓', 'workspace/春晓.txt', false)] });
		renderPanel();
		await screen.findByText('春晓');
		fireEvent.change(document.getElementById('docsSearch'), { target: { value: '春晓' } });
		await waitFor(function () { expect(h.client.listDocuments).toHaveBeenCalledWith('春晓'); });
		fireEvent.click(screen.getByRole('button', { name: '重命名「春晓」' }));
		fireEvent.change(screen.getByPlaceholderText('新的字帖名'), { target: { value: '悯农' } });
		fireEvent.keyDown(screen.getByPlaceholderText('新的字帖名'), { key: 'Enter' });
		await waitFor(function () { expect(h.client.renameDocument).toHaveBeenCalledWith(1, '悯农'); });
		await waitFor(function () { expect(document.getElementById('docsSearch').value).toBe(''); });
		expect(await screen.findByText('悯农')).toBeTruthy();
	});

	it('另存为：新名字直接保存并同步 Title', async function () {
		h.client = makeClient({ list: [doc(1, '春晓', 'workspace/春晓.txt', false)] });
		renderPanel();
		await screen.findByText('春晓');
		fireEvent.click(screen.getAllByRole('button', { name: '另存为…' })[0]);
		var input = document.getElementById('docSaveName');
		fireEvent.change(input, { target: { value: '悯农' } });
		fireEvent.click(screen.getByRole('button', { name: '保存' }));
		await waitFor(function () {
			expect(h.client.writeFile).toHaveBeenCalledWith({ path: 'workspace/悯农.txt', content: '锄禾日当午' });
		});
		await waitFor(function () { expect(store.getState().config.Title).toBe('悯农'); });
	});
});
