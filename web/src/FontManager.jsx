/**
 * 字体管理器（T3.3）：本地字体导入 / 预览 / 重命名 / 启用禁用 / 删除 / 应用，
 * 并保留网络字体地址与系统默认字体。
 * - 浏览器模式：二进制存 IndexedDB（FontStore），元数据存 localStorage（zitie.fonts）；
 * - 桌面模式：字体库在 Go 内核（fonts 服务，落盘应用数据目录），本组件全部走 IPC，
 *   二进制经 /api/fonts/file/<id> 取回注入（见 font.js setLocalResolver）；
 * - 应用状态写 Redux（FontSource），实际注入由 App 订阅调 Font.use；
 * - 预览为每个本地字体注入独立 family（ziti-prev-<id>），卸载时移除。
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { pushToast, setField, setFontSource, store } from './store.js';
import { FontStore, Font, loadLocalBuffer, sanitizeFontURL, FONT_WEIGHT_NUM } from './core/index.js';
import { sharedClient } from './ipc/client.ts';
import { OpIcon } from './OpIcon.jsx';
import { FontUrlField } from './FontUrlField.jsx';
import { FontRow } from './FontRow.jsx';
import { FontCurrent } from './FontCurrent.jsx';
import { FontPreviewInput } from './FontPreviewInput.jsx';
import { SystemFontSelect } from './SystemFontSelect.jsx';
import { LocalFontControls } from './LocalFontControls.jsx';

const FONT_EXT_RE = /\.(ttf|otf|woff2?)$/i;
const MAX_FONT_SIZE = 20 * 1024 * 1024;
const MAX_NAME = 30;
/* 标签上限与 Go 端 maxTagRunes/maxFontTags 一致 */
const FONT_TAG_LIMITS = { per: 20, total: 8 };

function parseTags(text) {
	return String(text || '')
		.split(/[,，\s]+/)
		.map(function (t) { return t.trim(); })
		.filter(Boolean)
		.slice(0, FONT_TAG_LIMITS.total)
		.map(function (t) { return t.slice(0, FONT_TAG_LIMITS.per); });
}


