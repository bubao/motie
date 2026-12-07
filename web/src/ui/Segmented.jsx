/**
 * 分段选择（新 UI 层，M1 T1.6）：单选语义（aria-pressed），用于模式/主题等互斥选项。
 * options: [{ value, label }]；标签关联 ariaLabel / ariaLabelledBy 二选一。
 */
import React from 'react';
import './segmented.scss';

export function Segmented({ options, value, onChange, ariaLabel, ariaLabelledBy, size = 'md', className = '' }) {
	var cls = 'rp-seg' + (size === 'sm' ? ' rp-seg--sm' : '') + (className ? ' ' + className : '');
	return (
		<div className={cls} role="group" aria-label={ariaLabel} aria-labelledby={ariaLabelledBy}>
			{options.map(function (opt) {
				var on = opt.value === value;
				return (
					<button key={opt.value} type="button"
						className={'rp-seg-btn' + (on ? ' is-active' : '')}
						aria-pressed={on}
						onClick={function () { if (onChange) onChange(opt.value); }}>
						{opt.label}
					</button>
				);
			})}
		</div>
	);
}
