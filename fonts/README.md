# fonts/

本仓库不包含任何字体文件。把**你有权使用**的 WOFF2 字体按下表的文件名放进这个文件夹，插件就会用它们；缺少的部分退回 ClaudeWeb 自带的 Inter / Source Serif 4 和系统等宽字体。`.gitignore` 会把这里的字体排除在 git 之外，不要提交或公开它们。

This repository ships no font files. Put WOFF2 fonts **you have the right to use** in this folder under the names below and the plugin uses them; anything missing falls back to the Inter / Source Serif 4 that ClaudeWeb ships and the system monospace font. `.gitignore` keeps fonts here out of git; do not commit or publish them.

| 文件 File | 用途 Used for |
| --- | --- |
| `sans.woff2`, `sans-italic.woff2` | 界面和回复（无衬线）· interface and replies (sans) |
| `serif.woff2`, `serif-italic.woff2` | 回复字体选「衬线」时 · replies when the serif reply font is chosen |
| `mono.woff2`, `mono-italic.woff2` | 代码 · code |

- 插件先找 `sans.woff2`，有它才会加载其余文件。The plugin looks for `sans.woff2` first and loads the others only if it is there.
- 可变字体最合适：插件按 300–800 字重注册它们。Variable fonts work best: the plugin registers them for weights 300–800.
- 浏览器会把字体存进 Cache Storage（`claude-desktop-theme-fonts-2`）。换了文件后，清除这个网站的数据才会生效。The browser keeps the fonts in Cache Storage (`claude-desktop-theme-fonts-2`); after replacing a file, clear the site's data to pick it up.
- 加了字体以后刷新页面，「设置 → 插件 → Claude Desktop Theme」面板底部会显示是否已加载。After adding fonts, reload; the bottom of the plugin's settings panel shows whether they loaded.
