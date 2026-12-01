import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { setContent, setField } from './store.js';
import {
	ConfigSchema,
	CONTROL_PATTERNS,
	CONTROL_PATHS
} from './core/index.js';
import { ContentTools } from './ContentTools.jsx';

const MODE_PLACEHOLDERS = {
	hanzi: '输入汉字，换行分段，空行分页；空格即空临格',
	number: '输入数字（0-9），换行分段，空行分页',
	pinyin: '支持带调字母 ā á ǎ à；空格分词',
	english: '按词折行，空格分词，词不拆断',
	stroke: '输入笔画名称（如「横竖撇捺」），或点下方笔画库插入',
	control: '设定练习行数生成图案；0 = 按内容行数（留空为满页）'
};

/* 「内容」页主体：控笔图案 / 图形序列（control 模式）与普通内容输入 + 示例工具。
 * contentRef 供 Panel 的空态引导聚焦；rows / pages 由 Panel 的版式真源统计传入。 */
export function ContentPanel({ contentRef, rows, pages }) {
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
	return (
		<>
					{/* 按 tab（字帖类型）切换下方内容区 */}
					{config.Mode === 'control' ? (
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
											title={'控笔图案：' + p.name + '（图形字符 ' + p.alias + '）'}
											onClick={function () { field('ControlPattern', p.key); }}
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
								className="rp-textarea"
								maxLength={schema.Content.max}
								value={config.Content}
								placeholder="输入图形字符逐行编排，如 123 或 1A2B；留空＝整版用上方图案"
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
						<p className="rp-page-note">已输入 {rows} 行 · 约 {pages} 页</p>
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
									placeholder={MODE_PLACEHOLDERS[config.Mode]}
									onChange={function (e) { dispatch(setContent(e.target.value)); }}
								/>
							</div>
							{config.Mode === 'english' && (
								<>
									<div className="rp-field rp-check">
										<input
											id="engPairCase"
											type="checkbox"
											checked={config.EngPairCase}
											onChange={function (e) { field('EngPairCase', e.target.checked); }}
										/>
										<label htmlFor="engPairCase">大小写成对（Aa Bb…）</label>
									</div>
									<p className="rp-hint-note">仅在解析期展开为成对大小写，不改写输入内容。</p>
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
							<p className="rp-page-note">已输入 {rows} 行 · 约 {pages} 页</p>
							<ContentTools textareaRef={contentRef} />
						</>
					)}
		</>
	);
}
