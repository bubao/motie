/**
 * 新 UI 层骨架组件测试（M1 T1.7）。
 * 只断言可观察行为：分区导航切换 / 设置入口、主题回调、面板与预览容器结构。
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

afterEach(cleanup);
import { TopBar } from '../web/src/ui/TopBar.jsx';
import { SideRail } from '../web/src/ui/SideRail.jsx';
import { PanelFrame } from '../web/src/ui/PanelFrame.jsx';
import { PreviewHost } from '../web/src/ui/PreviewHost.jsx';

describe('ui/TopBar', function () {
	it('渲染品牌 / 文档名 / 主题分段（无假保存态）', function () {
		render(<TopBar docName="春晓" version="0.0.6" theme="light" />);
		expect(screen.getByText('墨帖')).toBeTruthy();
		expect(screen.getByText('春晓')).toBeTruthy();
		expect(screen.queryByText('已保存')).toBeNull();
		expect(screen.getByRole('group', { name: '主题' })).toBeTruthy();
	});

	it('未传文档名时显示默认文案', function () {
		render(<TopBar theme="system" />);
		expect(screen.getByText('未命名字帖')).toBeTruthy();
	});

	it('切换主题触发回调', function () {
		var onThemeChange = vi.fn();
		render(<TopBar theme="light" onThemeChange={onThemeChange} />);
		fireEvent.click(screen.getByRole('button', { name: '深色' }));
		expect(onThemeChange).toHaveBeenCalledWith('dark');
	});

	it('顶栏不再渲染设置菜单（入口已回归侧栏）', function () {
		render(<TopBar theme="light" />);
		expect(screen.queryByRole('button', { name: '设置' })).toBeNull();
		expect(document.querySelector('.rp-menu-trigger')).toBeNull();
	});

	/* S2：本地模式 chip 由纯展示改为可点击，直达设置·接入 */
	it('本地模式 chip 可点击并触发 onLocalClick', function () {
		var onLocalClick = vi.fn();
		render(<TopBar theme="light" localMode onLocalClick={onLocalClick} />);
		var chip = screen.getByRole('button', { name: /本地模式/ });
		fireEvent.click(chip);
		expect(onLocalClick).toHaveBeenCalledTimes(1);
	});

	it('非本地模式不渲染 chip', function () {
		render(<TopBar theme="light" onLocalClick={vi.fn()} />);
		expect(screen.queryByRole('button', { name: /本地模式/ })).toBeNull();
	});
});

describe('ui/SideRail', function () {
	it('渲染 4 个功能分区且当前项带 aria-current', function () {
		render(<SideRail page="style" onChange={vi.fn()} />);
		expect(screen.getByRole('navigation', { name: '功能分区' })).toBeTruthy();
		for (const name of ['内容', '样式', '输出', '字帖库']) {
			expect(screen.getByRole('button', { name })).toBeTruthy();
		}
		var current = screen.getByRole('button', { name: '样式' });
		expect(current.getAttribute('aria-current')).toBe('page');
		expect(screen.getByRole('button', { name: '内容' }).getAttribute('aria-current')).toBe(null);
	});

	it('点击分区触发 onChange', function () {
		var onChange = vi.fn();
		render(<SideRail page="content" onChange={onChange} />);
		fireEvent.click(screen.getByRole('button', { name: '输出' }));
		expect(onChange).toHaveBeenCalledWith('output', expect.anything());
	});

	it('底部渲染设置入口且不参与分区选中态，点击触发 onSettings', function () {
		var onSettings = vi.fn();
		render(<SideRail page="style" onChange={vi.fn()} onSettings={onSettings} />);
		var settings = screen.getByRole('button', { name: '设置' });
		expect(settings.getAttribute('data-page')).toBe('settings');
		expect(settings.getAttribute('aria-current')).toBe(null);
		fireEvent.click(settings);
		expect(onSettings).toHaveBeenCalledTimes(1);
		/* 当前分区仍为 style，设置入口不改变它 */
		expect(screen.getByRole('button', { name: '样式' }).getAttribute('aria-current')).toBe('page');
	});

	it('品牌钮回到内容页；折叠态表达正确', function () {
		var onChange = vi.fn();
		render(<SideRail page="library" onChange={onChange} collapsed onToggleFold={vi.fn()} />);
		fireEvent.click(screen.getByRole('button', { name: '墨帖 · 回到内容页' }));
		expect(onChange).toHaveBeenCalledWith('content', expect.anything());
		var fold = screen.getByRole('button', { name: '展开侧栏' });
		expect(fold.getAttribute('aria-expanded')).toBe('false');
	});
});

describe('ui/PanelFrame', function () {
	it('渲染标题 / 说明 / 动作槽 / 内容', function () {
		render(
			<PanelFrame title="样式" sub="字格与文字外观" actions={<button type="button">重置</button>}>
				<p>面板内容</p>
			</PanelFrame>
		);
		expect(screen.getByRole('heading', { name: '样式', level: 1 })).toBeTruthy();
		expect(screen.getByText('字格与文字外观')).toBeTruthy();
		expect(screen.getByRole('button', { name: '重置' })).toBeTruthy();
		expect(screen.getByText('面板内容')).toBeTruthy();
	});

	it('无说明与动作时不渲染对应节点', function () {
		render(<PanelFrame title="输出" />);
		expect(screen.queryByText('输出')).toBeTruthy();
		var aside = document.querySelector('.rp-ui-panel');
		expect(aside.querySelector('.rp-ui-panel-actions')).toBe(null);
	});
});

describe('ui/PreviewHost', function () {
	it('渲染舞台内容（无工具条死路径）', function () {
		render(<PreviewHost><div>预览</div></PreviewHost>);
		expect(screen.getByText('预览')).toBeTruthy();
		expect(document.querySelector('.rp-ui-preview-stage')).toBeTruthy();
	});
});
