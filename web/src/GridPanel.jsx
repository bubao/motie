import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { applyFields, setField } from './store.js';
import {
	ConfigSchema,
	DEFAULTS,
	ZG_TYPES,
	ZG_LINE_MODES,
	ZG_LINE_MODE_NAMES,
	ZG_DASH_STYLES,
	ZG_DASH_STYLE_NAMES,
	ZG_LINE_CAPS,
	ZG_LINE_CAP_NAMES,
	ZG_TYPE_HINTS,
	ZG_SCHEMES,
	resolveZgOptions,
	buildZgSvg
} from './core/index.js';
import { Group } from './Group.jsx';
import { SchemaRange } from './controls.jsx';
import { ZgColorField } from './ZgColorField.jsx';

const ZG_TYPE_NAMES = { '1': '田字格', '2': '米字格', '3': '米字回字', '4': '回字格', '5': '拼音格', '6': '方格', '7': '数字格', '8': '井字格', '9': '英文四线格', '10': '田字格+拼音条' };

/* 「字格」页：推荐搭配 / 样式 / 尺寸 / 颜色 / 格线。
 * gridMm 由 Panel 从同一份版式真源（useSheetLayout）传入，避免重复计算。 */
export function GridPanel({ gridMm }) {
	const config = useSelector(function (s) { return s.config; });
	const dispatch = useDispatch();
	function field(key, value) {
		dispatch(setField({ key: key, value: value }));
	}
	/* 实际生效列数：单元重复（对齐 z2h 描红本）锁定为「描红数 + 1」 */
	var isRepeat = config.Template === 'repeat';
	var gridSizeLabel = gridMm.toFixed(1) + ' mm';
	var ratioLabel = config.GridRatio > 0 ? '×' + (config.GridRatio / 100).toFixed(2) : '自动';
	var lineScaleLabel = '×' + (config.ZgLineScale / 100).toFixed(2);
	var borderScaleLabel = config.ZgBorderScale > 0 ? '×' + (config.ZgBorderScale / 100).toFixed(2) : '自动';
	var innerRatioLabel = config.ZgInnerRatio + '%';
	var engMidLabel = Math.round(config.ZgEngMid / 3) + '%';
	var pinyinTopLabel = config.ZgPinyinTop + '%';
	var baselineLabel = config.ZgBaselinePos + '%';
	/* 恢复字格外观：把 grid 组字段全部重置为默认（含颜色 / 格型 / 线条）；
	 * 走 applyFields 单次快照，避免逐字段产生 N 步撤销。 */
	function resetGridAppearance() {
		var patch = {};
		Object.keys(ConfigSchema).forEach(function (k) {
			if (ConfigSchema[k].group === 'grid') patch[k] = DEFAULTS[k];
		});
		dispatch(applyFields({ fields: patch }));
	}
	return (
		<>
				<Group title="字格">
					<div className="rp-field">
						<label>推荐搭配</label>
						<div className="rp-schemes">
							{ZG_SCHEMES.map(function (s) {
								return (
									<button
										type="button"
										key={s.key}
										className="rp-scheme-btn"
										title={'套用「' + s.name + '」的一组外观设置'}
										onClick={function () {
											var patch = {};
											Object.keys(s.apply).forEach(function (k) { patch[k] = s.apply[k]; });
											dispatch(applyFields({ fields: patch }));
										}}
									>
										{s.name}
									</button>
								);
							})}
						</div>
					</div>
					<div className="rp-field">
						<label>样式</label>
						<div className="rp-zg-styles">
							{ZG_TYPES.map(function (type) {
								var name = ZG_TYPE_NAMES[type] || type;
								/* 用当前线条设置画缩略图，与预览 / PDF 同源（resolveZgOptions + buildZgSvg） */
								var icon = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
									buildZgSvg(resolveZgOptions(Object.assign({}, config, { ZgType: type })))
								);
								return (
									<button
										type="button"
										key={type}
										title={name}
										aria-pressed={config.ZgType === type}
										className={'rp-zg-btn' + (config.ZgType === type ? ' is-active' : '')}
										onClick={function () {
											/* 格上拼音条与格型双向联动：选 '10' 即开，离开 '10' 即关（单次快照，可撤销） */
											var fields = { ZgType: type };
											if (type === '10') fields.PinyinBar = true;
											else if (config.PinyinBar) fields.PinyinBar = false;
											dispatch(applyFields({ fields: fields }));
										}}
									>
										<span className="rp-zg-icon" style={{ backgroundImage: "url('" + icon + "')" }} />
										<span className="rp-zg-name">{name}</span>
									</button>
								);
							})}
						</div>
						<p className="rp-hint-note">{ZG_TYPE_HINTS[config.ZgType]}</p>
					</div>
					<div className="rp-field">
						<label htmlFor="gridSize">格子大小</label>
						<SchemaRange schemaKey="GridSize" disabled={isRepeat} aria-valuetext={gridSizeLabel} display={gridSizeLabel} />
						{isRepeat && <p className="rp-hint-note">单元重复下列数已锁定，格子大小由版式自动均分。</p>}
					</div>
					<div className="rp-field">
						<label htmlFor="gridRatio">宽高比</label>
						<SchemaRange schemaKey="GridRatio" aria-valuetext={ratioLabel} display={ratioLabel} />
					</div>
					{/* 格型内部参数：只对相关格型显示 */}
					{(config.ZgType === '3' || config.ZgType === '4') && (
						<div className="rp-field">
							<label htmlFor="zgInnerRatio">内框边距</label>
							<SchemaRange schemaKey="ZgInnerRatio" aria-valuetext={innerRatioLabel} display={innerRatioLabel} />
							<p className="rp-hint-note">回字内框的大小，数值越大框越小。</p>
						</div>
					)}
					{config.ZgType === '5' && (
						<div className="rp-field">
							<label htmlFor="zgPinyinTop">上区高度</label>
							<SchemaRange schemaKey="ZgPinyinTop" aria-valuetext={pinyinTopLabel} display={pinyinTopLabel} />
							<p className="rp-hint-note">拼音区（四线三格）占整格的高度。</p>
						</div>
					)}
					{config.ZgType === '7' && (
						<div className="rp-field">
							<label htmlFor="zgBaselinePos">基线位置</label>
							<SchemaRange schemaKey="ZgBaselinePos" aria-valuetext={baselineLabel} display={baselineLabel} />
							<p className="rp-hint-note">基线距格顶的距离，以上区域写字。</p>
						</div>
					)}
					{config.ZgType === '9' && (
						<div className="rp-field">
							<label htmlFor="zgEngMid">中间区高度</label>
							<SchemaRange schemaKey="ZgEngMid" aria-valuetext={engMidLabel} display={engMidLabel} />
							<p className="rp-hint-note">字母主体高度（x-height），上下两区对称。</p>
						</div>
					)}
					{(config.ZgType === '1' || config.ZgType === '2' || config.ZgType === '3' || config.ZgType === '4' || config.ZgType === '8') && (
						<div className="rp-field rp-check">
							<input
								id="zgStartDot"
								type="checkbox"
								checked={config.ZgStartDot}
								onChange={function (e) { field('ZgStartDot', e.target.checked); }}
							/>
							<label htmlFor="zgStartDot">起笔点标记</label>
						</div>
					)}
					<div className="rp-field">
						<button type="button" className="rp-reset-btn" onClick={resetGridAppearance}>恢复默认外观</button>
					</div>
				</Group>
					<Group title="颜色">
						<ZgColorField label="内部线" fieldKey="ZgLineColor" colorKey="line"
							hint="预设色板套用整体配色，取色器可单独自定义。" />
						<ZgColorField label="外框" fieldKey="ZgBorderColor" colorKey="border" />
						<div className="rp-field">
							<label htmlFor="zgOpacity">不透明度</label>
							<SchemaRange schemaKey="ZgOpacity" aria-valuetext={config.ZgOpacity + '%'} display={config.ZgOpacity + '%'} />
							<p className="rp-hint-note">调低可省墨，或让范字在格线上更突出。</p>
						</div>
					</Group>
					<Group title="格线">
						<div className="rp-field">
							<label>外框样式</label>
							<div className="rp-tpl">
								{ZG_LINE_MODES.map(function (m) {
									return (
										<button
											type="button"
											key={m}
											className={config.ZgLineMode === m ? 'is-active' : ''}
											aria-pressed={config.ZgLineMode === m}
											onClick={function () { field('ZgLineMode', m); }}
										>
											{ZG_LINE_MODE_NAMES[m]}
										</button>
									);
								})}
							</div>
						</div>
						<div className="rp-field">
							<label>内部线样式</label>
							<div className="rp-tpl">
								{ZG_LINE_MODES.map(function (m) {
									return (
										<button
											type="button"
											key={m}
											className={config.ZgInnerLineMode === m ? 'is-active' : ''}
											aria-pressed={config.ZgInnerLineMode === m}
											onClick={function () { field('ZgInnerLineMode', m); }}
										>
											{ZG_LINE_MODE_NAMES[m]}
										</button>
									);
								})}
							</div>
							<p className="rp-hint-note">米字 / 田字的辅助线；拼音格上区末线为骨架实线，不受影响。</p>
						</div>
						<div className="rp-field">
							<label htmlFor="zgLineScale">内部线粗细</label>
							<SchemaRange schemaKey="ZgLineScale" aria-valuetext={lineScaleLabel} display={lineScaleLabel} />
						</div>
						<div className="rp-field">
							<label htmlFor="zgBorderScale">外框粗细</label>
							<SchemaRange schemaKey="ZgBorderScale" aria-valuetext={borderScaleLabel} display={borderScaleLabel} />
							<p className="rp-hint-note">自动：拼音格与内部线同粗，其余为 2 倍。</p>
						</div>
						<div className="rp-field">
							<label>虚线形态</label>
							<div className="rp-tpl">
								{ZG_DASH_STYLES.map(function (s) {
									return (
										<button
											type="button"
											key={s}
											className={config.ZgDashStyle === s ? 'is-active' : ''}
											aria-pressed={config.ZgDashStyle === s}
											onClick={function () { field('ZgDashStyle', s); }}
										>
											{ZG_DASH_STYLE_NAMES[s]}
										</button>
									);
								})}
							</div>
						</div>
					<div className="rp-field">
						<label htmlFor="zgDashDensity">虚线密度</label>
						<SchemaRange schemaKey="ZgDashDensity" aria-valuetext={config.ZgDashDensity + '%'} display={config.ZgDashDensity + '%'} />
					</div>
					<div className="rp-field">
						<label>线端样式</label>
						<div className="rp-tpl">
							{ZG_LINE_CAPS.map(function (c) {
								return (
									<button
										type="button"
										key={c}
										className={config.ZgLineCap === c ? 'is-active' : ''}
										aria-pressed={config.ZgLineCap === c}
										onClick={function () { field('ZgLineCap', c); }}
									>
										{ZG_LINE_CAP_NAMES[c]}
									</button>
								);
							})}
						</div>
					</div>
					<div className="rp-field rp-check">
						<input
							id="zgCrisp"
							type="checkbox"
							checked={config.ZgCrisp}
							onChange={function (e) { field('ZgCrisp', e.target.checked); }}
						/>
						<label htmlFor="zgCrisp">细线锐利</label>
					</div>
					{/* 副作用说明常驻：无论开关都应知道斜线代价 */}
					<p className="rp-hint-note">关闭抗锯齿，横竖线更锐利；斜线可能出现锯齿感。</p>
				</Group>
		</>
	);
}
