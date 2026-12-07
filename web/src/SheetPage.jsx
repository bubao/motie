/**
 * 单页字帖卡片（从 Preview.jsx 抽出的纯展示组件）：缩放层 + 纸张 + 行 / 格 + 落款 + 页码 + 页工具。
 * 所有版式 / 颜色 / 状态由父组件以 props 传入，本组件不读取 Redux、不持有状态；
 * 毫米换算 / 笔顺坐标 / 取音等纯计算走 core/index.js。
 */
import {
	mmPx, dateStamp, strokePos, getLinePinyins, getControlBackground, getStrokeBackground,
	STROKE_NAMES, CONTROL_PATTERN_NAMES
} from './core/index.js';
import { PageTools } from './PageTools.jsx';

/* 页标题字号默认倍率（‰，相对格宽）；落款字号倍率（格宽的小数倍） */
var PAGE_TITLE_SCALE_DEFAULT = 42;
var SIGNATURE_SCALE = 0.36;

export function SheetPage(props) {
	var pageIndex = props.pageIndex;
	var page = props.page;
	var layout = props.layout;
	var config = props.config;
	var isControl = props.isControl;
	var isStroke = props.isStroke;
	var showPy = props.showPy;
	var isPyBar = props.isPyBar;
	var isPyGrid = props.isPyGrid;

	return (
		<div className="rp-page" data-page={pageIndex}>
			{/* 缩放层：布局尺寸 = 纸张 × scale 并居中；sheet 用 transform 等比缩放 */}
			<div className="rp-page-zoom" style={{ width: props.sheetWNum * props.scale, height: props.sheetHNum * props.scale, '--print-h': String(Math.round(props.printContentMm * 100) / 100) }}>
				<div
					className="rp-page-sheet"
					style={{
						aspectRatio: config.Page.width + ' / ' + config.Page.height,
						width: props.sheetWpx,
						/* 屏幕预览页边距与配置 / 打印同值（mm → px），保证三端一致 */
						padding: mmPx(config.Margin.top) + ' ' + mmPx(config.Margin.right) + ' ' + mmPx(config.Margin.bottom) + ' ' + mmPx(config.Margin.left),
						transform: 'scale(' + props.scale + ')',
						transformOrigin: 'top left'
					}}
				>
					{props.rendered ? (
					<div className="page-block">
					{page.title && (
						<p className="sheet-title" style={{ fontSize: mmPx(layout.gridMm * (layout.pageTitleScale != null ? layout.pageTitleScale : PAGE_TITLE_SCALE_DEFAULT) / 100) }}>{page.title}</p>
					)}
					{/* 行距 = 行盒高 × 配置倍率（田字格 1.0×格，拼音格 1.4×格）；
					    行区垂直对齐按配置（居中 / 靠顶 / 靠底），行距不变 */}
					<div className={'rows' + (config.VerticalAlign === 'top' ? ' is-top' : config.VerticalAlign === 'bottom' ? ' is-bottom' : '')}>
						{page.lines.map(function (line, r) {
							/* english：词单元行——词内字母连续（步距 < 1 格）、词间空 1 格；
							    格子背景整行铺满，文字按词偏移叠加（与 PDF 同源）。 */
							if (line.eng) {
								return (
									<div className="row eng-row" key={r}>
										<span className="eng-grid" aria-hidden="true">
											{Array.from({ length: layout.cols }).map(function (_, i) {
												return <span key={i} className="eng-cell" style={{ backgroundImage: props.zg }} />;
											})}
										</span>
										{line.words.map(function (word, wi) {
											if (word.role === 'blank') return null; /* 空临词：只有格，无字 */
											var wordKey = pageIndex + '-' + r + '-' + wi;
											return (
												<span
													className="eng-word"
													key={wi}
													style={{
														left: 'calc(var(--grid-size) * (1 + var(--cell-gap, 0)) * ' + word.offset + ')',
														width: 'calc(var(--grid-size) * ' + (word.chars.length * layout.letterStep) + ')'
													}}
												>
													{word.chars.map(function (ch, ci) {
														var key = wordKey + '-' + ci;
														var isEditing = props.editing && props.editing.key === key;
														return (
															/* key 用 wordKey+ci：word.chars 是数组映射，缺 key 会触发 React 列表警告 */
															<span
																key={key}
																className={'hz-line is-' + word.role + ' eng-ch'}
																data-key={key}
																data-char={ch}
																role="button"
																tabIndex={0}
																aria-label={'编辑 ' + ch + '，双击或按空格放大查看'}
																onKeyDown={function (e) { props.onCellKeyDown(e, key); }}
																style={{
																	left: 'calc(var(--grid-size) * (1 + var(--cell-gap, 0)) * ' + layout.letterStep + ' * ' + ci + ')',
																	color: word.role === 'trace' ? props.traceColor : props.modelColor
																}}
															>
																{isEditing ? (
																	<input
																		ref={props.inputRef}
																		className="hz-edit"
																		value={props.draft}
																		aria-label={'编辑 ' + ch}
																		onChange={props.onDraftChange}
																		onKeyDown={props.onDraftKeyDown}
																		onBlur={function () { props.commitEdit(null); }}
																	/>
																) : (
																	<>
																		{ch}
																		{word.marks && word.marks[ci] ? <span className="hz-mark">{word.marks[ci]}</span> : null}
																	</>
																)}
															</span>
														);
													})}
												</span>
											);
										})}
									</div>
								);
							}
							/* 行级语境取音：多音字按词定音（与 PDF / 打印同源） */
							var linePy = props.pinyinReady ? getLinePinyins(line.cells) : null;
							return (
								<div className="row" key={r}>
									{line.cells.map(function (cell, c) {
										var key = pageIndex + '-' + r + '-' + c;
										var isEditing = props.editing && props.editing.key === key;
										/* 格类型按 cell.kind（混排下同一行可汉字/数字/笔画/控笔共存）；
										 * kind 缺失时回退旧的 Mode 级判定，兼容历史构造路径。 */
										var k = cell.kind || (isControl ? 'control' : isStroke ? 'stroke' : (cell.char === '' ? 'blank' : 'text'));
										/* 控笔 / 笔画：剪影背景按角色取色（范字深色 / 描红浅色），逐格按 char 取 key，缓存复用 */
										var controlBg = k === 'control' && cell.role !== 'blank'
											? getControlBackground(cell.char, cell.role === 'trace' ? props.traceColor : props.modelColor, cell.role)
											: null;
										var strokeBg = k === 'stroke' && cell.role !== 'blank'
											? getStrokeBackground(cell.char, cell.role === 'trace' ? props.traceColor : props.modelColor, cell.role)
											: null;
										var lineLabel = cell.role === 'blank' ? undefined
											: (k === 'control' ? '控笔图案 ' + (CONTROL_PATTERN_NAMES[cell.char] || cell.char)
												: k === 'stroke' ? '笔画' + (STROKE_NAMES[cell.char] || '') : '编辑 ' + cell.char + '，双击或按空格放大查看');
										return (
											<span className={'cell' + (isPyGrid ? ' has-pinyin' : '') + (isPyBar ? ' has-pinyin-bar' : '')} key={c}>
												{showPy && (isPyBar ? (
													<span className="cell-pinyin-bar">{linePy ? linePy[c] || '' : ''}</span>
												) : (
													<span className="cell-pinyin">{linePy ? linePy[c] || '' : ''}</span>
												))}
												<span
													className={'hz-line is-' + cell.role}
													data-key={key}
													data-char={cell.char}
													/* 控笔 / 笔画剪影不可编辑：不作为按钮暴露（role=img），也不进入 Tab 序列 */
													role={cell.role === 'blank' ? undefined : (k === 'control' || k === 'stroke' ? 'img' : 'button')}
													tabIndex={(cell.role === 'blank' || k === 'control' || k === 'stroke') ? undefined : 0}
													aria-label={lineLabel}
													onKeyDown={function (e) { props.onCellKeyDown(e, key); }}
													style={{
														/* 空临格与有字格同一套字格样式（仅无字），与打印 / PDF 一致；
														   控笔 / 笔画剪影背景叠加在字格之上（多层背景，剪影层在前） */
														backgroundImage: (controlBg || strokeBg)
															? (controlBg || strokeBg) + ', ' + props.zg
															: props.zg,
														color: cell.role === 'trace' ? props.traceColor : props.modelColor
													}}
												>
												{isEditing ? (
													<input
														ref={props.inputRef}
														className="hz-edit"
														value={props.draft}
														aria-label={'编辑 ' + cell.char}
														onChange={props.onDraftChange}
														onKeyDown={props.onDraftKeyDown}
														onBlur={function () { props.commitEdit(null); }}
													/>
												) : (k === 'control' || k === 'stroke') ? null : (
													<>
														{cell.role !== 'blank' ? cell.char : ''}
														{cell.mark ? <span className="hz-mark">{cell.mark}</span> : null}
														{/* 静态笔顺（B4）：每笔中点标 1..n，未就绪不显示 */}
														{config.StrokeOrder && props.strokeMarks[cell.char] ? (
															<span className="stroke-marks" aria-hidden="true">
																{props.strokeMarks[cell.char].map(function (m, i) {
																	var pos = strokePos(m, config.CharScale);
																	return <span className="stroke-mark" key={i} style={{ left: (pos.x * 100) + '%', top: (pos.y * 100) + '%' }}>{i + 1}</span>;
																})}
															</span>
														) : null}
													</>
												)}
												</span>
											</span>
										);
									})}
								</div>
							);
						})}
						</div>
					</div>
					) : null}
					{/* 落款行（B4）：每页右下角小字，文本留空不渲染；屏幕 / 打印同源（PDF 见 core/pdf.js） */}
					{config.ShowSignature && config.SignatureText ? (
						<p className="sheet-signature" style={{ fontSize: mmPx(layout.gridMm * SIGNATURE_SCALE) }}>{config.SignatureText}</p>
					) : null}
					<p className="rp-page-no">
						{config.ShowMeta && (
							<span className="rp-meta">姓名：{config.Name || '＿＿＿＿'}　日期：{dateStamp(new Date())}</span>
						)}
						{config.ShowPageNo ? '第 ' + (pageIndex + 1) + ' / ' + layout.pages.length + ' 页' : ''}
						{config.ShowScore ? '　　得分：＿＿＿＿' : ''}
					</p>
					<PageTools
						isLast={pageIndex >= layout.pages.length - 1}
						onDelete={function () { props.onDeletePage(pageIndex); }}
						onMerge={function () { props.onMergePage(pageIndex); }}
					/>
				</div>
			</div>
		</div>
	);
}
