/**
 * 滑杆字段（新 UI 层，M1 T1.6）：标签 + 当前值 + range 输入。
 * onChange 回传数值；format 可自定义气泡显示（如百分比/单位）。
 * ariaValueText：读屏播报具体值（如「12.0 mm」）而非裸数字。
 * 注：数值气泡是 label 的兄弟节点而非子节点——label 文本保持纯净
 * （读屏不重复播报数值，表单测试按字段名精确匹配 label）。
 */
import React from 'react';
import './slider.scss';

export function Slider({ id, label, value, min, max, step = 1, onChange, format, disabled, ariaValueText }) {
	var shown = format ? format(value) : String(value);
	return (
		<div className="rp-slider-field">
			<label className="rp-slider-label" htmlFor={id}>{label}</label>
			<span className="rp-slider-value">{shown}</span>
			<input id={id} className="rp-range" type="range" min={min} max={max} step={step}
				value={value} disabled={disabled} aria-valuetext={ariaValueText != null ? ariaValueText : shown}
				onChange={function (e) { if (onChange) onChange(Number(e.target.value)); }} />
		</div>
	);
}
