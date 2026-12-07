import React from 'react';

/* 本地字体区控制条（FontManager）：导入按钮 + 授权提示 + 搜索 / 排序 + 标签筛选，
 * 以及「尚未导入 / 无匹配」空态（含首个字体导入 CTA）。 */
export function LocalFontControls({
	busy,
	importing,
	searchValue,
	sortBy,
	allTags,
	tagFilter,
	fontsEmpty,
	online,
	onImport,
	onSearch,
	onSort,
	onTagPick
}) {
	return (
		<>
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
					onChange={function (e) { onSearch(e.target.value); }}
				/>
				<select
					id="fontSort"
					className="rp-input rp-font-sort"
					aria-label="排序方式"
					value={sortBy}
					onChange={function (e) { onSort(e.target.value); }}
				>
					<option value="user">按导入顺序</option>
					<option value="name">按名称</option>
					<option value="size">按大小</option>
					<option value="enabled">启用优先</option>
				</select>
			</div>
			{allTags.length > 0 ? (
				<div className="rp-font-tags">
					<button type="button" className={'rp-font-tag' + (tagFilter === null ? ' is-on' : '')} onClick={function () { onTagPick(null); }}>全部</button>
					{allTags.map(function (t) {
						return (
							<button key={t} type="button" className={'rp-font-tag' + (tagFilter === t ? ' is-on' : '')}
								onClick={function () { onTagPick(tagFilter === t ? null : t); }}>
								{t}
							</button>
						);
					})}
				</div>
			) : null}
			{fontsEmpty ? (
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
					<p className="rp-empty-title">{fontsEmpty === 'none' ? '尚未导入本地字体' : '没有匹配的字体'}</p>
					<p>
						{fontsEmpty === 'none'
							? (online ? '导入后字体文件保存在本机应用数据目录，预览与导出均可用。' : '导入后字体文件保存在本机浏览器存储中，刷新仍可用。')
							: '试试清除搜索或标签筛选。'}
					</p>
					{fontsEmpty === 'none' && !importing ? (
						<label className="rp-btn rp-btn--primary rp-btn--sm" style={{ position: 'relative', marginTop: '12px' }}>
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
			) : null}
		</>
	);
}
