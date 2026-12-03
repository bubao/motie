import React, { useEffect, useMemo, useRef, useState } from 'react';
import FilePickButton from './FilePickButton';
import { useDispatch, useSelector } from 'react-redux';
import { pushToast, redoContent, setField, undoContent } from './store.js';
import { FontManager } from './FontManager.jsx';
import { ContentTools } from './ContentTools.jsx';
import { PresetGroup } from './PresetGroup.jsx';
import { MetaGroup } from './MetaGroup.jsx';
import { ResourceModeGroup } from './ResourceModeGroup.jsx';
import { SettingsIO } from './SettingsIO.jsx';
import { BackupGroup } from './BackupGroup.jsx';
import { AccessGroup } from './AccessGroup.jsx';
import { ShareQrModal } from './ShareQrModal.jsx';
import { OutputActions } from './OutputActions.jsx';
import { GridPanel } from './GridPanel.jsx';
import { LayoutPanel } from './LayoutPanel.jsx';
import { TextPanel } from './TextPanel.jsx';
import { ContentPanel } from './ContentPanel.jsx';
import { SideRail } from './SideRail.jsx';
import { DocsPage } from './DocsPage.jsx';
import { Group } from './Group.jsx';
import { ModeTabs } from './ModeTabs.jsx';
import { ZgColorField } from './ZgColorField.jsx';
import { PageGroup } from './PageGroup.jsx';
import { UpdateGroup } from './UpdateGroup.jsx';
import useBackendOnline from './useBackendOnline.js';
import { SchemaRange, SchemaPercentRange } from './controls.jsx';
import {
	ConfigSchema,
	ContentModel,
	SAMPLE_TEXT,
	SAMPLES,
	SAMPLE_FAVS_KEY,
	readSampleFavs,
	writeSampleFavs,
	TEMPLATES,
	ZG_COLORS,
	ZG_TYPES,
	MODE_ZG,
	CONTENT_FORMS,
	STROKE_LIBRARY,
	STROKE_NAMES,
	strokePath,
	encodeShare,
	copyText,
	MAX_SHARE_URL_CHARS,
	buildQrMatrix,
} from './core/index.js';
import { useSheetLayout } from './hooks/useSheetLayout.js';

/* 各字帖类型的内容页说明 / 输入占位符（随 tab 切换） */
const MODE_HINTS = {
	hanzi: '换行分段，空行分页；空格即空临格',
	number: '输入 0-9；换行分段，空行分页',
	pinyin: '支持带调字母 ā á ǎ à；空格分词',
	english: '按词折行，空格分词，词不拆断',
	stroke: '输入笔画名称（如「横竖撇捺」），或点下方笔画库插入',
	control: '设定练习行数生成图案；0 = 按内容行数（留空为满页）'
};

