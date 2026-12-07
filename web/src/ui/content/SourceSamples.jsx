/**
 * 示例库（新 UI 层，M2 T2.2）：搜索 + 分类 chips + 本地收藏，仅列当前模式示例。
 * 选中示例 = 覆盖内容（可 Ctrl+Z 撤销）；收藏持久化在 localStorage。
 */
import React, { useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { setContent } from '../../store.js';
import { SAMPLES, readSampleFavs, writeSampleFavs } from '../../core/index.js';
import { Group } from '../Group.jsx';

export function SourceSamples() {
	const dispatch = useDispatch();
	const mode = useSelector(function (s) { return s.config.Mode; });
	const [sampleQuery, setSampleQuery] = useState('');
	const [sampleCat, setSampleCat] = useState('全部');
	const [sampleFavs, setSampleFavs] = useState(function () { return readSampleFavs(); });

	function toggleSampleFav(name) {
		var next = sampleFavs.indexOf(name) !== -1
			? sampleFavs.filter(function (n) { return n !== name; })
			: sampleFavs.concat([name]);
		setSampleFavs(next);
		writeSampleFavs(next);
	}

	/* 示例库候选（仅当前模式）→ 分类集合 → 搜索 / 分类过滤 → 收藏置顶 */
	var samplesAll = SAMPLES.filter(function (s) { return s.mode === mode; });
	var sampleCats = useMemo(function () {
		var seen = {};
		samplesAll.forEach(function (s) { if (s.cat) seen[s.cat] = true; });
		return ['全部'].concat(Object.keys(seen));
	}, [mode]);
	var sampleQueryNorm = sampleQuery.trim();
	var samples = samplesAll.filter(function (s) {
		if (sampleCat !== '全部' && s.cat !== sampleCat) return false;
		if (sampleQueryNorm
			&& s.name.indexOf(sampleQueryNorm) === -1
			&& s.text.indexOf(sampleQueryNorm) === -1) return false;
		return true;
	});
	samples.sort(function (a, b) {
		var fa = sampleFavs.indexOf(a.name) !== -1 ? 0 : 1;
		var fb = sampleFavs.indexOf(b.name) !== -1 ? 0 : 1;
		return fa - fb;
	});

	if (samplesAll.length === 0) return null;

	return (
		<Group title="示例库" subtitle="按当前字帖类型筛选" defaultCollapsed={false}>
			<div className="rp-field">
				<label htmlFor="sampleSearch">搜索示例</label>
				<input
					id="sampleSearch"
					className="rp-input"
					type="search"
					placeholder="名称或内容关键词"
					value={sampleQuery}
					onChange={function (e) { setSampleQuery(e.target.value); }}
				/>
			</div>
			<div className="rp-field">
				<label>分类</label>
				<div className="rp-schemes">
					{sampleCats.map(function (cat) {
						var active = sampleCat === cat;
						return (
							<button key={cat} type="button"
								className={'rp-sample-cat' + (active ? ' is-active' : '')}
								aria-pressed={active}
								onClick={function () { setSampleCat(cat); }}>{cat}</button>
						);
					})}
				</div>
			</div>
			<div className="rp-sample-list" role="group" aria-label="示例列表">
				{samples.length === 0 ? (
					<div className="rp-empty-note">
						<span className="rp-empty-mark" aria-hidden="true">
							<svg viewBox="0 0 24 24" width="24" height="24"
								fill="none" stroke="currentColor" strokeWidth="1.6"
								strokeLinecap="round">
								<circle cx="11" cy="11" r="7" />
								<path d="M16.5 16.5L21 21" />
							</svg>
						</span>
						<p className="rp-empty-title">没有匹配的示例</p>
						<p>换个关键词或分类试试。</p>
					</div>
				) : samples.map(function (s) {
					var fav = sampleFavs.indexOf(s.name) !== -1;
					return (
						<div key={s.name} className="rp-sample-item">
							<button type="button" className="rp-sample-main" title={s.text}
								onClick={function () { dispatch(setContent(s.text)); }}>
								<span className="rp-sample-name">{s.name}</span>
								<span className="rp-sample-text">{s.text}</span>
							</button>
							<button type="button"
								className={'rp-sample-star' + (fav ? ' is-on' : '')}
								aria-pressed={fav}
								aria-label={(fav ? '取消收藏 ' : '收藏 ') + s.name}
								onClick={function (e) { e.stopPropagation(); toggleSampleFav(s.name); }}>
								<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"
									fill={fav ? 'currentColor' : 'none'} stroke="currentColor"
									strokeWidth="1.6" strokeLinejoin="round">
									<path d="M12 3.6l2.6 5.2 5.8.9-4.2 4.1 1 5.7-5.2-2.7-5.2 2.7 1-5.7L3.6 9.7l5.8-.9z" />
								</svg>
							</button>
						</div>
					);
				})}
			</div>
		</Group>
	);
}
