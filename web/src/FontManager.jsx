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

function formatSize(bytes) {
	var n = Number(bytes) || 0;
	if (n < 1024) return n + ' B';
	if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
	return (n / 1024 / 1024).toFixed(1) + ' MB';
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
		var clean = sanitizeFontURL(urlValue);
		if (urlValue.trim() && !clean) {
			setHint('字体地址无效：仅支持 http(s) 字体或相对路径。');
			return;
		}
		if (!clean) {
			resetDefault();
			return;
		}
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
		});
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
		});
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

			<div className="rp-field">
				<label htmlFor="currentFont">当前字体</label>
				<p className="rp-font-current" id="currentFont">
					<span className="rp-font-current-name">{currentName()}</span>
					<span className="rp-font-current-tag">{currentTag()}</span>
				</p>
				{current.type !== 'default' && (
					<div className="rp-actions">
						<button type="button" className="rp-btn" onClick={resetDefault}>恢复默认字体</button>
					</div>
				)}
			</div>

			<div className="rp-field">
				<label htmlFor="previewText">预览字样</label>
				<input
					id="previewText"
					className="rp-input rp-font-preview-input"
					style={{ fontFamily: previewFontStack(), fontWeight: FONT_WEIGHT_NUM[config.FontWeight] || 400 }}
					maxLength={40}
					placeholder="天地玄黄，宇宙洪荒"
					value={config.PreviewText}
					onChange={onPreviewText}
				/>
				<p className="rp-hint-note">字样同步用于下方字体预览；留空显示「永」。</p>
			</div>

			{online && (
				<div className="rp-field">
					<label htmlFor="systemFont">系统字体</label>
					<div className="rp-row">
					<select
						id="systemFont"
						className="rp-input"
						value={systemSel}
						onChange={function (e) { setSystemSel(e.target.value); }}
					>
						<option value="">选择系统字体…</option>
						{systemFonts.map(function (f) {
							return <option key={f.name} value={f.name}>{f.name}</option>;
						})}
					</select>
					<button
						type="button"
						className="rp-btn rp-btn-primary"
						disabled={busy || !systemSel}
						onClick={function () { if (systemSel) applySystem(systemSel); }}
					>
						应用
					</button>
					</div>
					<p className="rp-hint-note">来自 macOS 系统字体扫描（仅名称）；屏幕 / 打印 / PDF 同源生效。</p>
				</div>
			)}

			{ready || online ? (
				<div className="rp-field">
					<label>本地字体</label>
				<div className="rp-actions">
					{/* file input 必须被“真实点击”才能打开选择器：脚本 click() 与 label[htmlFor]
					    转发都会被 Chromium / WKWebView 当作非用户手势拦掉。故把透明 input
					    绝对定位铺满整个按钮：用户点到哪里都直接点在 input 本身上。 */}
					<label
						className={'rp-btn rp-file-btn' + (busy ? ' is-busy' : '')}
						style={{ position: 'relative' }}
					>
						{importing ? <><span className="rp-spinner" aria-hidden="true" />导入中 {importing}…</> : '导入字体'}
						<input
							type="file"
							accept=".ttf,.otf,.woff,.woff2"
							multiple
							disabled={busy}
							style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, padding: 0, opacity: 0, cursor: 'pointer', border: 0 }}
							onChange={onImport}
						/>
					</label>
				</div>
					<p className="rp-hint-note">请仅导入您有权使用的字体（个人练习 / 教学 / 已获授权）。</p>
					<div className="rp-font-controls">
						<input
							id="fontSearch"
							className="rp-input"
							aria-label="搜索字体名"
							placeholder="搜索字体名…"
							value={searchValue}
							onChange={function (e) { setSearchValue(e.target.value); }}
						/>
						<select
							id="fontSort"
							className="rp-input rp-font-sort"
							aria-label="排序方式"
							value={sortBy}
							onChange={function (e) { setSortBy(e.target.value); }}
						>
							<option value="user">按导入顺序</option>
							<option value="name">按名称</option>
							<option value="size">按大小</option>
							<option value="enabled">启用优先</option>
						</select>
					</div>
					{allTags.length > 0 ? (
						<div className="rp-font-tags">
							<button type="button" className={'rp-font-tag' + (tagFilter === null ? ' is-on' : '')} onClick={function () { setTagFilter(null); }}>全部</button>
							{allTags.map(function (t) {
								return (
									<button key={t} type="button" className={'rp-font-tag' + (tagFilter === t ? ' is-on' : '')}
										onClick={function () { setTagFilter(tagFilter === t ? null : t); }}>
										{t}
									</button>
								);
							})}
						</div>
					) : null}
					{visibleFonts.length === 0 ? (
						/* 空状态（empty-next-step）：软圆底图标 + 标题 + 说明 + 导入 CTA */
						<div className="rp-empty-note">
							<span className="rp-empty-mark" aria-hidden="true">
								<svg viewBox="0 0 24 24" width="24" height="24"
									fill="none" stroke="currentColor" strokeWidth="1.6"
									strokeLinecap="round" strokeLinejoin="round">
									<path d="M4 18l4.5-12 4.5 12" />
									<path d="M6.1 14h4.8" />
								</svg>
							</span>
							<p className="rp-empty-title">{fonts.length === 0 ? '尚未导入本地字体' : '没有匹配的字体'}</p>
							<p>
								{fonts.length === 0
									? (online ? '导入后字体文件保存在本机应用数据目录，预览与导出均可用。' : '导入后字体文件保存在本机浏览器存储中，刷新仍可用。')
									: '试试清除搜索或标签筛选。'}
							</p>
							{fonts.length === 0 && !importing ? (
								<label className="rp-btn rp-btn-primary rp-btn-sm" style={{ position: 'relative', marginTop: '12px' }}>
									导入第一个字体
									<input
										type="file"
										accept=".ttf,.otf,.woff,.woff2"
										multiple
										style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, padding: 0, opacity: 0, cursor: 'pointer', border: 0 }}
										onChange={onImport}
									/>
								</label>
							) : null}
						</div>
					) : (
						<ul className="rp-font-list">
							{visibleFonts.map(function (f) {
								var isActive = current.type === 'local' && current.id === f.id;
								return (
									<li key={f.id} className={'rp-font-item' + (f.disabled ? ' is-disabled' : '') + (isActive ? ' is-active' : '')}>
										<span className="rp-font-preview" style={{ fontFamily: "'ziti-prev-" + f.id + "'" }}>
											{config.PreviewText || '永'}
										</span>
										<span className="rp-font-info">
											<span className="rp-font-name">{f.name}</span>
											<span className="rp-font-meta">{formatSize(f.size)}{f.disabled ? ' · 已停用' : ''}</span>
											{(f.tags || []).length > 0 ? (
												<span className="rp-font-tags rp-font-tags-line">
													{(f.tags || []).map(function (t) {
														return <span key={t} className="rp-font-tag is-static">{t}</span>;
													})}
												</span>
											) : null}
										</span>
										{tagEditingId === f.id ? (
											<span className="rp-font-ops">
												<input
													id={'font-tags-' + f.id}
													className="rp-input"
													autoFocus
													placeholder="标签，逗号或空格分隔"
													value={tagValue}
													onChange={function (e) { setTagValue(e.target.value); }}
													onKeyDown={function (e) {
													if (e.key === 'Enter') { e.preventDefault(); commitTag(f); }
													else if (e.key === 'Escape') { e.preventDefault(); setTagEditingId(null); }
													}}
												/>
												<button type="button" className="rp-btn" onClick={function () { commitTag(f); }}>确定</button>
												<button type="button" className="rp-btn" onClick={function () { setTagEditingId(null); }}>取消</button>
											</span>
										) : renamingId === f.id ? (
											<span className="rp-font-ops">
												<input
													id={'font-name-' + f.id}
													className="rp-input"
													autoFocus
													maxLength={MAX_NAME}
													value={renameValue}
													onChange={function (e) { setRenameValue(e.target.value); }}
													onKeyDown={function (e) {
													if (e.key === 'Enter') { e.preventDefault(); commitRename(f); }
													else if (e.key === 'Escape') { e.preventDefault(); setRenamingId(null); }
													}}
												/>
												<button type="button" className="rp-btn" onClick={function () { commitRename(f); }}>确定</button>
												<button type="button" className="rp-btn" onClick={function () { setRenamingId(null); }}>取消</button>
											</span>
										) : deletingId === f.id ? (
											<div className="rp-confirm-bar" role="group" aria-label={'确认删除字体 ' + f.name}>
												<span className="rp-confirm-text rp-docs-warn">删除字体「{f.name}」后不可恢复（二进制一并移除）。</span>
												<div className="rp-confirm-actions">
													<button type="button" className="rp-btn rp-btn-primary rp-btn-sm" autoFocus disabled={busy}
														onClick={function () { removeFont(f); }}>确认删除</button>
													<button type="button" className="rp-btn rp-btn-sm" disabled={busy}
														onClick={function () { setDeletingId(null); }}>取消</button>
												</div>
											</div>
										) : (
											<span className="rp-font-ops">
												<button
													type="button"
													className="rp-btn"
													disabled={isActive || busy || f.disabled}
													onClick={function () { applyLocal(f); }}
												>
													{isActive ? '使用中' : '应用'}
												</button>
													<button type="button" className="rp-icon-btn" aria-label={'重命名「' + f.name + '」'}
														title={'重命名「' + f.name + '」'}
														onClick={function () { startRename(f); }}>
														<OpIcon d={<><path d="M4 20l1-4L16 5l3 3L8 19l-4 1z" /><path d="M14 7l3 3" /></>} />
													</button>
													<button type="button" className="rp-icon-btn" aria-label={'编辑「' + f.name + '」的标签'}
														title={'编辑分类标签（最多 ' + FONT_TAG_LIMITS.total + ' 个）'}
														onClick={function () { setTagEditingId(f.id); setTagValue((f.tags || []).join('，')); }}>
														<OpIcon d={<><path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z" /><circle cx="7.5" cy="7.5" r="1" fill="currentColor" stroke="none" /></>} />
													</button>
													{isHttp && !online && (
														<button type="button" className="rp-icon-btn" aria-label={'发布「' + f.name + '」'}
															disabled={busy || f.disabled}
															title="发布到服务字体目录，Kindle 版刷新后可获取"
															onClick={function () { publishFont(f); }}>
															<OpIcon d={<><path d="M12 3v12" /><path d="M7 8l5-5 5 5" /><path d="M5 15v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4" /></>} />
														</button>
													)}
													{!online && (
														<button type="button" className="rp-icon-btn" aria-label={f.disabled ? ('启用「' + f.name + '」') : ('停用「' + f.name + '」')}
															title={f.disabled ? ('启用「' + f.name + '」') : ('停用「' + f.name + '」')}
															onClick={function () { toggleEnabled(f); }}>
															{f.disabled
																? <OpIcon d={<path d="M7 5l12 7-12 7z" />} />
																: <OpIcon d={<><rect x="6.5" y="5" width="3.6" height="14" rx="1.4" /><rect x="13.9" y="5" width="3.6" height="14" rx="1.4" /></>} />}
														</button>
													)}
														<button type="button" className="rp-icon-btn" aria-label={'删除「' + f.name + '」'}
															title={'删除「' + f.name + '」（不可恢复，需确认）'}
															onClick={function () { setDeletingId(f.id); }}>
															<OpIcon d={<><path d="M3 6h18" /><path d="M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /></>} />
														</button>
											</span>
										)}
									</li>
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

			<div className="rp-field">
				<label htmlFor="fontURL">网络字体地址（可选）</label>
				<input
					id="fontURL"
					className="rp-input"
					value={urlValue}
					placeholder="https://…/kaiti.woff2"
					onChange={function (e) { setUrlValue(e.target.value); }}
				/>
				<div className="rp-actions">
					<button type="button" className="rp-btn rp-btn-primary" onClick={applyUrl}>应用字体</button>
					<button type="button" className="rp-btn" onClick={resetDefault}>恢复默认</button>
				</div>
				{hint && <p className="rp-hint-note">{hint}</p>}
			</div>
		</section>
	);
}
