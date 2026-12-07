/**
 * 练习方式画廊（M3 T3.2）：把「排版模板」翻译成四个直觉选项。
 * - 四张主卡：范字临摹 / 逐字描红 / 节奏描红 / 纯临写，对应 Template 键 normal / trace / rhythm / blank；
 *   其余模板（lead / trace3 / repeat）收进进阶组，模板键不出现在主区文案。
 * - 缩略图与预览同源：Layout.cellRole 逐格生成角色（范字深 / 描红浅 / 空临格），
 *   画两行以呈现「逐行递减」（rhythm 第二行描红变少）；不引入运行时元数据。
 */
import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { setField } from '../../store.js';
import { Layout } from '../../core/index.js';
import './practice-gallery.scss';

var PRACTICE_MODES = [
	{ key: 'normal', name: '范字临摹', desc: '每格都是深色范字，照着格子里的字写。' },
	{ key: 'trace', name: '逐字描红', desc: '整行浅色描红，跟着范字的笔画描。' },
	{ key: 'rhythm', name: '节奏描红', desc: '行首范字 + 其后描红，逐行减少描红、过渡到临写。' },
	{ key: 'blank', name: '纯临写', desc: '只有空格子，凭记忆默写。' }
];

/* 单行角色：与预览同一套 Layout.cellRole（真源唯一），traceCount/rhythm 取当前配置 */
function rowCells(template, cols, config, rowIndex) {
	var out = [];
	for (var i = 0; i < cols; i++) {
		var role = Layout.cellRole(i, template, config.TraceCount, rowIndex, {
			model: config.TraceModel,
			trace: config.TraceTrace,
			decay: config.TraceDecay
		});
		out.push(role);
	}
	return out;
}

export function PracticeGallery({ activeCols }) {
	var dispatch = useDispatch();
	var config = useSelector(function (s) { return s.config; });
	var cols = Math.max(2, Math.min(activeCols || 6, 8));
	return (
		<div className="rp-ui rp-ui-practice">
			<span className="rp-ui-practice-label">练习方式</span>
			<div className="rp-ui-practice-grid" role="group" aria-label="练习方式">
				{PRACTICE_MODES.map(function (m) {
					var on = config.Template === m.key;
					return (
						<button
							type="button"
							key={m.key}
							className={'rp-ui-practice-card' + (on ? ' is-active' : '')}
							aria-pressed={on}
							onClick={function () { dispatch(setField({ key: 'Template', value: m.key })); }}
						>
							<span className="rp-ui-practice-thumb" aria-hidden="true">
								{[0, 1].map(function (r) {
									return (
										<span key={r} className="rp-ui-practice-row" style={{ gridTemplateColumns: 'repeat(' + cols + ', 1fr)' }}>
											{rowCells(m.key, cols, config, r).map(function (role, i) {
												return <i key={i} className={'rp-ui-practice-cell ' + role}></i>;
											})}
										</span>
									);
								})}
							</span>
							<span className="rp-ui-practice-name" title={m.name}>{m.name}</span>
							<span className="rp-ui-practice-desc" title={m.desc}>{m.desc}</span>
						</button>
					);
				})}
			</div>
		</div>
	);
}
