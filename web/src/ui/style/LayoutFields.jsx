/**
 * 常用版式字段（M3 T3.2）：从旧 LayoutPanel 抽出「模板之外」的行级参数，改用 rp-ui 控件。
 * 行为与存储键不变：每行首字范字 / 每行格数 / 行距 / 字间距 / 空行空列 / 垂直对齐 / 页首标题。
 * activeCols / colsMax / colsValue / isRepeat / gapMm 由 StylePanel 从版式真源透传。
 */
import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { setField } from '../../store.js';
import { ConfigSchema, VERTICAL_ALIGNS } from '../../core/index.js';
import { Slider } from '../Slider.jsx';
import './layout-fields.scss';

var VERTICAL_ALIGN_NAMES = { center: '居中', top: '靠顶', bottom: '靠底' };

function NumInput({ id, value, min, max, step, onChange }) {
	/* 数字输入逐键变化：合并为一步撤销（coalesce 语义） */
	return (
		<input
			id={id}
			className="rp-ui-num"
			type="number"
			min={min}
			max={max}
			step={step}
			value={value}
			onChange={function (e) {
				var n = Number(e.target.value);
				onChange(isFinite(n) ? n : value);
			}}
		/>
	);
}

export function LayoutFields({ activeCols, colsMax, colsValue, isRepeat, gapMm }) {
	var dispatch = useDispatch();
	var config = useSelector(function (s) { return s.config; });
	function field(key, value) {
		dispatch(setField({ key: key, value: value }));
	}
	function fieldCoalesced(key, value) {
		dispatch(setField({ key: key, value: value }, { coalesce: true }));
	}
	var rowGapSpec = ConfigSchema.RowGap;
	var rowGapPct = Math.round(config.RowGap * 100);
	var colsLabel = config.Cols === 0 ? '自适应' : (colsValue + ' 列');
	return (
		<div className="rp-ui rp-ui-layout-fields">
			<label className="rp-ui-check">
				<input
					id="highlightFirst"
					type="checkbox"
					checked={config.HighlightFirst}
					onChange={function (e) { field('HighlightFirst', e.target.checked); }}
				/>
				<span>每行首字为范字（深色）</span>
			</label>

			<Slider
				id="cols"
				label="每行格数"
				value={Math.min(config.Cols, colsMax)}
				min={0}
				max={colsMax}
				step={1}
				format={function () { return colsLabel; }}
				disabled={isRepeat}
				onChange={function (v) { fieldCoalesced('Cols', v); }}
			/>

			<Slider
				id="rowGap"
				label="行距（相对格子高）"
				value={rowGapPct}
				min={Math.round(rowGapSpec.min * 100)}
				max={Math.round(rowGapSpec.max * 100)}
				step={1}
				format={function (v) { return v + '%'; }}
				onChange={function (v) { fieldCoalesced('RowGap', v / 100); }}
			/>
			<p className="rp-ui-layout-hint">≈ {gapMm.toFixed(1)} mm（随格高缩放）</p>

			<Slider
				id="charGap"
				label="字间距（格宽的百分比）"
				value={config.CharGap}
				min={ConfigSchema.CharGap.min}
				max={ConfigSchema.CharGap.max}
				step={ConfigSchema.CharGap.step || 5}
				format={function (v) { return v + '%'; }}
				onChange={function (v) { fieldCoalesced('CharGap', v); }}
			/>
			{isRepeat && <p className="rp-ui-layout-hint">每行格数已由重复次数决定；字间距随格宽自动调整。</p>}

			<div className="rp-ui-layout-num">
				<label htmlFor="blankRowEvery">空行间隔</label>
				<NumInput
					id="blankRowEvery"
					value={config.BlankRowEvery}
					min={ConfigSchema.BlankRowEvery.min}
					max={ConfigSchema.BlankRowEvery.max}
					step={1}
					onChange={function (v) { fieldCoalesced('BlankRowEvery', v); }}
				/>
				<p className="rp-ui-layout-hint">每 N 行内容留 1 整行空临格；0 = 关闭（英文 / 控笔不适用）</p>
			</div>

			<div className="rp-ui-layout-num">
				<label htmlFor="blankColEvery">空列间隔</label>
				<NumInput
					id="blankColEvery"
					value={config.BlankColEvery}
					min={ConfigSchema.BlankColEvery.min}
					max={ConfigSchema.BlankColEvery.max}
					step={1}
					onChange={function (v) { fieldCoalesced('BlankColEvery', v); }}
				/>
				<p className="rp-ui-layout-hint">每 N 个字后留 1 个空临格；0 = 关闭（英文 / 控笔不适用）</p>
			</div>

			<div className="rp-ui-layout-seg">
				<span className="rp-ui-layout-label">垂直对齐</span>
				<div className="rp-ui-layout-seg-btns" role="group" aria-label="垂直对齐">
					{VERTICAL_ALIGNS.map(function (a) {
						var on = config.VerticalAlign === a;
						return (
							<button
								type="button"
								key={a}
								className={'rp-ui-layout-seg-btn' + (on ? ' is-active' : '')}
								aria-pressed={on}
								onClick={function () { field('VerticalAlign', a); }}
							>
								{VERTICAL_ALIGN_NAMES[a]}
							</button>
						);
					})}
				</div>
			</div>

			<div className="rp-ui-layout-seg">
				<span className="rp-ui-layout-label" id="showPageTitleLabel">页首标题</span>
				<div className="rp-ui-layout-seg-btns" role="group" aria-labelledby="showPageTitleLabel">
					<button
						type="button"
						id="showPageTitle"
						className={'rp-ui-layout-seg-btn' + (config.ShowPageTitle ? ' is-active' : '')}
						aria-pressed={config.ShowPageTitle}
						onClick={function () { field('ShowPageTitle', !config.ShowPageTitle); }}
					>
						{config.ShowPageTitle ? '每页显示' : '仅首页'}
					</button>
				</div>
				{config.ShowPageTitle && (
					<Slider
						id="pageTitleScale"
						label="标题字号（格高比）"
						value={config.PageTitleScale}
						min={ConfigSchema.PageTitleScale.min}
						max={ConfigSchema.PageTitleScale.max}
						step={1}
						format={function (v) { return v + '%'; }}
						onChange={function (v) { fieldCoalesced('PageTitleScale', v); }}
					/>
				)}
				<p className="rp-ui-layout-hint">在每页首行之上显示内容标题（未填标题时不显示）。</p>
			</div>
		</div>
	);
}
