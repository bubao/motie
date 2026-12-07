/**
 * 内容面板（新 UI 层，M2 T2.2）：场景化字帖类型 tabs + 内容输入 + 快捷来源（示例库 / 打开 txt）
 * + 标题 + 内容工具 + 重复字统计。store 接线沿用 configSlice（setField / setContent / switchMode）。
 * rows / pages 由外壳按版式真源统计后传入，保证面板与预览口径一致。
 */
import React, { useMemo, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { applyFields, pushToast, setContent, setField, switchMode } from '../store.js';
import {
	ConfigSchema,
	ContentModel,
	CONTROL_PATTERNS,
	CONTROL_PATHS,
	CONTENT_FORMS,
	STROKE_LIBRARY,
	STROKE_NAMES,
	strokePath,
	MODES,
	MODE_NAMES
} from '../core/index.js';
import { Group } from './Group.jsx';
import { SourceSamples } from './content/SourceSamples.jsx';
import { ContentToolbox } from './content/ContentToolbox.jsx';
import './content-panel.scss';

/* 内容页顶部只暴露语义入口（P2）：mixed（汉字）/ english / stroke / control；
 * number / pinyin 解析与 hanzi 相同（P1 混排），不再占独立 tab，
 * 由「快捷形态」与备份恢复进入，Mode 枚举与快照记忆保持兼容。 */
var CONTENT_TABS = ['hanzi', 'english', 'stroke', 'control'];
var CONTENT_TAB_NAMES = { hanzi: '混合', english: '英文', stroke: '笔画', control: '控笔' };

/* 场景化文案：每个类型一句话说明「练什么」（IA 术语归一的一部分） */
var MODE_SCENES = {
	hanzi: '汉字 · 数字 · 字母自由混排',
	stroke: '基本笔画 · 运笔练习',
	number: '数字认读与书写',
	pinyin: '拼音字母 · 声调拼读',
	english: '按词折行的字母练习',
	control: '控笔图形 · 手眼协调'
};

var MODE_PLACEHOLDERS = {
	hanzi: '汉字 / 数字 / 字母自由混排；换行分段，空行分页；空格留一个空格子',
	number: '输入数字（0-9），换行分段，空行分页',
	pinyin: '支持带调字母 ā á ǎ à；空格分词',
	english: '按词折行，空格分词，词不拆断',
	stroke: '输入笔画名称（如「横竖撇捺」），或点下方笔画库插入',
	control: '输入图形字符逐行编排，如 123 或 1A2B；留空＝整版用上方图案'
};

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

export function ContentPanel({ contentRef, rows, pages }) {
	const dispatch = useDispatch();
	const config = useSelector(function (s) { return s.config; });
	const schema = ConfigSchema;
	var tabRefs = useRef({});
	var mode = config.Mode;

	/* 重复字统计：仅内容变化时重算（P3-13） */
	var stats = useMemo(function () {
		return ContentModel.charStats(config.Content, config.Mode);
	}, [config.Content, config.Mode]);

	function field(key, value) {
		dispatch(setField({ key: key, value: value }));
	}
	/* 数字输入逐键变化：合并为一步撤销（见 store.setField 的 coalesce 语义） */
	function fieldCoalesced(key, value) {
		dispatch(setField({ key: key, value: value }, { coalesce: true }));
	}
	function applyForm(form) {
		dispatch(applyFields({ fields: Object.assign({}, form.apply || {}) }));
		dispatch(pushToast({ type: 'success', text: '已套用「' + form.name + '」。' }));
	}

	/* 类型页签：左右方向键循环、Home / End 跳转；roving tabindex + 切换后焦点跟随（P2-6）。
	 * 当前 Mode 不在展示白名单（如快捷形态套用的 number/pinyin）时按首位定位。 */
	function onTabKeyDown(e) {
		var idx = CONTENT_TABS.indexOf(mode);
		if (idx < 0) idx = 0;
		var next = -1;
		if (e.key === 'ArrowLeft') next = (idx - 1 + CONTENT_TABS.length) % CONTENT_TABS.length;
		else if (e.key === 'ArrowRight') next = (idx + 1) % CONTENT_TABS.length;
		else if (e.key === 'Home') next = 0;
		else if (e.key === 'End') next = CONTENT_TABS.length - 1;
		if (next < 0) return;
		e.preventDefault();
		dispatch(switchMode(CONTENT_TABS[next]));
		var el = tabRefs.current[CONTENT_TABS[next]];
		if (el && el.focus) el.focus();
	}

	/* 点击笔画名 / 控笔图形：插入到内容光标处（复用同一套光标与选区处理） */
	function insertToContent(name) {
		var el = contentRef && contentRef.current;
		var full = config.Content;
		var start = el && el.selectionStart != null ? el.selectionStart : full.length;
		var end = el && el.selectionEnd != null ? el.selectionEnd : start;
		dispatch(setContent(full.slice(0, start) + name + full.slice(end)));
		window.setTimeout(function () {
			var node = contentRef && contentRef.current;
			if (!node) return;
			node.focus();
			var pos = start + name.length;
			if (node.setSelectionRange) node.setSelectionRange(pos, pos);
		}, 0);
	}

	var statLabel = mode === 'english' ? '字母统计' : mode === 'stroke' ? '笔画统计' : '重复字统计';

	return (
		<div className="rp-ui rp-ui-content">
			{/* 场景化类型页签 */}
			<div className="rp-ui-content-tabs" role="tablist" aria-label="字帖类型" onKeyDown={onTabKeyDown}>
				{CONTENT_TABS.map(function (m) {
					var selected = mode === m;
					return (
						<button
							type="button"
							key={m}
							id={'zitie-tab-' + m}
							role="tab"
							aria-selected={selected}
							aria-controls={'zitie-tabpanel-' + m}
							tabIndex={selected ? 0 : -1}
							ref={function (el) { tabRefs.current[m] = el; }}
							className={'rp-ui-content-tab' + (selected ? ' is-active' : '')}
							title={MODE_NAMES[m] + '：' + MODE_SCENES[m]}
							onClick={function () { dispatch(switchMode(m)); }}
						>
						{CONTENT_TAB_NAMES[m]}
					</button>
					);
				})}
			</div>
			<p className="rp-ui-content-hint">{MODE_SCENES[mode]}</p>

			{mode === 'control' ? (
				<>
					<div className="rp-field">
						<label>控笔图案（默认）</label>
						<div className="rp-tpl">
							{CONTROL_PATTERNS.map(function (p) {
								return (
									<button
										type="button"
										key={p.key}
										className={'rp-pattern-btn ' + (config.ControlPattern === p.key ? 'is-active' : '')}
										aria-pressed={config.ControlPattern === p.key}
										aria-label={p.name}
										title={'控笔图案：' + p.name + '（点击在光标处插入图形字符 ' + p.alias + '）'}
										onClick={function () {
											field('ControlPattern', p.key);
											insertToContent(p.alias);
										}}
									>
										<svg viewBox="0 0 80 80" className="rp-pattern-svg" aria-hidden="true">
											<path d={CONTROL_PATHS[p.key]} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
										</svg>
										<span className="rp-pattern-alias" aria-hidden="true">{p.alias}</span>
									</button>
								);
							})}
						</div>
					</div>
					<div className="rp-field">
						<label htmlFor="controlSeq">图形序列（可选）</label>
						<textarea
						id="controlSeq"
						ref={contentRef}
						className="rp-textarea"
							maxLength={schema.Content.max}
							value={config.Content}
							placeholder={MODE_PLACEHOLDERS.control}
							onChange={function (e) { dispatch(setContent(e.target.value)); }}
						/>
						<p className="rp-page-note">可用字符：{CONTROL_PATTERNS.map(function (p) { return p.alias + '＝' + p.name; }).join('，')}（区分大小写）</p>
					</div>
					<div className="rp-field">
						<label htmlFor="controlRows">练习行数</label>
						<input
							id="controlRows"
							className="rp-input"
							type="number"
							min={0}
							max={200}
							step={1}
							value={config.ControlRows}
							onChange={function (e) { fieldCoalesced('ControlRows', Number(e.target.value)); }}
						/>
						<p className="rp-page-note">总图案行数；0 = 按内容行数（留空为满页）；大于 0 时忽略图形序列</p>
					</div>
				</>
			) : (
				<>
					<div className="rp-field">
						<label htmlFor="content">内容</label>
						<textarea
							id="content"
							className="rp-textarea"
							maxLength={schema.Content.max}
							ref={contentRef}
							value={config.Content}
							placeholder={MODE_PLACEHOLDERS[mode]}
							onChange={function (e) { dispatch(setContent(e.target.value)); }}
						/>
						<p className="rp-page-note">{config.Content.length} 字 · {rows} 行 · 约 {pages} 页</p>
					</div>
					{mode === 'english' && (
						<div className="rp-field rp-check">
							<input
								id="engPairCase"
								type="checkbox"
								checked={config.EngPairCase}
								onChange={function (e) { field('EngPairCase', e.target.checked); }}
							/>
							<label htmlFor="engPairCase">大小写成对（Aa Bb…）</label>
						</div>
					)}
					{mode === 'stroke' && (
						<Group title="笔画库" subtitle="点击插入到内容光标处" defaultCollapsed={false}>
							<div className="rp-tpl">
								{STROKE_LIBRARY.map(function (s) {
									return (
										<button
											type="button"
											key={s.key}
											className="rp-pattern-btn has-name"
											aria-label={s.name}
											title={'插入笔画：' + s.name}
											onClick={function () { insertToContent(s.name); }}>
											<svg viewBox="0 0 80 80" className="rp-pattern-svg" aria-hidden="true">
												<path d={strokePath(s.key)} fill="currentColor" />
											</svg>
											<span className="rp-pattern-name">{s.name}</span>
										</button>
									);
								})}
							</div>
						</Group>
					)}
				</>
			)}

			<div className="rp-field">
				<label htmlFor="title">标题（可选）</label>
				<input
					id="title"
					className="rp-input"
					maxLength={schema.Title.max}
					value={config.Title}
					placeholder="如：基本笔画练习"
					onChange={function (e) { field('Title', e.target.value); }}
				/>
			</div>

			<SourceSamples />

			{CONTENT_FORMS.length > 0 && (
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
			)}

			<Group title="内容工具" subtitle="插入 / 导入导出 / 清洗 / 清空">
				<ContentToolbox textareaRef={contentRef} />
			</Group>

			<Group title={statLabel + (stats.length > 0 ? '（' + stats.length + '）' : '')} subtitle="出现 2 次及以上的字" defaultCollapsed={true}>
				<div className="rp-stats">
					{stats.length === 0
						? <span className="rp-stats-empty">{mode === 'english' ? '无重复字母' : mode === 'stroke' ? '无重复笔画' : '无重复字'}</span>
						: stats.slice(0, 12).map(function (item) {
							var label = STROKE_NAMES[item.char] || item.char;
							return <span key={item.char} className="rp-stats-item">{label}×{item.count}</span>;
						})
					}
					{stats.length > 12 && <span className="rp-stats-item">…</span>}
				</div>
			</Group>
		</div>
	);
}
