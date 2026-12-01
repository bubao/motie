import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { applyFields, setField } from './store.js';
import {
	PAPER_COLORS,
	PAPER_COLOR_KEYS,
	PAPER_COLOR_NAMES,
	PAPER_TEXTURES,
	PAPER_TEXTURE_NAMES,
	sanitizeHexColor
} from './core/index.js';
import { Group } from './Group.jsx';

/* 常用纸张预设（mm）；自定义尺寸不匹配任何预设时 select 回退到 custom */
const PAGE_PRESETS = [
	{ key: 'A4', name: 'A4', width: 210, height: 297 },
	{ key: 'A5', name: 'A5', width: 148, height: 210 },
	{ key: 'B5', name: 'B5', width: 176, height: 250 },
	{ key: '16K', name: '16 开', width: 184, height: 260 },
	{ key: 'Letter', name: 'Letter', width: 215.9, height: 279.4 }
];
const MARGIN_KEYS = [['top', '上'], ['bottom', '下'], ['left', '左'], ['right', '右']];

/* 输出设置 · 纸张：尺寸预设 / 宽高 / 边距 / 底色 / 纹理。直读 store，无 props 穿透。 */
export function PageGroup() {
	const config = useSelector(function (s) { return s.config; });
	const dispatch = useDispatch();
	const preset = PAGE_PRESETS.filter(function (p) {
		return Math.abs(p.width - config.Page.width) < 0.05 && Math.abs(p.height - config.Page.height) < 0.05;
	})[0];

	/* 数字输入逐键变化：合并为一步撤销（见 store.setField 的 coalesce 语义） */
	function setPage(patch) {
		dispatch(setField({ key: 'Page', value: Object.assign({}, config.Page, patch) }, { coalesce: true }));
	}
	function setMargin(patch) {
		dispatch(setField({ key: 'Margin', value: Object.assign({}, config.Margin, patch) }, { coalesce: true }));
	}
	function num(value, fallback) {
		var n = Number(value);
		return isFinite(n) ? n : fallback;
	}
	function field(key, value) {
		dispatch(setField({ key: key, value: value }));
	}

	return (
		<Group title="纸张">
			<div className="rp-field">
				<label htmlFor="pagePreset">尺寸</label>
				<select
					id="pagePreset"
					className="rp-input"
					value={preset ? preset.key : 'custom'}
					onChange={function (e) {
						var hit = PAGE_PRESETS.filter(function (p) { return p.key === e.target.value; })[0];
						if (hit) setPage({ width: hit.width, height: hit.height });
					}}
				>
					{PAGE_PRESETS.map(function (p) {
						return <option key={p.key} value={p.key}>{p.name}（{p.width} × {p.height}）</option>;
					})}
					{/* 仅状态指示：尺寸由下方数值框决定，不可点选（避免点了立刻回弹） */}
					<option value="custom" disabled>自定义</option>
				</select>
			</div>
			<div className="rp-field">
				<label>纸张底色</label>
				<div className="rp-zg-colors">
					<div className="rp-swatches">
						{PAPER_COLOR_KEYS.map(function (key) {
							var hex = PAPER_COLORS[key];
							var tint = sanitizeHexColor(config.PaperTint) || '';
							var active = tint || PAPER_COLORS[config.PaperColor] || PAPER_COLORS.white;
							return (
								<button
									type="button"
									key={key}
									title={PAPER_COLOR_NAMES[key]}
									aria-label={'纸张底色预设 ' + PAPER_COLOR_NAMES[key]}
									aria-pressed={active === hex}
									className={active === hex ? 'is-active' : ''}
									style={{ background: hex }}
									onClick={function () { dispatch(applyFields({ fields: { PaperColor: key, PaperTint: '' } })); }}
								/>
							);
						})}
					</div>
					<input
						type="color"
						className="rp-color-input"
						aria-label="自定义纸张颜色"
						title="自定义颜色"
						value={sanitizeHexColor(config.PaperTint) || PAPER_COLORS[config.PaperColor] || PAPER_COLORS.white}
						onChange={function (e) { dispatch(setField({ key: 'PaperTint', value: e.target.value }, { coalesce: true })); }}
					/>
				</div>
				<p className="rp-hint-note">自定义色覆盖预设；打印与导出 PDF 同源。</p>
			</div>
			<div className="rp-field">
				<label>纸张纹理</label>
				<div className="rp-tpl">
					{PAPER_TEXTURES.map(function (key) {
						return (
							<button
								type="button"
								key={key}
								className={config.PaperTexture === key ? 'is-active' : ''}
								aria-pressed={config.PaperTexture === key}
								onClick={function () { field('PaperTexture', key); }}
							>
								{PAPER_TEXTURE_NAMES[key]}
							</button>
						);
					})}
				</div>
			</div>
			<div className="rp-field">
				<label htmlFor="pageWidth">宽（mm）</label>
				<input
					id="pageWidth"
					className="rp-input"
					type="number"
					min="50"
					max="600"
					step="0.1"
					value={config.Page.width}
					onChange={function (e) { setPage({ width: num(e.target.value, config.Page.width) }); }}
				/>
			</div>
			<div className="rp-field">
				<label htmlFor="pageHeight">高（mm）</label>
				<input
					id="pageHeight"
					className="rp-input"
					type="number"
					min="50"
					max="600"
					step="0.1"
					value={config.Page.height}
					onChange={function (e) { setPage({ height: num(e.target.value, config.Page.height) }); }}
				/>
			</div>
			<div className="rp-field">
				<label>边距（mm）</label>
				<div className="rp-margin-grid">
					{MARGIN_KEYS.map(function (entry) {
						var key = entry[0];
						return (
							<label key={key} htmlFor={'margin-' + key}>{entry[1]}
								<input
									id={'margin-' + key}
									className="rp-input"
									type="number"
									min="0"
									max="60"
									step="0.5"
									value={config.Margin[key]}
									onChange={function (e) { setMargin({ [key]: num(e.target.value, config.Margin[key]) }); }}
								/>
							</label>
						);
					})}
				</div>
			</div>
		</Group>
	);
}
