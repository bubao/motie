import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { pushToast } from './store.js';
import { encodeBackup, parseBackup, mergeBackup } from './core/backup.ts';
import FilePickButton from './FilePickButton';
import useBackendOnline from './useBackendOnline.js';
import { downloadBlob } from './fileUtils.js';
import { Button } from './ui/Button.jsx';

/**
 * 「数据」组之一：完整备份（设置 / 预设 / 字帖库 / 最近文件与内容）。由 DataGroup 统一收口
 * 为一张卡（S3 数据迁移合并，见 doc/decision-log.md）；导入为合并语义，完成后刷新页面。
 * 桌面端（http 模式）数据在本机磁盘，整个 field 隐藏。
 */
export function BackupField() {

	const online = useBackendOnline();
	const dispatch = useDispatch();
	const [pending, setPending] = useState(null); /* { payload, summary } 待确认导入 */
	const [busy, setBusy] = useState(false);

	useEffect(function () { if (online) setPending(null); }, [online]);

	function onExport() {
		var text = encodeBackup();
		if (text == null) {
			dispatch(pushToast({ type: 'error', text: '没有可导出的本地数据。' }));
			return;
		}
		var name = '墨帖备份-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '.json';
		downloadBlob(text, name, 'application/json;charset=utf-8');
		dispatch(pushToast({ type: 'success', text: '已导出完整备份（设置 / 预设 / 字帖库 / 最近内容与文件）。' }));
	}

	function onImportFile(e) {
		var file = e.target.files && e.target.files[0];
		e.target.value = '';
		if (!file || busy) return;
		var reader = new FileReader();
		reader.onload = function () {
			var parsed = parseBackup(String(reader.result || ''));
			if (!parsed.ok) {
				dispatch(pushToast({ type: 'error', text: '导入失败：' + parsed.error }));
				return;
			}
			setPending({ payload: parsed.payload, summary: parsed.summary });
		};
		reader.onerror = function () {
			dispatch(pushToast({ type: 'error', text: '导入失败：无法读取文件。' }));
		};
		reader.readAsText(file, 'utf-8');
	}

	function confirmImport() {
		if (!pending || busy) return;
		setBusy(true);
		var result = mergeBackup(pending.payload);
		if (result === null) {
			setBusy(false);
			setPending(null);
			dispatch(pushToast({ type: 'error', text: '导入失败：浏览器存储不可用。' }));
			return;
		}
		setPending(null);
		dispatch(pushToast({
			type: 'success',
			text: '导入完成：新增 ' + result.addedDocuments + ' 字帖 / ' + result.addedFiles + ' 文件 / ' + result.addedPresets + ' 预设，页面将刷新。'
		}));
		setTimeout(function () { window.location.reload(); }, 900);
	}

	if (online) return null; /* 桌面端：数据在本机磁盘，无需浏览器侧备份 */
	return (
		<div className="rp-field">
			<label>完整备份</label>
			<div className="rp-actions">
				<Button onClick={onExport}>导出备份</Button>
				{pending ? (
					<Button disabled={busy} onClick={confirmImport} variant="primary">
						{busy ? <><span className="rp-spinner" aria-hidden="true" />导入中…</> : '确认导入'}
					</Button>
				) : (
					<FilePickButton className="rp-btn" disabled={busy} accept=".json,application/json" onChange={onImportFile}>导入备份</FilePickButton>
				)}
				{pending && !busy && (
					<Button onClick={function () { setPending(null); }}>取消</Button>
				)}
			</div>
			{pending ? (
				<p className="rp-hint-note">
					将并入：<strong>{pending.summary.documents}</strong> 个字帖、<strong>{pending.summary.files}</strong> 个内容文件、<strong>{pending.summary.presets}</strong> 个预设；同名跳过、已有内容不覆盖。导入后页面刷新生效。
				</p>
			 ) : (
				<p className="rp-hint-note">备份包含设置、预设、字帖库与最近文件内容（仅本地模式数据）；导入为合并，完成后刷新页面。</p>
			)}
		</div>
	);
}
