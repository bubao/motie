/**
 * 样式面板新组件测试（M3）：练习方式画廊 / 进阶参数 / 常用版式字段 / 分组持久化。
 * 只断言可观察行为：选项切换写回 store、字段可达、折叠状态记忆。
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { Provider } from 'react-redux';
import { store, setField } from '../web/src/store.js';
import { PracticeGallery } from '../web/src/ui/style/PracticeGallery.jsx';
import { TemplateAdvanced } from '../web/src/ui/style/TemplateAdvanced.jsx';
import { LayoutFields } from '../web/src/ui/style/LayoutFields.jsx';
import { Group } from '../web/src/ui/Group.jsx';
import { StylePanel } from '../web/src/ui/StylePanel.jsx';

afterEach(cleanup);

function renderWithStore(ui) {
	return render(React.createElement(Provider, { store }, ui));
}

describe('ui/style/PracticeGallery', function () {
	it('渲染四种练习方式卡片', function () {
		renderWithStore(<PracticeGallery activeCols={6} />);
		for (const name of ['范字临摹', '逐字描红', '节奏描红', '纯临写']) {
			expect(screen.getByRole('button', { name: new RegExp(name) })).toBeTruthy();
		}
	});

	it('点击卡片切换 Template 并更新选中态', function () {
		renderWithStore(<PracticeGallery activeCols={6} />);
		var trace = screen.getByRole('button', { name: /逐字描红/ });
		expect(trace.getAttribute('aria-pressed')).toBe('false');
		fireEvent.click(trace);
		expect(store.getState().config.Template).toBe('trace');
		expect(screen.getByRole('button', { name: /逐字描红/ }).getAttribute('aria-pressed')).toBe('true');
	});

	it('缩略图与预览同源：描红卡含 model/trace/blank 角色格', function () {
		renderWithStore(<PracticeGallery activeCols={6} />);
		var rhythmCard = screen.getByRole('button', { name: /节奏描红/ });
		expect(rhythmCard.querySelectorAll('.rp-ui-practice-cell.model').length).toBeGreaterThan(0);
		expect(rhythmCard.querySelectorAll('.rp-ui-practice-cell.trace').length).toBeGreaterThan(0);
		expect(rhythmCard.querySelectorAll('.rp-ui-practice-cell.blank').length).toBeGreaterThan(0);
	});
});

describe('ui/style/TemplateAdvanced', function () {
	it('保留全部 7 个模板键', function () {
		renderWithStore(<TemplateAdvanced />);
		for (const name of ['范字临摹', '逐字描红', '一字三描红', '首字范字', '重复练习', '节奏描红', '纯临写']) {
			expect(screen.getByRole('button', { name })).toBeTruthy();
		}
	});

	it('直觉标签滑杆可改配置（描红强度）', function () {
		renderWithStore(<TemplateAdvanced />);
		var slider = document.getElementById('traceCount');
		expect(slider).toBeTruthy();
		expect(slider.type).toBe('range');
		fireEvent.change(slider, { target: { value: '5' } });
		expect(store.getState().config.TraceCount).toBe(5);
	});

	it('选「重复练习」后出现重复单元与描红数量', function () {
		act(function () { store.dispatch(setField({ key: 'Template', value: 'repeat' })); });
		renderWithStore(<TemplateAdvanced />);
		expect(document.getElementById('repeatUnit')).toBeTruthy();
		expect(document.getElementById('repeatCount')).toBeTruthy();
		fireEvent.change(document.getElementById('repeatCount'), { target: { value: '9' } });
		expect(store.getState().config.RepeatCount).toBe(9);
	});

	it('选「节奏描红」后出现范字/描红/递减三条滑杆', function () {
		act(function () { store.dispatch(setField({ key: 'Template', value: 'rhythm' })); });
		renderWithStore(<TemplateAdvanced />);
		expect(document.getElementById('traceModel')).toBeTruthy();
		expect(document.getElementById('traceTrace')).toBeTruthy();
		expect(document.getElementById('traceDecay')).toBeTruthy();
		fireEvent.change(document.getElementById('traceDecay'), { target: { value: '2' } });
		expect(store.getState().config.TraceDecay).toBe(2);
	});
});

describe('ui/style/LayoutFields', function () {
	it('每行格数 / 空行间隔可达且写回配置', function () {
		renderWithStore(<LayoutFields activeCols={8} colsMax={12} colsValue={8} isRepeat={false} gapMm={10} />);
		var cols = document.getElementById('cols');
		expect(cols).toBeTruthy();
		expect(cols.type).toBe('range');
		fireEvent.change(cols, { target: { value: '7' } });
		expect(store.getState().config.Cols).toBe(7);
		fireEvent.change(document.getElementById('blankRowEvery'), { target: { value: '3' } });
		expect(store.getState().config.BlankRowEvery).toBe(3);
	});

	it('重复练习态：每行格数滑杆禁用并提示由重复次数决定', function () {
		renderWithStore(<LayoutFields activeCols={8} colsMax={12} colsValue={8} isRepeat={true} gapMm={10} />);
		/* repeat 时列数 = RepeatCount+1，Cols 不生效；须与 GridSize 一致禁用，避免可拖无效的控件 */
		expect(document.getElementById('cols').disabled).toBe(true);
		expect(document.body.textContent).toContain('每行格数已由重复次数决定');
	});
});

describe('ui/StylePanel 归属（S1 归位，见 doc/decision-log.md）', function () {
	function renderStyle() {
		return renderWithStore(<StylePanel activeCols={8} colsMax={12} colsValue={8} isRepeat={false} gapMm={10} gridMm={10} />);
	}

	it('元信息在「页面与元信息」组内：默认折叠，展开后字段可达并写回配置', function () {
		renderStyle();
		var title = screen.getByRole('button', { name: /页面与元信息/ });
		expect(title.getAttribute('aria-expanded')).toBe('false');
		fireEvent.click(title);
		expect(title.getAttribute('aria-expanded')).toBe('true');
		for (const id of ['metaName', 'showMeta', 'showPageNo', 'showScore', 'showSignature']) {
			expect(document.getElementById(id)).toBeTruthy();
		}
		fireEvent.change(document.getElementById('metaName'), { target: { value: '王小明' } });
		expect(store.getState().config.Name).toBe('王小明');
	});

	it('快捷形态归入「整体风格」：chips 常驻且可一键套用', function () {
		renderStyle();
		/* 整体风格默认展开；快捷形态紧随外观预设 */
		var chips = document.querySelectorAll('.rp-scheme-btn');
		expect(chips.length).toBeGreaterThan(0);
		fireEvent.click(screen.getByRole('button', { name: '笔画入门' }));
		expect(store.getState().config.Mode).toBe('stroke');
		expect(store.getState().config.Template).toBe('lead');
	});
});

describe('ui/Group persistKey', function () {
	it('折叠状态写入 localStorage 并可恢复', function () {
		try { window.localStorage.removeItem('zitie.group-collapsed.test-x'); } catch (e) { /* ignore */ }
		render(
			<Group title="测试组" defaultCollapsed={false} persistKey="test-x">
				<p>内容</p>
			</Group>
		);
		var title = screen.getByRole('button', { name: /测试组/ });
		expect(title.getAttribute('aria-expanded')).toBe('true');
		fireEvent.click(title);
		expect(title.getAttribute('aria-expanded')).toBe('false');
		expect(window.localStorage.getItem('zitie.group-collapsed.test-x')).toBe('1');
		fireEvent.click(title);
		expect(window.localStorage.getItem('zitie.group-collapsed.test-x')).toBe('0');
	});
});
