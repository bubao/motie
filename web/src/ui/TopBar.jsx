/**
 * 顶栏（新 UI 层，M1 T1.7）：品牌 / 当前文档名 + 保存指示 / 主题 / 设置菜单。
 * 骨架阶段菜单项由外部传入（占位），接线在 M5：收编原「更多」页的资源来源、备份、接入等条目。
 */
import React from 'react';
import { Segmented } from './Segmented.jsx';
import { Menu } from './Menu.jsx';
import './top-bar.scss';

const THEME_OPTIONS = [
	{ value: 'light', label: '浅色' },
	{ value: 'dark', label: '深色' },
	{ value: 'system', label: '跟随系统' }
];

export function TopBar({ docName, version, theme, onThemeChange, localMode, menuItems = [], onMenuSelect }) {
	return (
		<header className="rp-ui rp-ui-topbar no-print">
			<div className="rp-ui-brand">
				<span className="rp-ui-seal" aria-hidden="true">帖</span>
				<span className="rp-ui-brand-name">墨帖</span>
				{version ? <span className="rp-ui-brand-version">v{version}</span> : null}
			</div>
			{localMode ? (
				<span className="rp-ui-backend-chip" title="未检测到桌面内核：配置 / 字体 / 字帖仅保存在本机浏览器存储中——刷新仍在，但不跟随账号、换设备不保留。"><span className="rp-ui-backend-dot" aria-hidden="true" />本地模式</span>
			) : null}
			<div className="rp-ui-doc">
				<span className="rp-ui-doc-name">{docName || '未命名字帖'}</span>
				<span className="rp-ui-save-state" title="保存状态在 M2 接入 Redux 后联动">已保存</span>
			</div>
			<div className="rp-ui-actions">
				<Segmented options={THEME_OPTIONS} value={theme} onChange={onThemeChange} ariaLabel="主题" />
				{menuItems.length ? <Menu label="设置" items={menuItems} onSelect={onMenuSelect} /> : null}
			</div>
		</header>
	);
}
