import React, { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useDispatch, useSelector } from 'react-redux';
import { ContentModel, INK_RGB, getPinyin, FONT_WEIGHT_NUM, getStrokeMedians, parsePageRange, applyPrintRange, clearPrintRange, traceAlphaOf, paperBgOf, paperTextureUri, printScaleOf, allRendered, mmNum, mmPx, mmFloorPx, clampZoom, nextZoom, ZOOM_MIN, ZOOM_MAX, ZOOM_STEP, computeVisiblePages, countModeCells, findCellByKey, nextEditableKey } from './core/index.js';
import { useSheetLayout } from './hooks/useSheetLayout.js';
import { useZgBackground } from './hooks/useZgBackground.js';
import { pushToast, replaceHan, setContent } from './store.js';
import { BigPreview } from './BigPreview.jsx';
import { ZoomBar } from './ZoomBar.jsx';
import { PreviewEmpty } from './PreviewEmpty.jsx';
import { SheetPage } from './SheetPage.jsx';

/**
 * 预览：直接消费版式真源 useSheetLayout()（SheetLayout.compute），与原生版 / PDF / 打印同源。
 * 颜色 / 行距 / 格子大小内联，避免依赖 CSS 变量在 React 外的副作用。
 * 交互：单击字格进入单字编辑（T1.10），双击 / Space 打开放大预览（T1.9）。
 */
