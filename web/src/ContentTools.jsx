import React, { useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { applyFields, pushToast, setContent, setField } from './store.js';
import {
	ContentModel,
	CONTENT_FORMS,
	SAMPLES,
	STROKE_LIBRARY,
	STROKE_NAMES,
	strokePath,
	readSampleFavs,
	writeSampleFavs
} from './core/index.js';
import FilePickButton from './FilePickButton.jsx';
import { sharedClient } from './ipc/client.ts';
import useBackendOnline from './useBackendOnline.js';
import { useSheetLayout } from './hooks/useSheetLayout.js';
import { downloadBlob, sanitizeFileName } from './fileUtils.js';

/* 快捷形态高亮：对 apply 全字段比对（排除内容 / 标题）。
 * 只比 Mode+Template 会让英文三形态（字母 / 单词 / 段落）同时高亮，故逐字段校验。 */
function formActive(form, cfg) {
	return Object.keys(form.apply).every(function (k) {
		if (k === 'Content' || k === 'Title') return true;
		var want = form.apply[k];
		var cur = cfg[k];
		if (want == null && cur == null) return true;
		if (typeof want === 'number' || typeof cur === 'number') return Number(want) === Number(cur);
		return String(want) === String(cur);
	});
}

/* 内容工具组（C1–C4）：示例库与导入导出收进「内容工具」折叠区，「清空」需二次确认；
 * 重复字统计独立折叠。导入只做纯文本读取，导出用 Blob 下载。 */
export function ContentTools({ textareaRef }) {
	const online = useBackendOnline();
	const dispatch = useDispatch();
	const config = useSelector(function (s) { return s.config; });
	const [confirming, setConfirming] = useState(false);
	/* 按字数截取（A3 / web-features.md）：输入 N，保留内容前 N 字 */
	const [truncateValue, setTruncateValue] = useState('');
	/* 重复字统计：仅内容变化时重算（P3-13） */
	const stats = useMemo(function () {
		return ContentModel.charStats(config.Content, config.Mode);
	}, [config.Content, config.Mode]);

	/* 当前版式每页行数：用于「插入空白页」按版式生成一整页空临格（依赖收敛在 hook 内） */
	var layoutInfo = useSheetLayout(config);

	/* 示例库（A1 / web-features.md）：搜索 + 分类 chips + 本地收藏。仅列当前模式示例，避免跨模式误填 */
	const [sampleQuery, setSampleQuery] = useState('');
	const [sampleCat, setSampleCat] = useState('全部');
	const [sampleFavs, setSampleFavs] = useState(function () { return readSampleFavs(); });
	function toggleSampleFav(name) {
		var next = sampleFavs.indexOf(name) !== -1
			? sampleFavs.filter(function (n) { return n !== name; })
			: sampleFavs.concat([name]);
		setSampleFavs(next);
		writeSampleFavs(next);
	}

	/* 在内容框光标处插入文本（默认一个空格 = 一个空临格），并把光标移到插入内容之后 */
	function insertAtCursor(text) {
		var el = textareaRef && textareaRef.current;
		var full = config.Content;
		var start = el && el.selectionStart != null ? el.selectionStart : full.length;
		var end = el && el.selectionEnd != null ? el.selectionEnd : start;
		dispatch(setContent(full.slice(0, start) + text + full.slice(end)));
		window.setTimeout(function () {
			var node = textareaRef && textareaRef.current;
			if (!node) return;
			node.focus();
			var pos = start + text.length;
			if (node.setSelectionRange) node.setSelectionRange(pos, pos);
		}, 0);
	}
	function insertSpace() { insertAtCursor(' '); }

	/* 快捷形态：一次套用一组字段（CONTENT_FORMS 的 apply；含 Mode 时内含类型快照迁移，单步撤销） */
	function applyForm(form) {
		var fields = Object.assign({}, form.apply || {});
		dispatch(applyFields({ fields: fields }));
		dispatch(pushToast({ type: 'success', text: '已套用「' + form.name + '」。' }));
	}

	/* 在内容框光标处插入一个空行（= 分页）：行首补单个换行，行中补两个换行 */
	/* 按字数截取（A3）：非法值忽略；合法则覆盖 Content（历史入栈可撤销） */
	function doTruncate() {
		var n = parseInt(truncateValue, 10);
		if (!n || n < 1) return;
		if (n > config.Content.length) n = config.Content.length;
		dispatch(setField({ key: 'Content', value: config.Content.slice(0, n) }));
		setTruncateValue(String(n));
		dispatch(pushToast({ type: 'success', text: '已截取前 ' + n + ' 字（原内容已入撤销历史，可 Ctrl+Z 恢复）。' }));
	}

	function insertBlankLine() {
		var el = textareaRef && textareaRef.current;
		var text = config.Content;
		var start = el && el.selectionStart != null ? el.selectionStart : text.length;
		var end = el && el.selectionEnd != null ? el.selectionEnd : start;
		var atLineStart = start === 0 || text.charAt(start - 1) === '\n';
		var insert = atLineStart ? '\n' : '\n\n';
		dispatch(setContent(text.slice(0, start) + insert + text.slice(end)));
		window.setTimeout(function () {
			var node = textareaRef && textareaRef.current;
			if (!node) return;
			node.focus();
			var pos = start + insert.length;
			if (node.setSelectionRange) node.setSelectionRange(pos, pos);
		}, 0);
	}

	/* 在内容末尾追加一个独立的一整页空临格（行数 = 当前版式每页行数）。
	 * 空行 = 分页，保证与已有内容分成两页；每行一个空格即可，行尾由补满逻辑填满整行格数。 */
	function insertBlankPage() {
		var text = String(config.Content == null ? '' : config.Content);
		var rows = Math.max(1, layoutInfo.rows || 1);
		var lines = [];
		for (var i = 0; i < rows; i++) lines.push(' ');
		var next = text.trim() === ''
			? lines.join('\n')
			: text.replace(/\s+$/, '') + '\n\n' + lines.join('\n');
		dispatch(setContent(next));
		dispatch(pushToast({ type: 'success', text: '已新增一整页空临格。' }));
		/* 定位到新增页：通知预览滚动到末页（仅该主动操作触发） */
		window.dispatchEvent(new CustomEvent('zitie:goto-last-page'));
	}

	/* 粘贴长文一键清洗（Z4）：trim / 折叠空行 / 汉字后半角标点转全角；空格（空临格）不动 */
	function cleanContent() {
		var res = ContentModel.cleanImportedText(config.Content, config.Mode);
		if (res.text === config.Content) {
			dispatch(pushToast({ type: 'info', text: '内容已是干净状态，无需清洗。' }));
			return;
		}
		dispatch(setContent(res.text));
		var parts = [];
		if (res.blankLines > 0) parts.push('折叠空行 ' + res.blankLines + ' 处');
		if (res.puncts > 0) parts.push('统一标点 ' + res.puncts + ' 处');
		dispatch(pushToast({ type: 'success', text: '已清洗排版' + (parts.length ? '：' + parts.join('、') : '') + '（可撤销）。' }));
	}

	function onFileChange(e) {
		var file = e.target.files && e.target.files[0];
		if (!file) return;
		var reader = new FileReader();
		reader.onload = function () {
			var text = String(reader.result || '');
			dispatch(setContent(text));
			e.target.value = ''; /* 允许再次选择同一文件 */
			/* 内核在线：同步落盘到受控 workspace/，加入最近文件（失败不阻断导入）；本地模式仅内存/浏览器侧 */
			if (online) {
				var name = sanitizeFileName(file.name).replace(/\.(md|markdown)$/i, '.md');
				sharedClient().writeFile({ path: 'workspace/' + name.replace(/\.[^.]*$/, '') + (/\.md$/i.test(name) ? '.md' : '.txt'), content: text })
					.then(function () {
						dispatch(pushToast({ type: 'success', text: '已导入文本并加入最近文件。' }));
					})
					.catch(function () {
						dispatch(pushToast({ type: 'info', text: '已导入文本，但未加入最近文件（文件名或类型不支持）。' }));
					});
				return;
			}
			dispatch(pushToast({ type: 'success', text: '已导入文本。' }));
		};
		reader.onerror = function () {
			dispatch(pushToast({ type: 'error', text: '导入失败：无法读取文件。' }));
		};
		reader.readAsText(file, 'utf-8');
	}

	function onExport() {
		var name = sanitizeFileName(config.Title || '墨帖内容');
		/* 内核在线：写受控 export/（Go 内核落盘），失败回退浏览器下载 */
		if (online) {
			sharedClient().writeFile({ path: 'export/' + name + '.txt', content: config.Content })
				.then(function () {
					dispatch(pushToast({ type: 'success', text: '已导出到「导出」目录：' + name + '.txt' }));
				})
				.catch(function () {
					downloadTxt(name);
					dispatch(pushToast({ type: 'success', text: '已导出文本（内核不可达，已下载到本地）。' }));
				});
			return;
		}
		downloadTxt(name);
		dispatch(pushToast({ type: 'success', text: '已导出文本。' }));
	}

	function downloadTxt(name) {
		downloadBlob(config.Content, name + '.txt', 'text/plain;charset=utf-8');
	}

	/* 清空：二次确认；确认后内容清空，可用 Ctrl/Cmd+Z 撤销 */
	function doClear() {
		dispatch(setContent(''));
		setConfirming(false);
		dispatch(pushToast({ type: 'success', text: '已清空，可按 Ctrl/Cmd+Z 撤销。' }));
	}

	/* 示例库候选（仅当前模式）→ 分类集合 → 搜索 / 分类过滤 → 收藏置顶 */
	var samplesAll = SAMPLES.filter(function (s) { return s.mode === config.Mode; });
	var sampleCats = useMemo(function () {
		var seen = {};
		samplesAll.forEach(function (s) { if (s.cat) seen[s.cat] = true; });
		return ['全部'].concat(Object.keys(seen));
	}, [config.Mode]);
	var sampleQueryNorm = sampleQuery.trim();
	var samples = samplesAll.filter(function (s) {
		if (sampleCat !== '全部' && s.cat !== sampleCat) return false;
		if (sampleQueryNorm
			&& s.name.indexOf(sampleQueryNorm) === -1
			&& s.text.indexOf(sampleQueryNorm) === -1) return false;
		return true;
	});
	samples.sort(function (a, b) {
		var fa = sampleFavs.indexOf(a.name) !== -1 ? 0 : 1;
		var fb = sampleFavs.indexOf(b.name) !== -1 ? 0 : 1;
		return fa - fb;
	});
	/* 快捷形态为全局形态表（含跨模式项，点击切换类型 + 版式） */
	var forms = CONTENT_FORMS;

	return (
		<>
		{/* 示例库高频，默认展开（P2-7）；搜索 / 分类 / 收藏（A1） */}
		{samplesAll.length > 0 && (
			<details className="rp-fold" open>
				<summary>示例库</summary>
				<div className="rp-fold-body">
					<div className="rp-field">
						<label htmlFor="sampleSearch">搜索示例</label>
						<input
							id="sampleSearch"
							className="rp-input"
							type="search"
							placeholder="名称或内容关键词"
							value={sampleQuery}
							onChange={function (e) { setSampleQuery(e.target.value); }}
						/>
					</div>
					<div className="rp-field">
						<label>分类</label>
						<div className="rp-schemes">
							{sampleCats.map(function (cat) {
								var active = sampleCat === cat;
								return (
									<button key={cat} type="button"
										className={'rp-sample-cat' + (active ? ' is-active' : '')}
										aria-pressed={active}
										onClick={function () { setSampleCat(cat); }}>{cat}</button>
								);
							})}
						</div>
					</div>
					<div className="rp-sample-list" role="group" aria-label="示例列表">
						{samples.length === 0 ? (
							<div className="rp-empty-note">
								<span className="rp-empty-mark" aria-hidden="true">
									<svg viewBox="0 0 24 24" width="24" height="24"
										fill="none" stroke="currentColor" strokeWidth="1.6"
										strokeLinecap="round">
										<circle cx="11" cy="11" r="7" />
										<path d="M16.5 16.5L21 21" />
									</svg>
								</span>
								<p className="rp-empty-title">没有匹配的示例</p>
								<p>换个关键词或分类试试。</p>
							</div>
						) : samples.map(function (s) {
							var fav = sampleFavs.indexOf(s.name) !== -1;
							return (
								<div key={s.name} className="rp-sample-item">
									<button type="button" className="rp-sample-main" title={s.text}
										onClick={function () { dispatch(setContent(s.text)); }}>
										<span className="rp-sample-name">{s.name}</span>
										<span className="rp-sample-text">{s.text}</span>
									</button>
									<button type="button"
										className={'rp-sample-star' + (fav ? ' is-on' : '')}
										aria-pressed={fav}
										aria-label={(fav ? '取消收藏 ' : '收藏 ') + s.name}
										onClick={function (e) { e.stopPropagation(); toggleSampleFav(s.name); }}>
										<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"
											fill={fav ? 'currentColor' : 'none'} stroke="currentColor"
											strokeWidth="1.6" strokeLinejoin="round">
											<path d="M12 3.6l2.6 5.2 5.8.9-4.2 4.1 1 5.7-5.2-2.7-5.2 2.7 1-5.7L3.6 9.7l5.8-.9z" />
										</svg>
									</button>
								</div>
							);
						})}
					</div>
				</div>
			</details>
		)}
		{/* 快捷形态：内容形态预置（字段批量套用，见 CONTENT_FORMS） */}
		{forms.length > 0 && (
			<details className="rp-fold" open>
				<summary>快捷形态</summary>
				<div className="rp-fold-body">
					<div className="rp-field">
						<label>内容形态</label>
						<div className="rp-schemes">
							{forms.map(function (f) {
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
					</div>
				</div>
			</details>
		)}
		{/* 笔画模式：点击把笔画名插入内容光标处（名称均为可显示汉字） */}
		{config.Mode === 'stroke' && (
			<details className="rp-fold" open>
				<summary>笔画库</summary>
				<div className="rp-fold-body">
					<div className="rp-field">
						<label>点击插入笔画</label>
						<div className="rp-tpl">
							{STROKE_LIBRARY.map(function (s) {
								return (
									<button
										type="button"
										key={s.key}
										className="rp-pattern-btn has-name"
										aria-label={s.name}
										title={'插入笔画：' + s.name}
										onClick={function () { insertAtCursor(s.name); }}
									>
										<svg viewBox="0 0 80 80" className="rp-pattern-svg" aria-hidden="true">
											<path d={strokePath(s.key)} fill="currentColor" />
										</svg>
										<span className="rp-pattern-name">{s.name}</span>
									</button>
								);
							})}
						</div>
					</div>
				</div>
			</details>
		)}
			<details className="rp-fold">
				<summary>内容工具</summary>
				<div className="rp-fold-body">
					<div className="rp-field">
						<label>插入 / 导入导出</label>
						<div className="rp-actions">
							<button type="button" className="rp-btn" onClick={insertBlankLine} title="在光标处插入一个空行（分页）">插入空行</button>
							<button type="button" className="rp-btn" onClick={insertSpace} title="在光标处插入一个空临格（空列）">插入空格</button>
						<button type="button" className="rp-btn" onClick={insertBlankPage} title={'按当前版式每页 ' + layoutInfo.rows + ' 行追加一整页空临格'}>插入空白页</button>
						<FilePickButton className="rp-btn" accept=".txt,text/plain" onChange={onFileChange}>导入 txt</FilePickButton>
							<button type="button" className="rp-btn" onClick={cleanContent} title="去除每行首尾空白、折叠多余空行、把汉字后的半角标点转为全角">清洗排版…</button>
							<button type="button" className="rp-btn" onClick={onExport}>导出 txt</button>
							<button type="button" className="rp-btn" onClick={function () { setConfirming(true); }}>清空</button>
						</div>
						{confirming ? (
							<div className="rp-confirm-bar" role="group" aria-label="确认清空">
								<span className="rp-confirm-text">清空将移除当前内容（可用 Ctrl/Cmd+Z 撤销）。确定继续吗？</span>
								<div className="rp-confirm-actions">
									<button type="button" className="rp-btn rp-btn-primary rp-btn-sm" onClick={doClear}>确认清空</button>
									<button type="button" className="rp-btn rp-btn-sm" onClick={function () { setConfirming(false); }}>取消</button>
								</div>
							</div>
						) : null}
					</div>
					{/* 按字数截取（A3）：从长文开头保留 N 字 */}
					<div className="rp-field">
						<label htmlFor="truncateCount">按字数截取</label>
						<div className="rp-actions">
							<input
								id="truncateCount"
								type="number"
								min="1"
								max={config.Content.length}
								value={truncateValue}
								placeholder={'当前 ' + config.Content.length + ' 字'}
								className="rp-input rp-input-num"
								onChange={function (e) { setTruncateValue(e.target.value); }}
							/>
							<button type="button" className="rp-btn" style={{ flex: '0 0 auto' }} onClick={doTruncate} title="保留内容前 N 字并覆盖编辑框">截取</button>
						</div>
						<p className="rp-hint-note">从长文开头截取 N 字生成字帖；直接覆盖内容（可撤销），建议先「导出 txt」备份。</p>
					</div>
				</div>
			</details>

			<details className="rp-fold">
				<summary>{config.Mode === 'english' ? '字母统计' : config.Mode === 'stroke' ? '笔画统计' : '重复字统计'}{stats.length > 0 ? '（' + stats.length + '）' : ''}</summary>
				<div className="rp-fold-body">
					<div className="rp-stats">
						{stats.length === 0
							? <span className="rp-stats-empty">{config.Mode === 'english' ? '无重复字母' : config.Mode === 'stroke' ? '无重复笔画' : '无重复字'}</span>
							: stats.slice(0, 12).map(function (item) {
								/* 笔画模式的 char 是笔画 key，显示名称 */
								var label = STROKE_NAMES[item.char] || item.char;
								return <span key={item.char} className="rp-stats-item">{label}×{item.count}</span>;
							})}
						{stats.length > 12 && <span className="rp-stats-item">…</span>}
					</div>
				</div>
			</details>
		</>
	);
}
