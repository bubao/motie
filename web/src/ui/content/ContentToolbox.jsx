/**
 * 内容工具（新 UI 层，M2 T2.2）：插入空行 / 空临格 / 空白页、导入导出 txt、
 * 清洗排版、按字数截取、清空（二次确认）。
 * 插入定位依赖 textarea ref；其余能力与旧 ContentTools 对齐（内核在线时导入落盘、导出走 export/）。
 */
import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { pushToast, setContent, setField } from '../../store.js';
import { ContentModel } from '../../core/index.js';
import FilePickButton from '../../FilePickButton.jsx';
import { sharedClient } from '../../ipc/client.ts';
import useBackendOnline from '../../useBackendOnline.js';
import { useSheetLayout } from '../../hooks/useSheetLayout.js';
import { downloadBlob, sanitizeFileName } from '../../fileUtils.js';
import { Button } from '../Button.jsx';

export function ContentToolbox({ textareaRef }) {
	const online = useBackendOnline();
	const dispatch = useDispatch();
	const config = useSelector(function (s) { return s.config; });
	const [confirming, setConfirming] = useState(false);
	/* 按字数截取（A3 / web-features.md）：输入 N，保留内容前 N 字 */
	const [truncateValue, setTruncateValue] = useState('');
	var layoutInfo = useSheetLayout(config);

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

	/* 在内容框光标处插入一个空行（= 分页）：行首补单个换行，行中补两个换行 */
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

	/* 在内容末尾追加一个独立的一整页空临格（行数 = 当前版式每页行数） */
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

	/* 按字数截取（A3）：非法值忽略；合法则覆盖 Content（历史入栈可撤销） */
	function doTruncate() {
		var n = parseInt(truncateValue, 10);
		if (!n || n < 1) return;
		if (n > config.Content.length) n = config.Content.length;
		dispatch(setField({ key: 'Content', value: config.Content.slice(0, n) }));
		setTruncateValue(String(n));
		dispatch(pushToast({ type: 'success', text: '已截取前 ' + n + ' 字（原内容已入撤销历史，可 Ctrl+Z 恢复）。' }));
	}

	function onFileChange(e) {
		var file = e.target.files && e.target.files[0];
		if (!file) return;
		var reader = new FileReader();
		reader.onload = function () {
			var text = String(reader.result || '');
			dispatch(setContent(text));
			e.target.value = ''; /* 允许再次选择同一文件 */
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

	return (
		<div className="rp-toolbox">
			<div className="rp-toolbox-row">
				<Button onClick={insertBlankLine} title="在光标处插入一个空行（分页）">插入空行</Button>
				<Button onClick={function () { insertAtCursor(' '); }} title="在光标处插入一个空临格（空列）">插入空格</Button>
				<Button onClick={insertBlankPage} title={'按当前版式每页 ' + layoutInfo.rows + ' 行追加一整页空临格'}>插入空白页</Button>
				<FilePickButton className="rp-btn" accept=".txt,text/plain" onChange={onFileChange}>打开 txt…</FilePickButton>
				<Button onClick={cleanContent} title="去除每行首尾空白、折叠多余空行、把汉字后的半角标点转为全角">清洗排版…</Button>
				<Button onClick={onExport}>导出 txt</Button>
				<Button onClick={function () { setConfirming(true); }}>清空</Button>
			</div>
			{confirming ? (
				<div className="rp-confirm-bar" role="group" aria-label="确认清空">
					<span className="rp-confirm-text">清空将移除当前内容（可用 Ctrl/Cmd+Z 撤销）。确定继续吗？</span>
					<div className="rp-confirm-actions">
						<Button onClick={doClear} variant="primary" size="sm">确认清空</Button>
						<Button onClick={function () { setConfirming(false); }} size="sm">取消</Button>
					</div>
				</div>
			) : null}
			<div className="rp-toolbox-row">
				<input
					id="truncateCount"
					type="number"
					min="1"
					max={config.Content.length}
					value={truncateValue}
					placeholder={'截取前 N 字（当前 ' + config.Content.length + ' 字）'}
					className="rp-input rp-input-num"
					onChange={function (e) { setTruncateValue(e.target.value); }}
				/>
				<Button style={{ flex: '0 0 auto' }} onClick={doTruncate} title="保留内容前 N 字并覆盖编辑框">截取</Button>
				<span className="rp-hint-note">直接覆盖内容（可撤销），建议先「导出 txt」备份。</span>
			</div>
		</div>
	);
}
