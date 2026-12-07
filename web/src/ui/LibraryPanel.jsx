/**
 * 字帖库（M5 T5.1）：本机 txt/md 的打开 / 另存 / 重命名 / 删除 / 搜索 / 收藏。
 * - 数据来自 library 服务（SQLite documents 表）；内容本身仍是 workspace/*.md|txt；
 * - 进入页面先把最近文件并入索引（幂等）再拉列表；保存/删除后立即刷新；
 * - 「打开…」选择本机 txt/md：读回内容写入 Content 并同步工作区；
 * - 「另存为…」写工作区（同名二次确认，同名判定基于全量列表）；
 * - 「重命名」只改列表标题；「删除」移除内容文件 + 索引（二次确认）。
 * 行内操作全部可达：整卡打开为主操作，星标 / 重命名 / 删除为按钮，Enter/Esc 完成或取消。
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { pushToast, setContent, setField } from '../store.js';
import { sharedClient } from '../ipc/client.ts';
import FilePickButton from '../FilePickButton.jsx';
import { OpIcon } from '../OpIcon.jsx';
import { sanitizeFileName, savePathOf, compactTime, TEXT_EXT_RE } from '../fileUtils.js';
import './library-panel.scss';
import { Button } from './Button.jsx';

var DOC_PATH = 'M6 2.8h7.2L19 8.6V20a1.4 1.4 0 0 1-1.4 1.4H6A1.4 1.4 0 0 1 4.6 20V4.2A1.4 1.4 0 0 1 6 2.8z';
var STAR_PATH = 'M12 3.6l2.5 5.2 5.7.7-4.2 4 1.1 5.6L12 16.4l-5.1 2.7 1.1-5.6-4.2-4 5.7-.7z';

export function LibraryPanel() {
	var dispatch = useDispatch();
	var config = useSelector(function (s) { return s.config; });
	var [docs, setDocs] = useState([]);
	var [loading, setLoading] = useState(false);
	/* 列表加载失败与「还没有字帖」区分开，避免把错误显示成空态 */
	var [loadError, setLoadError] = useState(false);
	var [openingId, setOpeningId] = useState(null);
	var [query, setQuery] = useState('');
	/* 另存为表单：null=收起；{ name, confirm } confirm=true 表示同名待确认覆盖 */
	var [saveBox, setSaveBox] = useState(null);
	/* 行内管理态：重命名 / 待确认删除 */
	var [renamingId, setRenamingId] = useState(null);
	var [renameValue, setRenameValue] = useState('');
	var [deletingId, setDeletingId] = useState(null);
	var [deletingBusy, setDeletingBusy] = useState(false);
	/* 搜索防抖后的查询词：输入停顿 250ms 才触发列表请求 */
	var [debouncedQuery, setDebouncedQuery] = useState('');
	/* 请求序号：快速连续搜索时旧响应不得覆盖新结果 */
	var seqRef = useRef(0);

	var refresh = useCallback(function (q) {
		var seq = ++seqRef.current;
		setLoading(true);
		setLoadError(false);
		var client = sharedClient();
		client.listRecent()
			.then(function (paths) { return client.reindexLibrary(paths || []).catch(function () { return 0; }); })
			.catch(function () { /* 无最近列表也可继续 */ })
			.then(function () { return client.listDocuments(q && q.trim() ? q.trim() : undefined); })
			.then(function (list) { if (seq === seqRef.current) setDocs(Array.isArray(list) ? list : []); })
			.catch(function (err) {
				if (seq !== seqRef.current) return;
				setLoadError(true);
				dispatch(pushToast({ type: 'error', text: '字帖列表加载失败：' + (err && err.message ? err.message : err) }));
			})
			.then(function () { if (seq === seqRef.current) setLoading(false); });
	}, [dispatch]);

	useEffect(function () {
		var t = window.setTimeout(function () { setDebouncedQuery(query); }, 250);
		return function () { window.clearTimeout(t); };
	}, [query]);

	useEffect(function () { refresh(debouncedQuery); }, [debouncedQuery, refresh]);

	/* 打开：读回内容写入 Content（标题同步为文件名，内容以文件为准） */
	function onOpen(doc) {
		if (openingId) return;
		setOpeningId(doc.id);
		sharedClient().readFile(doc.path)
			.then(function (f) { applyContent(f.content, doc.title); })
			.catch(function (err) {
				dispatch(pushToast({ type: 'error', text: '打开失败：' + (err && err.message ? err.message : err) }));
			})
			.then(function () { setOpeningId(null); });
	}

	function applyContent(content, title) {
		dispatch(setContent(String(content == null ? '' : content)));
		if (title) dispatch(setField({ key: 'Title', value: title }));
		dispatch(pushToast({ type: 'success', text: title ? '已打开「' + title + '」。' : '已打开字帖。' }));
	}

	/* 打开…：本机文件选择器（桌面端落盘工作区并入库） */
	function onPickFile(e) {
		var file = e.target.files && e.target.files[0];
		e.target.value = ''; /* 允许再次选择同一文件 */
		if (!file) return;
		var reader = new FileReader();
		reader.onload = function () {
			var text = String(reader.result || '');
			applyContent(text, sanitizeFileName(file.name).replace(TEXT_EXT_RE, ''));
			sharedClient().writeFile({ path: savePathOf(file.name), content: text })
				.then(function () { refresh(query); })
				.catch(function () { /* 浏览器 mock 之外的环境忽略 */ });
		};
		reader.onerror = function () {
			dispatch(pushToast({ type: 'error', text: '打开失败：无法读取文件。' }));
		};
		reader.readAsText(file, 'utf-8');
	}

	/* 另存为…：写入工作区（同路径已存在 → 二次确认覆盖）。
	 * 同名判定必须基于「全量」列表：docs 受当前搜索词过滤，过滤态下会漏判同名而静默覆盖既有字帖。 */
	function doSave() {
		var name = String(saveBox.name || '');
		if (!sanitizeFileName(name)) {
			dispatch(pushToast({ type: 'info', text: '请先填写字帖名。' }));
			return;
		}
		var path = savePathOf(name);
		var content = String(config.Content == null ? '' : config.Content);
		sharedClient().listDocuments()
			.then(function (all) {
				var exists = (Array.isArray(all) ? all : []).some(function (d) { return d.path === path; });
				if (exists && !saveBox.confirm) {
					setSaveBox({ name: name, confirm: true });
					return undefined;
				}
				return sharedClient().writeFile({ path: path, content: content }).then(function () {
					dispatch(setField({ key: 'Title', value: sanitizeFileName(name).replace(TEXT_EXT_RE, '') }));
					setSaveBox(null);
					dispatch(pushToast({ type: 'success', text: (exists ? '已覆盖' : '已保存') + '「' + sanitizeFileName(name) + '」。' }));
					/* 回到全量列表：否则新帖不匹配当前搜索词时不可见（保存成功却看不到） */
					setQuery('');
					refresh('');
				});
			})
			.catch(function (err) {
				dispatch(pushToast({ type: 'error', text: '保存失败：' + (err && err.message ? err.message : err) }));
			});
	}

	/* 重命名：仅改索引标题 */
	function doRename() {
		var title = String(renameValue || '').trim();
		if (!title) {
			dispatch(pushToast({ type: 'info', text: '标题不能为空。' }));
			return;
		}
		var id = renamingId;
		sharedClient().renameDocument(id, title)
			.then(function () {
				dispatch(pushToast({ type: 'success', text: '已重命名为「' + title + '」。' }));
				setRenamingId(null);
				/* 同上：新标题可能不匹配当前搜索词，清空后刷新保证条目仍可见 */
				setQuery('');
				refresh('');
			})
			.catch(function (err) {
				dispatch(pushToast({ type: 'error', text: '重命名失败：' + (err && err.message ? err.message : err) }));
			});
	}

	/* 收藏切换：收藏项在列表置顶（后端排序，刷新即可见） */
	function onToggleFav(doc) {
		sharedClient().setDocumentFavorite(doc.id, !doc.favorite)
			.then(function () { refresh(query); })
			.catch(function (err) {
				dispatch(pushToast({ type: 'error', text: '收藏失败：' + (err && err.message ? err.message : err) }));
			});
	}

	/* 删除：移除内容文件 + 索引条目。deletingBusy 防连点。 */
	function doDelete() {
		if (!deletingId || deletingBusy) return;
		var doc = docs.find(function (d) { return d.id === deletingId; });
		setDeletingBusy(true);
		sharedClient().deleteDocument(deletingId)
			.then(function () {
				dispatch(pushToast({ type: 'success', text: '已删除「' + (doc ? doc.title : '') + '」（文件与索引均已移除）。' }));
				setDeletingId(null);
				refresh(query);
			})
			.catch(function (err) {
				dispatch(pushToast({ type: 'error', text: '删除失败：' + (err && err.message ? err.message : err) }));
			})
			.then(function () { setDeletingBusy(false); });
	}

	return (
		<div className="rp-ui rp-ui-library">
			<div className="rp-ui-lib-toolbar">
				<div className="rp-ui-lib-actions">
					<FilePickButton className="rp-btn" accept=".txt,.md,.markdown,text/plain,text/markdown"
						title="选择本机 txt / md 文件，打开为字帖"
						onChange={onPickFile}>
						打开…
					</FilePickButton>
					<Button onClick={function () { setSaveBox({ name: config.Title || '', confirm: false }); }} title="把当前内容保存到工作区（.txt / .md），立即出现在下方列表">
						另存为…
					</Button>
				</div>
				<label htmlFor="docsSearch" className="rp-ui-sr-only">搜索字帖</label>
				<div className="rp-ui-lib-search">
					<input
						id="docsSearch"
						type="text"
						value={query}
						placeholder="搜索标题 / 路径…"
						onChange={function (e) { setQuery(e.target.value); }}
					/>
					<Button disabled={loading} onClick={function () { refresh(query); }} title="把最近文件重新并入索引并刷新列表">
						{loading ? <><span className="rp-spinner" aria-hidden="true" />刷新…</> : '刷新'}
					</Button>
				</div>
				<p className="rp-ui-lib-hint">
					内容源为本机 .txt / .md（桌面端存于受控工作区）。点击条目即打开；「重命名」仅改列表标题，「删除」会同时移除文件。
				</p>
				{saveBox ? (
					<div className="rp-ui-lib-savebox" role="group" aria-label="另存为">
						<label htmlFor="docSaveName">字帖名</label>
						<input
							id="docSaveName"
							type="text"
							value={saveBox.name}
							autoFocus
							placeholder="如：春晓.txt"
							onChange={function (e) { setSaveBox({ name: e.target.value, confirm: false }); }}
							onKeyDown={function (e) {
								if (e.key === 'Enter') { e.preventDefault(); doSave(); }
								else if (e.key === 'Escape') { e.preventDefault(); setSaveBox(null); }
							}}
						/>
						{saveBox.confirm ? <p className="rp-ui-lib-warn">同名字帖已存在，保存将覆盖原文件。</p> : null}
						<div className="rp-ui-lib-savebtns">
							<Button onClick={doSave} variant="primary">{saveBox.confirm ? '确认覆盖' : '保存'}</Button>
							<Button onClick={function () { setSaveBox(null); }}>取消</Button>
						</div>
					</div>
				) : null}
			</div>

			{loading && docs.length === 0 ? (
				<div className="rp-ui-lib-empty">
					<span className="rp-ui-lib-empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"><path d={DOC_PATH} /></svg></span>
					<strong>正在读取字帖…</strong>
				</div>
			) : docs.length === 0 ? (
				<div className="rp-ui-lib-empty">
					<span className="rp-ui-lib-empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"><path d={DOC_PATH} /></svg></span>
					{loadError ? (
						<>
							<strong>列表加载失败</strong>
							<span>请检查网络或内核状态后点「刷新」重试。</span>
						</>
					) : query ? (
						<>
							<strong>没有匹配的字帖</strong>
							<span>换个关键词，或点「打开…」导入新的 txt / md。</span>
						</>
					) : (
						<>
							<strong>还没有字帖</strong>
							<span>点「打开…」选择本机 txt / md，或点「另存为…」把当前内容存进来。</span>
						</>
					)}
					<div className="rp-ui-lib-empty-btns">
						<Button onClick={function () { setSaveBox({ name: config.Title || '', confirm: false }); }}>另存为…</Button>
						<FilePickButton className="rp-btn" accept=".txt,.md,.markdown,text/plain,text/markdown"
							title="选择本机 txt / md 文件，打开为字帖"
							onChange={onPickFile}>
							打开…
						</FilePickButton>
					</div>
				</div>
			) : (
				<ul className="rp-ui-doc-list">
					{docs.map(function (doc) {
						if (renamingId === doc.id) {
							return (
								<li key={doc.id} className="rp-ui-doc-item">
									<div className="rp-ui-doc-row">
										<input
											className="rp-input"
											value={renameValue}
											autoFocus
											placeholder="新的字帖名"
											onChange={function (e) { setRenameValue(e.target.value); }}
											onKeyDown={function (e) {
												if (e.key === 'Enter') { e.preventDefault(); doRename(); }
												else if (e.key === 'Escape') { e.preventDefault(); setRenamingId(null); }
											}}
										/>
										<div className="rp-ui-doc-btns">
											<Button onClick={doRename} variant="primary" size="sm">保存</Button>
											<Button onClick={function () { setRenamingId(null); }} size="sm">取消</Button>
										</div>
									</div>
								</li>
							);
						}
						if (deletingId === doc.id) {
							return (
								<li key={doc.id} className="rp-ui-doc-item">
									<div className="rp-ui-doc-confirm" role="group" aria-label={'确认删除 ' + doc.title}>
										<span className="rp-ui-doc-warn-text">删除「{doc.title}」后不可恢复（文件一并移除）。</span>
										<div className="rp-ui-doc-btns">
											<Button autoFocus disabled={deletingBusy} onClick={doDelete} variant="primary" size="sm">{deletingBusy ? '删除中…' : '确认删除'}</Button>
											<Button onClick={function () { setDeletingId(null); }} size="sm">取消</Button>
										</div>
									</div>
								</li>
							);
						}
						return (
							<li key={doc.id} className="rp-ui-doc-item">
								<div className="rp-ui-doc-row">
									<button
										type="button"
										className={'rp-ui-doc-main' + (openingId === doc.id ? ' is-busy' : '')}
										disabled={openingId === doc.id}
										onClick={function () { onOpen(doc); }}
										title={'打开 ' + doc.path}
									>
										<span className="rp-ui-doc-title">
											<span className="rp-ui-doc-name">{doc.title}</span>
											{doc.chars > 0 ? <span className="rp-ui-doc-count">{doc.chars} 字</span> : null}
										</span>
										{openingId === doc.id ? (
											<span className="rp-ui-doc-busy"><span className="rp-spinner" aria-hidden="true" />打开中…</span>
										) : null}
										<span className="rp-ui-doc-meta">
											{compactTime(doc.updated_at)}
										</span>
										<span className="rp-ui-doc-path">{doc.path}</span>
									</button>
									<div className="rp-ui-doc-btns">
										<button
											type="button"
											className={'rp-icon-btn rp-star' + (doc.favorite ? ' is-on' : '')}
											title={doc.favorite ? '取消收藏（收藏置顶）' : '收藏（置顶显示）'}
											aria-label={doc.favorite ? '取消收藏' : '收藏'}
											aria-pressed={!!doc.favorite}
											onClick={function () { onToggleFav(doc); }}
										>
											<OpIcon d={<path d={STAR_PATH} />} />
										</button>
										<button type="button" className="rp-icon-btn" aria-label={'重命名「' + doc.title + '」'}
											title={'重命名「' + doc.title + '」（仅改列表标题，不动文件名）'}
											onClick={function () { setRenamingId(doc.id); setRenameValue(doc.title); }}>
											<OpIcon d={<><path d="M4 20l1-4L16 5l3 3L8 19l-4 1z" /><path d="M14 7l3 3" /></>} />
										</button>
										<button type="button" className="rp-icon-btn" aria-label={'删除「' + doc.title + '」'}
											title={'删除「' + doc.title + '」（移除文件与索引，需确认）'}
											onClick={function () { setDeletingId(doc.id); }}>
											<OpIcon d={<><path d="M3 6h18" /><path d="M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /></>} />
										</button>
									</div>
								</div>
							</li>
						);
					})}
				</ul>
			)}
		</div>
	);
}
