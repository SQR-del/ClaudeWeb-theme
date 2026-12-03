# Claude Desktop Theme

[中文](#中文) · [English](#english)

---

## 中文

一个 [ClaudeWeb](https://github.com/isAlexYoung/ClaudeWeb) 插件：让 ClaudeWeb 的样子和用法接近 Claude 桌面版（Claude Desktop），聊天模式和代码模式分别复刻 Desktop 的 Chat 页和 Code 页。

> 非官方插件，与 Anthropic 没有任何关联，也没有得到其认可。Claude 是 Anthropic 的商标。

### 改了什么

| ClaudeWeb | 对应 Desktop | 变化 |
| --- | --- | --- |
| 聊天模式 | Chat 页 | 一行输入框，只有文字和 ↵ 发送键；「+」、语音输入和「Claude 是 AI，可能会犯错。」在下一行，模型和模式在其右侧；对话里的占位文字是「回复」；回复下方不显示模型名和时间 |
| 代码模式 | Code 页 | 一行卡片，「+」在左、语音输入在右；有草稿时才出现陶土色发送按钮；右侧栏按 Desktop 排版：「环境」一组，分隔线下是上下文用量和分类明细 |

两种模式共用：
- **配色**：默认是经典的 Claude 米色。页面 `#FAF9F5`、侧边栏 `#F5F4ED`、消息气泡 `#F0EEE6`、深色模式 `#262624`。设置里可以换成 Desktop 较新的微暖灰或中性灰。
- **尺寸**：贴边、行高 32px 的侧边栏，44px 的标题栏，48rem 宽的对话栏，15px 正文（中文行高 24px），12px 圆角的消息气泡。
- **代码与表格**：Desktop 风格的行内代码、代码块和表格。
- **明暗**：跟随 ClaudeWeb 的主题，「暖白」和「浅色」对应 Desktop 浅色，「深色」对应 Desktop 深色。

### 加上的 Desktop 功能

- **拖动侧边栏里的会话**：
  - 拖到「置顶」：置顶，或调整置顶的顺序。
  - 拖进某个分区：移到该分区，或在分区里调整顺序（聊天模式）。
  - 拖回「最近」：取消置顶，或移出分区。
  - 还没有置顶的会话时，拖动过程中会出现「拖到这里置顶」的区域。
  - 用鼠标直接拖，触屏长按后拖，按 Esc 取消。
  - 改动走 ClaudeWeb 自己的状态和保存逻辑，会保存在服务器上。
- **语音输入**：麦克风按钮，用的是浏览器的语音识别。Chrome 会把声音发给 Google 的语音服务，Edge 发给微软的。
- **朗读**：每条回复下面有喇叭按钮，用系统自带的语音朗读。
- **前进 / 后退按钮**。
- **长会话也能开侧边聊天**：ClaudeWeb 会把整段会话（包括所有工具输出）作为侧边聊天的上下文发给服务器，超过 200 万字符就无法创建。插件会在发送前精简：先截短工具输出和思考过程，还不够再省略最早的消息，并弹出提示告诉你。
- **右侧栏按 Desktop 排版**：
  - 「环境」一组：服务器、项目文件夹，以及 ClaudeWeb 的记忆、连接器、侧边聊天（点开即可展开）。
  - 分隔线下面是「上下文」：「已使用 36%」和「36.1万 / 100万」、细的分段彩色条；分类按大小排列，缓冲区和可用空间、延迟加载的工具各成一组；最后是可展开的 MCP 工具和记忆文件列表。数字用 Desktop 的写法（中文界面用「万」）。
  - 代码模式下上下文明细默认展开。设置里可以关掉这套排版。

分类明细的数据来自 ClaudeWeb（Claude CLI 返回后才有）。Desktop 的 Remote Control、自动压缩阈值、「指令」、点赞 / 点踩、语音对话模式和分享，插件做不到。

### 安装

需要支持插件 API v2 的 ClaudeWeb（在 2.3.16 上测试过）。插件不需要构建。

- **从 ClaudeWeb 安装**：打开「设置 → 插件」，在输入框里粘贴 `https://github.com/SQR-del/ClaudeWeb-theme`，点「安装」。插件会装到 `~/.claude-code-ui/plugins/ClaudeWeb-theme`。以后点「从 git 拉取最新内容」即可更新，你放进 `fonts/` 的字体会保留。
- **手动安装**：

  ```bash
  git clone https://github.com/SQR-del/ClaudeWeb-theme ~/.claude-code-ui/plugins/ClaudeWeb-theme
  ```

  然后刷新页面。

### 设置

「设置 → 插件 → Claude Desktop Theme → 打开面板」，可以调整：
- 配色、回复字体、侧边栏样式、正文字号；
- 上面每个附加功能的开关；
- 是否隐藏输入框旁的像素小动物。

### 字体

仓库里不带字体。Claude Desktop 用的是 Anthropic 自己的字体，不在这里分发。插件默认使用 ClaudeWeb 自带的 Inter 和 Source Serif 4。如果你有权使用别的字体，可以放进插件文件夹里的 `fonts/`（例如 `~/.claude-code-ui/plugins/ClaudeWeb-theme/fonts/`），文件名见 [fonts/README.md](fonts/README.md)。

### 已知限制

- 插件依赖 ClaudeWeb 的页面结构（CSS 类名），ClaudeWeb 更新后部分样式可能需要跟着调整。
- 拖动会话依赖 ClaudeWeb 内部的 React 数据结构。找不到时会提示「没能移动这个会话」，不会改动任何数据。
- 语音输入需要 Chrome 或 Edge。朗读需要系统里装有对应语言的语音。

### 关闭和卸载

- **关闭**：在「设置 → 插件」里关掉开关。
- **页面打不开时**：在 ClaudeWeb 地址后加 `?safe-plugins=1`，可以先暂停所有插件再进去关掉它。
- **卸载**：在插件设置里卸载，或删除插件文件夹。

### 许可

[MIT](LICENSE)。界面图标来自 [Lucide](https://lucide.dev)，见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

---

## English

A [ClaudeWeb](https://github.com/isAlexYoung/ClaudeWeb) plugin that makes ClaudeWeb look and work like the Claude desktop app, with a separate replica for each of its two tabs.

> Unofficial. Not affiliated with or endorsed by Anthropic. Claude is a trademark of Anthropic.

### What changes

| ClaudeWeb | Claude Desktop | What changes |
| --- | --- | --- |
| Chat mode | Chat tab | One-row box with only the text and a ↵ send key; "+", dictation and "Claude is AI and can make mistakes." on the row below, model and mode on its right; "Reply" placeholder; no model name or time under replies |
| Code mode | Code tab | One-row card with "+" inside on the left and dictation on the right; the clay send button appears only once you type; the right panel laid out as in Desktop: an Environment group, then context usage and its breakdown |

Shared by both modes:
- **Palette**: the classic Claude cream by default (`#FAF9F5` page, `#F5F4ED` sidebar, `#F0EEE6` bubbles, `#262624` in dark mode). The settings offer Desktop's newer subtle warm greys or its neutral greys instead.
- **Sizes**: an attached sidebar with 32px rows, a 44px title bar, a 48rem transcript column, 15px text (24px line height for Chinese) and 12px-radius message bubbles.
- **Code and tables**: Desktop-style inline code, code blocks and tables.
- **Light and dark**: it follows ClaudeWeb's theme switch. Warm and Light map to Desktop light; Dark maps to Desktop dark.

### Desktop features it adds

- **Drag conversations in the sidebar**:
  - Drop one on Pinned to pin it or reorder the pins.
  - Drop it on a section (Chat mode) to move it there or reorder that section.
  - Drop it back on Recents to unpin it or take it out of its section.
  - With nothing pinned, a "Drop here to pin" area appears while you drag.
  - Drag with the mouse directly; on touch, hold and then drag. Esc cancels.
  - Changes go through ClaudeWeb's own state and save path, so they are stored on the server.
- **Dictation**: a microphone button using the browser's speech recognition. Chrome sends audio to Google's speech service; Edge sends it to Microsoft's.
- **Read aloud**: a speaker button under each reply, using the system's voices.
- **Back and forward buttons**.
- **Side chats in long sessions**: ClaudeWeb sends the whole conversation (every tool output included) as a side chat's context, and its server refuses more than 2,000,000 characters. The plugin trims it on the way out (tool output and thinking first, then the oldest messages) and tells you when it did.
- **The right panel laid out as in Desktop**:
  - An Environment group: the server, the project folder, and ClaudeWeb's memory, connectors and side chats as rows that expand in place.
  - Below a divider, Context: "36% used" with "361k / 1M", a thin stacked bar, the categories largest first, then the buffer and free space and the deferred tools as their own groups, then expandable MCP tools and memory files lists.
  - In Code mode the context details open by default. The layout can be switched off in the settings.

The breakdown data comes from ClaudeWeb (once the Claude CLI reports it). A plugin cannot add Remote Control, the auto-compact threshold, Instructions, thumbs up/down, voice mode or Share.

### Install

You need a ClaudeWeb with plugin API v2 (tested with 2.3.16). There is no build step.

- **From ClaudeWeb**: open Settings → Plugins, paste `https://github.com/SQR-del/ClaudeWeb-theme` and press Install. It is installed to `~/.claude-code-ui/plugins/ClaudeWeb-theme`. "Pull latest from git" updates it later and keeps any fonts you put in `fonts/`.
- **By hand**:

  ```bash
  git clone https://github.com/SQR-del/ClaudeWeb-theme ~/.claude-code-ui/plugins/ClaudeWeb-theme
  ```

  Then reload the page.

### Settings

Settings → Plugins → Claude Desktop Theme → Open Panel lets you change:
- the palette, reply font, sidebar style and text size;
- a switch for each added feature;
- whether to hide the pixel pet by the composer.

### Fonts

No fonts are included. Claude Desktop uses Anthropic's own typefaces, which are not distributed here. By default the plugin uses the Inter and Source Serif 4 that ClaudeWeb ships. If you have the right to use other fonts, put them in the plugin folder's `fonts/` (for example `~/.claude-code-ui/plugins/ClaudeWeb-theme/fonts/`) under the names listed in [fonts/README.md](fonts/README.md).

### Known limits

- It relies on ClaudeWeb's markup (CSS class names), so a ClaudeWeb update may need matching style changes.
- Dragging conversations relies on ClaudeWeb's internal React state. If that cannot be found, it says so and changes nothing.
- Dictation needs Chrome or Edge. Read aloud needs a system voice for the reply's language.

### Turning it off and removing it

- **Turn it off**: use the switch in Settings → Plugins.
- **If the page will not load**: open ClaudeWeb with `?safe-plugins=1` to pause all plugins, then turn this one off.
- **Remove it**: uninstall it from the plugin settings, or delete the plugin's folder.

### License

[MIT](LICENSE). The interface icons come from [Lucide](https://lucide.dev); see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
