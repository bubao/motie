/**
 * 新 UI 层控件库测试（M1 T1.6）。
 * 运行：npx vitest run（由 npm test 串联）。
 * 只断言可观察行为：DOM / 属性 / 回调，不重复实现细节。
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

/* vitest 未开启 globals，每个用例后手动卸载，避免 DOM 累积 */
afterEach(cleanup);
import { Button } from '../web/src/ui/Button.jsx';
import { Segmented } from '../web/src/ui/Segmented.jsx';
import { Slider } from '../web/src/ui/Slider.jsx';
import { Select } from '../web/src/ui/Select.jsx';
import { Field } from '../web/src/ui/Field.jsx';
import { Group } from '../web/src/ui/Group.jsx';
import { Menu } from '../web/src/ui/Menu.jsx';

describe('ui/Button', function () {
	it('渲染 children 与基础类名', function () {
		render(<Button>打印</Button>);
		var btn = screen.getByRole('button', { name: '打印' });
		expect(btn.className).toContain('rp-btn');
		expect(btn.className).not.toContain('rp-btn--primary');
	});

	it('primary 变体带修饰类', function () {
		render(<Button variant="primary">导出 PDF</Button>);
		expect(screen.getByRole('button', { name: '导出 PDF' }).className).toContain('rp-btn--primary');
	});

	it('loading 时禁用并出现 spinner', function () {
		render(<Button loading>保存</Button>);
		var btn = screen.getByRole('button', { name: /保存/ });
		expect(btn.disabled).toBe(true);
		expect(document.querySelector('.rp-spinner')).not.toBeNull();
	});

	it('禁用态不触发 onClick', function () {
		var spy = vi.fn();
		render(<Button disabled onClick={spy}>确定</Button>);
		fireEvent.click(screen.getByRole('button', { name: '确定' }));
		expect(spy).not.toHaveBeenCalled();
	});
});

describe('ui/Segmented', function () {
	var opts = [{ value: 'light', label: '浅色' }, { value: 'dark', label: '深色' }];

	it('当前值 aria-pressed=true，点击回传值', function () {
		var spy = vi.fn();
		render(<Segmented options={opts} value="light" onChange={spy} ariaLabel="主题" />);
		var light = screen.getByRole('button', { name: '浅色' });
		var dark = screen.getByRole('button', { name: '深色' });
		expect(light.getAttribute('aria-pressed')).toBe('true');
		expect(dark.getAttribute('aria-pressed')).toBe('false');
		fireEvent.click(dark);
		expect(spy).toHaveBeenCalledWith('dark');
	});
});

describe('ui/Slider', function () {
	it('显示 format 后的值并回传数值', function () {
		var spy = vi.fn();
		var _r = render(<Slider id="s1" label="每行格数" value={3} min={1} max={10}
			onChange={spy} format={function (v) { return v + ' 格'; }} />);
		expect(screen.getByText('3 格')).not.toBeNull();
		var input = document.getElementById('s1');
		fireEvent.change(input, { target: { value: '5' } });
		expect(spy).toHaveBeenCalledWith(5);
	});
});

describe('ui/Select', function () {
	it('选择后回传值，渲染 label', function () {
		var spy = vi.fn();
		render(<Select id="sel" label="纸张" value="A4"
			options={[{ value: 'A4', label: 'A4' }, { value: 'B5', label: 'B5' }]}
			onChange={spy} />);
		expect(screen.getByText('纸张')).not.toBeNull();
		fireEvent.change(document.getElementById('sel'), { target: { value: 'B5' } });
		expect(spy).toHaveBeenCalledWith('B5');
	});
});

describe('ui/Field', function () {
	it('渲染 label / hint 与控件插槽', function () {
		render(<Field label="标题" hint="可选"><input /></Field>);
		expect(screen.getByText('标题')).not.toBeNull();
		expect(screen.getByText('可选')).not.toBeNull();
	});
});

describe('ui/Group', function () {
	it('默认折叠时内容区 hidden，点击标题展开', function () {
		render(<Group title="高级格线" defaultCollapsed><span>内部内容</span></Group>);
		var title = screen.getByRole('button', { name: /高级格线/ });
		expect(title.getAttribute('aria-expanded')).toBe('false');
		var body = document.querySelector('.rp-ui-group-body');
		expect(body.hidden).toBe(true);
		fireEvent.click(title);
		expect(title.getAttribute('aria-expanded')).toBe('true');
		expect(body.hidden).toBe(false);
	});

	it('默认展开时内容可见', function () {
		render(<Group title="字格"><span>常显</span></Group>);
		expect(screen.getByText('常显')).not.toBeNull();
	});
});

describe('ui/Menu', function () {
	var items = [{ value: 'export', label: '导入导出' }, { value: 'about', label: '关于' }];

	it('点击触发器展开，选择后回传并关闭', function () {
		var spy = vi.fn();
		render(<Menu label="设置" items={items} onSelect={spy} />);
		var trigger = screen.getByRole('button', { name: '设置' });
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
		fireEvent.click(trigger);
		expect(trigger.getAttribute('aria-expanded')).toBe('true');
		fireEvent.click(screen.getByRole('menuitem', { name: '导入导出' }));
		expect(spy).toHaveBeenCalledWith('export');
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
	});

	it('Esc 关闭菜单', function () {
		render(<Menu label="设置" items={items} />);
		fireEvent.click(screen.getByRole('button', { name: '设置' }));
		expect(screen.getByRole('menu')).not.toBeNull();
		fireEvent.keyDown(document, { key: 'Escape' });
		expect(screen.queryByRole('menu')).toBeNull();
	});

	it('点击外部关闭菜单', function () {
		render(<div><Menu label="设置" items={items} /><button type="button">别处</button></div>);
		fireEvent.click(screen.getByRole('button', { name: '设置' }));
		expect(screen.getByRole('menu')).not.toBeNull();
		fireEvent.mouseDown(screen.getByRole('button', { name: '别处' }));
		expect(screen.queryByRole('menu')).toBeNull();
	});
});
