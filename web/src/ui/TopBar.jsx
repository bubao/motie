/**
 * 顶栏（新 UI 层，M1 T1.7）：品牌 / 本地模式 chip / 当前文档名 / 主题。
 * 设置入口回归左侧栏底部（见 SideRail）；「本地模式」chip 为状态 + 可点击
 * （S2 设置重组，见 doc/decision-log.md）：点击直达设置·接入，排查内核连接。
 */
import React from 'react';
import { Segmented } from './Segmented.jsx';
import './top-bar.scss';

const THEME_OPTIONS = [
	{ value: 'light', label: '浅色' },
	{ value: 'dark', label: '深色' },
	{ value: 'system', label: '跟随系统' }
];

export function TopBar({ docName, version, theme, onThemeChange, localMode, onLocalClick }) {
	return (
		<header className="rp-ui rp-ui-topbar no-print">
			<div className="rp-ui-brand">
				<span className="rp-ui-seal" aria-hidden="true">帖</span>
				<span className="rp-ui-brand-name">墨帖</span>
				{version ? <span className="rp-ui-brand-version">v{version}</span> : null}
			</div>
			{localMode ? (
				<button type="button" className="rp-ui-backend-chip"
					title="未检测到桌面内核：配置 / 字体 / 字帖仅保存在本机浏览器存储中——刷新仍在，但不跟随账号、换设备不保留。点击打开「设置 → 接入」排查。"
					onClick={onLocalClick}>
					<span className="rp-ui-backend-dot" aria-hidden="true" />本地模式
				</button>
			) : null}
			<div className="rp-ui-doc">
				<span className="rp-ui-doc-name">{docName || '未命名字帖'}</span>
			</div>
			<div className="rp-ui-actions">
				<Segmented options={THEME_OPTIONS} value={theme} onChange={onThemeChange} ariaLabel="主题" />
			</div>
		</header>
	);
}
