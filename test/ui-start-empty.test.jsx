/**
 * 开始视图测试（M6 T6.1）：空态结构 / 输入成帖 / 场景卡一步套用 / 最近使用排序与打开。
 * sharedClient 全部 mock；store 单例，每个用例前复位内容 / 模式 / 标题。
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

import { store, setField, switchMode } from '../web/src/store.js';
import { StartEmptyState } from '../web/src/ui/StartEmptyState.jsx';

afterEach(cleanup);

function makeClient(list) {
	return {
		listDocuments: vi.fn(function () { return Promise.resolve(list || []); }),
		readFile: vi.fn(function (path) {
			var hit = (list || []).filter(function (d) { return d.path === path; })[0];
			return Promise.resolve({ path: path, content: hit ? hit.title + '·内容' : '' });
		}),
		writeFile: vi.fn(function () { return Promise.resolve({ ok: true }); })
	};
}

beforeEach(function () {
	act(function () {
		store.dispatch(switchMode('hanzi'));
		store.dispatch(setField({ key: 'Content', value: '' }));
		store.dispatch(setField({ key: 'Title', value: '' }));
	});
	h.client = makeClient([]);
});

function renderStart() {
	return render(React.createElement(Provider, { store }, React.createElement(StartEmptyState)));
}

describe('ui/StartEmptyState', function () {
	it('结构：标题 / 输入框 / 三张场景卡 / 开始按钮', async function () {
		renderStart();
		expect(screen.getByText('开始制作字帖')).toBeTruthy();
		expect(document.getElementById('startInput').tagName).toBe('TEXTAREA');
		for (const name of ['写一段话', '笔画入门']) {
			expect(screen.getByRole('button', { name: new RegExp(name) })).toBeTruthy();
		}
		expect(screen.getByRole('button', { name: '开始制作' })).toBeTruthy();
		/* 打开 txt 卡是 label + 透明 file input（同字帖库「打开…」） */
		expect(document.querySelectorAll('.rp-ui-start-card-file.rp-file-btn').length).toBe(1);
	});

	it('输入文字后点「开始制作」写入内容', function () {
		renderStart();
		fireEvent.change(document.getElementById('startInput'), { target: { value: '春眠不觉晓' } });
		fireEvent.click(screen.getByRole('button', { name: '开始制作' }));
		expect(store.getState().config.Content).toBe('春眠不觉晓');
	});

	it('Enter 同样触发开始（Shift+Enter 除外）', function () {
		renderStart();
		var input = document.getElementById('startInput');
		fireEvent.change(input, { target: { value: '一二三' } });
		fireEvent.keyDown(input, { key: 'Enter' });
		expect(store.getState().config.Content).toBe('一二三');
	});

	it('空输入：提示且不写内容', function () {
		renderStart();
		fireEvent.click(screen.getByRole('button', { name: '开始制作' }));
		expect(store.getState().config.Content).toBe('');
		expect(store.getState().ui.toasts.some(function (t) { return /先输入/.test(t.text); })).toBe(true);
	});

	it('「写一段话」卡：一步套用汉字示例（模式 / 内容 / 标题）', async function () {
		renderStart();
		fireEvent.click(await screen.findByRole('button', { name: /写一段话/ }));
		expect(store.getState().config.Mode).toBe('hanzi');
		expect(store.getState().config.Content).toBe('春眠不觉晓，处处闻啼鸟。夜来风雨声，花落知多少。');
		expect(store.getState().config.Title).toBe('春晓');
	});

	it('「笔画入门」卡：切到笔画模式并填入笔画', async function () {
		renderStart();
		fireEvent.click(await screen.findByRole('button', { name: /笔画入门/ }));
		expect(store.getState().config.Mode).toBe('stroke');
		expect(store.getState().config.Content).toBe('横竖撇捺点提折钩');
	});

	it('最近使用：按更新时间倒序展示，点击即打开', async function () {
		h.client = makeClient([
			{ id: 1, path: '/workspace/a.txt', title: '旧的', chars: 1, favorite: false, updated_at: '2026-12-01T08:00:00Z' },
			{ id: 2, path: '/workspace/b.txt', title: '新的', chars: 1, favorite: false, updated_at: '2026-12-05T08:00:00Z' }
		]);
		renderStart();
		await screen.findByText('最近使用');
		var items = document.querySelectorAll('.rp-ui-start-recent-item');
		expect(items.length).toBe(2);
		/* 新的在前 */
		expect(items[0].textContent).toContain('新的');
		fireEvent.click(items[0]);
		await waitFor(function () { expect(h.client.readFile).toHaveBeenCalledWith('/workspace/b.txt'); });
		await waitFor(function () {
			expect(store.getState().config.Content).toBe('新的·内容');
			expect(store.getState().config.Title).toBe('新的');
		});
	});

	it('无历史时不渲染最近使用区块', async function () {
		renderStart();
		await waitFor(function () { expect(h.client.listDocuments).toHaveBeenCalled(); });
		expect(screen.queryByText('最近使用')).toBeNull();
	});
});
