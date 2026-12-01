import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { applyFields, setField } from './store.js';
import {
	INK_COLORS,
	INK_COLOR_KEYS,
	TRACE_COLOR_KEYS,
	TRACE_COLOR_NAMES,
	FONT_WEIGHTS,
	FONT_WEIGHT_NAMES
} from './core/index.js';
import { Group } from './Group.jsx';
import { SchemaRange, SchemaPercentRange } from './controls.jsx';

const INK_NAMES = { cinnabar: '朱砂', ink: '墨色', ochre: '赭石' };

/* 「文字」页：墨色 / 描红颜色 / 浓度 / 字体粗细 / 字形位置 / 拼音与笔顺开关。 */
export function TextPanel() {
	const config = useSelector(function (s) { return s.config; });
	const dispatch = useDispatch();
	function field(key, value) {
		dispatch(setField({ key: key, value: value }));
	}
	return (
		<Group title="文字">
			<div className="rp-field">
				<label>颜色</label>
				<div className="rp-swatches">
					{INK_COLOR_KEYS.map(function (key) {
						return (
							<button
								type="button"
								key={key}
								title={INK_NAMES[key] || key}
								aria-label={'墨色 ' + (INK_NAMES[key] || key)}
								aria-pressed={config.InkColor === key}
								className={config.InkColor === key ? 'is-active' : ''}
								style={{ background: INK_COLORS[key] }}
								onClick={function () { field('InkColor', key); }}
							/>
						);
					})}
				</div>
			</div>
			<div className="rp-field">
				<label>描红颜色</label>
				<div className="rp-swatches">
					{TRACE_COLOR_KEYS.map(function (key) {
						var isAuto = key === 'auto';
						/* auto = 跟随范字色并减半透明度：色块取当前 InkColor 并整体半透明 */
						var bg = isAuto ? (INK_COLORS[config.InkColor] || INK_COLORS.cinnabar) : INK_COLORS[key];
						return (
							<button
								type="button"
								key={key}
								title={TRACE_COLOR_NAMES[key]}
								aria-label={'描红颜色 ' + TRACE_COLOR_NAMES[key]}
								aria-pressed={config.TraceColor === key}
								className={(config.TraceColor === key ? 'is-active ' : '') + (isAuto ? 'is-trace-auto' : '')}
								style={{ background: bg }}
								onClick={function () { field('TraceColor', key); }}
							/>
						);
					})}
				</div>
				<p className="rp-hint-note">自动 = 与范字同色；浓度由下方「描红浓度」决定。</p>
			</div>
			<div className="rp-field">
				<label htmlFor="traceRatio">描红浓度</label>
				<SchemaRange schemaKey="TraceRatio" aria-valuetext={config.TraceRatio + '%'} display={config.TraceRatio + '%'} />
			</div>
			<div className="rp-field">
				<label htmlFor="inkAlpha">深浅</label>
				<SchemaPercentRange schemaKey="InkAlpha" aria-valuetext={Math.round(config.InkAlpha * 100) + '%'} />
			</div>
			<div className="rp-field">
				<label>字体粗细</label>
				<div className="rp-tpl">
					{FONT_WEIGHTS.map(function (w) {
						return (
							<button
								type="button"
								key={w}
								className={config.FontWeight === w ? 'is-active' : ''}
								aria-pressed={config.FontWeight === w}
								onClick={function () { field('FontWeight', w); }}
							>
								{FONT_WEIGHT_NAMES[w]}
							</button>
						);
					})}
				</div>
			</div>
			<div className="rp-field">
				<label htmlFor="inkWidth">笔画粗细</label>
				<SchemaRange schemaKey="InkWidth" aria-valuetext={'字号的 ' + (config.InkWidth / 10) + '%'} display={config.InkWidth === 0 ? '默认' : ('+' + config.InkWidth / 10 + '%')} />
				<p className="rp-hint-note">字形描边加粗，取字号的 0–8%（与「字体粗细」叠加）。</p>
			</div>
			<div className="rp-field">
				<label htmlFor="charScale">字体大小</label>
				<SchemaPercentRange schemaKey="CharScale" aria-valuetext={Math.round(config.CharScale * 100) + '%'} />
			</div>
			<div className="rp-field">
				<label htmlFor="charOffsetX">字体水平位置</label>
				<SchemaPercentRange schemaKey="CharOffsetX" aria-valuetext={Math.round(config.CharOffsetX * 100) + '%'} />
			</div>
			<div className="rp-field">
				<label htmlFor="charOffsetY">字体垂直位置</label>
				<SchemaPercentRange schemaKey="CharOffsetY" aria-valuetext={Math.round(config.CharOffsetY * 100) + '%'} />
			</div>
			<div className="rp-field rp-check">
				<input
					id="showPinyin"
					type="checkbox"
					checked={config.ShowPinyin}
					disabled={config.ZgType !== '5' && config.ZgType !== '10'}
					title={(config.ZgType !== '5' && config.ZgType !== '10') ? '拼音显示需「拼音格」或「格上拼音条」' : undefined}
					onChange={function (e) { field('ShowPinyin', e.target.checked); }}
				/>
				<label htmlFor="showPinyin">显示拼音{(config.ZgType !== '5' && config.ZgType !== '10') ? '（需拼音格 / 格上拼音条）' : ''}</label>
			</div>
			<div className="rp-field rp-check">
				<input
					id="pinyinBar"
					type="checkbox"
					checked={config.PinyinBar}
					title="田字格上方加一条窄拼音条（对齐 z2h「显示拼音」）"
					onChange={function (e) {
						/* 开关与格型双向联动：开则切到 '10'，关则从 '10' 退回田字格（单次快照，可撤销） */
						var on = e.target.checked;
						dispatch(applyFields({ fields: on
							? { PinyinBar: true, ZgType: '10' }
							: { PinyinBar: false, ZgType: config.ZgType === '10' ? '3' : config.ZgType } }));
					}}
				/>
				<label htmlFor="pinyinBar">格上拼音条（田字格上方窄条）</label>
			</div>
			<div className="rp-field rp-check">
				<input
					id="strokeAnim"
					type="checkbox"
					checked={config.StrokeAnim}
					onChange={function (e) { field('StrokeAnim', e.target.checked); }}
				/>
				<label htmlFor="strokeAnim">笔顺动画</label>
			</div>
			{/* 用法说明常驻：开启前也应知道触发方式 */}
			<p className="rp-hint-note">开启后，单字放大预览内可点「播放笔顺」观看书写顺序。</p>
			<div className="rp-field rp-check">
				<input
					id="strokeOrder"
					type="checkbox"
					checked={config.StrokeOrder}
					onChange={function (e) { field('StrokeOrder', e.target.checked); }}
				/>
				<label htmlFor="strokeOrder">静态笔顺（每格标 1..n 笔顺序号）</label>
			</div>
		</Group>
	);
}
