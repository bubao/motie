import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { setField } from './store.js';
import {
	ConfigSchema,
	Layout,
	TEMPLATES,
	VERTICAL_ALIGNS
} from './core/index.js';
import { Group } from './Group.jsx';
import { SchemaRange, SchemaPercentRange } from './controls.jsx';

/* 模板缩略图：按「当前生效列数 + traceCount」用与预览同一套 Z.Layout.cellRole 生成角色 */
const TPL_MAX_CELLS = 8;

function tplCells(template, cols, traceCount, rhythm) {
	var out = [];
	for (var i = 0; i < cols; i++) {
		var role = Layout.cellRole(i, template, traceCount, 0, rhythm);
		out.push(role === 'model' ? 'on' : role === 'trace' ? 'soft' : 'empty');
	}
	return out;
}

const VERTICAL_ALIGN_NAMES = { center: '居中', top: '靠顶', bottom: '靠底' };

/* 「版式」页：排版模板 / 描红节奏 / 行列 / 空行空列 / 垂直对齐 / 页首标题。
 * activeCols / colsMax / colsValue / isRepeat / gapMm 由 Panel 从版式真源透传。 */
export function LayoutPanel({ activeCols, colsMax, colsValue, isRepeat, gapMm }) {
	const config = useSelector(function (s) { return s.config; });
	const dispatch = useDispatch();
	const schema = ConfigSchema;
	function field(key, value) {
		dispatch(setField({ key: key, value: value }));
	}
	/* 数字输入逐键变化：合并为一步撤销（见 store.setField 的 coalesce 语义） */
	function fieldCoalesced(key, value) {
		dispatch(setField({ key: key, value: value }, { coalesce: true }));
	}
	var rhythmCfg = { model: config.TraceModel, trace: config.TraceTrace, decay: config.TraceDecay };
	var rowGapMmLabel = gapMm.toFixed(1) + ' mm';
	return (
		<Group title="排版">
			<div className="rp-field">
				<div className="rp-field-head">
					<label>排版模板</label>
					<span className="rp-tpl-note">每行 {activeCols} 格</span>
				</div>
				<div className="rp-tpl">
					{TEMPLATES.map(function (t) {
						var cells = tplCells(t.key, Math.min(activeCols, TPL_MAX_CELLS), config.TraceCount, rhythmCfg);
						return (
							<button
								type="button"
								key={t.key}
								className={config.Template === t.key ? 'is-active' : ''}
								aria-pressed={config.Template === t.key}
								onClick={function () { field('Template', t.key); }}
							>
								<span className="mini-grid">{cells.map(function (c, i) { return <i key={i} className={c}></i>; })}</span>
								{t.name}
							</button>
						);
					})}
				</div>
			</div>
			<div className="rp-field rp-check">
				<input
					id="highlightFirst"
					type="checkbox"
					checked={config.HighlightFirst}
					onChange={function (e) { field('HighlightFirst', e.target.checked); }}
				/>
				<label htmlFor="highlightFirst">每行首字为范字（深色）</label>
			</div>
			<div className="rp-field">
				<label htmlFor="traceCount">描红范字数（一字三描红）</label>
				<SchemaRange schemaKey="TraceCount" aria-valuetext={config.TraceCount + ' 格'} display={String(config.TraceCount)} />
			</div>
			{config.Mode !== 'control' && (
				<div className="rp-field">
					<label htmlFor="traceRounds">描红数量（内容重复遍数）</label>
					<SchemaRange schemaKey="TraceRounds" aria-valuetext={config.TraceRounds + ' 遍'} display={config.TraceRounds <= 1 ? '不重复' : (config.TraceRounds + ' 遍')} />
					<p className="rp-hint-note">整段内容重复 N 遍：首遍按当前模板、其余为描红（对齐 z2h「描红数量」）；1 = 不重复。</p>
				</div>
			)}
			{config.Template === 'repeat' && (
				<React.Fragment>
					<div className="rp-field">
						<label htmlFor="repeatUnit">重复单元</label>
						<select
							id="repeatUnit"
							className="rp-input"
							value={config.RepeatUnit}
							onChange={function (e) { field('RepeatUnit', e.target.value); }}
						>
							<option value="char">单字（一字一行）</option>
							<option value="word">词组（一词一行，按空格分词）</option>
						</select>
					</div>
					<div className="rp-field">
						<label htmlFor="repeatCount">描红数量</label>
						<SchemaRange schemaKey="RepeatCount" aria-valuetext={config.RepeatCount + ' 格'} display={String(config.RepeatCount)} />
					</div>
					<p className="rp-hint-note">每个单元独占一行，行内重复该单元；每行格数 = 描红数量 + 1（列宽随之收缩）。</p>
				</React.Fragment>
			)}
			{config.Template === 'rhythm' && (
				<React.Fragment>
					<div className="rp-field">
						<label htmlFor="traceModel">每行范字（深色）</label>
						<SchemaRange schemaKey="TraceModel" aria-valuetext={config.TraceModel + ' 格'} display={String(config.TraceModel)} />
					</div>
					<div className="rp-field">
						<label htmlFor="traceTrace">每行描红（浅色）</label>
						<SchemaRange schemaKey="TraceTrace" aria-valuetext={config.TraceTrace + ' 格'} display={String(config.TraceTrace)} />
					</div>
					<div className="rp-field">
						<label htmlFor="traceDecay">逐行递减描红</label>
						<SchemaRange schemaKey="TraceDecay" aria-valuetext={config.TraceDecay === 0 ? '不递减' : ('每行减 ' + config.TraceDecay + ' 格')} display={config.TraceDecay === 0 ? '不递减' : ('-' + config.TraceDecay)} />
					</div>
				</React.Fragment>
			)}
			<div className="rp-field">
				<label htmlFor="cols">每行格数</label>
				<SchemaRange schemaKey="Cols" aria-valuetext={config.Cols === 0 ? '自适应' : colsValue + ' 列'} max={colsMax} display={config.Cols === 0 ? '自适应' : String(colsValue)} />
			</div>
			<div className="rp-field">
				<label htmlFor="rowGap">行距（相对格子高）</label>
				<SchemaPercentRange schemaKey="RowGap" aria-valuetext={Math.round(config.RowGap * 100) + '%'} />
				<p className="rp-page-note">≈ {rowGapMmLabel}（随格高缩放）</p>
			</div>
			<div className="rp-field">
				<label htmlFor="charGap">字间距（格宽的百分比）</label>
				<SchemaRange schemaKey="CharGap" aria-valuetext={config.CharGap + '%'} display={config.CharGap + '%'} />
				{isRepeat && <p className="rp-page-note">单元重复下列数已锁定，字间距由格宽收缩分摊。</p>}
			</div>
			<div className="rp-field">
				<label htmlFor="blankRowEvery">空行间隔</label>
				<input
					id="blankRowEvery"
					className="rp-input"
					type="number"
					min={schema.BlankRowEvery.min}
					max={schema.BlankRowEvery.max}
					step={1}
					value={config.BlankRowEvery}
					onChange={function (e) { fieldCoalesced('BlankRowEvery', Number(e.target.value)); }}
				/>
				<p className="rp-page-note">每 N 行内容留 1 整行空临格；0 = 关闭（英文 / 控笔不适用）</p>
			</div>
			<div className="rp-field">
				<label htmlFor="blankColEvery">空列间隔</label>
				<input
					id="blankColEvery"
					className="rp-input"
					type="number"
					min={schema.BlankColEvery.min}
					max={schema.BlankColEvery.max}
					step={1}
					value={config.BlankColEvery}
					onChange={function (e) { fieldCoalesced('BlankColEvery', Number(e.target.value)); }}
				/>
				<p className="rp-page-note">每 N 个字后留 1 个空临格；0 = 关闭（英文 / 控笔不适用）</p>
			</div>
			<div className="rp-field">
				<label>垂直对齐</label>
				<div className="rp-tpl">
					{VERTICAL_ALIGNS.map(function (a) {
						return (
							<button
								type="button"
								key={a}
								className={config.VerticalAlign === a ? 'is-active' : ''}
								aria-pressed={config.VerticalAlign === a}
								onClick={function () { field('VerticalAlign', a); }}
							>
								{VERTICAL_ALIGN_NAMES[a]}
							</button>
						);
					})}
				</div>
			</div>
			<div className="rp-field">
				<label htmlFor="showPageTitle">页首标题</label>
				<div className="rp-tpl">
					<button
						type="button"
						id="showPageTitle"
						className={config.ShowPageTitle ? 'is-active' : ''}
						aria-pressed={config.ShowPageTitle}
						onClick={function () { field('ShowPageTitle', !config.ShowPageTitle); }}
					>
						{config.ShowPageTitle ? '每页显示' : '仅首页'}
					</button>
				</div>
				{config.ShowPageTitle && (
					<SchemaRange schemaKey="PageTitleScale" aria-valuetext={'格高 ' + config.PageTitleScale + '%'} display={config.PageTitleScale + '%'} />
				)}
				<p className="rp-hint-note">在每页首行之上显示内容标题（未填标题时不显示）。</p>
			</div>
		</Group>
	);
}
