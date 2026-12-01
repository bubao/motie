import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { applyFields } from './store.js';
import { ZG_COLOR_VALUES, ZG_COLORS, sanitizeHexColor } from './core/index.js';

/* 预设色板命名（与 core 的 ZG_TYPES / ZG_COLORS 同序语义） */
const ZG_COLOR_NAMES = { '1': '绿色', '2': '灰色', '3': '红色', '4': '蓝色' };

/* 字格颜色行：预设色板（套用整体配色）+ 原生取色器（单独自定义）。
 * fieldKey = ZgLineColor / ZgBorderColor；colorKey 取预设色对的 line / border。 */
export function ZgColorField({ label, fieldKey, colorKey, hint }) {
	const config = useSelector(function (s) { return s.config; });
	const dispatch = useDispatch();
	/* 原生取色器本地暂存：onInput 连续变化只更新 draft，onChange（选定）才单次提交，避免撤销栈被拖色灌爆 */
	const [draft, setDraft] = useState('');
	const current = sanitizeHexColor(config[fieldKey]) || '';
	const fallbackHex = (ZG_COLOR_VALUES[config.ZgColor] || {})[colorKey] || '#000000';
	function apply(patch) {
		dispatch(applyFields({ fields: patch }));
	}
	return (
		<div className="rp-field">
			<label>{label}颜色</label>
			<div className="rp-zg-colors">
				<div className="rp-swatches">
					{/* 未自定义时按当前整体配色高亮；自定义后以自定义值为准 */}
					{ZG_COLORS.map(function (key) {
						const hex = (ZG_COLOR_VALUES[key] || {})[colorKey] || '';
						const activeHex = current || fallbackHex;
						return (
							<button
								type="button"
								key={key}
								title={ZG_COLOR_NAMES[key] || key}
								aria-label={label + '预设色 ' + (ZG_COLOR_NAMES[key] || key)}
								aria-pressed={activeHex === hex}
								className={activeHex === hex ? 'is-active' : ''}
								style={{ background: hex }}
								onClick={function () { apply({ ZgColor: key, [fieldKey]: hex }); }}
							/>
						);
					})}
				</div>
				<input
					type="color"
					className="rp-color-input"
					aria-label={label + '自定义颜色'}
					title="自定义颜色"
					value={draft || current || fallbackHex}
					onInput={function (e) { setDraft(e.target.value); }}
					onChange={function (e) {
						var v = e.target.value;
						setDraft('');
						apply({ [fieldKey]: v });
					}}
				/>
			</div>
			{hint ? <p className="rp-hint-note">{hint}</p> : null}
		</div>
	);
}
