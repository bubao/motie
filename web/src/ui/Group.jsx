/**
 * 分组（唯一真源）：两种 variant 收在同一组件。
 * - card（默认）：卡片容器 + 可折叠标题（defaultCollapsed / persistKey 生效，
 *   折叠态按 `zitie.group-collapsed.<key>` 跨会话记忆，沿 rail-collapsed 既有约定）。
 * - flat：静态小标题（无边框无底色、左朱砂竖条），用于卡片内部的子分区与设置框等
 *   不需要折叠的场景；忽略 subtitle / defaultCollapsed / persistKey。
 */
import React, { useState } from 'react';
import './group.scss';

/* 三态：true(值'1')=折叠 / false(值'0')=展开 / null=无记录或存储不可用（交回 defaultCollapsed） */
function readPersisted(key) {
	try {
		var v = window.localStorage.getItem('zitie.group-collapsed.' + key);
		if (v === '1') return true;
		if (v === '0') return false;
		return null;
	} catch (e) {
		return null;
	}
}

export function Group({ title, subtitle, defaultCollapsed = false, persistKey, variant = 'card', children, className = '' }) {
	var _useState = useState(function () {
		var saved = persistKey ? readPersisted(persistKey) : null;
		return saved == null ? defaultCollapsed : saved;
	});
	var collapsed = _useState[0];
	var setCollapsed = _useState[1];
	function toggle() {
		var next = !collapsed;
		setCollapsed(next);
		if (persistKey) {
			try { window.localStorage.setItem('zitie.group-collapsed.' + persistKey, next ? '1' : '0'); } catch (e) { /* 存储不可用：仅本次生效 */ }
		}
	}
	var bodyId = 'rp-ui-group-body-' + Math.random().toString(36).slice(2);
	if (variant === 'flat') {
		return (
			<section className={'rp-ui-group rp-ui-group--flat' + (className ? ' ' + className : '')}>
				{/* tabIndex=-1：不进 Tab 序，但允许程序化聚焦（设置框 focusGroup 定位分区标题） */}
				<h3 className="rp-ui-group-title" tabIndex={-1}>{title}</h3>
				{children}
			</section>
		);
	}
	return (
		<section className={'rp-ui-group' + (collapsed ? ' is-collapsed' : '') + (className ? ' ' + className : '')}>
			<button type="button" className="rp-ui-group-title" aria-expanded={!collapsed} aria-controls={bodyId}
				onClick={toggle}>
				<span className="rp-ui-group-text">
					<span className="rp-ui-group-name">{title}</span>
					{subtitle ? <span className="rp-ui-group-sub">{subtitle}</span> : null}
				</span>
				<svg className="rp-ui-group-caret" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
					<path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
				</svg>
			</button>
			<div className="rp-ui-group-body" id={bodyId} hidden={collapsed}>
				{children}
			</div>
		</section>
	);
}
