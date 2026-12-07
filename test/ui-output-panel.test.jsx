/**
 * 输出面板测试（M4）：动作区可达性、回调触发、本地模式门控。
 * 元信息字段已归样式页「页面与元信息」，用例见 ui-style-panel.test.jsx（S1 归位，见 doc/decision-log.md）。
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { Provider } from 'react-redux';
import { store, setField, setBackendMode } from '../web/src/store.js';
import { OutputPanel } from '../web/src/ui/OutputPanel.jsx';

afterEach(cleanup);

function noop() {}
function renderPanel(props = {}) {
	return render(
		React.createElement(Provider, { store },
			React.createElement(OutputPanel, Object.assign({
				pdfBusy: false,
				pdfProgress: null,
				onExportPdf: noop,
				pngBusy: false,
				pngProgress: null,
				onExportPng: noop,
				onPrint: noop,
				printRangeValue: '',
				onPrintRangeChange: noop,
				onShareLink: noop,
				onShareQr: noop
			}, props))
		)
	);
}

describe('ui/OutputPanel', function () {
	it('渲染输出方式与五个动作入口', function () {
		renderPanel();
		for (const name of ['导出 PDF', '打印', '导出 PNG', '分享链接', '分享二维码']) {
			expect(screen.getByRole('button', { name })).toBeTruthy();
		}
	});

	it('元信息已迁出：输出页不再有姓名 / 落款等纸面字段', function () {
		renderPanel();
		expect(document.getElementById('metaName')).toBeNull();
		expect(document.getElementById('showSignature')).toBeNull();
		expect(screen.queryByRole('button', { name: /元信息/ })).toBeNull();
	});

	it('回调触发：分享链接 / 打印 / 导出 PNG', function () {
		var onShareLink = vi.fn();
		var onPrint = vi.fn();
		var onExportPng = vi.fn();
		renderPanel({ onShareLink, onPrint, onExportPng });
		fireEvent.click(screen.getByRole('button', { name: '分享链接' }));
		fireEvent.click(screen.getByRole('button', { name: '打印' }));
		fireEvent.click(screen.getByRole('button', { name: '导出 PNG' }));
		expect(onShareLink).toHaveBeenCalledTimes(1);
		expect(onPrint).toHaveBeenCalledTimes(1);
		expect(onExportPng).toHaveBeenCalledTimes(1);
	});

	it('本地模式：PDF 置灰并给出接入提示', function () {
		act(function () { store.dispatch(setBackendMode('mock')); });
		renderPanel();
		var pdf = screen.getByRole('button', { name: /导出 PDF/ });
		expect(pdf.disabled).toBe(true);
		expect(document.body.textContent).toContain('本地模式');
	});

	it('接入模式：PDF 可用', function () {
		act(function () { store.dispatch(setBackendMode('http')); });
		renderPanel();
		expect(screen.getByRole('button', { name: /导出 PDF/ }).disabled).toBe(false);
	});

	it('打印范围输入回调与 PrintScale 滑杆', function () {
		var onRange = vi.fn();
		renderPanel({ onPrintRangeChange: onRange });
		fireEvent.change(document.getElementById('printRange'), { target: { value: '2,4-6' } });
		expect(onRange).toHaveBeenCalledWith('2,4-6');
		var scale = document.getElementById('printScale');
		expect(scale).toBeTruthy();
		expect(scale.type).toBe('range');
		fireEvent.change(scale, { target: { value: '90' } });
		expect(store.getState().config.PrintScale).toBe(90);
	});
});
