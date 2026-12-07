/**
 * 快捷形态（原内容页内联）：一键套用一组版式字段（Mode / Template / ZgType…）。
 * 归入「样式 → 整体风格」——它是版式概念，与外观预设同族（S1 归位，见 doc/decision-log.md）。
 * applyFields 语义、toast 文案与存储键均不变；高亮规则沿用全字段比对 + 超集遮蔽。
 */
import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { applyFields, pushToast } from '../../store.js';
import { CONTENT_FORMS } from '../../core/index.js';
import { Group } from '../Group.jsx';

/* 快捷形态高亮：对 apply 全字段比对（排除内容 / 标题）。
 * 子集形态会被超集形态遮蔽——如「英文字母」只声明 Mode+Template，套用「英文单词」
 * （多声明 ZgType / CharScale / EngPairCase）后两者都会命中；因此额外要求不存在
 * 另一个同样命中、且 apply 键集合严格包含本形态的形态，保证同时最多一个高亮。 */
function formMatches(form, cfg) {
	return Object.keys(form.apply).every(function (k) {
		if (k === 'Content' || k === 'Title') return true;
		var want = form.apply[k];
		var cur = cfg[k];
		if (want == null && cur == null) return true;
		if (typeof want === 'number' || typeof cur === 'number') return Number(want) === Number(cur);
		return String(want) === String(cur);
	});
}
function formActive(form, cfg) {
	if (!formMatches(form, cfg)) return false;
	var keys = Object.keys(form.apply || {});
	return !CONTENT_FORMS.some(function (other) {
		if (other === form || !formMatches(other, cfg)) return false;
		var otherKeys = Object.keys(other.apply || {});
		return otherKeys.length > keys.length && keys.every(function (k) { return otherKeys.indexOf(k) !== -1; });
	});
}

export function QuickForms() {
	var dispatch = useDispatch();
	var config = useSelector(function (s) { return s.config; });

	function applyForm(form) {
		dispatch(applyFields({ fields: Object.assign({}, form.apply || {}) }));
		dispatch(pushToast({ type: 'success', text: '已套用「' + form.name + '」。' }));
	}

	if (!CONTENT_FORMS.length) return null;
	return (
		<Group title="快捷形态" subtitle="一次套用一组版式字段">
			<div className="rp-schemes">
				{CONTENT_FORMS.map(function (f) {
					var active = formActive(f, config);
					return (
						<button
							type="button"
							key={f.key}
							className={'rp-scheme-btn' + (active ? ' is-active' : '')}
							aria-pressed={active}
							title={'套用：' + f.name}
							onClick={function () { applyForm(f); }}
						>
							{f.name}
						</button>
					);
				})}
			</div>
		</Group>
	);
}
