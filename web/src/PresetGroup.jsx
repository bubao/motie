import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { importConfig, pushToast } from './store.js';
import {
	PRESET_KEYS,
	loadPresets,
	savePreset,
	deletePreset,
	renamePreset,
	copyText,
	MAX_SHARE_URL_CHARS,
	encodePresetShare,
	decodePresetShare,
	presetsToJson,
	parsePresetsJson,
	mergePresets
} from './core/index.js';
import FilePickButton from './FilePickButton';
import { Group } from './Group.jsx';
import { sharedClient } from './ipc/client.ts';
import useBackendOnline from './useBackendOnline.js';
import { useFocusTrap } from './hooks/useFocusTrap.js';
import { downloadBlob } from './fileUtils.js';

export function PresetGroup() {
	const online = useBackendOnline();
	const dispatch = useDispatch();
	const config = useSelector(function (s) { return s.config; });
	/* 内核在线（含 web 探测命中）：预设存 Go workspace 服务；本地模式保持 localStorage */
	const [presetName, setPresetName] = useState('');
	const [presets, setPresets] = useState({});
	const [hint, setHint] = useState('');
	const [renamingName, setRenamingName] = useState(null);
	const [renameValue, setRenameValue] = useState('');
	/* 破坏性操作二次确认：待删除 / 待覆盖的同名预设 */
	const [deletingName, setDeletingName] = useState(null);
	const [overwriteName, setOverwriteName] = useState(null);
	/* P-a 预设导入浮层：null 关闭；{ text, parsed, error } 打开 */
	const [presetImport, setPresetImport] = useState(null);
	const presetModalRef = useRef(null);
	/* 焦点圈定（U1）：打开时聚焦文本域、Tab 循环、Esc 取消 */
	useFocusTrap({ ref: presetModalRef, active: !!presetImport, onClose: closePresetImport, initialSelector: '#presetImportText' });

	/* 初始列表：桌面从内核拉取；浏览器读 localStorage（与旧行为一致）。
	 * 快速切换接入模式时忽略过期响应（cancelled），避免旧列表写回。 */
	useEffect(function () {
		if (online) {
			var cancelled = false;
			sharedClient().listPresets()
				.then(function (list) { if (!cancelled) setPresets(list); })
				.catch(function () { /* 内核不可达时保持空列表 */ });
			return function () { cancelled = true; };
		}
		setPresets(loadPresets());
		return undefined;
	}, [online]);

	function refresh(list) {
		setPresets(Object.assign({}, list || {}));
	}

	function presetSnapshot() {
		var data = {};
		PRESET_KEYS.forEach(function (k) { data[k] = config[k]; });
		return data;
	}

	function onSavePreset() {
		var name = presetName.trim();
		if (!name) {
			setHint('请先输入预设名称。');
			return;
		}
		/* 同名覆盖是破坏性操作：先弹内联确认，确认后再保存（与删除预设一致） */
		if (online ? presets[name] : loadPresets()[name]) {
			setOverwriteName(name);
			return;
		}
		doSavePreset(name);
	}

	function doSavePreset(name) {
		setOverwriteName(null);
		var data = presetSnapshot();
		if (online) {
			sharedClient().savePreset(name, data)
				.then(function () {
					setPresetName('');
					dispatch(pushToast({ type: 'success', text: '已保存预设「' + name + '」。' }));
					return sharedClient().listPresets();
				})
				.then(refresh)
				.catch(function () { setHint('保存失败：内核不可达或名称不合法。'); });
			return;
		}
		setPresets(savePreset(name, data));
		setPresetName('');
		dispatch(pushToast({ type: 'success', text: '已保存预设「' + name + '」。' }));
	}

	function onLoadPreset(name) {
		var data = online ? presets[name] : loadPresets()[name];
		if (!data) return;
		dispatch(importConfig(Object.assign({ Content: config.Content, Title: config.Title }, data)));
		dispatch(pushToast({ type: 'success', text: '已加载预设「' + name + '」。' }));
	}

	function askDeletePreset(name) {
		setDeletingName(name);
	}

	function onDeletePreset(name) {
		setDeletingName(null);
		if (online) {
			sharedClient().deletePreset(name)
				.then(function () {
					dispatch(pushToast({ type: 'success', text: '已删除预设「' + name + '」。' }));
					return sharedClient().listPresets();
				})
				.then(refresh)
				.catch(function () { setHint('删除失败：内核不可达。'); });
			return;
		}
		setPresets(deletePreset(name));
		dispatch(pushToast({ type: 'success', text: '已删除预设「' + name + '」。' }));
	}

	function startRename(name) {
		setRenamingName(name);
		setRenameValue(name);
	}

	function cancelRename() {
		setRenamingName(null);
		setRenameValue('');
	}

	function commitRename(name) {
		var next = renameValue.trim();
		cancelRename();
		if (!next || next === name) return;
		if (online ? presets[next] : loadPresets()[next]) {
			setHint('已存在同名预设「' + next + '」。');
			return;
		}
		if (online) {
			sharedClient().renamePreset(name, next)
				.then(function () {
					dispatch(pushToast({ type: 'success', text: '已重命名预设「' + name + '」→「' + next + '」。' }));
					return sharedClient().listPresets();
				})
				.then(refresh)
				.catch(function () { setHint('重命名失败：内核不可达或名称不合法。'); });
			return;
		}
		setPresets(renamePreset(name, next));
		dispatch(pushToast({ type: 'success', text: '已重命名预设「' + name + '」→「' + next + '」。' }));
	}

	/* ---- 预设导入导出（P-a）：链接 / JSON，编码复用 share.js ---- */

	function currentPresets() {
		return online ? presets : loadPresets();
	}

	function onCopyPresetLink() {
		var all = currentPresets();
		if (!Object.keys(all).length) {
			dispatch(pushToast({ type: 'info', text: '还没有可分享的预设，先保存一个吧。' }));
			return;
		}
		var res = encodePresetShare(all);
		if (!res.ok) {
			dispatch(pushToast({ type: 'error', text: '预设过多导致链接超长（>' + MAX_SHARE_URL_CHARS + ' 字符）；请改用「导出 JSON」。' }));
			return;
		}
		copyText(res.url).then(function (ok) {
			if (ok) dispatch(pushToast({ type: 'success', text: '预设链接已复制（含 ' + res.count + ' 个预设），发给朋友打开即可导入。' }));
			else dispatch(pushToast({ type: 'error', text: '复制失败：请改用「导出 JSON」。' }));
		});
	}

	function onExportPresetJson() {
		var all = currentPresets();
		if (!Object.keys(all).length) {
			dispatch(pushToast({ type: 'info', text: '还没有可导出的预设，先保存一个吧。' }));
			return;
		}
		downloadBlob(presetsToJson(all), '墨帖预设.json', 'application/json;charset=utf-8');
		dispatch(pushToast({ type: 'success', text: '已导出预设 JSON（' + Object.keys(all).length + ' 个）。' }));
	}

	function openPresetImport() {
		setPresetImport({ text: '', parsed: null, error: '' });
	}

	function closePresetImport() {
		setPresetImport(null);
	}

	/* 解析粘贴内容：先按链接（#p=）再按 JSON 文本，任一路径识别即用 */
	function parsePresetImport(text) {
		var link = decodePresetShare(text);
		if (link) return link;
		return parsePresetsJson(text);
	}

	function onPresetImportText(e) {
		var text = e.target.value;
		var has = !!text.trim();
		var parsed = has ? parsePresetImport(text) : null;
		setPresetImport({
			text: text,
			parsed: parsed,
			error: has && !parsed ? '无法识别：请粘贴 #p= 开头的预设链接，或选择导出的预设 JSON 文件。' : ''
		});
	}

	function onPresetImportFile(e) {
		var file = e.target.files && e.target.files[0];
		if (!file) return;
		var reader = new FileReader();
		reader.onload = function () {
			var text = String(reader.result || '');
			var parsed = parsePresetImport(text);
			setPresetImport({ text: text, parsed: parsed, error: parsed ? '' : '文件内容不是有效的预设分享数据。' });
		};
		reader.onerror = function () {
			setPresetImport({ text: '', parsed: null, error: '读取文件失败，请重试。' });
		};
		reader.readAsText(file, 'utf-8');
		e.target.value = '';
	}

	function importResultText(merged) {
		if (!merged.added) return '没有新预设可导入（' + merged.skipped + ' 个同名已跳过）。';
		return '已导入 ' + merged.added + ' 个预设' + (merged.skipped ? '（跳过同名 ' + merged.skipped + ' 个）' : '') + '。';
	}

	function commitPresetImport() {
		var box = presetImport;
		if (!box || !box.parsed) return;
		var base = currentPresets();
		var result = mergePresets(base, box.parsed.presets);
		var merged = result.merged;
		var fresh = Object.keys(box.parsed.presets).filter(function (k) {
			return !Object.prototype.hasOwnProperty.call(base, k);
		});
		if (online) {
			Promise.all(fresh.map(function (name) { return sharedClient().savePreset(name, merged[name]); }))
				.then(function () {
					dispatch(pushToast({ type: 'success', text: importResultText(result) }));
					closePresetImport();
					return sharedClient().listPresets();
				})
				.then(refresh)
				.catch(function () { setHint('导入失败：内核不可达。'); });
			return;
		}
		var all = loadPresets();
		fresh.forEach(function (name) { all = savePreset(name, merged[name]); });
		setPresets(all);
		dispatch(pushToast({ type: 'success', text: importResultText(result) }));
		closePresetImport();
	}

	var names = Object.keys(presets);

	return (
		<Group title="预设">
			<div className="rp-field">
				<label htmlFor="presetName">保存当前版式为预设</label>
				<div className="rp-row">
					<input
						id="presetName"
						className="rp-input"
						value={presetName}
						placeholder="如：硬笔 / 软笔"
						onChange={function (e) { setPresetName(e.target.value); }}
					/>
					<button type="button" className="rp-btn" onClick={onSavePreset}>保存</button>
				</div>
				{overwriteName && (
					<div className="rp-confirm-bar" role="group" aria-label={'确认覆盖预设 ' + overwriteName}>
						<span className="rp-confirm-text rp-docs-warn">已存在同名预设「{overwriteName}」，继续将覆盖其内容。</span>
						<div className="rp-confirm-actions">
							<button type="button" className="rp-btn rp-btn-primary rp-btn-sm" onClick={function () { doSavePreset(overwriteName); }}>覆盖保存</button>
							<button type="button" className="rp-btn rp-btn-sm" onClick={function () { setOverwriteName(null); }}>取消</button>
						</div>
					</div>
				)}
				<div className="rp-actions">
					<button type="button" className="rp-btn" onClick={onCopyPresetLink}>复制分享链接</button>
					<button type="button" className="rp-btn" onClick={onExportPresetJson}>导出 JSON</button>
					<button type="button" className="rp-btn" onClick={openPresetImport}>导入…</button>
				</div>
				<p className="rp-hint-note">分享只含版式字段（不含内容与字体）；同名预设在导入时跳过。</p>
				{names.length > 0 && (
					<ul className="rp-presets">
						{names.map(function (name) {
							return (
								<li key={name} className={'rp-presets-item' + (renamingName === name ? ' is-renaming' : '')}>
									<span className="rp-presets-name">{name}</span>
									{renamingName === name ? (
										<span className="rp-presets-rename">
										<input
											id={'preset-rename-' + name}
											className="rp-input"
											maxLength={30}
											value={renameValue}
											onChange={function (e) { setRenameValue(e.target.value); }}
											onKeyDown={function (e) {
												if (e.key === 'Enter') { e.preventDefault(); commitRename(name); }
												else if (e.key === 'Escape') { e.preventDefault(); cancelRename(); }
											}}
										/>
											<button type="button" className="rp-btn" onClick={function () { commitRename(name); }}>确定</button>
											<button type="button" className="rp-link" onClick={cancelRename}>取消</button>
										</span>
							) : deletingName === name ? (
								<div className="rp-confirm-bar" role="group" aria-label={'确认删除预设 ' + name}>
									<span className="rp-confirm-text rp-docs-warn">删除预设「{name}」后不可恢复。</span>
									<div className="rp-confirm-actions">
										<button type="button" className="rp-btn rp-btn-primary rp-btn-sm" onClick={function () { onDeletePreset(name); }}>确认删除</button>
										<button type="button" className="rp-btn rp-btn-sm" onClick={function () { setDeletingName(null); }}>取消</button>
									</div>
								</div>
							) : (
								<span className="rp-presets-ops">
									<button type="button" className="rp-link" onClick={function () { onLoadPreset(name); }}>加载</button>
									<button type="button" className="rp-link" onClick={function () { startRename(name); }}>改名</button>
									<button type="button" className="rp-link" onClick={function () { askDeletePreset(name); }}>删除</button>
								</span>
							)}
								</li>
							);
						})}
					</ul>
				)}
				{hint && <p className="rp-hint-note">{hint}</p>}
				{presetImport && (function () {
					var base = currentPresets();
					var list = presetImport.parsed ? Object.keys(presetImport.parsed.presets) : [];
					var same = list.filter(function (k) { return Object.prototype.hasOwnProperty.call(base, k); }).length;
					return (
					<div className="rp-scrim" onClick={closePresetImport}>
						<div ref={presetModalRef} className="rp-modal rp-modal--wide" role="dialog" aria-modal="true" aria-label="导入预设" onClick={function (e) { e.stopPropagation(); }}>
							<h3 className="rp-modal-title">导入预设</h3>
							<textarea
								id="presetImportText"
								aria-label="预设分享链接或 JSON"
								className="rp-input rp-presetio-text"
								rows={4}
									value={presetImport.text}
									placeholder="粘贴 #p= 开头的预设链接，或 JSON 文本"
									onChange={onPresetImportText}
								/>
								<div className="rp-actions">
									<FilePickButton className="rp-btn" accept=".json,application/json" onChange={onPresetImportFile}>选择 JSON 文件…</FilePickButton>
								</div>
								{presetImport.error && <p className="rp-hint-note rp-docs-warn">{presetImport.error}</p>}
								{presetImport.parsed && (
									<p className="rp-hint-note">
										识别到 {list.length} 个预设：{list.join('、')}
										<br />
										{same ? '其中 ' + same + ' 个与现有同名，将跳过。' : '均为新预设，将直接加入。'}
									</p>
								)}
								<div className="rp-actions">
									<button type="button" className="rp-btn rp-btn-primary" disabled={!presetImport.parsed} onClick={commitPresetImport}>导入</button>
									<button type="button" className="rp-btn" onClick={closePresetImport}>取消</button>
								</div>
							</div>
						</div>
					);
				})()}

			</div>
		</Group>
	);
}

