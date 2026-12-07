/**
 * 进阶模板与参数（M3 T3.2）：主区四选一之外的完整能力。
 * - 全部 7 个模板键原样保留（lead / trace3 / repeat 在此选择）；
 * - Trace* / Repeat* 参数改为直觉标签 + 白话说明，存储键与取值范围不变；
 * - 滑杆连续变化走 coalesce（一步撤销），与原 SchemaRange 行为一致。
 */
import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { setField } from '../../store.js';
import { ConfigSchema, TEMPLATES, REPEAT_UNITS, REPEAT_UNIT_NAMES } from '../../core/index.js';
import { Slider } from '../Slider.jsx';
import './template-advanced.scss';

function fmtGe(v) { return v + ' 格'; }

export function TemplateAdvanced() {
	var dispatch = useDispatch();
	var config = useSelector(function (s) { return s.config; });
	function field(key, value) {
		dispatch(setField({ key: key, value: value }));
	}
	function fieldCoalesced(key, value) {
		dispatch(setField({ key: key, value: value }, { coalesce: true }));
	}
	/* schema 驱动滑杆：min/max/step 取自 ConfigSchema，避免手写区间漂移 */
	function slider(key, label, format, hint, disabled) {
		var spec = ConfigSchema[key];
		return (
			<div className="rp-ui-adv-slider">
				<Slider
					id={key.charAt(0).toLowerCase() + key.slice(1)}
					label={label}
					value={config[key]}
					min={spec.min}
					max={spec.max}
					step={spec.step || 1}
					format={format}
					disabled={disabled}
					onChange={function (v) { fieldCoalesced(key, v); }}
				/>
				{hint ? <p className="rp-ui-adv-hint">{hint}</p> : null}
			</div>
		);
	}
	return (
		<div className="rp-ui rp-ui-adv">
			<span className="rp-ui-adv-label">全部模板</span>
			<div className="rp-ui-adv-tpls" role="group" aria-label="全部排版模板">
				{TEMPLATES.map(function (t) {
					var on = config.Template === t.key;
					return (
						<button
							type="button"
							key={t.key}
							className={'rp-ui-adv-tpl' + (on ? ' is-active' : '')}
							aria-pressed={on}
							onClick={function () { field('Template', t.key); }}
						>
							{t.name}
						</button>
					);
				})}
			</div>
			<p className="rp-ui-adv-note">常用方式见上方四张卡片；这里保留完整模板键与参数直调。</p>

			<div className="rp-ui-adv-fields">
				{slider(
					'TraceCount', '范字格数', fmtGe,
					'一字三描红：行首 N 格为深色范字，其余整行描红。',
					false
				)}
				{config.Mode !== 'control' && slider(
					'TraceRounds', '重复遍数',
					function (v) { return v <= 1 ? '不重复' : (v + ' 遍'); },
					'整段内容重复 N 遍：首遍按当前模板、其余遍描红；1 = 不重复。',
					false
				)}
				{config.Template === 'repeat' && (
					<>
						<div className="rp-ui-adv-select">
							<label htmlFor="repeatUnit">重复单元</label>
							<select
								id="repeatUnit"
								value={config.RepeatUnit}
								onChange={function (e) { field('RepeatUnit', e.target.value); }}
							>
								{REPEAT_UNITS.map(function (u) {
									return <option key={u} value={u}>{REPEAT_UNIT_NAMES[u]}</option>;
								})}
							</select>
							<p className="rp-ui-adv-hint">单字 = 一字一行；词组 = 一词一行（按空格分词）。</p>
						</div>
						{slider(
							'RepeatCount', '描红数量', fmtGe,
							'每个单元独占一行，行内重复该单元；每行格数 = 描红数量 + 1。',
							false
						)}
					</>
				)}
				{config.Template === 'rhythm' && (
					<>
						{slider('TraceModel', '每行范字', fmtGe, '节奏描红：行首深色范字的格数。', false)}
						{slider('TraceTrace', '每行描红', fmtGe, '范字之后接着的浅色描红格数，其余为无字空格。', false)}
						{slider(
							'TraceDecay', '递减节奏',
							function (v) { return v === 0 ? '不递减' : ('每行减 ' + v + ' 格'); },
							'每往下一行减少的描红格数；0 = 各行相同。',
							false
						)}
					</>
				)}
			</div>
		</div>
	);
}
