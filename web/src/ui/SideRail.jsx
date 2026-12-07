/**
 * 功能分区导航（新 UI 层）：4 区平铺替代原 7 页（内容 / 样式 / 输出 / 字帖库）。
 * 旧 web/src/SideRail.jsx 已于 M8 删除，本类为唯一实现。
 * collapsed / onToggleFold 保留宽屏「收起面板」语义；onChange(key, trigger) 的 trigger
 * 供 App 记录触发按钮，用于窄屏抽屉 Esc 关闭后的焦点返还。
 */
import React from 'react';
import { NotebookPen, LayoutTemplate, Share, BookOpenText } from 'kubai-icons-react/line';
import './side-rail.scss';

const SECTIONS = [
	{ key: 'content', name: '内容', icon: NotebookPen },
	{ key: 'style', name: '样式', icon: LayoutTemplate },
	{ key: 'output', name: '输出', icon: Share },
	{ key: 'library', name: '字帖库', icon: BookOpenText }
];

export function SideRail({ page, onChange, collapsed = false, onToggleFold }) {
	/* trigger 供 App 记录触发按钮（窄屏抽屉 Esc 关闭后焦点返还） */
	function pick(key, trigger) {
		if (onChange) onChange(key, trigger);
	}

	return (
		<nav className="rp-ui rp-ui-rail" aria-label="功能分区">
			<button type="button" className="rp-ui-rail-brand" title="墨帖 · 回到内容页"
				aria-label="墨帖 · 回到内容页" onClick={function (e) { pick('content', e.currentTarget); }}>
				<span className="rp-ui-seal" aria-hidden="true">帖</span>
			</button>
			<div className="rp-ui-rail-nav">
				{SECTIONS.map(function (s) {
					var Ico = s.icon;
					var on = page === s.key;
					return (
						<button key={s.key} type="button" title={s.name} data-page={s.key}
						className={'rp-ui-rail-item' + (on ? ' is-current' : '')}
							aria-current={on ? 'page' : undefined}
							onClick={function (e) { pick(s.key, e.currentTarget); }}>
							<Ico size={22} strokeWidth={1.75} focusable="false" tabIndex={-1} aria-hidden="true" />
							<span className="rp-ui-rail-name">{s.name}</span>
						</button>
					);
				})}
			</div>
			<button type="button" className="rp-ui-rail-fold"
				title={collapsed ? '展开侧栏' : '收起侧栏'}
				aria-label={collapsed ? '展开侧栏' : '收起侧栏'}
				aria-expanded={collapsed ? 'false' : 'true'}
				onClick={onToggleFold}>
				<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
					strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
					{collapsed ? (
						<><path d="M13 6l5 6-5 6" /><path d="M7 6l5 6-5 6" /></>
					) : (
						<><path d="M11 6l-5 6 5 6" /><path d="M17 6l-5 6 5 6" /></>
					)}
				</svg>
			</button>
		</nav>
	);
}
