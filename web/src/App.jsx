/**
 * 应用外壳（新 UI 层，M2 T2.1）：顶栏 + 4 区导航 + 面板 + 预览。
 * 内核 / store / 渲染契约全部沿用；窄屏抽屉、空态引导、内容撤销、分享浮层等行为保持不变。
 * 设置入口在左侧栏底部（旧版「更多」页能力已收编为设置对话框）；顶栏「本地模式」chip
 * 可点击直达设置·接入（S2 设置重组，见 doc/decision-log.md）。
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { TopBar } from './ui/TopBar.jsx';
import { SideRail } from './ui/SideRail.jsx';
import { PanelFrame } from './ui/PanelFrame.jsx';
import { PreviewHost } from './ui/PreviewHost.jsx';
import { ContentPanel } from './ui/ContentPanel.jsx';
import { StylePanel } from './ui/StylePanel.jsx';
import { Preview } from './Preview.jsx';
import { ToastHost } from './ToastHost.jsx';
import { OutputPanel } from './ui/OutputPanel.jsx';
import { LibraryPanel } from './ui/LibraryPanel.jsx';
import { SettingsDialog } from './ui/SettingsDialog.jsx';
import { ShareQrModal } from './ui/ShareQrModal.jsx';
import { usePdfExport } from './usePdfExport.js';
import { useImageExport } from './useImageExport.js';
import { usePrint } from './usePrint.js';
import { pushToast, redoContent, setField, undoContent } from './store.js';
import { Font, loadPinyin, setResourceMode, applyAssets, ContentModel, encodeShare, copyText, MAX_SHARE_URL_CHARS, buildQrMatrix, snapshotConfig } from './core/index.js';
import { downloadBlob, sanitizeFileName } from './fileUtils.js';
import { useSheetLayout } from './hooks/useSheetLayout.js';
import useAutoUpdateCheck from './hooks/useAutoUpdateCheck.js';
import './ui/app-shell.scss';

/* 各分区面板头：标题 + 一句话说明（IA：少概念、说人话） */
var SECTION_HEADS = {
	content: { title: '内容', sub: '先写什么，再练什么' },
	style: { title: '样式', sub: '整体风格 · 字格 · 文字 · 页面与元信息' },
	output: { title: '输出', sub: '导出 PDF / 图片 · 打印 · 分享' },
	library: { title: '字帖库', sub: '本机内容源 · 点击打开' }
};