function makeId() {
	return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function storeReady() {
	return !!(FontStore && FontStore.available && FontStore.available());
}

function previewCapable() {
	return typeof FontFace !== 'undefined' && !!(document.fonts && document.fonts.add);
}

/* 仅 http(s) 服务模式下才可发布到服务端 font/（file:// 无服务可写；桌面端不需要） */
var isHttp = typeof window !== 'undefined' && !!window.location &&
	(window.location.protocol === 'http:' || window.location.protocol === 'https:');

var FONT_TYPE_EXT = { 'font/ttf': '.ttf', 'font/otf': '.otf', 'font/woff': '.woff', 'font/woff2': '.woff2' };

export function FontManager() {
	const dispatch = useDispatch();
	const config = useSelector(function (s) { return s.config; });
	/* 内核在线（含 web 探测命中）：字体库走 Go fonts 服务；否则浏览器 IndexedDB。
	 * 与顶栏徽标 / SW 策略同源（ui.backend），不再按「谁托管」硬切。 */
	const online = useSelector(function (s) { return !!(s.ui && s.ui.backend === 'http'); });
	const [fonts, setFonts] = useState(function () {
		return !online && storeReady() ? FontStore.loadMeta() : [];
	});
	const [systemFonts, setSystemFonts] = useState([]);
	const [urlValue, setUrlValue] = useState(config.fontURL || '');
	const [hint, setHint] = useState('');
	const [busy, setBusy] = useState(false);
	const [renamingId, setRenamingId] = useState(null);
	const [renameValue, setRenameValue] = useState('');
	/* 删除二次确认：与字帖 / 预设同约定（不可恢复操作先出确认栏） */
	const [deletingId, setDeletingId] = useState(null);
	/* 系统字体下拉选中值：受控并回显当前生效来源（默认不预先选中任何项） */
	const [systemSel, setSystemSel] = useState(function () {
		var s = config.FontSource || {};
		return s.type === 'system' && s.name ? s.name : '';
	});
	const [searchValue, setSearchValue] = useState('');
	const [sortBy, setSortBy] = useState('user'); /* user=导入序 / name / size / enabled */
	const [tagFilter, setTagFilter] = useState(null);
	const [tagEditingId, setTagEditingId] = useState(null);
	const [tagValue, setTagValue] = useState('');
	const [importing, setImporting] = useState(null); /* null 或 '2/5' */
	/* toast 的「重试」可能晚于多次渲染才被点击，需调用最新闭包 */
	const applyUrlRef = useRef(null);

	var current = config.FontSource || { type: 'default' };
	var ready = storeReady();

	/* 初始加载：桌面从内核取字体库；浏览器读 localStorage 元数据 */
	useEffect(function () {
		var alive = true;
		if (online) {
			sharedClient().listFonts()
				.then(function (lib) {
					if (!alive) return;
					setFonts(lib.user || []);
					setSystemFonts(lib.system || []);
				})
				.catch(function () { /* 内核不可达时保持空列表 */ });
		} else {
			setFonts(storeReady() ? FontStore.loadMeta() : []);
		}
		return function () { alive = false; };
	}, [online]);

	function refreshFonts(next) {
		setFonts(next || []);
	}

	function currentName() {
		if (current.type === 'local') {
			var hit = fonts.filter(function (f) { return f.id === current.id; })[0];
			return hit ? hit.name : '本地字体';
		}
		if (current.type === 'system') return current.name || '系统字体';
		if (current.type === 'url') return '网络字体';
		return '系统默认字体';
	}

	function currentTag() {
		if (current.type === 'local') return '本地';
		if (current.type === 'system') return '系统';
		if (current.type === 'url') return '网络';
		return '系统';
	}

	/* 预览字样输入框用当前生效字体渲染：默认系统楷体，网络 / 本地 / 系统走注入 */
	function previewFontStack() {
		var s = config.FontSource || { type: 'default' };
		if (s.type === 'system' && s.name) return "'" + s.name + "', var(--font-kai)";
		return s.type === 'default' ? 'var(--font-kai)' : "'ziti', var(--font-kai)";
	}

	/* 预览：为每个本地字体注入独立 family（浏览器 IndexedDB / 桌面内核文件），卸载时移除 */
	useEffect(function () {
		if (!previewCapable()) return undefined;
		var faces = [];
		var alive = true;
		fonts.forEach(function (f) {
			if (!f || !f.id) return undefined;
			Promise.resolve(loadLocalBuffer(f.id)).then(function (buffer) {
				if (!alive || !buffer) return undefined;
				try {
					var face = new FontFace('ziti-prev-' + f.id, buffer, { style: 'normal', weight: String(FONT_WEIGHT_NUM[config.FontWeight] || 400) });
					document.fonts.add(face);
					faces.push(face);
					return face.load();
				} catch (e) {
					return undefined;
				}
			}).catch(function () { /* 单个字体不可读时仅该预览降级 */ });
		});
		return function () {
			alive = false;
			faces.forEach(function (face) {
				try { document.fonts.delete(face); } catch (e) { /* 忽略 */ }
			});
		};
	}, [fonts, config.FontWeight]);

	/* 失败时恢复当前生效来源（App 订阅也会再注入一次，幂等） */
	function restoreCurrent() {
		Font.use(store.getState().config.FontSource || { type: 'default' }, { weight: store.getState().config.FontWeight });
	}

	/* 远端同步 / 别处改 FontSource 时，系统字体下拉的回显跟随 */
	useEffect(function () {
		var s = config.FontSource || {};
		if (s.type === 'system' && s.name) setSystemSel(s.name);
		else if (s.type === 'default') setSystemSel('');
	}, [config.FontSource]);

	function applyUrl() {
		/* 忙态守卫：验证字体是异步加载，连点会重复 Font.use 与重复 toast */
		if (busy) return;
		var clean = sanitizeFontURL(urlValue);
		if (urlValue.trim() && !clean) {
			setHint('字体地址无效：仅支持 http(s) 字体或相对路径。');
			return;
		}
		if (!clean) {
			resetDefault();
			return;
		}
		setBusy(true);
		setHint('正在验证字体…');
		Font.use({ type: 'url', url: clean }, { weight: config.FontWeight }).then(function (ok) {
			if (ok) {
				dispatch(setFontSource({ type: 'url', url: clean }));
				setHint('');
				dispatch(pushToast({ type: 'success', text: '已应用网络字体。' }));
			} else {
				restoreCurrent();
				setHint('字体加载失败：地址无效或文件不可达。');
				dispatch(pushToast({
					type: 'error',
					text: '字体加载失败：地址无效或文件不可达。',
					action: { label: '重试', onClick: function () { applyUrlRef.current(); } }
				}));
			}
		}).catch(function () {
			restoreCurrent();
			setHint('字体加载失败：地址无效或文件不可达。');
			dispatch(pushToast({ type: 'error', text: '字体加载失败：地址无效或文件不可达。' }));
		}).finally(function () { setBusy(false); });
	}
	/* ref 只在 effect 中赋值，避免渲染期产生副作用 */
	useEffect(function () { applyUrlRef.current = applyUrl; });

	function resetDefault() {
		dispatch(setFontSource({ type: 'default' }));
		setUrlValue('');
		setHint('');
		dispatch(pushToast({ type: 'success', text: '已恢复默认字体。' }));
	}

	/* 系统字体（桌面扫描结果）：CSS 层直接生效 */
	function applySystem(name) {
		if (!name || busy) return;
		/* 此前只检查 busy 从不置位，守卫形同虚设；这里补齐置位/复位 */
		setBusy(true);
		Font.use({ type: 'system', name: name }, { weight: config.FontWeight }).then(function (ok) {
			if (ok) {
				dispatch(setFontSource({ type: 'system', name: name }));
				dispatch(pushToast({ type: 'success', text: '已应用系统字体「' + name + '」。' }));
			} else {
				restoreCurrent();
				dispatch(pushToast({ type: 'error', text: '系统字体「' + name + '」不可用。' }));
			}
		}).catch(function () {
			restoreCurrent();
			dispatch(pushToast({ type: 'error', text: '系统字体「' + name + '」加载失败，已回退。' }));
		}).finally(function () { setBusy(false); });
	}

	function onImport(e) {
		var files = Array.prototype.slice.call((e.target && e.target.files) || []);
		e.target.value = ''; /* 允许再次选择同一文件 */
		if (!files.length) return;
		if (online) {
			setBusy(true);
			var doneCount = 0;
			setImporting('0/' + files.length);
			function tick(r) { doneCount++; setImporting(doneCount + '/' + files.length); return r; }
			var tasks = files.map(function (file) {
				var name = String(file.name || '');
				if (!FONT_EXT_RE.test(name)) return Promise.resolve({ ok: false, name: name, reason: '格式不支持' }).then(tick);
				if (file.size > MAX_FONT_SIZE) return Promise.resolve({ ok: false, name: name, reason: '超过 20MB' }).then(tick);
				var label = name.replace(/\.[^.]+$/, '') || '未命名字体';
				return sharedClient().addFont(file, name, label)
					.then(function (entry) { return { ok: true, entry: entry }; })
					.catch(function () { return { ok: false, name: name, reason: '内核导入失败' }; })
					.then(tick);
			});
			Promise.all(tasks).then(function (results) {
				setBusy(false);
				setImporting(null);
				var failed = results.filter(function (r) { return !r.ok; });
				if (failed.length) {
					dispatch(pushToast({
						type: 'error',
						text: '导入失败：' + failed.map(function (r) { return r.name + '（' + r.reason + '）'; }).join('、') + '。'
					}));
				}
				sharedClient().listFonts().then(function (lib) {
					refreshFonts(lib.user || []);
					if (results.some(function (r) { return r.ok; })) {
						dispatch(pushToast({ type: 'success', text: '已导入 ' + results.filter(function (r) { return r.ok; }).length + ' 个字体。' }));
					}
				});
			});
			return;
		}
		if (!ready) {
			setHint('当前环境不支持本地字体存储，可使用网络字体或系统字体。');
			return;
		}
		setBusy(true);
		var doneCount = 0;
		setImporting('0/' + files.length);
		function tick(r) { doneCount++; setImporting(doneCount + '/' + files.length); return r; }
		var browserTasks = files.map(function (file) {
			var name = String(file.name || '');
			if (!FONT_EXT_RE.test(name)) return Promise.resolve({ ok: false, name: name, reason: '格式不支持' }).then(tick);
			if (file.size > MAX_FONT_SIZE) return Promise.resolve({ ok: false, name: name, reason: '超过 20MB' }).then(tick);
			var id = makeId();
			var meta = { id: id, name: name.replace(/\.[^.]+$/, '') || '未命名字体', size: file.size };
			return FontStore.put({ id: id, name: meta.name, size: file.size, blob: file })
				.then(function () { return { ok: true, meta: meta }; })
				.catch(function () { return { ok: false, name: name, reason: '存储失败' }; })
				.then(tick);
		});
		Promise.all(browserTasks).then(function (results) {
			var added = results.filter(function (r) { return r.ok; });
			if (added.length) {
				var meta = FontStore.loadMeta().concat(added.map(function (r) { return r.meta; }));
				FontStore.saveMeta(meta);
				setFonts(meta);
			}
			var failed = results.filter(function (r) { return !r.ok; });
			if (failed.length) {
				dispatch(pushToast({
					type: 'error',
					text: '导入失败：' + failed.map(function (r) { return r.name + '（' + r.reason + '）'; }).join('、') + '。'
				}));
			}
			if (added.length) {
				dispatch(pushToast({ type: 'success', text: '已导入 ' + added.length + ' 个字体。' }));
			}
			setBusy(false);
			setImporting(null);
		});
	}

	function applyLocal(f) {
		if (!f || f.disabled || busy) return;
		setBusy(true);
		Font.use({ type: 'local', id: f.id }, { weight: config.FontWeight }).then(function (ok) {
			setBusy(false);
			if (ok) {
				dispatch(setFontSource({ type: 'local', id: f.id }));
				setHint('');
				dispatch(pushToast({ type: 'success', text: '已应用字体「' + f.name + '」。' }));
			} else {
				restoreCurrent();
				dispatch(pushToast({ type: 'error', text: '字体「' + f.name + '」加载失败，已回退。' }));
			}
		}).catch(function () {
			setBusy(false);
			restoreCurrent();
			dispatch(pushToast({ type: 'error', text: '字体「' + f.name + '」加载失败，已回退。' }));
		});
	}

	function toggleEnabled(f) {
		var meta = fonts.map(function (x) {
			return x.id === f.id ? Object.assign({}, x, { disabled: !x.disabled }) : x;
		});
		FontStore.saveMeta(meta);
		setFonts(meta);
		/* 停用正被应用的字体时恢复默认 */
		if (!f.disabled && current.type === 'local' && current.id === f.id) {
			dispatch(setFontSource({ type: 'default' }));
		}
		dispatch(pushToast({ type: 'success', text: f.disabled ? '已启用字体「' + f.name + '」。' : '已停用字体「' + f.name + '」。' }));
	}

	/* 删除（二次确认后调用）：busy 兼作进行中守卫，防连点重复提交 */
	function removeFont(f) {
		if (!f || busy) return;
		setBusy(true);
		if (online) {
			sharedClient().removeFont(f.id).then(function () {
				sharedClient().listFonts().then(function (lib) { refreshFonts(lib.user || []); });
				if (current.type === 'local' && current.id === f.id) {
					dispatch(setFontSource({ type: 'default' }));
				}
				dispatch(pushToast({ type: 'success', text: '已删除字体「' + f.name + '」。' }));
			}).catch(function () {
				dispatch(pushToast({ type: 'error', text: '删除失败：' + f.name + '。' }));
			}).then(function () { setDeletingId(null); setBusy(false); });
			return;
		}
		FontStore.remove(f.id).then(function () {
			var meta = fonts.filter(function (x) { return x.id !== f.id; });
			FontStore.saveMeta(meta);
			setFonts(meta);
			if (current.type === 'local' && current.id === f.id) {
				dispatch(setFontSource({ type: 'default' }));
			}
			dispatch(pushToast({ type: 'success', text: '已删除字体「' + f.name + '」。' }));
		}).catch(function () {
			dispatch(pushToast({ type: 'error', text: '删除失败：' + f.name + '。' }));
		}).then(function () { setDeletingId(null); setBusy(false); });
	}

	/* 发布到服务端 font/，供 Kindle / lite 版网络获取（仅浏览器 http 服务模式） */
	function publishFont(f) {
		if (!isHttp || online || busy) return;
		setBusy(true);
		FontStore.get(f.id).then(function (entry) {
			if (!entry || !entry.blob) throw new Error('字体二进制不可读');
			var ext = entry.blob.type && FONT_TYPE_EXT[entry.blob.type] ? FONT_TYPE_EXT[entry.blob.type] : '.ttf';
			var fromName = String(f.name || '').trim().replace(/[^A-Za-z0-9._-]/g, '_').replace(/\.[A-Za-z0-9]+$/, '');
			if (!fromName || /^_+$/.test(fromName)) fromName = String(f.id || 'font').replace(/[^A-Za-z0-9._-]/g, '');
			var base = (fromName || 'font').slice(0, 40);
			var name = base + ext;
			return fetch('/api/fonts', {
				method: 'POST',
				headers: { 'X-Filename': encodeURIComponent(name), 'X-Label': encodeURIComponent(f.name || name) },
				body: entry.blob
			}).then(function (res) {
				if (!res.ok) throw new Error(res.status === 413 ? '超过服务 20MB 上限' : '服务返回 ' + res.status);
				return res.json();
			});
		}).then(function () {
			setBusy(false);
			dispatch(pushToast({ type: 'success', text: '已发布「' + f.name + '」，Kindle 版刷新后可见。' }));
		}).catch(function (e) {
			setBusy(false);
			dispatch(pushToast({ type: 'error', text: '发布失败：' + f.name + '（' + (e && e.message ? e.message : '服务不可用') + '）。' }));
		});
	}

	/* 标签筛选后的全部标签（去重，按出现顺序） */
	var allTags = useMemo(function () {
		var seen = {};
		var out = [];
		fonts.forEach(function (f) {
			(f.tags || []).forEach(function (t) {
				if (!seen[t]) { seen[t] = true; out.push(t); }
			});
		});
		return out;
	}, [fonts]);

	/* 搜索 + 排序后的可见列表 */
	var visibleFonts = useMemo(function () {
		var q = searchValue.trim().toLowerCase();
		var list = fonts.filter(function (f) {
			if (tagFilter && (f.tags || []).indexOf(tagFilter) < 0) return false;
			if (!q) return true;
			return f.name.toLowerCase().indexOf(q) >= 0;
		});
		var sorted = list.slice();
		if (sortBy === 'name') {
			sorted.sort(function (a, b) { return a.name.localeCompare(b.name, 'zh'); });
		} else if (sortBy === 'size') {
			sorted.sort(function (a, b) { return (b.size || 0) - (a.size || 0); });
		} else if (sortBy === 'enabled') {
			sorted.sort(function (a, b) { return ((b.disabled ? 0 : 1) - (a.disabled ? 0 : 1)) || a.name.localeCompare(b.name, 'zh'); });
		}
		return sorted;
	}, [fonts, searchValue, sortBy, tagFilter]);

	/* 提交标签编辑：桌面走 IPC，浏览器改本地 meta */
	function commitTag(f) {
		var tags = parseTags(tagValue);
		setTagEditingId(null);
		if (online) {
			sharedClient().setFontTags(f.id, tags).then(function () {
				sharedClient().listFonts().then(function (lib) { refreshFonts(lib.user || []); });
				dispatch(pushToast({ type: 'success', text: '已更新「' + f.name + '」的标签。' }));
			}).catch(function () {
				dispatch(pushToast({ type: 'error', text: '标签保存失败：' + f.name + '。' }));
			});
			return;
		}
		var meta = fonts.map(function (x) { return x.id === f.id ? Object.assign({}, x, { tags: tags }) : x; });
		FontStore.saveMeta(meta);
		setFonts(meta);
	}

	function startRename(f) {
		setRenamingId(f.id);
		setRenameValue(f.name);
	}

	function commitRename(f) {
		var name = renameValue.trim().slice(0, MAX_NAME);
		setRenamingId(null);
		if (!name || name === f.name) return;
		if (online) {
			sharedClient().renameFont(f.id, name).then(function () {
				sharedClient().listFonts().then(function (lib) { refreshFonts(lib.user || []); });
				dispatch(pushToast({ type: 'success', text: '已重命名为「' + name + '」。' }));
			}).catch(function () {
				dispatch(pushToast({ type: 'error', text: '重命名失败：' + f.name + '。' }));
			});
			return;
		}
		var meta = fonts.map(function (x) { return x.id === f.id ? Object.assign({}, x, { name: name }) : x; });
		FontStore.saveMeta(meta);
		setFonts(meta);
		dispatch(pushToast({ type: 'success', text: '已重命名为「' + name + '」。' }));
	}


	function onPreviewText(e) {
		dispatch(setField({ key: 'PreviewText', value: e.target.value }));
	}

	return (
		<section className="rp-group">
			<h3 className="rp-group-title">字体管理</h3>

			<FontCurrent
				name={currentName()}
				tag={currentTag()}
				isDefault={current.type === 'default'}
				onReset={resetDefault}
			/>

			<FontPreviewInput
				value={config.PreviewText}
				family={previewFontStack()}
				weight={FONT_WEIGHT_NUM[config.FontWeight] || 400}
				onChange={function (v) { onPreviewText({ target: { value: v } }); }}
			/>

			{online && (
				<SystemFontSelect
					fonts={systemFonts}
					value={systemSel}
					busy={busy}
					onChange={setSystemSel}
					onApply={applySystem}
				/>
			)}

			{ready || online ? (
				<div className="rp-field">
					<label>本地字体</label>
					<LocalFontControls
						busy={busy}
						importing={importing}
						searchValue={searchValue}
						sortBy={sortBy}
						allTags={allTags}
						tagFilter={tagFilter}
						fontsEmpty={visibleFonts.length === 0 ? (fonts.length === 0 ? 'none' : 'nomatch') : null}
						online={online}
						onImport={onImport}
						onSearch={setSearchValue}
						onSort={setSortBy}
						onTagPick={setTagFilter}
					/>

					{visibleFonts.length === 0 ? null : (
					<ul className="rp-font-list">
					{visibleFonts.map(function (f) {
						var isActive = current.type === 'local' && current.id === f.id;
						return (
							<FontRow
								key={f.id}
								f={f}
								isActive={isActive}
								previewText={config.PreviewText}
								maxName={MAX_NAME}
								tagLimit={FONT_TAG_LIMITS.total}
								isHttp={isHttp}
								online={online}
								busy={busy}
								tagEditing={tagEditingId === f.id}
								renaming={renamingId === f.id}
								deleting={deletingId === f.id}
								onApply={function () { applyLocal(f); }}
								onStartTagEdit={function (d) { setTagEditingId(d.id); setTagValue((d.tags || []).join('，')); }}
								onPublish={function () { publishFont(f); }}
								onToggleEnabled={function () { toggleEnabled(f); }}
								onStartRename={function () { startRename(f); }}
								onCommitRename={function () { commitRename(f); }}
								onCancelRename={function () { setRenamingId(null); }}
								renameValue={renameValue}
								onRenameChange={setRenameValue}
								onCommitTag={function () { commitTag(f); }}
								onCancelTag={function () { setTagEditingId(null); }}
								tagValue={tagValue}
								onTagChange={setTagValue}
								onStartDelete={function () { setDeletingId(f.id); }}
								onConfirmDelete={function () { removeFont(f); }}
								onCancelDelete={function () { setDeletingId(null); }}
							/>
						);
					})}
						</ul>
					)}
				</div>
			) : (
				<div className="rp-field">
					<label>本地字体</label>
					<p className="rp-hint-note">当前环境不支持本地字体存储，可使用网络字体或系统字体。</p>
				</div>
			)}

			<FontUrlField
				value={urlValue}
				hint={hint}
				busy={busy}
				onChange={setUrlValue}
				onApply={applyUrl}
				onReset={resetDefault}
			/>

		</section>
	);
}
