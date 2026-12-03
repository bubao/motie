import React from 'react';
import { NotebookPen, BookOpenText, LayoutTemplate, Grid3x3, Type, Share, MoreHorizontal } from 'kubai-icons-react/line';

const ICONS = {
	content: NotebookPen,
	docs: BookOpenText,
	layout: LayoutTemplate,
	grid: Grid3x3,
	text: Type,
	output: Share,
	more: MoreHorizontal
};

const RAIL_MAIN = [
	{ key: 'content', name: '内容' },
	{ key: 'docs', name: '字帖' },
	{ key: 'layout', name: '版式' },
	{ key: 'grid', name: '字格' },
	{ key: 'text', name: '文字' },
	{ key: 'output', name: '输出' }
];

/* 左侧图标导航轨：导航常驻不折叠；底部折叠钮收起的是右侧设置面板（.rp-panel，见 Panel）。
 * collapsed 仅用于折叠钮的标题 / aria-expanded 状态表达（rail 本身不再变细）。
 * onPick(key, target) 记录触发按钮供焦点返还；onToggle 折叠切换。 */
export function SideRail({ page, collapsed, onPick, onToggle }) {
	function railItem(item) {
		var Ico = ICONS[item.key];
		return (
			<button
				type="button"
				key={item.key}
				data-page={item.key}
				title={item.name}
				className={'rp-rail-item' + (page === item.key ? ' is-current' : '')}
				aria-current={page === item.key ? 'page' : undefined}
				onClick={function (e) { onPick(item.key, e.currentTarget); }}
			>
				{/* 装饰性图标不参与 Tab 序列（Chrome 会把 inline SVG 根纳入顺序焦点导航） */}
				<Ico size={22} strokeWidth={1.75} focusable="false" tabIndex={-1} aria-hidden="true" />
				<span className="rp-rail-name">{item.name}</span>
			</button>
		);
	}

	return (
		<div className="rp-rail">
			<button
				type="button"
				className="rp-rail-brand"
				title="墨帖 · 回到内容页"
				aria-label="墨帖 · 回到内容页"
				onClick={function (e) { onPick('content', e.currentTarget); }}
			>
				<span className="rp-seal rp-rail-seal" aria-hidden="true">帖</span>
			</button>
			<nav className="rp-rail-nav" aria-label="功能分类">
				{RAIL_MAIN.slice(0, 1).map(function (item) { return railItem(item); })}
				<div className="rp-rail-divider" role="presentation" />
				{RAIL_MAIN.slice(1, 2).map(function (item) { return railItem(item); })}
				<div className="rp-rail-divider" role="presentation" />
				{RAIL_MAIN.slice(2).map(function (item) { return railItem(item); })}
				<div className="rp-rail-spacer" />
				<div className="rp-rail-divider" role="presentation" />
				<button
					type="button"
					data-page="more"
					title="关于 · 设置导入导出"
					aria-label="更多"
					className={'rp-rail-item rp-rail-more' + (page === 'more' ? ' is-current' : '')}
					aria-current={page === 'more' ? 'page' : undefined}
					onClick={function (e) { onPick('more', e.currentTarget); }}
				>
					<MoreHorizontal size={22} strokeWidth={1.75} focusable="false" tabIndex={-1} aria-hidden="true" />
					<span className="rp-rail-name">更多</span>
				</button>
			</nav>
			<button
				type="button"
				className="rp-rail-fold"
				title={collapsed ? '展开侧栏' : '收起侧栏'}
				aria-label={collapsed ? '展开侧栏' : '收起侧栏'}
				aria-expanded={collapsed ? 'false' : 'true'}
				onClick={onToggle}
			>
				<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
					strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
					{collapsed ? (
						<><path d="M13 6l5 6-5 6" /><path d="M7 6l5 6-5 6" /></>
					) : (
						<><path d="M11 6l-5 6 5 6" /><path d="M17 6l-5 6 5 6" /></>
					)}
				</svg>
			</button>
		</div>
	);
}