export default function App() {
	const [pinyinReady, setPinyinReady] = useState(false);
	/* 打印范围（D3）：'' = 全部页；文本传给 Preview 解析并在打印时隐藏未选中页 */
	const [printRange, setPrintRange] = useState('');
	const fontSource = useSelector(function (s) { return s.config.FontSource; });
	const fontWeight = useSelector(function (s) { return s.config.FontWeight; });
	const resourceMode = useSelector(function (s) { return s.config.ResourceMode; });
	const theme = useSelector(function (s) { return s.config.Theme; });
	const docTitle = useSelector(function (s) { return s.config.Title; });
	const config = useSelector(function (s) { return s.config; });
	/* 接入模式（U6）：mock = 本地模式，顶栏明示数据仅存本机、管理功能不可用 */
	const backend = useSelector(function (s) { return s.ui && s.ui.backend ? s.ui.backend : 'init'; });
	const dispatch = useDispatch();
	const { busy, progress, exportPdf } = usePdfExport();
	const { busy: imgBusy, progress: imgProgress, exportPng } = useImageExport();
	const print = usePrint();

	/* 当前分区：content / style / output / library（设置为侧栏底部独立入口，不占分区） */
	const [page, setPage] = useState('content');
	/* 侧栏折叠态（U3）：宽屏收起设置面板、仅留细图标条，跨会话记忆；窄屏不生效（由抽屉控制） */
	const [railCollapsed, setRailCollapsed] = useState(function () {
		try { return window.localStorage.getItem('zitie.rail-collapsed') === '1'; } catch (e) { return false; }
	});
	const contentRef = useRef(null);
	const panelRef = useRef(null);
	/* 窄屏抽屉（P1-4）：≤720px 时面板为覆盖式抽屉，rail 图标条常驻 */
	const [isNarrow, setIsNarrow] = useState(function () {
		return !!(window.matchMedia && window.matchMedia('(max-width: 720px)').matches);
	});
	const [drawerOpen, setDrawerOpen] = useState(false);
	const triggerRef = useRef(null);
	/* 分享二维码浮层（D4）：{ url, chars, matrix }；null=关闭 */
	const [shareQr, setShareQr] = useState(null);
	/* 设置对话框（M5 T5.2；S2 重组）：侧栏底部「设置」打开，收编原「更多」页。
	 * settingsFocus = 打开时定位的分区（data/access/update/about），null = 顶部 */
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [settingsFocus, setSettingsFocus] = useState(null);
	/* 焦点返还目标：真正点击「分享二维码」的按钮（宽屏切页后 activeElement 可能是面板） */
	const shareQrReturnRef = useRef(null);

	/* 外观：light / dark / system。system 时跟随系统并监听变化（打印仍白底，见 css/_print.scss） */
	useEffect(function () {
		function apply() {
			var dark = theme === 'dark' ||
				(theme === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
			document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
		}
		apply();
		if (theme !== 'system' || !window.matchMedia) return undefined;
		var mq = window.matchMedia('(prefers-color-scheme: dark)');
		var onChange = function () { apply(); };
		if (mq.addEventListener) mq.addEventListener('change', onChange);
		else if (mq.addListener) mq.addListener(onChange);
		return function () {
			if (mq.removeEventListener) mq.removeEventListener('change', onChange);
			else if (mq.removeListener) mq.removeListener(onChange);
		};
	}, [theme]);

	/* 自定义字体：配置真源在 Redux，按来源注入 / 移除（屏幕与 PDF 同步）；字重随 FontWeight 变化。
	 * 系统字体不可用时 Font.use 内部回退默认字体（clear），这里补一条提示（同名字体不重复提示）。 */
	var warnedSystemRef = useRef(null);
	useEffect(function () {
		var src = fontSource || { type: 'default' };
		if (src.type !== 'system') {
			warnedSystemRef.current = null;
			Font.use(src, { weight: fontWeight });
			return undefined;
		}
		Font.use(src, { weight: fontWeight }).then(function (ok) {
			if (ok || warnedSystemRef.current === src.name) return;
			warnedSystemRef.current = src.name;
			dispatch(pushToast({ type: 'error', text: '系统字体「' + src.name + '」不可用，已回退默认字体。' }));
		});
		return undefined;
	}, [fontSource, fontWeight, dispatch]);

	/* 第三方资源来源：CDN / 本地 vendor 为全局单例，切换后重新加载并刷新状态行 */
	useEffect(function () {
		setResourceMode(resourceMode);
		applyAssets();
	}, [resourceMode]);

	/* 拼音库不可用（离线 / CDN 被拦）时明确告知：功能降级为「不显示拼音」，不影响打印与导出。 */
	useEffect(function () {
		let alive = true;
		loadPinyin()
			.then(function () { if (alive) setPinyinReady(true); })
			.catch(function () {
				if (!alive) return;
				dispatch(pushToast({
					type: 'info',
					text: '拼音库加载失败（可能处于离线状态）：已省略拼音，字帖内容仍可正常打印与导出。'
				}));
			});
		return function () { alive = false; };
	}, [dispatch]);

	useEffect(function () {
		var mq = window.matchMedia ? window.matchMedia('(max-width: 720px)') : null;
		if (!mq) return undefined;
		var onChange = function (e) {
			setIsNarrow(e.matches);
			if (!e.matches) setDrawerOpen(false);
		};
		if (mq.addEventListener) mq.addEventListener('change', onChange);
		else if (mq.addListener) mq.addListener(onChange);
		return function () {
			if (mq.removeEventListener) mq.removeEventListener('change', onChange);
			else if (mq.removeListener) mq.removeListener(onChange);
		};
	}, []);

	/* Esc 关闭抽屉，焦点返还触发按钮（P1-4） */
	useEffect(function () {
		if (!drawerOpen || !isNarrow) return undefined;
		function onKey(e) {
			if (e.key !== 'Escape') return;
			closeDrawer();
		}
		document.addEventListener('keydown', onKey);
		return function () { document.removeEventListener('keydown', onKey); };
	}, [drawerOpen, isNarrow]);

	function closeDrawer() {
		setDrawerOpen(false);
		if (triggerRef.current) triggerRef.current.focus();
	}

	function pickSection(key, trigger) {
		triggerRef.current = trigger;
		/* 面板已收起时点 rail：先展开再切页，否则切了也看不见内容 */
		if (railCollapsed) setRailCollapsed(false);
		setPage(key);
		if (isNarrow) {
			/* 窄屏：点击当前已打开分区的入口 → 收起抽屉（移动端导航惯例） */
			if (key === page && drawerOpen) { closeDrawer(); return; }
			setDrawerOpen(true);
		} else if (panelRef.current) {
			/* 宽屏：切页后焦点落入面板（tabindex=-1），键盘/读屏用户直接进入内容区 */
			panelRef.current.focus();
		}
	}

	function toggleRail() {
		setRailCollapsed(function (prev) {
			var next = !prev;
			try { window.localStorage.setItem('zitie.rail-collapsed', next ? '1' : '0'); } catch (e) { /* 存储不可用：仅本次生效 */ }
			return next;
		});
	}

	/* 每行格数上限 = 当前纸张 / 格子大小可容纳的列数（与 pageLayout 联约束一致，T0.5）。 */
	useAutoUpdateCheck();
	var colsMax = Math.max(1, useSheetLayout(config, { content: '', cols: 0 }).cols);
	var colsValue = Math.min(config.Cols, colsMax);
	/* 实际生效列数：单元重复（对齐 z2h 描红本）锁定为「描红数 + 1」，其余按 Cols / 自适应 */
	var isRepeat = config.Template === 'repeat';
	var activeCols = isRepeat ? config.RepeatCount + 1 : (config.Cols === 0 ? colsMax : colsValue);

	/* 内容统计：行数（ContentModel 段落）与页数（与预览 / PDF 同一份版式真源） */
	var layoutForStats = useSheetLayout(config);
	var contentStats = useMemo(function () {
		var blocks = ContentModel.parse(config.Content, config.Mode).blocks;
		var rows = blocks.filter(function (b) { return b.type === 'row'; }).length;
		if (config.Mode === 'control' && config.ControlRows > 0) rows = config.ControlRows;
		return { rows: rows, pages: layoutForStats.pages.length, gridMm: layoutForStats.gridMm };
	}, [config.Content, config.Mode, config.ControlRows, layoutForStats]);

	/* 内容撤销 / 重做（M2）：Ctrl/Cmd+Z 撤销、Ctrl/Cmd+Shift+Z 或 Ctrl+Y 重做。 */
	useEffect(function () {
		function onKeyDown(e) {
			if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
			var key = String(e.key || '').toLowerCase();
			if (key !== 'z' && key !== 'y') return;
			var el = e.target;
			if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && el.id !== 'content') return;
			e.preventDefault();
			var redo = key === 'y' || (key === 'z' && e.shiftKey);
			var ok = redo ? redoContent() : undoContent();
			if (!ok) dispatch(pushToast({ type: 'info', text: redo ? '没有可重做的操作。' : '没有可撤销的操作。' }));
		}
		document.addEventListener('keydown', onKeyDown);
		return function () { document.removeEventListener('keydown', onKeyDown); };
	}, [dispatch]);

	/* 超长分享兜底：导出配置 JSON（含内容与标题），对方用「设置 → 导入配置」打开即可练 */
	function onExportShareJson() {
		var file = sanitizeFileName(config.Title ? config.Title + '.json' : '墨帖分享.json');
		downloadBlob(JSON.stringify(snapshotConfig(config), null, 2), file, 'application/json;charset=utf-8');
		dispatch(pushToast({ type: 'success', text: '已导出分享 JSON：发给对方后，用「设置 → 导入配置」打开即可练。' }));
	}

	/* 分享链接（A1 / D4）：内容 + 当前模式版式编码进 URL hash，复制发给朋友打开即可练。 */
	function onShareLink() {
		var res = encodeShare(config);
		if (!res.ok) {
			dispatch(pushToast({
				type: 'info',
				text: '内容约 ' + res.chars + ' 字，链接超长（>' + MAX_SHARE_URL_CHARS + ' 字符）；请用「设置 → 导出配置」分享。',
				action: { label: '导出配置', onClick: onExportShareJson }
			}));
			return;
		}
		copyText(res.url).then(function (ok) {
			if (ok) dispatch(pushToast({ type: 'success', text: '字帖链接已复制（约 ' + res.chars + ' 字），发给朋友打开即可练。' }));
			else dispatch(pushToast({ type: 'error', text: '复制失败：请手动复制浏览器地址栏中的链接。' }));
		});
	}

	/* 分享二维码（D4）：与链接同一载荷；链接超 QR 容量时提示走 JSON */
	function onShareQr(e) {
		if (e && e.currentTarget) shareQrReturnRef.current = e.currentTarget;
		var res = encodeShare(config);
		if (!res.ok) {
			dispatch(pushToast({
				type: 'info',
				text: '内容约 ' + res.chars + ' 字，链接超长（>' + MAX_SHARE_URL_CHARS + ' 字符）；二维码无法容纳，请用「设置 → 导出配置」分享。',
				action: { label: '导出配置', onClick: onExportShareJson }
			}));
			return;
		}
		setShareQr({ url: res.url, chars: res.chars, matrix: buildQrMatrix(res.url) });
	}

	var head = SECTION_HEADS[page];

	return (
		<div className="rp">
			{/* 跳转链接（U1）：键盘用户首 Tab 即达字帖预览区；屏幕专属，打印随 no-print 隐藏 */}
			<a href="#rp-main" className="rp-skip-link no-print">跳到字帖预览</a>
			<TopBar
				docName={docTitle}
				version={__ZITIE_VERSION__}
				theme={theme}
				onThemeChange={function (v) { dispatch(setField({ key: 'Theme', value: v })); }}
				localMode={backend === 'mock'}
				onLocalClick={function () { setSettingsFocus('access'); setSettingsOpen(true); }}
			/>
			<div className="rp-body">
				{/* no-print：打印 / PDF 只输出字帖纸张，外壳（侧栏 / 面板 / 抽屉）不进打印流（对齐 v0.0.6 契约） */}
				<div className={'rp-shell no-print' + (railCollapsed ? ' is-collapsed' : '')}>
					<SideRail page={page} collapsed={railCollapsed} onChange={pickSection} onToggleFold={toggleRail}
						onSettings={function () { setSettingsFocus(null); setSettingsOpen(true); }} />
					<div className={'rp-panel-scrim' + (isNarrow && drawerOpen ? ' is-open' : '')} onClick={closeDrawer} aria-hidden="true" />
					<PanelFrame
						ref={panelRef}
						title={head.title}
						sub={head.sub}
						className={isNarrow && drawerOpen ? 'is-open' : ''}
						onClose={isNarrow ? closeDrawer : undefined}
					>
						{page === 'content' && (
							<div role="tabpanel" id={'zitie-tabpanel-' + config.Mode} aria-labelledby={'zitie-tab-' + config.Mode}>
								<ContentPanel contentRef={contentRef} rows={contentStats.rows} pages={contentStats.pages} />
							</div>
						)}
						{page === 'style' && (
							<StylePanel
								activeCols={activeCols}
								colsMax={colsMax}
								colsValue={colsValue}
								isRepeat={isRepeat}
								gapMm={layoutForStats.gapMm}
								gridMm={layoutForStats.gridMm}
							/>
						)}
						{page === 'output' && (
							<OutputPanel
								pdfBusy={busy}
								pdfProgress={progress}
								onExportPdf={exportPdf}
								pngBusy={imgBusy}
								pngProgress={imgProgress}
								onExportPng={exportPng}
								onPrint={print}
								printRangeValue={printRange}
								onPrintRangeChange={setPrintRange}
								onShareLink={onShareLink}
								onShareQr={onShareQr}
							/>
						)}
						{page === 'library' && <LibraryPanel />}
					</PanelFrame>
					{/* 分享二维码浮层（D4） */}
					<ShareQrModal qr={shareQr} onClose={function () { setShareQr(null); }} returnRef={shareQrReturnRef} />
				{/* 设置对话框（M5；S2 四分区）：关闭时清空定位，避免下次从侧栏进入仍停在旧分区 */}
				<SettingsDialog open={settingsOpen} focusGroup={settingsFocus}
					onClose={function () { setSettingsOpen(false); setSettingsFocus(null); }} />
				</div>
				<PreviewHost>
					<Preview pinyinReady={pinyinReady} printRange={printRange} />
				</PreviewHost>
			</div>
			<ToastHost />
		</div>
	);
}
