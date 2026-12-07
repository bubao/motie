/**
 * 下拉菜单（新 UI 层，M1 T1.6）：触发按钮 + 浮层列表。
 * 行为：Esc / 点击外部关闭；列表用 button[role=menuitem]，天然可 Tab 到达；
 * 返回焦点给触发按钮。完整方向键导航在接入顶栏设置（M5）时按需增强。
 * items: [{ value, label, danger }]
 */
import React, { useEffect, useRef, useState } from 'react';
import './menu.scss';

export function Menu({ label, items, onSelect, size = 'md', className = '' }) {
	var _useState = useState(false), open = _useState[0], setOpen = _useState[1];
	var rootRef = useRef(null);
	var triggerRef = useRef(null);

	useEffect(function () {
		if (!open) return;
		function onDocPointer(e) {
			if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
		}
		function onKey(e) {
			if (e.key === 'Escape') {
				setOpen(false);
				if (triggerRef.current) triggerRef.current.focus();
			}
		}
		document.addEventListener('mousedown', onDocPointer);
		document.addEventListener('keydown', onKey);
		return function () {
			document.removeEventListener('mousedown', onDocPointer);
			document.removeEventListener('keydown', onKey);
		};
	}, [open]);

	function pick(item) {
		setOpen(false);
		if (onSelect) onSelect(item.value);
		if (triggerRef.current) triggerRef.current.focus();
	}

	return (
		<div ref={rootRef} className={'rp-menu' + (className ? ' ' + className : '')}>
			<button ref={triggerRef} type="button" className="rp-menu-trigger rp-btn"
				aria-haspopup="menu" aria-expanded={open}
				onClick={function () { setOpen(!open); }}>
				{label}
			</button>
			{open ? (
				<div className="rp-menu-pop" role="menu" aria-label={label}>
					{items.map(function (it) {
						return (
							<button key={it.value} type="button" role="menuitem"
								className={'rp-menu-item' + (it.danger ? ' is-danger' : '')}
								onClick={function () { pick(it); }}>
								{it.label}
							</button>
						);
					})}
				</div>
			) : null}
		</div>
	);
}
