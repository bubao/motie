/**
 * 字帖页（M1–M3）：本机字帖的打开 / 另存 / 重命名 / 删除 / 搜索。
 * - 数据来自 library 服务（SQLite documents 表）；内容本身仍是 workspace/*.md|txt（files 服务）；
 * - 进入页面时先把最近文件列表并入索引（幂等），再拉列表；保存/删除后立即并入并刷新；
 * - 「打开…」选择本机 txt/md：读回内容写入 Content 并同步到工作区；
 * - 「另存为…」把当前内容写为工作区字帖（同名需确认覆盖）；
 * - 「重命名」只改列表标题（不动文件名）；「删除」= 移除内容文件 + 索引条目（二次确认）。
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { pushToast, setContent, setField } from './store.js';
import { sharedClient } from './ipc/client.ts';
import { OpIcon } from './OpIcon.jsx';
import { DocRow } from './DocRow.jsx';
import { DocsSaveBox } from './DocsSaveBox.jsx';
import { DocsEmptyState } from './DocsEmptyState.jsx';
import { DocsToolbar } from './DocsToolbar.jsx';
import { sanitizeFileName } from './fileUtils.js';

const TEXT_EXT_RE = /\.(md|markdown|txt)$/i;

/* 保存路径：已带 .txt/.md 后缀则尊重，否则补 .txt（字帖默认纯文本） */
function savePathOf(rawName) {
	var name = sanitizeFileName(rawName);
	if (!TEXT_EXT_RE.test(name)) name += '.txt';
	return 'workspace/' + name;
}


export function DocsPage() {
	const dispatch = useDispatch();
	const config = useSelector(function (s) { return s.config; });
	const [docs, setDocs] = useState([]);
	const [loading, setLoading] = useState(false);
	/* 列表加载失败（U3）：与「还没有字帖」区分开，避免把错误显示成空态 */
	const [loadError, setLoadError] = useState(false);
	const [openingId, setOpeningId] = useState(null);
	const [query, setQuery] = useState('');
	/* 另存为表单：null=收起；{ name, confirm } confirm=true 表示同名待确认覆盖 */
	const [saveBox, setSaveBox] = useState(null);
	/* 行内管理态：renamingId/renameValue 为重命名；deletingId/deletingBusy 为待确认删除 */
	const [renamingId, setRenamingId] = useState(null);
	const [renameValue, setRenameValue] = useState('');
	const [deletingId, setDeletingId] = useState(null);
	const [deletingBusy, setDeletingBusy] = useState(false);
	/* 搜索防抖后的查询词：输入停顿 250ms 才触发列表请求，避免每键一次 IPC */
	const [debouncedQuery, setDebouncedQuery] = useState('');
	/* 请求序号：快速连续搜索时旧响应不得覆盖新结果 */
	var seqRef = useRef(0);

	/* 列表刷新：先把最近文件并入索引，再读取库列表（reindex 失败不阻断展示） */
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

	/* 搜索防抖：仅当输入稳定后才更新查询词 */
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
			.then(function (f) {
				applyContent(f.content, doc.title);
			})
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

	/* 打开…：本机文件选择器（与内容页「导入 txt」同链路，桌面端落盘工作区并入库） */
	function onPickFile(e) {
		var file = e.target.files && e.target.files[0];
		e.target.value = ''; /* 允许再次选择同一文件 */
		if (!file) return;
		var reader = new FileReader();
		reader.onload = function () {
			var text = String(reader.result || '');
			applyContent(text, sanitizeFileName(file.name).replace(TEXT_EXT_RE, ''));
			/* 桌面端：落盘到受控 workspace/ 并立即入库（失败不阻断内容载入） */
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
					refresh(query);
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
				refresh(query);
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

	/* 删除：移除内容文件 + 索引条目（先删文件后删索引，由内核保证）。
	 * deletingBusy 防止确认钮连点造成重复删除请求。 */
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
		<div className="rp-panel-page">
			<section className="rp-group">
				<h3 className="rp-group-title">我的字帖</h3>
				<DocsToolbar
					loading={loading}
					query={query}
					title={config.Title || ''}
					saveBox={saveBox}
					onPickFile={onPickFile}
					onSaveRequest={function (name) { setSaveBox({ name: name, confirm: false }); }}
					onQueryChange={setQuery}
					onRefresh={refresh}
					onSaveChange={function (v) { setSaveBox({ name: v, confirm: false }); }}
					onCancelSave={function () { setSaveBox(null); }}
					onConfirmSave={doSave}
				/>

				{loading && docs.length === 0 ? (
					/* 首屏 / 重试加载中：避免把「空态」闪现在加载完成之前 */
					<DocsEmptyState loading />
				) : docs.length === 0 ? (
					/* 空状态（empty-next-step）：软圆底图标 + 标题 + 一句说明 + 主行动按钮 */
					<DocsEmptyState
						loadError={loadError}
						query={query}
						title={config.Title || ''}
						onSave={function () { setSaveBox({ name: config.Title || '', confirm: false }); }}
						onPickFile={onPickFile}
					/>
				) : (
					<ul className="rp-docs-list">
						{docs.map(function (doc) {
							return (
								<DocRow
									key={doc.id}
									doc={doc}
									busy={openingId === doc.id}
									renaming={renamingId === doc.id}
									renameValue={renameValue}
									deleting={deletingId === doc.id}
									deletingBusy={deletingBusy}
									onOpen={onOpen}
									onToggleFav={onToggleFav}
									onStartRename={function (d) { setRenamingId(d.id); setRenameValue(d.title); }}
									onRenameChange={setRenameValue}
									onDoRename={doRename}
									onCancelRename={function () { setRenamingId(null); }}
									onStartDelete={function (d) { setDeletingId(d.id); }}
									onDoDelete={doDelete}
									onCancelDelete={function () { setDeletingId(null); }}
								/>
							);
						})}
					</ul>
				)}
			</section>
		</div>
	);
}
