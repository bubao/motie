/**
 * 选择字段（新 UI 层，M1 T1.6）：label + 原生 select（保留系统弹层行为）。
 */
import React from 'react';
import './select.scss';

export function Select({ id, label, hint, value, options, onChange, disabled }) {
	return (
		<div className="rp-select-field">
			<label className="rp-select-head" htmlFor={id}>
				<span className="rp-select-label">{label}</span>
			</label>
			<select id={id} className="rp-select" value={value} disabled={disabled}
				onChange={function (e) { if (onChange) onChange(e.target.value); }}>
				{options.map(function (opt) {
					return <option key={opt.value} value={opt.value} disabled={!!opt.disabled}>{opt.label}</option>;
				})}
			</select>
			{hint ? <p className="rp-field-hint">{hint}</p> : null}
		</div>
	);
}
