import React, { useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { switchMode as switchModeAction } from './store.js';
import { MODES, MODE_NAMES } from './core/index.js';

/* 字帖类型页签（内容页顶部）：左右方向键循环、Home / End 跳转；
 * roving tabindex + 切换后焦点跟随（P2-6）。自包含读 store，无 props。 */
export function ModeTabs() {
	const dispatch = useDispatch();
	const mode = useSelector(function (s) { return s.config.Mode; });
	var tabRefs = useRef({});

	function onTabKeyDown(e) {
		var idx = MODES.indexOf(mode);
		var next = -1;
		if (e.key === 'ArrowLeft') next = (idx - 1 + MODES.length) % MODES.length;
		else if (e.key === 'ArrowRight') next = (idx + 1) % MODES.length;
		else if (e.key === 'Home') next = 0;
		else if (e.key === 'End') next = MODES.length - 1;
		if (next < 0) return;
		e.preventDefault();
		var m = MODES[next];
		dispatch(switchModeAction(m));
		var el = tabRefs.current[m];
		if (el && el.focus) el.focus();
	}

	return (
		<div className="rp-tabs" role="tablist" aria-label="字帖类型" onKeyDown={onTabKeyDown}>
			{MODES.map(function (m) {
				var selected = mode === m;
				return (
					<button
						type="button"
						key={m}
						id={'zitie-tab-' + m}
						role="tab"
						aria-selected={selected}
						aria-controls={'zitie-tabpanel-' + m}
						tabIndex={selected ? 0 : -1}
						ref={function (el) { tabRefs.current[m] = el; }}
						className={'rp-tab' + (selected ? ' is-active' : '')}
						title={'切换到' + MODE_NAMES[m] + '（版式随之切换，各类型独立记忆）'}
						onClick={function () { dispatch(switchModeAction(m)); }}
					>
						{MODE_NAMES[m]}
					</button>
				);
			})}
		</div>
	);
}