export function Preview({ pinyinReady, printRange }) {
	const config = useSelector(function (s) { return s.config; });
	const dispatch = useDispatch();

	/* 页级删页（Z3）：按本页 src 区间从 Content 删除可渲染字符（入撤销栈） */
	function onDeletePage(pageIndex) {
		var page = layout.pages[pageIndex];
		if (!page || page.srcFrom == null) {
			dispatch(pushToast({ type: 'info', text: '本页没有可删除的内容。' }));
			return;
		}
		var next = ContentModel.removeCharsRange(config.Content, page.srcFrom, page.srcTo, config.Mode);
		if (next === config.Content) {
			dispatch(pushToast({ type: 'info', text: '本页没有可删除的内容。' }));
			return;
		}
		dispatch(setContent(next));
		dispatch(pushToast({ type: 'success', text: '已删除第 ' + (pageIndex + 1) + ' 页内容（可撤销）。' }));
	}

	/* 页级合并（Z3）：两页之间为显式空行分页时删除该空行；自动分页无法直接合并 */
	function onMergePage(pageIndex) {
		var cur = layout.pages[pageIndex];
		var nxt = layout.pages[pageIndex + 1];
		if (!cur || !nxt || cur.srcTo == null || nxt.srcFrom == null) {
			dispatch(pushToast({ type: 'info', text: '已经是最后一页，没有下一页可合并。' }));
			return;
		}
		var next = ContentModel.mergeAtBoundary(config.Content, cur.srcTo, nxt.srcFrom, config.Mode);
		if (next == null) {
			dispatch(pushToast({ type: 'info', text: '两页之间是自动分页，不能直接合并；可改用「删去本页」调整内容后重排。' }));
			return;
		}
		dispatch(setContent(next));
		dispatch(pushToast({ type: 'success', text: '已合并第 ' + (pageIndex + 1) + ' / ' + (pageIndex + 2) + ' 页（可撤销）。' }));
	}
	const [bigChar, setBigChar] = useState('');
	const [editing, setEditing] = useState(null); // { key, index, char }
	const [draft, setDraft] = useState('');
	const inputRef = useRef(null);
	const clickTimer = useRef(null);
	const timerKey = useRef(null);
	/* 与 editing state 同步的 ref：blur / Enter 竞态时避免重复提交 */
	const editingRef = useRef(null);
	const mainRef = useRef(null);
	const printingRef = useRef(false); /* 打印展开期间：observer 回调不得缩减 rendered（P1-6） */
	const printRangeRef = useRef({ all: true, set: null }); /* 打印范围解析结果（D3），beforeprint 时读取 */
	const scaleRef = useRef(1);
	/* 按需渲染（T2.4）：仅渲染进入视口的页，屏外页保留占位；打印前全量展开 */
	const [rendered, setRendered] = useState({ 0: true });
	/* 屏幕预览缩放：fit = 自动适应窗口（默认）；manual = 用户用缩放条 / Ctrl+滚轮接管 */
	const [scale, setScale] = useState(1);
	const [zoomMode, setZoomMode] = useState('fit');
	const modeRef = useRef(zoomMode);
	const fitUpdaterRef = useRef(null);
	modeRef.current = zoomMode;
	/* 静态笔顺（B4）：char -> 每笔中点（0..1）；异步加载，未就绪不显示、不阻塞渲染 */
	const [strokeMarks, setStrokeMarks] = useState({});

	/* 版式真源：依赖全量收敛在 hook 内（见 hooks/useSheetLayout.js），不再手写依赖列表 */
	const layout = useSheetLayout(config);
	const pageCount = layout.pages.length;

	/* 打印范围（D3）：解析面板输入；非法文本仅提示，不改动其他状态。
	 * 错误文案相同不重复弹（内容变化导致页数减少时避免连续刷屏）。 */	
	var lastRangeErrRef = useRef('');
	useEffect(function () {
		var parsed = parsePageRange(printRange, pageCount);
		printRangeRef.current = parsed;
		if (parsed.invalid) {
			var msg = '打印范围无效：请用「2」或「1,3-5」形式，且不超过总页数 ' + pageCount + '。';
			if (lastRangeErrRef.current === msg) return undefined;
			lastRangeErrRef.current = msg;
			/* 逐键输入会产生中间非法态（如「1,」「1,3-」）：停顿 800ms 仍非法才提示，
			 * 避免打字过程中被错误 toast 打断 */
			var timer = window.setTimeout(function () {
				dispatch(pushToast({ type: 'error', text: msg }));
			}, 800);
			return function () { window.clearTimeout(timer); };
		}
		lastRangeErrRef.current = '';
		return undefined;
	}, [printRange, pageCount, dispatch]);

	/* 按需渲染（T2.4）：观察 .rp-page 进入视口（提前 120%），仅标记渲染；
	   占位与完整页复用同一 DOM 节点（key 稳定），observer 持续有效。 */
	useEffect(function () {
		var root = mainRef.current;
		if (!root) return undefined;
		if (typeof IntersectionObserver === 'undefined') {
			if (pageCount > 1) setRendered(allRendered(pageCount));
			return undefined;
		}
		var io = new IntersectionObserver(function (entries) {
			if (printingRef.current) return; /* 打印展开期间保持全部页（P1-6） */
			setRendered(function (prev) {
				var next = prev;
				entries.forEach(function (entry) {
					if (!entry.isIntersecting) return;
					var i = Number(entry.target.getAttribute('data-page'));
					if (!next[i]) {
						var add = {};
						add[i] = true;
						next = Object.assign({}, next, add);
					}
				});
				return next;
			});
		}, { root: null, rootMargin: '120% 0px' });
		var nodes = root.querySelectorAll('.rp-page');
		for (var i = 0; i < nodes.length; i++) io.observe(nodes[i]);
		return function () { io.disconnect(); };
	}, [pageCount]);

	/* 插入空白页后定位到末页：新页按需渲染需两次滚动（先滚入视口触发渲染，再滚到底） */
	useEffect(function () {
		function gotoLast() {
			var root = mainRef.current;
			if (!root) return;
			var scroll = function () { root.scrollTop = root.scrollHeight; };
			scroll();
			window.setTimeout(scroll, 120);
			window.setTimeout(scroll, 350);
		}
		window.addEventListener('zitie:goto-last-page', gotoLast);
		return function () { window.removeEventListener('zitie:goto-last-page', gotoLast); };
	}, []);

	/* 屏幕预览适应宽度：整页等比缩放铺满预览区（打印 / PDF 仍为真实纸张尺寸） */
	const sheetWNum = mmNum(config.Page.width);
	const sheetHNum = mmNum(config.Page.height);
	const sheetWpx = mmPx(config.Page.width);
	/* 打印内容区高度（mm）：页高 − 上下页边距，用于页底页码定位（P1-5） */
	const printContentMm = Math.max(1, config.Page.height - config.Margin.top - config.Margin.bottom);

	/* 打印页尺寸 / 页边距随配置（P3-20）：实测 Chrome 的 @page 不接受 var()，
	 * 改为按当前 Page / Margin 注入一条 @page 规则，打印与导出 PDF 时生效；
	 * 同时把下边距（px）暴露给页码定位，避免页码溢出纸张。 */
	useEffect(function () {
		var el = document.getElementById('zitie-page-rule');
		if (!el) {
			el = document.createElement('style');
			el.id = 'zitie-page-rule';
			document.head.appendChild(el);
		}
		var w = Number(config.Page.width) || 0;
		var h = Number(config.Page.height) || 0;
		var m = config.Margin;
		el.textContent = '@page { size: ' + w + 'mm ' + h + 'mm; margin: '
			+ m.top + 'mm ' + m.right + 'mm ' + m.bottom + 'mm ' + m.left + 'mm; }'
			+ ':root { --print-mb-px: ' + mmNum(m.bottom) + 'px; }';
		return function () { el.textContent = ''; };
	}, [config.Page, config.Margin]);

	/* 重算当前视口内的页（afterprint 恢复按需，P1-6）；几何判定见 core/sheet-geometry.js */
	function visiblePages() {
		var root = mainRef.current;
		if (!root) return { 0: true };
		return computeVisiblePages({
			pageCount: pageCount,
			pageH: sheetHNum * scaleRef.current,
			view: root.clientHeight,
			top: root.scrollTop
		});
	}

	/* 打印（含 Ctrl+P / 打印按钮）前同步全量展开；打印后恢复按需（P1-6）。
	 * flushSync 保证程序化 window.print() 时打印引擎能同步读到完整 DOM。 */
	useEffect(function () {
		var onBefore = function () {
			printingRef.current = true;
			flushSync(function () { setRendered(allRendered(pageCount)); });
			/* 仅打印选中页（D3）：未选中页临时挂 no-print（@media print 已隐藏该 class） */
			applyPrintRange(printRangeRef.current.all ? null : printRangeRef.current.set);
		};
		var onAfter = function () {
			printingRef.current = false;
			clearPrintRange();
			flushSync(function () { setRendered(visiblePages()); });
		};
		window.addEventListener('beforeprint', onBefore);
		window.addEventListener('afterprint', onAfter);
		return function () {
			window.removeEventListener('beforeprint', onBefore);
			window.removeEventListener('afterprint', onAfter);
		};
	}, [pageCount, sheetHNum]);

	/* 屏幕预览缩放：默认「适应」——同时适配预览区的宽与高（取较小比例），卡片尽量铺满可视区，
	 * 避免只按宽度缩放时底部留白；宽 / 高任一变小时等比缩小，超出则滚动。
	 * 用户一旦用缩放条 / Ctrl+滚轮手动缩放即进入 manual：窗口变化不再自动改比例；
	 * 点「适应」（或百分比）回到 fit 并按当前容器尺寸重算。打印 / PDF 不受影响。 */
	useEffect(function () {
		function apply(next) {
			scaleRef.current = next;
			setScale(next);
		}
		function update() {
			var root = mainRef.current;
			if (!root) return;
			var availW = Math.max(1, root.clientWidth); /* 滚动区内容宽（外层 .rp-preview 已减掉 20px×2 内边距） */
			var availH = Math.max(1, root.clientHeight);
			var s = Math.min(
				availW / Math.max(1, sheetWNum),
				availH / Math.max(1, sheetHNum)
			);
			var next = clampZoom(s);
			if (modeRef.current === 'fit') apply(next);
		}
		fitUpdaterRef.current = update;
		update();
		var ro = new ResizeObserver(update);
		if (mainRef.current) ro.observe(mainRef.current);
		return function () { ro.disconnect(); };
	}, [sheetWNum, sheetHNum]);

	/* 手动缩放：在当前比例上增减固定步长；到达边界不再变化 */
	function zoomBy(delta) {
		var next = nextZoom(scaleRef.current, delta);
		if (next === scaleRef.current) return;
		modeRef.current = 'manual';
		setZoomMode('manual');
		scaleRef.current = next;
		setScale(next);
	}
	function zoomIn() { zoomBy(ZOOM_STEP); }
	function zoomOut() { zoomBy(-ZOOM_STEP); }

	/* 回到自动适应：先切模式，再按当前容器尺寸重算并应用 */
	function resetZoom() {
		modeRef.current = 'fit';
		setZoomMode('fit');
		if (fitUpdaterRef.current) fitUpdaterRef.current();
	}

	/* Ctrl/Cmd + 滚轮：在预览区就地缩放（阻止浏览器整页缩放）；触控板双指缩放同样生效。
	 * 用原生监听而非 React onWheel：React 根上的 wheel 是 passive，preventDefault 不生效。 */
	useEffect(function () {
		var root = mainRef.current;
		if (!root || typeof root.addEventListener !== 'function') return undefined;
		function onWheel(e) {
			if (!(e.ctrlKey || e.metaKey)) return;
			if (e.preventDefault) e.preventDefault();
			zoomBy(e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP);
		}
		root.addEventListener('wheel', onWheel, { passive: false });
		return function () { root.removeEventListener('wheel', onWheel); };
	}, []);

	/* 打印缩放（C-f）：仅打印生效，避免页宽超出纸张可打印区导致右侧裁切 */
	const printZoom = printScaleOf(config);
	/* 纸张底色 / 纹理（C-d）：屏幕 / 打印 / PDF 同源（CSS 变量注入 .rp-page-sheet） */
	const paperBg = paperBgOf(config);
	const paperTex = paperTextureUri(config);
	const rgb = INK_RGB[config.InkColor] || INK_RGB.cinnabar;
	const modelColor = 'rgba(' + rgb + ', ' + config.InkAlpha + ')';
	/* 描红颜色（A3 + Z1=C-a）：auto = 同主色，指定色 = 该色；浓度统一由 TraceRatio 决定 */
	const traceRGB = config.TraceColor === 'auto' ? rgb : (INK_RGB[config.TraceColor] || rgb);
	const traceAlpha = traceAlphaOf(config);
	const traceColor = 'rgba(' + traceRGB + ', ' + traceAlpha + ')';
	/* 字格背景：由完整配置派生（样式 / 颜色 / 线型 / 粗细 / 透明度），屏幕预览与字帖（打印 / PDF）一致 */
	const zg = useZgBackground(config);
	/* 控笔（C1）/ 笔画：剪影背景按角色生成（范字深色 / 描红浅色），叠加在字格背景之上。
	 * 二者均每格可不同（char = 图案 / 笔画 key，逐格取背景，缓存复用）。 */
	const isControl = config.Mode === 'control';
	const isStroke = config.Mode === 'stroke';
	/* 格子尺寸 / 背景由字格类型决定（关闭「显示拼音」不应改变格子）。
	 * 上区型格：type5 拼音格（格内四线三格）与 type10 格上拼音条（田字格 + 顶部窄条，对齐 z2h）；
	 * 二者屏幕都在上区叠加拼音文字，字帖（打印 / PDF）沿用各自策略。 */
	const isPyGrid = config.ZgType === '5' || config.ZgType === '10';
	const isPyBar = config.ZgType === '10';
	const showPy = config.ShowPinyin && isPyGrid && !isControl;
	/* 汉字总数：仅内容变化时重算（P3-13）；控笔（C1）按版面图案格数计（core/sheet-geometry.js） */
	const charCount = useMemo(function () {
		if (config.Mode === 'control') return countModeCells(layout);
		return ContentModel.parse(config.Content, config.Mode).total;
	}, [config.Content, config.Mode, layout]);

	/* 进入编辑：输入框自动聚焦并全选 */
	useEffect(function () {
		if (editing && inputRef.current) {
			inputRef.current.focus();
			inputRef.current.select();
		}
	}, [editing]);

	/* 静态笔顺（B4）：按需加载版面内唯一字的字形数据（stroke-order.js 内部按字缓存）。
	 * 关闭开关 / 内容变化时重算；加载失败的字不显示序号。 */
	useEffect(function () {
		if (config.Mode === 'control' || config.Mode === 'stroke' || !config.StrokeOrder) {
			setStrokeMarks({});
			return undefined;
		}
		var chars = [];
		var seen = {};
		layout.pages.forEach(function (page) {
			page.lines.forEach(function (line) {
				if (line.eng) {
					line.words.forEach(function (word) {
						if (word.role === 'blank') return;
						word.chars.forEach(function (ch) {
							if (!seen[ch]) { seen[ch] = 1; chars.push(ch); }
						});
					});
					return;
				}
				line.cells.forEach(function (c) {
					if (c.role === 'blank' || !c.char) return;
					if (!seen[c.char]) { seen[c.char] = 1; chars.push(c.char); }
				});
			});
		});
		var cancelled = false;
		Promise.all(chars.map(function (ch) {
			return getStrokeMedians(ch).then(function (m) { return [ch, m]; });
		})).then(function (pairs) {
			if (cancelled) return;
			var next = {};
			pairs.forEach(function (p) { if (p[1]) next[p[0]] = p[1]; });
			setStrokeMarks(next);
		});
		return function () { cancelled = true; };
	}, [config.StrokeOrder, config.Content, config.Mode, layout]);

	/* 按需查找格子（P3-13）：编辑交互时才遍历版式；实现见 core/sheet-geometry.js */
		function findCell(key) {
			return findCellByKey(layout, key);
		}

	function focusCell(key) {
		var el = document.querySelector('.hz-line[data-key="' + key + '"]');
		if (el && typeof el.focus === 'function') el.focus();
	}

	function openEditor(cell) {
		if (!cell) return;
		/* 正在编辑同格时忽略：输入框点击冒泡不得重置已输入草稿（P0-1） */
		if (editingRef.current && editingRef.current.key === cell.key) return;
		var next = { key: cell.key, index: cell.index, char: cell.char };
		editingRef.current = next;
		setEditing(next);
		setDraft(cell.char);
	}

	/* 空态引导：通知面板切到「内容」页并聚焦输入框（Panel 监听该事件） */
	function goContent() {
		window.dispatchEvent(new CustomEvent('zitie:go-content'));
	}

	function commitEdit(nextKey) {
		var ed = editingRef.current;
		if (!ed) return;
		editingRef.current = null;
		if (draft !== ed.char) dispatch(replaceHan({ index: ed.index, char: draft }));
		var key = nextKey || ed.key;
		setEditing(null);
		setDraft('');
		focusCell(key);
	}

	function cancelEdit() {
		var ed = editingRef.current;
		if (!ed) return;
		editingRef.current = null;
		setEditing(null);
		setDraft('');
		focusCell(ed.key);
	}

	function onDraftChange(e) {
		var parts = ContentModel.splitChars(String(e.target.value));
		var ch = parts.length ? parts[parts.length - 1] : '';
		setDraft(ch && ContentModel.isRenderable(ch, config.Mode) ? ch : '');
	}

	function onDraftKeyDown(e) {
		if (e.key === 'Enter') {
			e.preventDefault();
			/* 提交并聚焦下一格（最后一格则停留在本页） */
			commitEdit(nextEditableKey(layout, editing.key));
		} else if (e.key === 'Escape') {
			e.preventDefault();
			cancelEdit();
		}
	}

	function onContentClick(e) {
		/* 控笔 / 笔画：剪影格不可编辑单字 */
		if (isControl || isStroke) return;
		/* 编辑中的输入框：点击不冒泡成「重新打开编辑」，避免草稿被重置（P0-1） */
		if (e.target && e.target.closest && e.target.closest('.hz-edit')) return;
		var line = e.target && e.target.closest ? e.target.closest('.hz-line') : null;
		if (!line || line.classList.contains('is-blank')) return;
		var key = line.getAttribute('data-key');
		/* 双击的第二击：取消待定的单击编辑 */
		if (clickTimer.current && timerKey.current === key) {
			clearTimeout(clickTimer.current);
			clickTimer.current = null;
			timerKey.current = null;
			return;
		}
		if (clickTimer.current) {
			clearTimeout(clickTimer.current);
			clickTimer.current = null;
		}
		timerKey.current = key;
		clickTimer.current = setTimeout(function () {
			clickTimer.current = null;
			timerKey.current = null;
			openEditor(findCell(key));
		}, 220);
	}

	function onContentDoubleClick(e) {
		/* 控笔 / 笔画：剪影格不可放大预览 */
		if (isControl || isStroke) return;
		var line = e.target && e.target.closest ? e.target.closest('.hz-line') : null;
		if (!line || line.classList.contains('is-blank')) return;
		if (clickTimer.current) {
			clearTimeout(clickTimer.current);
			clickTimer.current = null;
			timerKey.current = null;
		}
		setBigChar(line.getAttribute('data-char'));
	}

	/* 字格键盘：Enter 编辑；Space 放大预览（T1.9 路径） */
	function onCellKeyDown(e, cell) {
		/* 控笔 / 笔画：剪影格不可编辑 */
		if (isControl || isStroke) return;
		if (editing && editing.key === cell.key) return; // 编辑中的 input 自行处理
		if (e.key === 'Enter') {
			e.preventDefault();
			openEditor(cell);
		} else if (e.key === ' ') {
			e.preventDefault();
			setBigChar(cell.char);
		}
	}

	/* 渲染层只传 data-key，键盘事件经此反查完整 cell（含全局序号），与鼠标路径统一 */
	function handleCellKeyDown(e, key) {
		var fc = findCell(key);
		if (fc) onCellKeyDown(e, fc);
	}

	return (
		<main className="rp-preview">
			<div id="rp-main" className="rp-preview-scroll" ref={mainRef} tabIndex={-1} aria-label="字帖预览区">
				<div
					id="printContent"
					className={config.Cols > 0 ? 'is-fixed-cols' : ''}
					style={{
						'--grid-size': mmFloorPx(layout.gridMm),
						/* 宽高比：格子高 = 格宽 × --cell-ratio（版式真源 ratio，随字格类型 / 用户设置） */
						'--cell-ratio': String(layout.ratio),
						/* 行距 = 行盒高 × 配置倍率（版式真源 gapMm / gridMm），.rows 直接消费 */
						'--row-gap': String(layout.gapMm / layout.gridMm),
						/* 字间距 = 格宽 × 该比例（版式真源 cellGapMm / gridMm）；.row / .eng-grid 的间隙与英文偏移消费 */
						'--cell-gap': String(layout.cellGapMm / layout.gridMm),
						'--ink-rgb': rgb,
						'--ink-alpha': String(config.InkAlpha),
						/* 描红颜色（A3）：屏幕 / 打印 / PDF 同源 */
						'--trace-rgb': traceRGB,
						'--trace-alpha': String(traceAlpha),
						/* 字体粗细（A1）：normal 400 / bold 700，屏幕 / 打印 / PDF 同源 */
						'--char-weight': String(FONT_WEIGHT_NUM[config.FontWeight] || 400),
						/* 笔画加粗（C-c）：字形描边宽度 = 字号 × InkWidth/1000（em），.hz-line 消费，PDF 同源 */
						'--char-stroke': ((Number(config.InkWidth) || 0) / 1000) + 'em',
						/* 纸张底色 / 纹理（C-d）：.rp-page-sheet 消费，打印保留（print-color-adjust） */
						'--paper-bg': paperBg,
						'--paper-texture': paperTex ? 'url(' + paperTex + ')' : 'none',
						/* 打印缩放（C-f）：@media print 中 #printContent 以 transform 消费 */
						'--print-zoom': String(printZoom),
						/* 字占格比例（A2）：默认 0.725，屏幕 / 打印 / PDF 同源 */
						'--char-scale': String(config.CharScale),
						/* 字体在格内的水平 / 垂直偏移（格倍数）：.hz-line 用 translate 消费，打印 / PDF 同源 */
						'--char-dx': String(config.CharOffsetX || 0),
						'--char-dy': String(config.CharOffsetY || 0)
					}}
					onClick={onContentClick}
					onDoubleClick={onContentDoubleClick}
				>
					{charCount === 0 ? (
						<PreviewEmpty onGoContent={goContent} />
					) : layout.pages.map(function (page, pageIndex) {
						return (
							<SheetPage
								key={pageIndex}
								pageIndex={pageIndex}
								page={page}
								layout={layout}
								rendered={rendered[pageIndex]}
								sheetWNum={sheetWNum}
								sheetHNum={sheetHNum}
								sheetWpx={sheetWpx}
								scale={scale}
								printContentMm={printContentMm}
								config={config}
								zg={zg}
								modelColor={modelColor}
								traceColor={traceColor}
								pinyinReady={pinyinReady}
								showPy={showPy}
								isPyGrid={isPyGrid}
								isPyBar={isPyBar}
								isControl={isControl}
								isStroke={isStroke}
								strokeMarks={strokeMarks}
								editing={editing}
								draft={draft}
								inputRef={inputRef}
								onDraftChange={onDraftChange}
								onDraftKeyDown={onDraftKeyDown}
								onCellKeyDown={handleCellKeyDown}
								commitEdit={commitEdit}
								onDeletePage={onDeletePage}
								onMergePage={onMergePage}
							/>
						);
					})}
				</div>
				<p className="rp-count">{charCount === 0
					? (isControl ? '0 个图案 · 未开始' : isStroke ? '0 个笔画 · 未开始' : '0 个汉字 · 未开始')
					: charCount + (isControl ? ' 个图案' : isStroke ? ' 个笔画' : ' 个汉字') + ' · 共 ' + layout.pages.length + ' 页'}</p>
			</div>
			{/* 缩放条：右下角浮层（绝对定位，不随纸张列表滚动）；手动缩放后点「适应」恢复自动 */}
			<ZoomBar
				scale={scale}
				mode={zoomMode}
				zoomMin={ZOOM_MIN}
				zoomMax={ZOOM_MAX}
				onZoomIn={zoomIn}
				onZoomOut={zoomOut}
				onReset={resetZoom}
			/>
			<BigPreview char={bigChar} strokeAnim={config.StrokeAnim} zg={zg} isPy={isPyGrid} bar={isPyBar} dx={config.CharOffsetX || 0} dy={config.CharOffsetY || 0} ratio={layout.ratio} weight={config.FontWeight} scale={config.CharScale} inkWidth={config.InkWidth} onClose={function () { setBigChar(''); }} />
		</main>
	);
}