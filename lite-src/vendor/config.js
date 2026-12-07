/* lite 独立副本：与 web/src/core 同源，改动共享逻辑需同步两处（语法风格有意不同步） */
/**
 * 常量与配置（localStorage 持久化）。
 * 完整版与 Kindle 精简版共享此文件：完整版以 <script> 直接引入，
 * 精简版构建时由 esbuild 一并打包（见 lite-src/main.js 顶部 import）。
 * 各模块共享全局命名空间 Zitie，需在其他模块之前加载。
 */
(function (Z) {
	'use strict';

	Z.STORAGE_KEY = 'zitie.config';
	Z.PRESETS_KEY = 'zitie.presets'; /* 具名预设（设置偏好，不含内容） */
	Z.FONTS_KEY = 'zitie.fonts';     /* 已导入本地字体的元数据（二进制在 IndexedDB） */
	Z.LEGACY_STORAGE_KEY = 'zitie-lite.config'; /* 精简版旧配置键，读取时迁移一次 */
	/* 「示例」按钮填充的文本（完整版与练字版共用） */
	Z.SAMPLE_TEXT = '天地玄黄 宇宙洪荒 日月盈昃 辰宿列张 寒来暑往 秋收冬藏';
	/* 示例库（Panel 下拉选择；标点按 T0.8 规则不占格） */
	Z.SAMPLES = [
		{ name: '千字文·节选', text: '天地玄黄 宇宙洪荒 日月盈昃 辰宿列张 寒来暑往 秋收冬藏' },
		{ name: '三字经·节选', text: '人之初，性本善。性相近，习相远。苟不教，性乃迁。教之道，贵以专。' },
		{ name: '静夜思', text: '床前明月光，疑是地上霜。举头望明月，低头思故乡。' },
		{ name: '登鹳雀楼', text: '白日依山尽，黄河入海流。欲穷千里目，更上一层楼。' },
		{ name: '春晓', text: '春眠不觉晓，处处闻啼鸟。夜来风雨声，花落知多少。' },
		{ name: '论语·学而', text: '学而时习之，不亦说乎？有朋自远方来，不亦乐乎？' }
	];
	Z.MAX_CONTENT_LENGTH = 5000;
	Z.MAX_TITLE_LENGTH = 40;
	Z.MIN_GRID_SIZE = 40;
	Z.MAX_GRID_SIZE = 160;
	Z.MIN_GRID_RATIO = 60;   /* 宽高比下限（×0.60）；0 = 自动（随字格类型） */
	Z.MAX_GRID_RATIO = 160;  /* 宽高比上限（×1.60） */
	Z.MIN_TRACE_MODEL = 1;   /* 节奏描红：每行最少范字格 */
	Z.MAX_TRACE_MODEL = 10;
	Z.MIN_TRACE_TRACE = 0;   /* 每行描红格（其余为临写 blank） */
	Z.MAX_TRACE_TRACE = 10;
	Z.MIN_TRACE_DECAY = 0;   /* 每行递减描红格：0 = 不变 */
	Z.MAX_TRACE_DECAY = 5;
	Z.MIN_ZG_LINE_SCALE = 25;   /* 内部线宽倍率 ×100：×0.25 */
	Z.MAX_ZG_LINE_SCALE = 300;  /* ×3.00 */
	Z.MIN_ZG_BORDER_SCALE = 0;   /* 外框宽相对内部线百分比：0 = 自动（随字格类型） */
	Z.MAX_ZG_BORDER_SCALE = 300; /* ×3.00 */
	Z.MIN_ZG_OPACITY = 10;       /* 格线下限不透明度 % */
	Z.MAX_ZG_OPACITY = 100;
	Z.MIN_ZG_DASH_DENSITY = 25;  /* 虚线密度 ×100：×0.25（密） */
	Z.MAX_ZG_DASH_DENSITY = 200; /* ×2.00（疏） */
	/* 格型内部比例参数（单位见各字段注释） */
	Z.MIN_ZG_INNER_RATIO = 15;
	Z.MAX_ZG_INNER_RATIO = 45;
	Z.MIN_ZG_ENG_MID = 60;
	Z.MAX_ZG_ENG_MID = 180;
	Z.MIN_ZG_PINYIN_TOP = 20;
	Z.MAX_ZG_PINYIN_TOP = 50;
	Z.MIN_ZG_BASELINE_POS = 40;
	Z.MAX_ZG_BASELINE_POS = 85;
	Z.MIN_TRACE_COUNT = 1;
	Z.MAX_TRACE_COUNT = 6;
	Z.MIN_COLS = 1;
	Z.MAX_COLS = 20;
	Z.MIN_GAP = 0;
	Z.MAX_GAP = 1;
	Z.MIN_INK_ALPHA = 0.15;
	Z.MAX_INK_ALPHA = 1;
	Z.MIN_CHAR_OFFSET = -0.25; /* 字体在格内的水平 / 垂直偏移区间（格倍数） */
	Z.MAX_CHAR_OFFSET = 0.25;

	/* 构建时可注入 window.ZITIE_BOOT.ResourceMode 指定默认资源来源（见 tools/build.js） */
	var boot = window.ZITIE_BOOT || {};

	Z.DEFAULTS = {
		Content: '永',
		Title: '',            /* 内容标题（可选，居中显示在字帖开头） */
		Template: 'normal',   /* 排版模板：normal / trace / trace3 / lead / blank */
		TraceCount: 3,        /* 一字三描红：每行前 N 格为深色范字 */
		Cols: 0,              /* 每行格数：0 = 按纸张自适应 */
		RowGap: 0.12,         /* 行距（相对行盒高倍数：拼音格随 1.4×格等比放大） */
		VerticalAlign: 'center', /* 行区垂直对齐：center 居中 / top 靠顶 / bottom 靠底（行距不变） */
		InkColor: 'cinnabar', /* 文字颜色：cinnabar / ink / ochre */
		InkAlpha: 0.62,       /* 文字深浅 0.15–1 */
		CharOffsetX: 0,       /* 字体在格内的水平偏移（格倍数，-0.25–0.25） */
		CharOffsetY: 0,       /* 字体在格内的垂直偏移（格倍数） */
		ZgType: '3',     /* 字格样式：1 田 / 2 米 / 3 米回 / 4 回 / 5 拼音 / 6 方格 / 7 数字 / 8 井字 / 9 英文四线（5–9 仅完整版） */
		ZgColor: '1',    /* 字格预设色：1 绿 / 2 灰 / 3 红 / 4 蓝；实际颜色取 ZgLineColor / ZgBorderColor（空则回退本预设） */
		ZgLineColor: '',    /* 内部线颜色 #rrggbb；空 = 跟随 ZgColor 预设 line 色 */
		ZgBorderColor: '',  /* 外框颜色 #rrggbb；空 = 跟随 ZgColor 预设 border 色 */
		ZgOpacity: 100,     /* 格线整体不透明度 %（10–100） */
		GridSize: 80,    /* 格子宽（px，理想值 → 决定列数，实际格宽均分铺满） */
		GridRatio: 0,    /* 格子宽高比 ×100：0 = 自动（拼音格 1.4，其余 1.0）；60–160 = 用户值 */
		TraceModel: 1,   /* 节奏描红：每行前 N 格范字（深） */
		TraceTrace: 3,   /* 节奏描红：每行接着 M 格描红（浅），其余临写（空临格） */
		TraceDecay: 0,   /* 节奏描红：每行递减的描红格数（逐行变少） */
		ZgLineScale: 100, /* 内部线宽倍率 ×100（25–300，步进 25） */
		ZgBorderScale: 0,   /* 外框宽相对内部线的百分比：0 = 自动（拼音格 100，其余 200） */
		ZgLineMode: 'solid', /* 格外框样式：solid 实线 / dashed 虚线 / none 无框 */
		ZgInnerLineMode: 'dashed', /* 内部辅助线样式：solid / dashed / none */
		ZgDashStyle: 'dash', /* 虚线形态：dash 划线 / dot 圆点 / dashdot 点划线 */
		ZgDashDensity: 100,  /* 虚线密度 ×100（25–200，步进 25） */
		ZgInnerRatio: 25,    /* 回字内框水平边距占格宽 %（15–45，仅 type 3/4） */
		ZgEngMid: 100,       /* 英文格中间区占比 ×300（60–180；100 = 1/3，仅 type 9） */
		ZgPinyinTop: 29,     /* 拼音格上区高度占整格 %（20–50，仅 type 5） */
		ZgBaselinePos: 66,   /* 数字格基线距顶 %（40–85，仅 type 7） */
		ZgStartDot: false,   /* 起笔点标记（仅 type 1/2/3/4/8） */
		ZgLineCap: 'butt',   /* 线端样式：butt / round / square */
		ZgCrisp: false,      /* 细线锐利（shape-rendering: crispEdges） */
		ShowPinyin: true,  /* 预览在拼音格内上区显示拼音（仅 ZgType=5；字帖不显示） */
		StrokeAnim: true,  /* 点击字格播放笔顺动画 */
		Page: { width: 210, height: 297 },                 /* 纸张尺寸（mm），与 sheet-layout 内置默认一致 */
		Margin: { top: 5, right: 16, bottom: 5, left: 16 }, /* 页边距（mm），与 @page / sheet-layout 一致 */
		Name: '',            /* 姓名（元信息，可打印 / 导出 PDF） */
	ShowMeta: false,     /* 每页底部显示「姓名 / 日期」 */
	ShowPageNo: true,    /* 屏幕 / 打印 / PDF 显示页码 */
	ShowScore: false,    /* 每页底部显示「得分：＿＿＿＿」评分栏（A3） */
		fontURL: '',
		FontSource: { type: 'default' },           /* 字体来源：default 系统默认 / url 网络地址 / local 本地字体（id） */
		PreviewText: '天地玄黄，宇宙洪荒',           /* 字体管理器的预览字样 */
		Theme: 'system',    /* 外观：light / dark / system（跟随系统） */
		ResourceMode: boot.ResourceMode === 'local' ? 'local' : 'cdn' /* 第三方资源来源：cdn（默认）/ local（本地 vendor，需 http 托管） */
	};

	/* 排版模板（顺序即界面顺序） */
	Z.TEMPLATES = [
		{ key: 'normal', name: '范字临摹' },
		{ key: 'trace', name: '逐字描红' },
		{ key: 'trace3', name: '一字三描红' },
		{ key: 'lead', name: '首字范字' },
		{ key: 'rhythm', name: '节奏描红' },
		{ key: 'blank', name: '纯临写' }
	];
	Z.TEMPLATE_KEYS = Z.TEMPLATES.map(function (t) { return t.key; });

	/* 格线（外框）样式：实线 / 虚线 / 无框 */
	Z.ZG_LINE_MODES = ['solid', 'dashed', 'none'];
	Z.ZG_LINE_MODE_NAMES = { solid: '实线', dashed: '虚线', none: '无框' };

	/* 文字颜色 */
	Z.INK_COLORS = {
		cinnabar: '#B03A2C', /* 朱砂 */
		ink: '#23262B',      /* 墨色 */
		ochre: '#A9713A'     /* 赭石 */
	};
	Z.INK_COLOR_KEYS = ['cinnabar', 'ink', 'ochre'];

	/* 文字颜色对应的 RGB 分量（供 CSS rgba(var(--ink-rgb), var(--ink-alpha)) 使用） */
	Z.INK_RGB = {
		cinnabar: '176, 58, 44',
		ink: '35, 38, 43',
		ochre: '169, 113, 58'
	};

	Z.ZG_TYPES = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
	Z.ZG_COLORS = ['1', '2', '3', '4'];

	/* 行区垂直对齐（行距不变，只改空白分布） */
	Z.VERTICAL_ALIGNS = ['center', 'top', 'bottom'];

	/* 字格配色：内部线颜色 + 外框颜色 */
	Z.ZG_COLOR_VALUES = {
		'1': { line: '#70d39d', border: '#00b050' }, /* 绿色 */
		'2': { line: '#666666', border: '#111111' }, /* 灰色 */
		'3': { line: '#bb3442', border: '#980f29' }, /* 红色 */
		'4': { line: '#6f9fd8', border: '#1f5aa8' }  /* 蓝色 */
	};

	/* 虚线形态：划线 / 圆点 */
	Z.ZG_DASH_STYLES = ['dash', 'dot', 'dashdot'];
	Z.ZG_DASH_STYLE_NAMES = { dash: '划线', dot: '圆点', dashdot: '点划线' };

	/* 线端样式 */
	Z.ZG_LINE_CAPS = ['butt', 'round', 'square'];
	Z.ZG_LINE_CAP_NAMES = { butt: '平头', round: '圆头', square: '方头' };

	Z.FONT_FORMATS = {
		woff2: 'woff2',
		woff: 'woff',
		ttf: 'truetype',
		otf: 'opentype',
		eot: 'embedded-opentype'
	};

	Z.normalize = function (value, allowed, fallback) {
		var v = String(value);
		return allowed.indexOf(v) !== -1 ? v : fallback;
	};

	Z.normalizeSize = function (value, fallback) {
		var n = Number(value);
		if (!isFinite(n)) return fallback;
		return Math.min(Z.MAX_GRID_SIZE, Math.max(Z.MIN_GRID_SIZE, Math.round(n)));
	};

	/* 归一化整数区间 */
	Z.normalizeInt = function (value, min, max, fallback) {
		var n = parseInt(value, 10);
		if (!isFinite(n)) return fallback;
		return Math.min(max, Math.max(min, n));
	};

	/* 归一化小数区间 */
	Z.normalizeFloat = function (value, min, max, fallback) {
		var n = Number(value);
		if (!isFinite(n)) return fallback;
		return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
	};

	/*
	 * 配置字段 Schema：字段元数据的唯一真源。
	 * type：text / enum / int / percent / bool；group 供设置面板分组渲染。
	 * 新增字段只需在此登记，load/save 与设置层同步均按它派发。
	 */
	Z.ConfigSchema = {
		Content:    { type: 'text', max: Z.MAX_CONTENT_LENGTH, group: 'content' },
		Title:      { type: 'text', max: Z.MAX_TITLE_LENGTH, group: 'content' },
		Template:   { type: 'enum', values: Z.TEMPLATE_KEYS, group: 'layout' },
		TraceCount: { type: 'int', min: Z.MIN_TRACE_COUNT, max: Z.MAX_TRACE_COUNT, group: 'layout' },
		TraceModel: { type: 'int', min: Z.MIN_TRACE_MODEL, max: Z.MAX_TRACE_MODEL, group: 'layout' },
		TraceTrace: { type: 'int', min: Z.MIN_TRACE_TRACE, max: Z.MAX_TRACE_TRACE, group: 'layout' },
		TraceDecay: { type: 'int', min: Z.MIN_TRACE_DECAY, max: Z.MAX_TRACE_DECAY, group: 'layout' },
		Cols:       { type: 'int', min: 0, max: Z.MAX_COLS, group: 'layout', zeroLabel: '自适应' },
		RowGap:     { type: 'percent', min: Z.MIN_GAP, max: Z.MAX_GAP, group: 'layout' },
		VerticalAlign: { type: 'enum', values: Z.VERTICAL_ALIGNS, group: 'layout' },
		InkColor:   { type: 'enum', values: Z.INK_COLOR_KEYS, group: 'text' },
		InkAlpha:   { type: 'percent', min: Z.MIN_INK_ALPHA, max: Z.MAX_INK_ALPHA, group: 'text' },
		CharOffsetX: { type: 'percent', min: Z.MIN_CHAR_OFFSET, max: Z.MAX_CHAR_OFFSET, group: 'text' },
		CharOffsetY: { type: 'percent', min: Z.MIN_CHAR_OFFSET, max: Z.MAX_CHAR_OFFSET, group: 'text' },
		ZgType:     { type: 'enum', values: Z.ZG_TYPES, group: 'grid' },
		ZgColor:    { type: 'enum', values: Z.ZG_COLORS, group: 'grid' },
		ZgLineColor:   { type: 'hex', group: 'grid' }, /* 空 = 跟随 ZgColor 预设 */
		ZgBorderColor: { type: 'hex', group: 'grid' },
		ZgOpacity:  { type: 'int', min: Z.MIN_ZG_OPACITY, max: Z.MAX_ZG_OPACITY, step: 5, group: 'grid' },
		ZgLineScale: { type: 'int', min: Z.MIN_ZG_LINE_SCALE, max: Z.MAX_ZG_LINE_SCALE, step: 25, group: 'grid' },
		ZgBorderScale: { type: 'int', min: Z.MIN_ZG_BORDER_SCALE, max: Z.MAX_ZG_BORDER_SCALE, step: 25, group: 'grid', zeroLabel: '自动' },
		ZgLineMode: { type: 'enum', values: Z.ZG_LINE_MODES, group: 'grid' },
		ZgInnerLineMode: { type: 'enum', values: Z.ZG_LINE_MODES, group: 'grid' },
		ZgDashStyle: { type: 'enum', values: Z.ZG_DASH_STYLES, group: 'grid' },
		ZgDashDensity: { type: 'int', min: Z.MIN_ZG_DASH_DENSITY, max: Z.MAX_ZG_DASH_DENSITY, step: 25, group: 'grid' },
		ZgInnerRatio: { type: 'int', min: Z.MIN_ZG_INNER_RATIO, max: Z.MAX_ZG_INNER_RATIO, step: 5, group: 'grid' },
		ZgEngMid: { type: 'int', min: Z.MIN_ZG_ENG_MID, max: Z.MAX_ZG_ENG_MID, step: 15, group: 'grid' },
		ZgPinyinTop: { type: 'int', min: Z.MIN_ZG_PINYIN_TOP, max: Z.MAX_ZG_PINYIN_TOP, step: 5, group: 'grid' },
		ZgBaselinePos: { type: 'int', min: Z.MIN_ZG_BASELINE_POS, max: Z.MAX_ZG_BASELINE_POS, step: 5, group: 'grid' },
		ZgStartDot: { type: 'bool', group: 'grid' },
		ZgLineCap: { type: 'enum', values: Z.ZG_LINE_CAPS, group: 'grid' },
		ZgCrisp: { type: 'bool', group: 'grid' },
		GridSize:   { type: 'int', min: Z.MIN_GRID_SIZE, max: Z.MAX_GRID_SIZE, step: 1, group: 'grid' },
		GridRatio:  { type: 'int', min: 0, max: Z.MAX_GRID_RATIO, step: 5, group: 'grid', zeroLabel: '自动' },
		ShowPinyin: { type: 'bool', group: 'text' },
		StrokeAnim: { type: 'bool', group: 'layout' },
	Page:          { type: 'object', group: 'layout' },
	Margin:        { type: 'object', group: 'layout' },
	Name:          { type: 'text', max: 12, group: 'meta' },
	ShowMeta:      { type: 'bool', group: 'meta' },
	ShowPageNo:    { type: 'bool', group: 'meta' },
	ShowScore:     { type: 'bool', group: 'meta' },
	fontURL:       { type: 'text', max: 2000, group: 'font', sanitize: 'fontURL' },
	FontSource:    { type: 'object', shape: 'fontSource', group: 'font' },
		PreviewText:   { type: 'text', max: 40, group: 'font' },
		Theme:         { type: 'enum', values: ['light', 'dark', 'system'], group: 'appearance' },
		ResourceMode:  { type: 'enum', values: ['cdn', 'local'], group: 'resource' }
	};

	/* 按 Schema 归一化单个字段（load / 设置层共用） */
	Z.normalizeField = function (key, value) {
		var spec = Z.ConfigSchema[key];
		if (!spec) return value;
		var fallback = Z.DEFAULTS[key];
		switch (spec.type) {
			case 'text':
				if (typeof value !== 'string') return fallback;
				var text = value.slice(0, spec.max || undefined);
				return spec.sanitize === 'fontURL' ? Z.sanitizeFontURL(text) : text;
			case 'enum':
				return Z.normalize(value, spec.values, fallback);
			case 'int':
				return Z.normalizeInt(value, spec.min, spec.max, fallback);
			case 'percent':
				return Z.normalizeFloat(value, spec.min, spec.max, fallback);
			case 'hex':
				return Z.sanitizeHexColor(value);
			case 'bool':
				return typeof value === 'boolean' ? value : fallback;
			case 'object':
				/* 字体来源有专属结构（default / url / local），单独归一化 */
				if (spec.shape === 'fontSource') return Z.normalizeFontSource(value, fallback);
				/* 结构对象（Page/Margin）：按 fallback 的键逐一校验数字，避免脏结构 */
				if (!value || typeof value !== 'object' || Array.isArray(value)) return fallback;
				var out = {};
				Object.keys(fallback || {}).forEach(function (k) {
					var n = Number(value[k]);
					out[k] = isFinite(n) ? n : fallback[k];
				});
				return out;
			default:
				return fallback;
		}
	};

	/* 字体格式识别（完整版与精简版共用） */
	Z.guessFontFormat = function (url) {
		var match = String(url || '').match(/\.(woff2?|ttf|otf|eot)(?:[?#]|$)/i);
		return match ? (Z.FONT_FORMATS[match[1].toLowerCase()] || 'truetype') : 'truetype';
	};

	/* 字体来源归一化：default（系统默认）/ url（网络地址，消毒）/ local（本地字体 id） */
	Z.normalizeFontSource = function (value, fallback) {
		var v = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
		if (v.type === 'url') {
			var url = Z.sanitizeFontURL(v.url);
			return url ? { type: 'url', url: url } : fallback;
		}
		if (v.type === 'local' && /^[A-Za-z0-9._-]{1,64}$/.test(String(v.id))) {
			return { type: 'local', id: String(v.id) };
		}
		return fallback;
	};

	/* 仅接受 http(s) 地址或相对路径（同源），避免 CSS 注入；base64 data URL 不支持 */
	Z.sanitizeFontURL = function (url) {
		var trimmed = String(url || '').trim();
		if (!trimmed) return '';
		if (/^https?:\/\/[^\s"'()]+$/i.test(trimmed)) return trimmed;
		if (/^[a-zA-Z0-9._~/-]+$/.test(trimmed)) return trimmed; /* 相对路径，如 font/5.woff */
		return '';
	};

	/* 字格颜色消毒：只接受 #rrggbb（小写归一）；其余（含空）回退预设色 */
	Z.sanitizeHexColor = function (value) {
		var v = String(value == null ? '' : value).trim().toLowerCase();
		return /^#[0-9a-f]{6}$/.test(v) ? v : '';
	};

	/* 数值区间收敛：0 / 非法 / 空 → fallback */
	function clampNumber(value, min, max, fallback) {
		var n = Number(value);
		if (!isFinite(n) || n <= 0) return fallback;
		return Math.min(max, Math.max(min, n));
	}

	/*
	 * 字格绘制参数：配置 → opts 的唯一转换点（与完整版逻辑同源）。
	 * 旧配置（无 ZgLineColor 等新字段）按 ZgColor 预设派生，渲染结果与旧版一致。
	 * borderScale 输出绝对倍数（0 = 自动 → 拼音格 1 / 其余 2）。
	 */
	Z.resolveZgOptions = function (cfg) {
		var c = cfg || {};
		var type = Z.normalize(c.ZgType, Z.ZG_TYPES, Z.DEFAULTS.ZgType);
		var presetKey = Z.normalize(c.ZgColor, Z.ZG_COLORS, Z.DEFAULTS.ZgColor);
		var preset = Z.ZG_COLOR_VALUES[presetKey] || Z.ZG_COLOR_VALUES[Z.DEFAULTS.ZgColor];
		return {
			type: type,
			lineColor: Z.sanitizeHexColor(c.ZgLineColor) || preset.line,
			borderColor: Z.sanitizeHexColor(c.ZgBorderColor) || preset.border,
			innerMode: Z.normalize(c.ZgInnerLineMode, Z.ZG_LINE_MODES, Z.DEFAULTS.ZgInnerLineMode),
			borderMode: Z.normalize(c.ZgLineMode, Z.ZG_LINE_MODES, Z.DEFAULTS.ZgLineMode),
			/* 配置存 ×100，收敛为倍数（0 / 非法 / 空 → fallback） */
			lineScale: clampNumber(c.ZgLineScale / 100, 0.25, 3, 1),
			borderScale: c.ZgBorderScale > 0
				? clampNumber(c.ZgBorderScale / 100, 0.5, 3, 1)
				: (type === '5' ? 1 : 2),
			innerRatio: clampNumber(c.ZgInnerRatio, Z.MIN_ZG_INNER_RATIO, Z.MAX_ZG_INNER_RATIO, Z.DEFAULTS.ZgInnerRatio),
			engMid: clampNumber(c.ZgEngMid, Z.MIN_ZG_ENG_MID, Z.MAX_ZG_ENG_MID, Z.DEFAULTS.ZgEngMid),
			pinyinTop: clampNumber(c.ZgPinyinTop, Z.MIN_ZG_PINYIN_TOP, Z.MAX_ZG_PINYIN_TOP, Z.DEFAULTS.ZgPinyinTop),
			baselinePos: clampNumber(c.ZgBaselinePos, Z.MIN_ZG_BASELINE_POS, Z.MAX_ZG_BASELINE_POS, Z.DEFAULTS.ZgBaselinePos),
			startDot: c.ZgStartDot === true,
			lineCap: Z.normalize(c.ZgLineCap, Z.ZG_LINE_CAPS, Z.DEFAULTS.ZgLineCap),
			crisp: c.ZgCrisp === true,
			opacity: clampNumber(c.ZgOpacity / 100, 0.1, 1, 1),
			dashStyle: Z.normalize(c.ZgDashStyle, Z.ZG_DASH_STYLES, Z.DEFAULTS.ZgDashStyle),
			dashDensity: clampNumber(c.ZgDashDensity / 100, 0.25, 2, 1)
		};
	};

	Z.Config = {
		Content: Z.DEFAULTS.Content,
		Title: Z.DEFAULTS.Title,
		Template: Z.DEFAULTS.Template,
		TraceCount: Z.DEFAULTS.TraceCount,
		TraceModel: Z.DEFAULTS.TraceModel,
		TraceTrace: Z.DEFAULTS.TraceTrace,
		TraceDecay: Z.DEFAULTS.TraceDecay,
		Cols: Z.DEFAULTS.Cols,
		RowGap: Z.DEFAULTS.RowGap,
		VerticalAlign: Z.DEFAULTS.VerticalAlign,
		InkColor: Z.DEFAULTS.InkColor,
		InkAlpha: Z.DEFAULTS.InkAlpha,
		CharOffsetX: Z.DEFAULTS.CharOffsetX,
		CharOffsetY: Z.DEFAULTS.CharOffsetY,
		ZgType: Z.DEFAULTS.ZgType,
		ZgColor: Z.DEFAULTS.ZgColor,
		ZgLineColor: Z.DEFAULTS.ZgLineColor,
		ZgBorderColor: Z.DEFAULTS.ZgBorderColor,
		ZgOpacity: Z.DEFAULTS.ZgOpacity,
		ZgLineScale: Z.DEFAULTS.ZgLineScale,
		ZgBorderScale: Z.DEFAULTS.ZgBorderScale,
		ZgLineMode: Z.DEFAULTS.ZgLineMode,
		ZgInnerLineMode: Z.DEFAULTS.ZgInnerLineMode,
		ZgDashStyle: Z.DEFAULTS.ZgDashStyle,
		ZgDashDensity: Z.DEFAULTS.ZgDashDensity,
		ZgInnerRatio: Z.DEFAULTS.ZgInnerRatio,
		ZgEngMid: Z.DEFAULTS.ZgEngMid,
		ZgPinyinTop: Z.DEFAULTS.ZgPinyinTop,
		ZgBaselinePos: Z.DEFAULTS.ZgBaselinePos,
		ZgStartDot: Z.DEFAULTS.ZgStartDot,
		ZgLineCap: Z.DEFAULTS.ZgLineCap,
		ZgCrisp: Z.DEFAULTS.ZgCrisp,
		GridSize: Z.DEFAULTS.GridSize,
		ShowPinyin: Z.DEFAULTS.ShowPinyin,
		StrokeAnim: Z.DEFAULTS.StrokeAnim,
		Page: Z.DEFAULTS.Page,
		Margin: Z.DEFAULTS.Margin,
		Name: Z.DEFAULTS.Name,
	ShowMeta: Z.DEFAULTS.ShowMeta,
	ShowPageNo: Z.DEFAULTS.ShowPageNo,
	ShowScore: Z.DEFAULTS.ShowScore,
		fontURL: Z.DEFAULTS.fontURL,
		FontSource: Z.DEFAULTS.FontSource,
		PreviewText: Z.DEFAULTS.PreviewText,
		Theme: Z.DEFAULTS.Theme,
		ResourceMode: Z.DEFAULTS.ResourceMode,

		load: function () {
			try {
				var raw = window.localStorage.getItem(Z.STORAGE_KEY);
				/* 旧精简版配置键迁移到统一键，迁移后删除旧键 */
				if (!raw && Z.LEGACY_STORAGE_KEY) {
					var legacy = window.localStorage.getItem(Z.LEGACY_STORAGE_KEY);
					if (legacy) {
						raw = legacy;
						try { window.localStorage.setItem(Z.STORAGE_KEY, legacy); } catch (e) { /* 忽略 */ }
						try { window.localStorage.removeItem(Z.LEGACY_STORAGE_KEY); } catch (e) { /* 忽略 */ }
					}
				}
				var saved = raw ? JSON.parse(raw) : {};
				var self = this;
				/* 统一按 Schema 归一化（Content/Title 超长会被截断） */
				Object.keys(Z.ConfigSchema).forEach(function (key) {
					self[key] = Z.normalizeField(key, saved[key]);
				});
				/* 旧版「描红模式」映射为模板（仅当未显式保存过模板时） */
				if (saved.Template == null && saved.TraceMode === true) this.Template = 'trace';
				/* 旧版 fontURL 字段迁移为 FontSource（仅当未显式保存过来源时） */
				if (saved.FontSource == null && this.fontURL) {
					this.FontSource = { type: 'url', url: this.fontURL };
				}
			} catch (e) {
				/* localStorage 不可用（隐私模式等）时静默降级为默认配置 */
			}
		},

		save: function () {
			try {
				window.localStorage.setItem(Z.STORAGE_KEY, JSON.stringify(this.snapshot()));
			} catch (e) {
				/* 写入失败（配额/禁用）时忽略 */
			}
		},

		/* 当前配置的白名单快照（导出 JSON / 保存预设共用） */
		snapshot: function () {
			var data = {};
			var self = this;
			Object.keys(Z.ConfigSchema).forEach(function (key) { data[key] = self[key]; });
			return data;
		},

		/* 具名预设：只读写字首选项，不参与 Config 持久化 */
		loadPresets: function () {
			try { return JSON.parse(window.localStorage.getItem(Z.PRESETS_KEY)) || {}; }
			catch (e) { return {}; }
		},
		savePreset: function (name, data) {
			var all = this.loadPresets();
			all[name] = data;
			try { window.localStorage.setItem(Z.PRESETS_KEY, JSON.stringify(all)); } catch (e) { /* 忽略 */ }
			return all;
		},
		deletePreset: function (name) {
			var all = this.loadPresets();
			delete all[name];
			try { window.localStorage.setItem(Z.PRESETS_KEY, JSON.stringify(all)); } catch (e) { /* 忽略 */ }
			return all;
		},
		/* 重命名：保持原键顺序；新名为空 / 重名时原样返回（不覆盖） */
		renamePreset: function (oldName, newName) {
			var all = this.loadPresets();
			var next = String(newName == null ? '' : newName).trim();
			if (!next || next === oldName || !all[oldName] || all[next]) return all;
			var out = {};
			Object.keys(all).forEach(function (k) { out[k === oldName ? next : k] = all[k]; });
			try { window.localStorage.setItem(Z.PRESETS_KEY, JSON.stringify(out)); } catch (e) { /* 忽略 */ }
			return out;
		}
	};
})(window.Zitie = window.Zitie || {});
