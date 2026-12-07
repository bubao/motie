/**
 * 开始视图（M6 T6.1）：内容为空时预览区显示的「快速开始」。
 * - 大输入框：直接键入文字即成帖（保持当前字帖类型，默认汉字）；
 * - 三张场景卡：写一段话（古诗）/ 笔画入门 / 打开本机 txt；
 * - 最近使用：与字帖库同源（sharedClient.listDocuments），按更新时间取前 5，点击即打开；
 *   数据在本地模式下即 localStorage（zitie.mock.v1），换设备 / 清浏览器数据才丢失。
 * 替代原 PreviewEmpty（旧组件已于 M8 删除）。不引入多步教程——默认值 + 空态即可（反过度设计）。
 */
import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { applyFields, setContent, setField, pushToast } from '../store.js';
import { sharedClient } from '../ipc/client.ts';
import FilePickButton from '../FilePickButton.jsx';
import { sanitizeFileName, savePathOf, compactTime, TEXT_EXT_RE } from '../fileUtils.js';
import { SAMPLES } from '../core/index.js';
import './start-empty-state.scss';
import { Button } from './Button.jsx';

function sampleByName(name) {
	var hit = SAMPLES.filter(function (s) { return s.name === name; })[0];
	return hit || SAMPLES[0];
}

var HANZI_SAMPLE = sampleByName('春晓');
var STROKE_SAMPLE = sampleByName('基本笔画');

export function StartEmptyState() {
	var dispatch = useDispatch();
	var [text, setText] = useState('');
	var [recent, setRecent] = useState([]);

	/* 最近使用：静默拉取，失败不打扰（空态引导是次要路径） */
	useEffect(function () {
		sharedClient().listDocuments()
			.then(function (list) {
				if (!Array.isArray(list)) return;
				var top = list.slice()
					.sort(function (a, b) { return String(b.updated_at || '').localeCompare(String(a.updated_at || '')); })
					.slice(0, 5);
				setRecent(top);
			})
			.catch(function () { /* 忽略 */ });
		return undefined;
	}, []);

	function startFromText() {
		var value = text.trim();
		if (!value) {
			dispatch(pushToast({ type: 'info', text: '先输入要练习的文字。' }));
			return;
		}
		dispatch(setContent(value));
	}

	/* 场景卡 = 一次 applyFields（单步撤销），模式与内容同快照迁移 */
	function useSample(sample) {
		dispatch(applyFields({ fields: { Mode: sample.mode, Content: sample.text, Title: sample.name } }));
	}

	/* 打开本机 txt / md：读回复原文件名写入工作区，内容 + 标题一并落 store */
	function onPickFile(e) {
		var file = e.target.files && e.target.files[0];
		e.target.value = '';
		if (!file) return;
		var reader = new FileReader();
		reader.onload = function () {
			var content = String(reader.result || '');
			var title = sanitizeFileName(file.name).replace(TEXT_EXT_RE, '');
			dispatch(setContent(content));
			dispatch(setField({ key: 'Title', value: title }));
			sharedClient().writeFile({ path: savePathOf(file.name), content: content })
				.then(function () { dispatch(pushToast({ type: 'success', text: '已打开「' + title + '」。' })); })
				.catch(function () { /* 浏览器 mock 之外的环境忽略 */ });
		};
		reader.onerror = function () {
			dispatch(pushToast({ type: 'error', text: '打开失败：无法读取文件。' }));
		};
		reader.readAsText(file, 'utf-8');
	}

	/* 最近使用点击 = 读回内容 + 标题 */
	function openRecent(doc) {
		sharedClient().readFile(doc.path)
			.then(function (f) {
				dispatch(setContent(String(f.content == null ? '' : f.content)));
				dispatch(setField({ key: 'Title', value: doc.title }));
				dispatch(pushToast({ type: 'success', text: '已打开「' + doc.title + '」。' }));
			})
			.catch(function (err) {
				dispatch(pushToast({ type: 'error', text: '打开失败：' + (err && err.message ? err.message : err) }));
			});
	}

	return (
		<div className="rp-empty rp-ui rp-ui-start no-print">
			<div className="rp-ui-start-head">
				<p className="rp-ui-start-title">开始制作字帖</p>
				<p className="rp-ui-start-sub">输入文字立即排好版；默认田字格 · 楷体 · A4，样式随时可调</p>
			</div>

			<div className="rp-ui-start-input">
				<label htmlFor="startInput" className="rp-ui-sr-only">字帖内容</label>
				<textarea
					id="startInput"
					rows={2}
					value={text}
					placeholder="输入要练习的文字，如：春眠不觉晓，处处闻啼鸟"
					onChange={function (e) { setText(e.target.value); }}
					onKeyDown={function (e) {
						if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); startFromText(); }
					}}
				/>
				<Button onClick={startFromText} title="把输入的文字排成字帖（Enter）" variant="primary">
					开始制作
				</Button>
			</div>

			<div className="rp-ui-start-cards">
				<button type="button" className="rp-ui-start-card" onClick={function () { useSample(HANZI_SAMPLE); }}
					title={'填入示例：' + HANZI_SAMPLE.name}>
					<span className="rp-ui-start-card-title">写一段话</span>
					<span className="rp-ui-start-card-desc">{HANZI_SAMPLE.name} · {HANZI_SAMPLE.cat}</span>
				</button>
				<button type="button" className="rp-ui-start-card" onClick={function () { useSample(STROKE_SAMPLE); }}
					title={'填入示例：' + STROKE_SAMPLE.name}>
					<span className="rp-ui-start-card-title">笔画入门</span>
					<span className="rp-ui-start-card-desc">{STROKE_SAMPLE.text}</span>
				</button>
				<FilePickButton className="rp-ui-start-card rp-ui-start-card-file"
					accept=".txt,.md,.markdown,text/plain,text/markdown"
					title="选择本机 txt / md 文件，打开为字帖"
					onChange={onPickFile}>
					<span className="rp-ui-start-card-title">打开 txt</span>
					<span className="rp-ui-start-card-desc">导入本机文本</span>
				</FilePickButton>
			</div>

			{recent.length ? (
				<div className="rp-ui-start-recent">
					<p className="rp-ui-start-recent-title">最近使用</p>
					<ul className="rp-ui-start-recent-list">
						{recent.map(function (doc) {
							return (
								<li key={doc.id}>
									<button type="button" className="rp-ui-start-recent-item" onClick={function () { openRecent(doc); }}
										title={'打开 ' + doc.path}>
										<span className="rp-ui-start-recent-name">{doc.title}</span>
										<span className="rp-ui-start-recent-time">{compactTime(doc.updated_at)}</span>
									</button>
								</li>
							);
						})}
					</ul>
				</div>
			) : null}
		</div>
	);
}
