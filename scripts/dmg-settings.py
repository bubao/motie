# =============================================================================
# dmg-settings.py — 墨帖 · motie dmgbuild 视觉与布局配置
#
# 以 Apple 官方 .DS_Store 规范直接注入 Finder 布局：背景图 / 窗口尺寸 /
# 图标槽位。仅在检测到 dmgbuild 时由 macos-dmg.sh 优先路径使用。
# =============================================================================

import os

# Volume format（高压缩只读 UDZO 镜像）
format = 'UDZO'

# Volume name
volume_name = defines.get('volume_name', 'Motie')

# Files to copy
files = [defines['app_path']]

# Symlinks to create
symlinks = {'Applications': '/Applications'}

# Custom volume icon（应用包内 AppIcon.icns，存在时启用）
if 'icns_path' in defines and os.path.isfile(defines['icns_path']):
    icon = defines['icns_path']
    badge_icon = defines['icns_path']

# Background image
background = defines['bg_path']

# Window positioning（居中卡片式窗口）
window_rect = ((280, 180), (660, 400))

# View options（极简：隐藏工具栏 / 状态栏 / 路径栏）
default_view = 'icon-view'
view = {
    'show_toolbar': False,
    'show_statusbar': False,
    'show_pathbar': False,
    'show_tab_target': False,
    'icon_size': 120,
    'text_size': 12,
}

# Icon placement（与背景图槽位对应）
app_name = os.path.basename(defines['app_path'])
icon_locations = {
    app_name: (165, 195),
    'Applications': (495, 195),
}
