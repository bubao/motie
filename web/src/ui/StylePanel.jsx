/**
 * 样式面板（M3）：五组折叠 + 常用/进阶分层。
 * - 整体风格（默认展开）：练习方式画廊（四选一大缩略图）→ 常用版式字段 → 外观预设 →
 *   快捷形态（原内容页，一键套用一组版式字段；S1 归位，见 doc/decision-log.md）；
 *   「进阶模板与参数」折叠保留全部模板键与描红/重复参数直调（存储键不变）。
 * - 字格 / 文字：默认折叠，功能与旧组件一致（控件级换装归 M7）。
 * - 页面与元信息：纸张 / 边距 / 页眉页脚 + 姓名 / 日期 / 页码 / 落款等纸面字段
 *   （原输出页元信息组迁入，同属外观）。
 * 折叠状态按 `zitie.group-collapsed.<key>` 跨会话记忆（Group persistKey）。
 */
import React from 'react';
import { Group } from './Group.jsx';
import { PracticeGallery } from './style/PracticeGallery.jsx';
import { LayoutFields } from './style/LayoutFields.jsx';
import { TemplateAdvanced } from './style/TemplateAdvanced.jsx';
import { GridPanel } from '../GridPanel.jsx';
import { TextPanel } from '../TextPanel.jsx';
import { PageGroup } from '../PageGroup.jsx';
import { PresetGroup } from '../PresetGroup.jsx';
import { FontManager } from '../FontManager.jsx';
	import { MetaFields } from './MetaFields.jsx';
	import { QuickForms } from './style/QuickForms.jsx';

export function StylePanel({ activeCols, colsMax, colsValue, isRepeat, gapMm, gridMm }) {
	return (
		<div className="rp-ui rp-ui-style">
			<Group title="整体风格" subtitle="练习方式 · 每行格数 · 段落节奏" defaultCollapsed={false} persistKey="style-main">
				<PracticeGallery activeCols={activeCols} />
				<LayoutFields
					activeCols={activeCols}
					colsMax={colsMax}
					colsValue={colsValue}
					isRepeat={isRepeat}
					gapMm={gapMm}
				/>
				<PresetGroup />
				{/* 快捷形态：版式字段的一键套用，归版式语义（原在内容页） */}
				<QuickForms />
				<Group title="进阶模板与参数" subtitle="全部模板键与描红参数直调" defaultCollapsed={true} persistKey="style-advanced">
					<TemplateAdvanced />
				</Group>
			</Group>
			<Group title="字格" subtitle="田字格 / 米字格等样式与颜色" defaultCollapsed={true} persistKey="style-grid">
				<GridPanel gridMm={gridMm} />
			</Group>
			<Group title="文字" subtitle="字体 · 颜色 · 拼音辅助" defaultCollapsed={true} persistKey="style-text">
				<TextPanel />
				<FontManager />
			</Group>
			<Group title="页面与元信息" subtitle="纸张 · 边距 · 页眉页脚 · 姓名日期页码落款" defaultCollapsed={true} persistKey="style-page">
				<PageGroup />
				{/* 姓名/日期/页码/落款 = 纸面外观，随版式走（原在输出页） */}
				<MetaFields />
			</Group>
		</div>
	);
}
