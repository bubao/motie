import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { ConfigSchema } from './core/index.js';
import { setField } from './store.js';
import { Slider } from './ui/Slider.jsx';

/**
 * Schema 驱动的滑杆封装（T7.4）：内部渲染新 UI 控件 ui/Slider（标签 + 数值气泡），
 * min / max / step 仍取自 ConfigSchema，避免 Panel 手写区间与 schema 漂移。
 * 拖拽连续变化保持 coalesce：一次拖动只记一步撤销（见 store.setField）。
 */

/* 控件 id：首字母小写，与历史 htmlFor（traceCount / rowGap / gridSize / inkAlpha）一致 */
function fieldId(schemaKey) { return schemaKey.charAt(0).toLowerCase() + schemaKey.slice(1); }

/* 整数滑杆。max 可显式覆盖（如「每行格数」按纸宽动态上限）。
 * label / hint 由调用方传入（原手写 <label> 与 rp-hint-note 合并而来）。 */
export function SchemaRange({ schemaKey, label, hint, display, max, disabled, ['aria-valuetext']: ariaValueText }) {
	const dispatch = useDispatch();
	const config = useSelector(function (s) { return s.config; });
	const spec = ConfigSchema[schemaKey];
	const upper = max != null ? max : spec.max;
	const value = Math.min(config[schemaKey], upper);
	return (
		<div className="rp-field">
			<Slider
				id={fieldId(schemaKey)}
				label={label}
				value={value}
				min={spec.min}
				max={upper}
				step={spec.step || 1}
				disabled={disabled}
				format={function () { return display != null ? display : String(value); }}
				ariaValueText={ariaValueText != null ? ariaValueText : display}
				onChange={function (v) { dispatch(setField({ key: schemaKey, value: v }, { coalesce: true })); }}
			/>
			{hint ? <p className="rp-hint-note">{hint}</p> : null}
		</div>
	);
}

/* 百分比滑杆：内部 0–1，UI 0–100。 */
export function SchemaPercentRange({ schemaKey, label, hint, disabled, ['aria-valuetext']: ariaValueText }) {
	const dispatch = useDispatch();
	const config = useSelector(function (s) { return s.config; });
	const spec = ConfigSchema[schemaKey];
	const percent = Math.round(config[schemaKey] * 100);
	return (
		<div className="rp-field">
			<Slider
				id={fieldId(schemaKey)}
				label={label}
				value={percent}
				min={Math.round(spec.min * 100)}
				max={Math.round(spec.max * 100)}
				step={1}
				disabled={disabled}
				format={function () { return percent + '%'; }}
				ariaValueText={ariaValueText != null ? ariaValueText : (percent + '%')}
				onChange={function (v) { dispatch(setField({ key: schemaKey, value: v / 100 }, { coalesce: true })); }}
			/>
			{hint ? <p className="rp-hint-note">{hint}</p> : null}
		</div>
	);
}