/* 纸张 / 边距：写入 Redux（Page / Margin 已在 ConfigSchema，normalizeField 逐键校验） */
export function Panel({ pdfBusy, pdfProgress, onExportPdf, pngBusy, pngProgress, onExportPng, onPrint, printRangeValue, onPrintRangeChange }) {
	const online = useBackendOnline();
	/* 三类光栅化 / 打印互斥：避免并发生成时重复占用 CPU 与预览画布 */
	var exporting = pdfBusy || pngBusy;
	const config = useSelector(function (s) { return s.config; });
	const dispatch = useDispatch();
	const schema = ConfigSchema;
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
	/* 焦点返还目标：真正点击「分享二维码」的按钮（宽屏切页后 activeElement 可能是面板） */
	const shareQrReturnRef = useRef(null);

	/* 空态引导：预览区「查看示例」→ 切到内容页并聚焦输入框 */
	useEffect(function () {
		function go() {
			setPage('content');
			setTimeout(function () {
				var ta = document.getElementById('content');
				if (ta) ta.focus();
			}, 0);
		}
		window.addEventListener('zitie:go-content', go);
		return function () { window.removeEventListener('zitie:go-content', go); };
	}, []);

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

	function pickPage(key, trigger) {
		triggerRef.current = trigger;
		/* 面板已收起时点 rail：先展开再切页，否则切了也看不见内容 */
		if (railCollapsed) setRailCollapsed(false);
		setPage(key);
		if (isNarrow) {
			/* 窄屏：点击当前已打开页的入口 → 收起抽屉（移动端导航惯例） */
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

	/* 每行格数上限 = 当前纸张 / 格子大小可容纳的列数（与 pageLayout 联约束一致，T0.5）。
	 * 内容 / 模板不影响列数，仅纸张 / 边距 / 格子大小 / 宽高比相关（hook 内全量依赖 config）。 */
	const colsMax = Math.max(1, useSheetLayout(config, { content: '', cols: 0 }).cols);
	const colsValue = Math.min(config.Cols, colsMax);
	/* 实际生效列数：单元重复（对齐 z2h 描红本）锁定为「描红数 + 1」，其余按 Cols / 自适应 */
	const isRepeat = config.Template === 'repeat';
	const activeCols = isRepeat ? config.RepeatCount + 1 : (config.Cols === 0 ? colsMax : colsValue);

	/* 内容页统计：行数（ContentModel 段落）与页数（与预览 / PDF 同一份版式真源） */
	const layoutForStats = useSheetLayout(config);
	const contentStats = useMemo(function () {
		var blocks = ContentModel.parse(config.Content, config.Mode).blocks;
		var rows = blocks.filter(function (b) { return b.type === 'row'; }).length;
		/* 控笔练习行数显式生效时，统计口径与版式真源一致 */
		if (config.Mode === 'control' && config.ControlRows > 0) rows = config.ControlRows;
		return { rows: rows, pages: layoutForStats.pages.length, gridMm: layoutForStats.gridMm };
	}, [config.Content, config.Mode, config.ControlRows, layoutForStats]);

	function field(key, value) {
		dispatch(setField({ key: key, value: value }));
	}

	/* 内容撤销 / 重做（M2）：Ctrl/Cmd+Z 撤销、Ctrl/Cmd+Shift+Z 或 Ctrl+Y 重做。
	   其他输入框（标题 / 预设名 / 字体名等）不拦截，保留其原生撤销。 */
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

	/* 分享链接（A1 / D4）：内容 + 当前模式版式编码进 URL hash，复制发给朋友打开即可练。
	 * 超长内容降级提示走「更多 → 导出 JSON」。 */
	function onShareLink() {
		var res = encodeShare(config);
		if (!res.ok) {
			dispatch(pushToast({
				type: 'info',
				text: '内容约 ' + res.chars + ' 字，链接超长（>' + MAX_SHARE_URL_CHARS + ' 字符）；请用「更多 → 导出 JSON」分享。'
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
		/* 记录触发按钮，供浮层关闭后焦点返还（U1） */
		if (e && e.currentTarget) shareQrReturnRef.current = e.currentTarget;
		var res = encodeShare(config);
		if (!res.ok) {
			dispatch(pushToast({
				type: 'info',
				text: '内容约 ' + res.chars + ' 字，链接超长（>' + MAX_SHARE_URL_CHARS + ' 字符）；二维码无法容纳，请用「更多 → 导出 JSON」分享。'
			}));
			return;
		}
		setShareQr({ url: res.url, chars: res.chars, matrix: buildQrMatrix(res.url) });
	}


	var gridSizeLabel = contentStats.gridMm.toFixed(1) + ' mm';
	var pageHead = {
		content: { title: '字帖内容', sub: MODE_HINTS[config.Mode] },
		layout: {
			title: '版式',
			sub: '每行 ' + activeCols + ' 格 · ' + Math.round(config.Page.width) + ' × ' + Math.round(config.Page.height) + ' mm · 格 ' + gridSizeLabel
		},
		grid: { title: '字格', sub: ZG_TYPES.length + ' 种样式 · ' + ZG_COLORS.length + ' 种颜色' },
		text: { title: '文字', sub: '字体 · 颜色 · 辅助' },
		output: { title: '输出', sub: '姓名 / 日期 / 页码 · 导出 / 打印' },
		docs: { title: '字帖', sub: '本机内容源 · 点击打开' },
		more: { title: '更多', sub: '关于 · 设置导入导出' }
	}[page];


	return (
		<div className={'rp-shell no-print' + (railCollapsed ? ' is-collapsed' : '')}>
		<SideRail page={page} collapsed={railCollapsed} onPick={pickPage} onToggle={toggleRail} />
						<div className="rp-panel-scrim" onClick={closeDrawer} aria-hidden="true" />
			<aside ref={panelRef} tabIndex={-1} className={'rp-panel' + (isNarrow && drawerOpen ? ' is-open' : '')} aria-hidden={isNarrow && !drawerOpen ? 'true' : undefined}>
				<div className="rp-page-head">
					<button type="button" className="rp-panel-close" aria-label="关闭面板" onClick={closeDrawer}>×</button>
					<h2>{pageHead.title}</h2>
					<p>{pageHead.sub}</p>
				</div>

				{page === 'content' && (
					<div className="rp-panel-page" role="tabpanel" id={'zitie-tabpanel-' + config.Mode} aria-labelledby={'zitie-tab-' + config.Mode}>
						<ModeTabs />
					{/* 按 tab（字帖类型）切换下方内容区 */}
					<ContentPanel contentRef={contentRef} rows={contentStats.rows} pages={contentStats.pages} />
				</div>
			)}

			{page === 'layout' && (
				<div className="rp-panel-page">
					<LayoutPanel
						activeCols={activeCols}
						colsMax={colsMax}
						colsValue={colsValue}
						isRepeat={isRepeat}
						gapMm={layoutForStats.gapMm}
					/>
					<PageGroup />
					<PresetGroup />
				</div>
			)}

			{page === 'grid' && (
				<div className="rp-panel-page">
					<GridPanel gridMm={layoutForStats.gridMm} />
				</div>
			)}

			{page === 'text' && (
				<div className="rp-panel-page">
					<TextPanel />
					<FontManager />
				</div>
			)}

			{page === 'output' && (
					<div className="rp-panel-page">
						<MetaGroup />
						{/* 输出动作（P2-7）：导出 / 打印从顶栏移入「输出」页，名实相符 */}
						<OutputActions
							pdfBusy={pdfBusy}
							pdfProgress={pdfProgress}
							onExportPdf={onExportPdf}
							pngBusy={pngBusy}
							pngProgress={pngProgress}
							onExportPng={onExportPng}
							onPrint={onPrint}
							printRangeValue={printRangeValue}
							onPrintRangeChange={onPrintRangeChange}
							onShareLink={onShareLink}
							onShareQr={onShareQr}
						/>
					</div>
				)}

				{page === 'docs' && <DocsPage />}

				{page === 'more' && (
					<div className="rp-panel-page">
						{/* 设置导入导出提到「更多」首屏（P2-7）；接入设置与顶栏标注同源；备份仅本地模式 */}
						<SettingsIO />
						<AccessGroup />
						<BackupGroup />
						<Group title="关于">
							<p className="rp-about-text">墨帖 v{__ZITIE_VERSION__} —— 一套纯前端字帖工具：内容、版式、字格与字体均在本地处理，可导出 PDF 或直接打印。</p>
						</Group>
						<UpdateGroup />
						<ResourceModeGroup />
					</div>
				)}
			</aside>
			{/* 分享二维码浮层（D4） */}
			<ShareQrModal qr={shareQr} onClose={function () { setShareQr(null); }} returnRef={shareQrReturnRef} />
		</div>
	);
}
