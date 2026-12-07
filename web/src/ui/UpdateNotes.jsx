import React from 'react';

/* 轻量 markdown 渲染（不引依赖）：标题 / 列表 / 代码块 / 段落 + 行内粗体与链接。
 * notes 来自 GitHub Release 文本，一律构造 React 元素渲染（不用 innerHTML），按不可信内容处理。 */

function renderInline(text, prefix) {
	var nodes = [];
	var rest = String(text);
	var guard = 0;
	while (rest && guard++ < 1000) {
		var boldIdx = rest.indexOf('**');
		var linkMatch = rest.match(/\[[^\]]+\]\([^)]+\)/);
		var linkIdx = linkMatch ? rest.indexOf(linkMatch[0]) : -1;
		if (linkIdx !== -1 && (boldIdx === -1 || linkIdx < boldIdx)) {
			if (linkIdx > 0) nodes.push(rest.slice(0, linkIdx));
			nodes.push(
				<a key={prefix + '-l' + nodes.length} href={linkMatch[0].slice(linkMatch[0].indexOf('(') + 1, -1)} target="_blank" rel="noopener noreferrer">
					{linkMatch[0].slice(1, linkMatch[0].indexOf(']'))}
				</a>
			);
			rest = rest.slice(linkIdx + linkMatch[0].length);
			continue;
		}
		if (boldIdx !== -1) {
			var end = rest.indexOf('**', boldIdx + 2);
			if (end !== -1) {
				if (boldIdx > 0) nodes.push(rest.slice(0, boldIdx));
				nodes.push(<strong key={prefix + '-b' + nodes.length}>{rest.slice(boldIdx + 2, end)}</strong>);
				rest = rest.slice(end + 2);
				continue;
			}
		}
		break;
	}
	if (rest) nodes.push(rest);
	return nodes;
}

/* UpdateNotes：把 release notes 渲染为结构化块；空 notes 返回 null。 */
export function UpdateNotes({ notes }) {
	if (!notes) return null;
	var lines = String(notes).replace(/\r\n?/g, '\n').split('\n');
	var blocks = [];
	var para = [];
	var list = [];
	var code = null;

	function pushPara() {
		if (!para.length) return;
		blocks.push(<p key={'p' + blocks.length}>{renderInline(para.join(' '), 'p' + blocks.length)}</p>);
		para = [];
	}
	function pushList() {
		if (!list.length) return;
		var items = list.slice();
		list = [];
		blocks.push(
			<ul key={'u' + blocks.length}>
				{items.map(function (it, j) { return <li key={j}>{renderInline(it, 'u' + blocks.length + '-' + j)}</li>; })}
			</ul>
		);
	}

	lines.forEach(function (raw) {
		if (code) {
			if (raw.trim().indexOf('```') === 0) {
				var body = code.join('\n');
				code = null;
				blocks.push(<pre key={'c' + blocks.length} className="rp-update-code"><code>{body}</code></pre>);
			} else {
				code.push(raw);
			}
			return;
		}
		var line = raw.trim();
		if (!line) { pushPara(); pushList(); return; }
		if (line.indexOf('```') === 0) { pushPara(); pushList(); code = []; return; }
		var hm = line.match(/^(#{1,6})\s+(.*)$/);
		if (hm) {
			pushPara(); pushList();
			blocks.push(hm[1].length <= 2
				? <h2 key={'h' + blocks.length}>{renderInline(hm[2], 'h' + blocks.length)}</h2>
				: <h3 key={'h' + blocks.length}>{renderInline(hm[2], 'h' + blocks.length)}</h3>);
			return;
		}
		var lm = line.match(/^[-*+]\s+(.*)$/);
		if (lm) { pushPara(); list.push(lm[1]); return; }
		var nm = line.match(/^\d+[.)]\s+(.*)$/);
		if (nm) { pushPara(); list.push(nm[1]); return; }
		pushList();
		para.push(line);
	});
	pushPara(); pushList();
	if (code) blocks.push(<pre key={'c' + blocks.length} className="rp-update-code"><code>{code.join('\n')}</code></pre>);
	return <div className="rp-update-notes">{blocks}</div>;
}
