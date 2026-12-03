// Claude Desktop Theme — a ClaudeWeb plugin (plugin API v2).
//
// Makes ClaudeWeb look and behave like the Claude desktop app, with a separate
// replica for each of its two modes:
//   - ClaudeWeb Chat mode  -> Claude Desktop's Chat tab
//   - ClaudeWeb Code mode  -> Claude Desktop's Code tab
//
// Colours, sizes and spacing were measured from Claude Desktop 6.x (its classic
// warm palette and two newer grey ones). The look is one stylesheet injected
// through the host's style manager; Desktop features ClaudeWeb lacks
// (dictation, read aloud, back/forward, the Environment panel, dragging
// conversations) are small DOM additions kept alive by one MutationObserver.
// The overlay slot draws nothing; it only keeps the plugin active on every page.
//
// Fonts: none are bundled. WOFF2 files put in fonts/ (see fonts/README.md) are
// used when present; otherwise ClaudeWeb's own Inter / Source Serif 4 apply.

const VERSION = '2.6.0';
const FONT_CACHE = 'claude-desktop-theme-fonts';
const SETTINGS_KEY = 'settings.v2';

// Optional font files (not included); see fonts/README.md.
const FONTS = [
  { family: 'cdt-sans', file: 'fonts/sans.woff2', style: 'normal' },
  { family: 'cdt-sans', file: 'fonts/sans-italic.woff2', style: 'italic' },
  { family: 'cdt-serif', file: 'fonts/serif.woff2', style: 'normal' },
  { family: 'cdt-serif', file: 'fonts/serif-italic.woff2', style: 'italic' },
  { family: 'cdt-mono', file: 'fonts/mono.woff2', style: 'normal' },
  { family: 'cdt-mono', file: 'fonts/mono-italic.woff2', style: 'italic' },
];

const DEFAULTS = {
  palette: 'warm', // 'warm' (classic Claude cream) | 'subtle' (faintly warm greys) | 'neutral' (pure greys)
  replyFont: 'sans', // 'sans' (Desktop default "interface" face) | 'serif'
  sidebar: 'attached', // 'attached' (Desktop) | 'floating' (rounded card)
  textSize: 15, // Desktop transcript size in px
  hideClawd: true, // Desktop has no pixel pet by the composer
  dictation: true,
  readAloud: true,
  navButtons: true,
  environment: true,
  expandContext: true,
  dragSessions: true, // drag conversations in the sidebar
  panelLayout: true, // right panel laid out as in Desktop: Environment group, context breakdown
  sideChatFit: true, // long sessions can still open side chats (context trimmed to ClaudeWeb's limit)
};
const FEATURE_KEYS = ['hideClawd', 'dictation', 'readAloud', 'navButtons', 'environment', 'expandContext', 'dragSessions', 'panelLayout', 'sideChatFit'];

const state = {
  api: null,
  settings: { ...DEFAULTS },
  faces: [],
  fontStatus: 'idle', // idle | loading | loaded | missing | failed
  fontListeners: new Set(),
  lastCss: null,
};

// ---------------------------------------------------------------- settings

function sanitize(raw) {
  const s = { ...DEFAULTS };
  if (raw && typeof raw === 'object') {
    if (raw.palette === 'warm' || raw.palette === 'subtle' || raw.palette === 'neutral') s.palette = raw.palette;
    if (raw.replyFont === 'serif' || raw.replyFont === 'sans') s.replyFont = raw.replyFont;
    if (raw.sidebar === 'floating' || raw.sidebar === 'attached') s.sidebar = raw.sidebar;
    const size = Number(raw.textSize);
    if (Number.isFinite(size) && size >= 13 && size <= 19) s.textSize = Math.round(size);
    for (const k of FEATURE_KEYS) if (typeof raw[k] === 'boolean') s[k] = raw[k];
  }
  return s;
}

function loadSettings(api) {
  try {
    return sanitize(api.storage.get(SETTINGS_KEY));
  } catch {
    return { ...DEFAULTS };
  }
}

function saveSettings(api, settings) {
  try {
    api.storage.set(SETTINGS_KEY, settings);
  } catch {
    /* storage unavailable: the choice lasts until the page reloads */
  }
}

function uiLocale() {
  const l = state.api?.context?.locale || document.documentElement.lang || navigator.language || 'en';
  return /^zh/i.test(l) ? 'zh' : 'en';
}

function prefersCjk() {
  const langs = [state.api?.context?.locale, document.documentElement.lang, ...(navigator.languages || [])];
  return langs.some((l) => typeof l === 'string' && /^(zh|ja|ko)\b/i.test(l));
}

// ------------------------------------------------------------------ strings

const STRINGS = {
  zh: {
    back: '后退',
    forward: '前进',
    dictate: '语音输入',
    dictateStop: '停止语音输入',
    dictateUnsupported: '这个浏览器不支持语音输入，请用 Chrome 或 Edge。',
    micDenied: '麦克风权限被拒绝。请在浏览器地址栏允许麦克风后再试。',
    micNetwork: '连不上浏览器的语音识别服务（Chrome 需要能访问 Google 的语音服务）。',
    micNoSpeech: '没有听到声音。',
    micNoDevice: '找不到麦克风。',
    micError: (c) => `语音输入出错：${c}`,
    readAloud: '朗读',
    stopReading: '停止朗读',
    speakNoVoice: '朗读失败：这台设备上没有可用的系统语音（Windows 可在「设置 → 时间和语言 → 语音」里添加中文语音）。',
    speakError: (c) => `朗读失败：${c}`,
    env: '环境',
    server: '服务器',
    disclaimer: 'Claude 是 AI，可能会犯错。',
    reply: '回复',
    dropToPin: '拖到这里置顶',
    dragFailed: '没能移动这个会话：当前版本的 ClaudeWeb 不支持这个操作。',
    sideChatTrimmed: '会话太长，侧边聊天带上的是精简后的上下文（工具输出已截短）。',
    sideChatTrimmedOld: (n) => `会话太长，侧边聊天带上的是精简后的上下文：工具输出已截短，最早的 ${n} 条消息已省略。`,
  },
  en: {
    back: 'Back',
    forward: 'Forward',
    dictate: 'Dictate',
    dictateStop: 'Stop dictation',
    dictateUnsupported: 'This browser has no speech recognition. Use Chrome or Edge.',
    micDenied: 'Microphone access was blocked. Allow it in the address bar and try again.',
    micNetwork: 'The browser could not reach its speech recognition service.',
    micNoSpeech: 'No speech was heard.',
    micNoDevice: 'No microphone was found.',
    micError: (c) => `Dictation failed: ${c}`,
    readAloud: 'Read aloud',
    stopReading: 'Stop reading',
    speakNoVoice: 'Could not read aloud: this device has no system voice installed.',
    speakError: (c) => `Could not read aloud: ${c}`,
    env: 'Environment',
    server: 'Server',
    disclaimer: 'Claude is AI and can make mistakes.',
    reply: 'Reply',
    dropToPin: 'Drop here to pin',
    dragFailed: 'Could not move this conversation in this version of ClaudeWeb.',
    sideChatTrimmed: 'This conversation is long, so the side chat got a trimmed context (tool output shortened).',
    sideChatTrimmedOld: (n) => `This conversation is long, so the side chat got a trimmed context: tool output shortened and the ${n} oldest messages left out.`,
  },
};
const L = () => STRINGS[uiLocale()];

// --------------------------------------------------------------- the look

const ICON_PLUS = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.6' stroke-linecap='round'%3E%3Cpath d='M12 5v14M5 12h14'/%3E%3C/svg%3E\")";
const maskIcon = (paths) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'>${paths}</svg>`)}")`;
const ICON_PLUG = maskIcon("<path d='M12 22v-5'/><path d='M9 8V2'/><path d='M15 8V2'/><path d='M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z'/>");
const ICON_CHAT = maskIcon("<path d='M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'/>");
const ICON_BRAIN = maskIcon("<path d='M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z'/><path d='M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z'/><path d='M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4'/><path d='M17.599 6.5a3 3 0 0 0 .399-1.375'/><path d='M6.003 5.125A3 3 0 0 0 6.401 6.5'/><path d='M3.477 10.896a4 4 0 0 1 .585-.396'/><path d='M19.938 10.5a4 4 0 0 1 .585.396'/><path d='M6 18a4 4 0 0 1-1.967-.516'/><path d='M19.967 17.484A4 4 0 0 1 18 18'/>");
const ICON_CHEVRON = maskIcon("<path d='m9 18 6-6-6-6'/>");
const ICON_RETURN ="url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 4v7a4 4 0 0 1-4 4H4'/%3E%3Cpath d='m9 10-5 5 5 5'/%3E%3C/svg%3E\")";

// Three palettes, measured from Claude Desktop:
//   warm    - the classic Claude cream (#FAF9F5 page, warm greys)
//   subtle  - the newer greys with a faint warm tint
//   neutral - the pure greys of the newest look
const PALETTES = {
  warm: {
    light: {
      page: '#faf9f5', sidebar: '#f5f4ed', sidebarFloating: '#f5f4ed', raised: '#ffffff',
      text: '#141413', text2: '#5f5e5a', text3: '#8b8a84',
      hover: 'rgb(31 30 29 / 6%)', selected: 'rgb(31 30 29 / 10%)', line: 'rgb(31 30 29 / 11%)', lineStrong: 'rgb(31 30 29 / 13%)',
      border: 'rgb(31 30 29 / 10%)', bubble: '#f0eee6', codeInline: 'rgb(31 30 29 / 6%)', codeBg: '#f5f4ed', scroll: 'rgb(31 30 29 / 22%)',
      thumb: '#ffffff', thumbShadow: '0 1px 2px rgb(31 30 29 / 8%), 0 0 0 .5px rgb(31 30 29 / 12%)',
      composerShadow: '0 4px 20px rgb(0 0 0 / 3.5%), 0 0 0 1px rgb(31 30 29 / 13%)',
      composerShadowFocus: '0 4px 20px rgb(0 0 0 / 5%), 0 0 0 1px rgb(31 30 29 / 24%)',
      popShadow: '0 8px 24px rgb(31 30 29 / 12%), 0 2px 6px rgb(31 30 29 / 8%), 0 0 0 .5px rgb(31 30 29 / 14%)',
      cardShadow: '0 0 0 1px rgb(31 30 29 / 8%), 0 4px 24px rgb(31 30 29 / 5%)',
      workspace: { panel: '#f4f2e9', bubble: '#eeece2', hover: '#e8e6db', line: '#dedcd0' },
      hsl: {
        background: '48 33.3% 97.1%', foreground: '60 2.6% 7.6%', card: '0 0% 100%', popover: '0 0% 100%',
        primary: '60 2.6% 7.6%', primaryFg: '0 0% 100%', secondary: '52.5 28.6% 94.5%', muted: '48 25% 92.2%',
        mutedFg: '48 2.7% 36.3%', destructive: '0 56.2% 45.4%', destructiveFg: '0 0% 100%', border: '48 7.9% 87.6%', ring: '211.8 75.1% 51.2%',
      },
    },
    dark: {
      page: '#262624', sidebar: '#1f1e1d', sidebarFloating: '#1f1e1d', raised: '#30302e',
      text: '#faf9f5', text2: '#a6a49b', text3: '#8a8880',
      hover: 'rgb(250 249 245 / 6%)', selected: 'rgb(250 249 245 / 10%)', line: 'rgb(222 220 209 / 12%)', lineStrong: 'rgb(222 220 209 / 15%)',
      border: 'rgb(222 220 209 / 10%)', bubble: '#141413', codeInline: 'rgb(250 249 245 / 8%)', codeBg: '#1f1e1d', scroll: 'rgb(250 249 245 / 22%)',
      thumb: 'rgb(250 249 245 / 10%)', thumbShadow: 'none',
      composerShadow: '0 4px 20px rgb(0 0 0 / 24%), inset 0 0 0 1px rgb(222 220 209 / 14%)',
      composerShadowFocus: '0 4px 20px rgb(0 0 0 / 28%), inset 0 0 0 1px rgb(222 220 209 / 24%)',
      popShadow: '0 8px 24px rgb(0 0 0 / 32%), 0 2px 6px rgb(0 0 0 / 20%), 0 0 0 .5px rgb(222 220 209 / 12%)',
      cardShadow: 'inset 0 0 0 1px rgb(222 220 209 / 8%), 0 4px 24px rgb(0 0 0 / 15%)',
      workspace: { panel: '#1f1e1d', bubble: '#30302e', hover: '#30302e', line: '#3c3c39' },
      hsl: {
        background: '60 2.7% 14.5%', foreground: '48 33.3% 97.1%', card: '60 2.1% 18.4%', popover: '60 2.1% 18.4%',
        primary: '48 33.3% 97.1%', primaryFg: '60 2.7% 14.5%', secondary: '60 2.1% 18.4%', muted: '60 2.1% 18.4%',
        mutedFg: '49.1 5.8% 62.9%', destructive: '0 67% 59.6%', destructiveFg: '60 2.7% 14.5%', border: '45 3.2% 24.3%', ring: '212.5 75.3% 62%',
      },
    },
  },
  subtle: {
    light: {
      page: '#fcfcfb', sidebar: '#f9f9f7', sidebarFloating: '#fcfcfb', raised: '#ffffff',
      text: '#131313', text2: '#6d6b67', text3: '#898781',
      hover: 'rgb(11 11 11 / 5%)', selected: 'rgb(11 11 11 / 8%)', line: 'rgb(11 11 11 / 9%)', lineStrong: 'rgb(11 11 11 / 11%)',
      border: 'rgb(11 11 11 / 8%)', bubble: 'rgb(11 11 11 / 5%)', codeInline: 'rgb(11 11 11 / 5%)', codeBg: '#f6f6f4', scroll: 'rgb(11 11 11 / 22%)',
      thumb: '#ffffff', thumbShadow: '0 1px 2px rgb(11 11 11 / 8%), 0 0 0 .5px rgb(11 11 11 / 10%)',
      composerShadow: '0 4px 20px rgb(11 11 11 / 3.5%), 0 0 0 1px rgb(11 11 11 / 11%)',
      composerShadowFocus: '0 4px 20px rgb(11 11 11 / 5%), 0 0 0 1px rgb(11 11 11 / 20%)',
      popShadow: '0 8px 24px rgb(11 11 11 / 12%), 0 2px 6px rgb(11 11 11 / 8%), 0 0 0 .5px rgb(11 11 11 / 12%)',
      cardShadow: '0 0 0 1px rgb(11 11 11 / 6%), 0 4px 24px rgb(11 11 11 / 4%)',
      // ClaudeWeb's own warm workspace colours (cards, hovers, rules), kept as in v1
      workspace: { panel: '#f4f2e9', bubble: '#eeece2', hover: '#e8e6db', line: '#dedcd0' },
      hsl: {
        background: '60 14.3% 98.6%', foreground: '0 0% 7.5%', card: '0 0% 100%', popover: '0 0% 100%',
        primary: '0 0% 7.5%', primaryFg: '0 0% 100%', secondary: '60 11.1% 94.7%', muted: '60 3.2% 93.9%',
        mutedFg: '40 2.8% 41.6%', destructive: '0 61.3% 52.4%', destructiveFg: '0 0% 100%', border: '60 2% 90%', ring: '211.8 75.1% 51.2%',
      },
    },
    dark: {
      page: '#151515', sidebar: '#111111', sidebarFloating: '#111111', raised: '#20201f',
      text: '#f0efec', text2: '#a5a49a', text3: '#898781',
      hover: 'rgb(255 255 255 / 6%)', selected: 'rgb(255 255 255 / 10%)', line: 'rgb(255 255 255 / 9%)', lineStrong: 'rgb(255 255 255 / 11%)',
      border: 'rgb(255 255 255 / 8%)', bubble: 'rgb(255 255 255 / 5%)', codeInline: 'rgb(255 255 255 / 7%)', codeBg: '#111111', scroll: 'rgb(255 255 255 / 22%)',
      thumb: 'rgb(255 255 255 / 10%)', thumbShadow: 'none',
      composerShadow: '0 4px 20px rgb(0 0 0 / 24%), inset 0 0 0 1px rgb(255 255 255 / 8%)',
      composerShadowFocus: '0 4px 20px rgb(0 0 0 / 28%), inset 0 0 0 1px rgb(255 255 255 / 16%)',
      popShadow: '0 8px 24px rgb(0 0 0 / 32%), 0 2px 6px rgb(0 0 0 / 20%), 0 0 0 .5px rgb(255 255 255 / 8%)',
      cardShadow: 'inset 0 0 0 1px rgb(255 255 255 / 6%), 0 4px 24px rgb(11 11 11 / 8%)',
      workspace: null, // ClaudeWeb's dark workspace colours already lean warm
      hsl: {
        background: '0 0% 8.2%', foreground: '45 11.8% 93.3%', card: '60 2% 10%', popover: '60 1.6% 12.4%',
        primary: '45 11.8% 93.3%', primaryFg: '0 0% 8.2%', secondary: '0 0% 12.9%', muted: '0 0% 12.9%',
        mutedFg: '54.5 5.8% 62.5%', destructive: '0 71.1% 66.1%', destructiveFg: '0 0% 8.2%', border: '0 0% 16.5%', ring: '212.5 75.3% 62%',
      },
    },
  },
  neutral: {
    light: {
      page: '#ffffff', sidebar: '#fafafa', sidebarFloating: '#ffffff', raised: '#ffffff',
      text: 'rgb(0 0 0 / 90%)', text2: 'rgb(0 0 0 / 60%)', text3: 'rgb(0 0 0 / 47%)',
      hover: 'rgb(0 0 0 / 5%)', selected: 'rgb(0 0 0 / 10%)', line: 'rgb(0 0 0 / 10%)', lineStrong: 'rgb(0 0 0 / 12%)',
      border: 'rgb(0 0 0 / 8%)', bubble: 'rgb(0 0 0 / 5%)', codeInline: 'rgb(0 0 0 / 5%)', codeBg: 'rgb(0 0 0 / 2.5%)', scroll: 'rgb(0 0 0 / 22%)',
      thumb: '#ffffff', thumbShadow: '0 1px 2px rgb(0 0 0 / 8%), 0 0 0 .5px rgb(0 0 0 / 10%)',
      composerShadow: '0 4px 20px rgb(0 0 0 / 3.5%), 0 0 0 1px rgb(0 0 0 / 12%)',
      composerShadowFocus: '0 4px 20px rgb(0 0 0 / 5%), 0 0 0 1px rgb(0 0 0 / 22%)',
      popShadow: '0 8px 24px rgb(0 0 0 / 12%), 0 2px 6px rgb(0 0 0 / 8%), 0 0 0 .5px rgb(0 0 0 / 12%)',
      cardShadow: '0 0 0 1px rgb(0 0 0 / 6%), 0 4px 24px rgb(0 0 0 / 4%)',
      workspace: 'tokens',
      hsl: {
        background: '0 0% 100%', foreground: '0 0% 10.2%', card: '0 0% 100%', popover: '0 0% 100%',
        primary: '0 0% 10.2%', primaryFg: '0 0% 100%', secondary: '0 0% 94.9%', muted: '0 0% 94.9%',
        mutedFg: '0 0% 40%', destructive: '359.6 69.6% 54.9%', destructiveFg: '0 0% 100%', border: '0 0% 90.2%', ring: '211.8 75.1% 51.2%',
      },
    },
    dark: {
      page: '#191919', sidebar: '#1f1f1f', sidebarFloating: '#1f1f1f', raised: '#303030',
      text: 'rgb(255 255 255 / 93%)', text2: 'rgb(255 255 255 / 57%)', text3: 'rgb(255 255 255 / 40%)',
      hover: 'rgb(255 255 255 / 7.5%)', selected: 'rgb(255 255 255 / 15%)', line: 'rgb(255 255 255 / 10%)', lineStrong: 'rgb(255 255 255 / 12%)',
      border: 'rgb(255 255 255 / 8%)', bubble: 'rgb(255 255 255 / 6%)', codeInline: 'rgb(255 255 255 / 7.5%)', codeBg: 'rgb(0 0 0 / 18%)', scroll: 'rgb(255 255 255 / 22%)',
      thumb: 'rgb(255 255 255 / 10%)', thumbShadow: 'none',
      composerShadow: '0 4px 20px rgb(0 0 0 / 25%), inset 0 0 0 1px rgb(255 255 255 / 8%)',
      composerShadowFocus: '0 4px 20px rgb(0 0 0 / 30%), inset 0 0 0 1px rgb(255 255 255 / 16%)',
      popShadow: '0 8px 24px rgb(0 0 0 / 32%), 0 2px 6px rgb(0 0 0 / 20%), 0 0 0 .5px rgb(255 255 255 / 10%)',
      cardShadow: 'inset 0 0 0 1px rgb(255 255 255 / 6%), 0 4px 24px rgb(0 0 0 / 20%)',
      workspace: 'tokens',
      hsl: {
        background: '0 0% 9.8%', foreground: '0 0% 93.7%', card: '0 0% 12.2%', popover: '0 0% 18.8%',
        primary: '0 0% 93.7%', primaryFg: '0 0% 9.8%', secondary: '0 0% 16.5%', muted: '0 0% 16.5%',
        mutedFg: '0 0% 61.2%', destructive: '0 71.1% 66.1%', destructiveFg: '0 0% 9.8%', border: '0 0% 18.8%', ring: '211.2 81.3% 62.4%',
      },
    },
  },
};

function modeBlock(selector, scheme, t, s) {
  const floating = s.sidebar === 'floating';
  const h = t.hsl;
  let workspace = '';
  if (t.workspace === 'tokens') {
    workspace = `
  --workspace-sidebar: var(--cdt-sidebar);
  --workspace-panel: var(--cdt-page);
  --workspace-bubble: var(--cdt-bubble);
  --workspace-hover: var(--cdt-hover);
  --workspace-line: var(--cdt-line);`;
  } else if (t.workspace) {
    workspace = `
  --workspace-sidebar: var(--cdt-sidebar);
  --workspace-panel: ${t.workspace.panel};
  --workspace-bubble: ${t.workspace.bubble};
  --workspace-hover: ${t.workspace.hover};
  --workspace-line: ${t.workspace.line};`;
  }
  return `${selector} {
  color-scheme: ${scheme};
  --cdt-page: ${t.page};
  --cdt-sidebar: ${floating ? t.sidebarFloating : t.sidebar};
  --cdt-raised: ${t.raised};
  --cdt-text: ${t.text};
  --cdt-text-2: ${t.text2};
  --cdt-text-3: ${t.text3};
  --cdt-hover: ${t.hover};
  --cdt-selected: ${t.selected};
  --cdt-line: ${t.line};
  --cdt-line-strong: ${t.lineStrong};
  --cdt-border: ${t.border};
  --cdt-bubble: ${t.bubble};
  --cdt-code-inline: ${t.codeInline};
  --cdt-code-bg: ${t.codeBg};
  --cdt-scroll: ${t.scroll};
  --cdt-clay: #d97757;
  --cdt-clay-strong: #c6613f;
  --cdt-blue: ${scheme === 'dark' ? '#519ced' : '#257de0'};
  --cdt-thumb: ${t.thumb};
  --cdt-thumb-shadow: ${t.thumbShadow};
  --cdt-avatar: #785ee8;
  --cdt-composer-shadow: ${t.composerShadow};
  --cdt-composer-shadow-focus: ${t.composerShadowFocus};
  --cdt-pop-shadow: ${t.popShadow};
  --cdt-card-shadow: ${t.cardShadow};
  --cdt-ctx-track: ${scheme === 'dark' ? 'rgb(255 255 255 / 10%)' : 'rgb(0 0 0 / 7%)'};
  --cdt-ctx-soft: ${scheme === 'dark' ? 'rgb(255 255 255 / 30%)' : '#c2c2c2'};
  --cdt-ctx-grey: ${scheme === 'dark' ? '#8e8e8c' : '#878787'};
  --cdt-reply-weight: ${scheme === 'dark' && s.replyFont === 'serif' ? 360 : 400};
${workspace}
  --background: ${h.background};
  --foreground: ${h.foreground};
  --card: ${h.card};
  --card-foreground: ${h.foreground};
  --popover: ${h.popover};
  --popover-foreground: ${h.foreground};
  --primary: ${h.primary};
  --primary-foreground: ${h.primaryFg};
  --secondary: ${h.secondary};
  --secondary-foreground: ${h.foreground};
  --muted: ${h.muted};
  --muted-foreground: ${h.mutedFg};
  --accent: ${h.muted};
  --accent-foreground: ${h.foreground};
  --destructive: ${h.destructive};
  --destructive-foreground: ${h.destructiveFg};
  --border: ${h.border};
  --input: ${h.border};
  --ring: ${h.ring};
  --radius: .5rem;
  --nav-glass-bg: ${h.background} / ${scheme === 'dark' ? '.75' : '.8'};
  --nav-tab-glow: ${scheme === 'dark' ? '0 0% 100% / .08' : '0 0% 0% / .06'};
  --nav-tab-ring: ${scheme === 'dark' ? '0 0% 100% / .08' : '0 0% 0% / .06'};
  --nav-float-ring: ${h.border} / .7;
  --nav-divider-color: ${h.border} / .7;
  --nav-input-bg: ${h.muted} / .7;
  --nav-input-focus-ring: ${h.ring} / .22;
}`;
}

function paletteCss(s) {
  const p = PALETTES[s.palette] || PALETTES.warm;
  return `/* ---------- ${s.palette} palette ---------- */
${modeBlock('html:root[data-theme=warm], html:root[data-theme=light]', 'light', p.light, s)}

${modeBlock('html:root[data-theme=dark]', 'dark', p.dark, s)}`;
}

// Desktop's right panel: an Environment group (server, folder, then ClaudeWeb's
// memory / connectors / side chats as rows), a divider, then Context with the
// breakdown drawn by ensureContextPanel(). Only CSS order changes the layout,
// so ClaudeWeb's own buttons and lists keep working.
function panelCss() {
  const row = [
    'aside.workspace-inspector-overview > .workspace-inspector-heading:not(:has(.workspace-context-capsule))',
    '.side-chat-inspector > .workspace-inspector-heading',
    '.project-memory-inspector > .workspace-inspector-heading',
  ];
  const sel = (suffix) => row.map((r) => r + suffix).join(',\n');
  const ctxHead = 'aside.workspace-inspector-overview > .workspace-inspector-heading:has(.workspace-context-capsule)';
  return `
/* ---------- right panel: Desktop layout ---------- */
aside.workspace-inspector-overview > * { order: 9; }
aside.workspace-inspector-overview > .cdt-env { order: 1; padding-bottom: 0; border-bottom: 0; }
aside.workspace-inspector-overview > .project-memory-inspector { order: 2; }
${row[0]}, aside.workspace-inspector-overview > .workspace-connectors-disclosure { order: 3; }
aside.workspace-inspector-overview > .side-chat-inspector { order: 4; }
aside.workspace-inspector-overview:not(:has(> .cdt-env)) { padding-top: 8px; }
${ctxHead}, aside.workspace-inspector-overview > .workspace-context-disclosure { order: 5; }
${sel('')} {
  width: auto;
  min-height: 32px;
  margin: 0 8px;
  padding: 0 8px;
  gap: 12px;
  border: 0 !important;
  border-radius: 8px;
  background: none;
  font-family: var(--cdt-sans);
}
${sel(':hover')} { background: var(--cdt-hover); }
${sel('::before')} {
  content: "";
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  background: var(--cdt-text-2);
  -webkit-mask: var(--cdt-row-icon) center / contain no-repeat;
  mask: var(--cdt-row-icon) center / contain no-repeat;
}
${row[0]} { --cdt-row-icon: ${ICON_PLUG}; }
${row[1]} { --cdt-row-icon: ${ICON_CHAT}; }
${row[2]} { --cdt-row-icon: ${ICON_BRAIN}; }
${sel(' > h2')} { order: 1; font-size: 14px; font-weight: 400; color: var(--cdt-text); }
${sel(' > svg')} { order: 2; margin-left: auto; width: 14px; height: 14px; color: var(--cdt-text-3); }
.side-chat-inspector, .project-memory-inspector { min-height: 0 !important; border: 0 !important; }
/* what those rows open lines up with the rest of the panel (16px) */
aside.workspace-inspector-overview .project-memory-list { padding: 2px 16px 10px; }
aside.workspace-inspector-overview .side-chat-history { padding: 2px 8px 8px; }
aside.workspace-inspector-overview .workspace-connectors-disclosure .workspace-inspector-note { padding: 2px 16px 10px 44px; }
/* connectors: one 28px line each, the letter badge in the icon column, the
   name under the row label, the status on the right after a coloured dot */
aside.workspace-inspector-overview .workspace-connectors-disclosure .motion-disclosure-clip { padding-bottom: 4px; }
aside.workspace-inspector-overview .workspace-connector {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 28px;
  padding: 2px 16px;
  font-size: 13px;
  line-height: 1.4;
  color: var(--cdt-text);
}
aside.workspace-inspector-overview .workspace-connector > span {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  border-color: var(--cdt-line-strong);
  font-size: 9px;
  line-height: 1;
  color: var(--cdt-text-2);
}
aside.workspace-inspector-overview .workspace-connector > div { display: flex; align-items: baseline; gap: 8px; flex: 1; min-width: 0; overflow-wrap: anywhere; }
aside.workspace-inspector-overview .workspace-connector small {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
  margin: 0 0 0 auto;
  font-size: 12px;
  white-space: nowrap;
  color: var(--cdt-text-3);
}
aside.workspace-inspector-overview .workspace-connector small::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--cdt-ctx-soft); }
aside.workspace-inspector-overview .workspace-connector small[data-connection-status=connected]::before { background: #2f9e6a; }
aside.workspace-inspector-overview .workspace-connector small[data-connection-status=connecting]::before { background: #f2a600; }
aside.workspace-inspector-overview .workspace-connector small[data-connection-status=disconnected]::before { background: #d9534f; }
.side-chat-inspector + .project-memory-inspector, .project-memory-inspector { margin: 0; }
${ctxHead} {
  width: auto;
  min-height: 0;
  margin: 10px 16px 0;
  padding: 14px 0 4px;
  gap: 4px;
  border: 0 !important;
  border-top: 1px solid var(--cdt-ctx-track) !important;
  border-radius: 0;
  background: none !important;
}
${ctxHead} > h2 { order: 1; flex: none; font-size: 13px; font-weight: 400; color: var(--cdt-text); }
${ctxHead} > svg { order: 2; width: 14px; height: 14px; color: var(--cdt-text-2); }
${ctxHead} > .workspace-context-capsule { order: 3; margin-left: auto; }
.workspace-context-details[data-cdt-ctx] { padding: 2px 16px 16px; border: 0; font-size: 13px; }
.workspace-context-details[data-cdt-ctx] > :not([data-cdt-feature]) { display: none !important; }
/* ClaudeWeb styles every div in here as a flex row with margins; these win over that */
.workspace-context-details .cdt-ctx { display: block; margin: 0; font: 13px/1.5 var(--cdt-sans); color: var(--cdt-text); }
.workspace-context-details .cdt-ctx-used { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin: 4px 0 8px; }
.workspace-context-details .cdt-ctx-used > span:last-child { color: var(--cdt-text-2); font-variant-numeric: tabular-nums; white-space: nowrap; }
.workspace-context-details .cdt-ctx-bar { display: flex; gap: 0; height: 4px; margin: 0 0 12px; overflow: hidden; border-radius: 2px; background: var(--cdt-ctx-track); }
.workspace-context-details .cdt-ctx-bar > i { flex-shrink: 0; height: 100%; }
.workspace-context-details .cdt-ctx-row { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto 52px; align-items: center; gap: 0 14px; min-height: 24px; margin: 0; }
.workspace-context-details .cdt-ctx-row > i { width: 10px; height: 10px; border-radius: 2px; }
.workspace-context-details .cdt-ctx-row > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--cdt-text-2); }
.workspace-context-details .cdt-ctx-row > b,
.workspace-context-details .cdt-ctx-row > em { font-style: normal; font-weight: 400; text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.workspace-context-details .cdt-ctx-row > b { color: var(--cdt-text-2); }
.workspace-context-details .cdt-ctx-row > em { color: var(--cdt-text); }
.workspace-context-details .cdt-ctx-gap { display: block; height: 24px; margin: 0; }
.workspace-context-details .cdt-ctx-gap-s { display: block; height: 8px; margin: 0; }
.workspace-context-details .cdt-ctx-note { margin: 0 0 4px; font-size: 12px; line-height: 1.6; color: var(--cdt-text-3); }
.workspace-context-details .cdt-ctx-more { margin: 0; font-size: 13px; }
.workspace-context-details .cdt-ctx-more > summary {
  display: grid;
  grid-template-columns: 10px minmax(0, 1fr) auto;
  align-items: center;
  gap: 0 14px;
  min-height: 24px;
  list-style: none;
  cursor: pointer;
  color: var(--cdt-text-2);
}
.workspace-context-details .cdt-ctx-more > summary::-webkit-details-marker { display: none; }
.workspace-context-details .cdt-ctx-more > summary::before {
  content: "";
  width: 10px;
  height: 10px;
  background: currentColor;
  -webkit-mask: ${ICON_CHEVRON} center / contain no-repeat;
  mask: ${ICON_CHEVRON} center / contain no-repeat;
  transition: transform .15s ease-out;
}
.workspace-context-details .cdt-ctx-more[open] > summary::before { transform: rotate(90deg); }
.workspace-context-details .cdt-ctx-more summary span { float: none; }
.workspace-context-details .cdt-ctx-more > summary > b { font-weight: 400; text-align: right; color: var(--cdt-text-3); font-variant-numeric: tabular-nums; }
.workspace-context-details .cdt-ctx-more > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 12px; min-height: 22px; margin: 0; padding-left: 24px; align-items: center; font-size: 12px; color: var(--cdt-text-2); }
.workspace-context-details .cdt-ctx-more > div > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.workspace-context-details .cdt-ctx-more > div > b { font-weight: 400; color: var(--cdt-text-3); font-variant-numeric: tabular-nums; }
`;
}

function buildCss(s, cjk) {
  const size = s.textSize;
  // Desktop: 15px on a 21px line; zh/ja/ko get 24px (leading 1.6).
  const leading = cjk ? 1.6 : 1.4;
  const reply = s.replyFont === 'serif' ? 'var(--cdt-serif)' : 'var(--cdt-sans)';
  const floating = s.sidebar === 'floating';

  return `
/* ===== Claude Desktop Theme ${VERSION} ===== */

${paletteCss(s)}

/* ---------- fonts ---------- */
html:root, html:root[data-ui-font], html:root[data-chat-font] {
  --cdt-cjk: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC";
  --cdt-sans: "cdt-sans", "Inter Variable", system-ui, "Segoe UI", Roboto, Helvetica, Arial, var(--cdt-cjk), sans-serif;
  --cdt-serif: "cdt-serif", "Source Serif 4 Variable", Georgia, "Times New Roman", var(--cdt-cjk), serif;
  --cdt-mono: "cdt-mono", ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
  --cdt-reply-font: ${reply};
  --cdt-msg-size: ${size}px;
  --cdt-msg-leading: ${leading};
  --workspace-cjk-sans: var(--cdt-cjk);
  --workspace-system-font: var(--cdt-sans);
  --workspace-ui-font: var(--cdt-sans);
  --workspace-chat-font: var(--cdt-reply-font);
  --transcript-size: var(--cdt-msg-size);
  --transcript-leading: var(--cdt-msg-leading);
}

html, html body {
  background-color: var(--cdt-page) !important;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
body { font-family: var(--cdt-sans); color: var(--cdt-text); }
.workspace-shell {
  background: var(--cdt-page);
  font-family: var(--cdt-sans);
  font-size: 14px;
  color: var(--cdt-text);
}
.workspace-shell .font-mono, .workspace-shell code, .workspace-shell kbd, .workspace-shell samp { font-family: var(--cdt-mono); }
.workspace-shell svg.lucide { stroke-width: 1.6; }
.workspace-shell * { scrollbar-width: thin; scrollbar-color: var(--cdt-scroll) transparent; }
${s.hideClawd ? '.clawd-composer-dock { display: none !important; }' : ''}

/* ---------- sidebar (same in both tabs) ---------- */
.workspace-sidebar-region { border-right-color: var(--cdt-line) !important; }
.workspace-sidebar {
  background: var(--cdt-sidebar);
  padding: 6px 8px 8px;
  font-family: var(--cdt-sans);
  font-size: 14px;
  line-height: 1.5;
}
${floating ? `@media (min-width: 768px) {
  .workspace-sidebar-region { padding: 8px 0 8px 8px; border-right-width: 0 !important; background: var(--cdt-page); }
  .workspace-sidebar { border-radius: 8px; box-shadow: var(--cdt-card-shadow); }
}` : ''}
.workspace-sidebar-tools { min-height: 32px; margin-bottom: 12px; gap: 2px; }
.workspace-sidebar .workspace-icon-button,
.workspace-header .workspace-icon-button {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  color: var(--cdt-text-2);
}
.workspace-sidebar .workspace-icon-button svg,
.workspace-header .workspace-icon-button svg { width: 20px; height: 20px; }
.workspace-sidebar .workspace-icon-button:hover, .workspace-sidebar .workspace-icon-button:focus-visible,
.workspace-header .workspace-icon-button:hover, .workspace-header .workspace-icon-button:focus-visible {
  background: var(--cdt-hover);
  color: var(--cdt-text);
}
.workspace-sidebar.collapsed .cdt-nav { display: none; }
.workspace-mode-tabs { padding: 2px; gap: 0; border-radius: 9px; background: var(--cdt-hover); }
.workspace-mode-tabs button { width: 34px; height: 28px; border-radius: 7px; color: var(--cdt-text-2); }
.workspace-mode-tabs button svg { width: 18px; height: 18px; }
.workspace-mode-tabs button[aria-selected=true] { background: var(--cdt-thumb); color: var(--cdt-text); box-shadow: var(--cdt-thumb-shadow); }
.workspace-new-chat {
  min-height: 32px;
  padding: 0 6px;
  gap: 8px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 400;
  color: var(--cdt-text);
}
.workspace-new-chat + .workspace-new-chat { margin-top: 2px; }
.workspace-new-chat svg { width: 20px; height: 20px; color: var(--cdt-text); }
/* Desktop's "New" row uses a plain plus */
.workspace-new-chat > svg.lucide-square-pen { display: none; }
.workspace-new-chat:has(> svg.lucide-square-pen)::before {
  content: "";
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  background: currentColor;
  -webkit-mask: ${ICON_PLUS} center / contain no-repeat;
  mask: ${ICON_PLUS} center / contain no-repeat;
}
.workspace-new-chat:hover { background: var(--cdt-hover); }
.workspace-navigation > section { margin-top: 14px; }
.workspace-navigation h2,
.workspace-recents-toggle { font-size: 13px; font-weight: 400; color: var(--cdt-text-2); }
.workspace-nav-row { min-height: 32px; margin: 2px 0 0; border-radius: 8px; }
.workspace-nav-row:hover { background: var(--cdt-hover); }
.workspace-nav-row.selected { background: var(--cdt-selected); }
.workspace-nav-main { padding: 5px 8px; gap: 8px; font-size: 14px; color: var(--cdt-text); }
.workspace-nav-main svg { width: 18px; height: 18px; color: var(--cdt-text-2); }
.workspace-session-child, .workspace-session-child .workspace-nav-main { font-size: 14px; }
.workspace-disclosure, .workspace-recents-action { color: var(--cdt-text-2); }
.workspace-account { margin: 6px -8px 0; padding: 8px 8px 0; border-top: 1px solid var(--cdt-line); }
.workspace-account-trigger { padding: 4px 6px; gap: 8px; border-radius: 8px; font-size: 15px; }
.workspace-account-trigger:hover { background: var(--cdt-hover); }
.workspace-account-avatar {
  width: 24px;
  height: 24px;
  border: 0;
  background: var(--cdt-avatar);
  color: #fff;
  font-size: 12px;
  font-weight: 500;
}

/* ---------- menus, popovers, dialogs ---------- */
.workspace-project-menu, .workspace-account-menu, .text-selection-actions, .chat-turn-preview, .sent-quote-preview {
  border: .5px solid var(--cdt-line);
  border-radius: 12px;
  background: var(--cdt-raised);
  box-shadow: var(--cdt-pop-shadow);
}
.workspace-project-menu button, .workspace-account-menu button { padding: 7px 10px; border-radius: 8px; font-size: 14px; }
.workspace-project-menu button:hover, .workspace-account-menu button:hover { background: var(--cdt-hover); }
[role=menu], [role=listbox], [data-radix-popper-content-wrapper] > div { border-color: var(--cdt-line); box-shadow: var(--cdt-pop-shadow); }
[role=dialog] { border-color: var(--cdt-line); }
.quote-chip, .sent-quote-chip { border-color: var(--cdt-line); background: var(--cdt-bubble); }
.side-chat-window, .side-chat-confirm, .project-memory-editor, .project-memory-delete { border-color: var(--cdt-line); box-shadow: var(--cdt-pop-shadow); }

/* ---------- title bar ---------- */
.workspace-header {
  height: 44px;
  min-height: 44px;
  padding: 0 8px 0 20px;
  border-bottom: 1px solid var(--cdt-line-strong);
  background: var(--cdt-page);
}
.workspace-header-title { font-size: 15px; font-weight: 400; color: var(--cdt-text); }
.workspace-header-title-button:hover { background: var(--cdt-hover); }
.workspace-header-project, .workspace-header-notice { font-size: 13px; color: var(--cdt-text-3); }
.workspace-header-tools { gap: 4px; }

/* ---------- right panel ---------- */
.workspace-inspector { background: var(--cdt-page); border-left: 1px solid var(--cdt-line); }
.workspace-inspector-heading { min-height: 44px; padding: 10px 16px; border-bottom-color: var(--cdt-line); }
.workspace-inspector-heading h2 { font-size: 14px; font-weight: 400; color: var(--cdt-text-2); }
.workspace-inspector-heading svg { color: var(--cdt-text-3); }
.workspace-inspector-heading:hover { background: var(--cdt-hover); }
.workspace-inspector-heading > span, .workspace-inspector-heading > button { color: var(--cdt-text-2); font-size: 13px; }
.workspace-context-capsule > i { width: 32px; height: 6px; background: var(--cdt-hover); }
.workspace-inspector-heading[aria-expanded=true] .workspace-context-capsule { display: none; }
.workspace-context-capsule b { background: var(--cdt-blue); }
.workspace-context-details { padding: 4px 16px 16px; font-size: 14px; color: var(--cdt-text-2); border-bottom-color: var(--cdt-line); }
.workspace-context-details div { margin: 6px 0; }
.workspace-context-details strong { color: var(--cdt-text); }
.workspace-context-details progress { height: 6px; accent-color: var(--cdt-blue); }
.workspace-context-details .workspace-context-stack { height: 6px; border-radius: 3px; background: var(--cdt-hover); margin: 10px 0 12px; }
.workspace-context-category { gap: 10px !important; }
.workspace-context-category > i { width: 10px; height: 10px; border-radius: 2px; }
.workspace-context-category > small { min-width: 44px; font-size: 14px; color: var(--cdt-text); }
.workspace-context-details details { margin: 12px 0 0; font-size: 14px; }
.workspace-context-details summary { color: var(--cdt-text); }
.workspace-context-unavailable { font-size: 13px; color: var(--cdt-text-3); }
.cdt-env { padding: 12px 16px; border-bottom: 1px solid var(--cdt-line); font-family: var(--cdt-sans); }
.cdt-env h3 { margin: 0 0 4px; font-size: 13px; font-weight: 400; color: var(--cdt-text); }
.cdt-env-row { display: flex; align-items: center; gap: 12px; min-height: 32px; font-size: 14px; color: var(--cdt-text); }
.cdt-env-row > svg { flex-shrink: 0; width: 16px; height: 16px; color: var(--cdt-text-2); }
.cdt-env-row > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cdt-env-row .cdt-env-dim { color: var(--cdt-text-2); }
.cdt-env-row > small { margin-left: auto; min-width: 0; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; color: var(--cdt-text-2); }
${s.panelLayout ? panelCss() : ''}

/* ---------- transcript (both tabs) ---------- */
.workspace-chat { background: var(--cdt-page); }
.workspace-chat .chat-messages-pane > div.mx-auto,
.workspace-chat .chat-composer-shell > div.relative.mx-auto { max-width: 48rem !important; }
.workspace-chat .prose {
  font-size: var(--cdt-msg-size);
  line-height: var(--cdt-msg-leading);
  color: var(--cdt-text);
  --tw-prose-body: var(--cdt-text);
  --tw-prose-headings: var(--cdt-text);
  --tw-prose-bold: var(--cdt-text);
  --tw-prose-links: var(--cdt-text);
  --tw-prose-bullets: var(--cdt-text);
  --tw-prose-counters: var(--cdt-text-2);
  --tw-prose-quotes: var(--cdt-text-2);
  --tw-prose-hr: var(--cdt-line);
  --tw-prose-th-borders: var(--cdt-line);
  --tw-prose-td-borders: var(--cdt-line);
  --tw-prose-invert-body: var(--cdt-text);
  --tw-prose-invert-headings: var(--cdt-text);
  --tw-prose-invert-bold: var(--cdt-text);
  --tw-prose-invert-links: var(--cdt-text);
}
.workspace-chat .chat-message.assistant [dir=auto] { color: var(--cdt-text); }
.workspace-chat .chat-message.assistant .prose,
.workspace-chat .chat-message.assistant .font-serif { font-family: var(--cdt-reply-font); font-weight: var(--cdt-reply-weight); }
.workspace-chat .prose :is(strong, b, th, h1, h2, h3, h4, h5, h6) { font-weight: 600; }
.workspace-chat .prose > .mb-2:not(:last-child) { margin-bottom: 12px; }
.workspace-chat .prose :is(h1, h2, h3, h4) { color: var(--cdt-text); letter-spacing: -.01em; margin: 16px 0 8px; }
.workspace-chat .prose > :is(h1, h2, h3, h4):first-child { margin-top: 0; }
.workspace-chat .prose h1 { font-size: 1.143em; line-height: 1.25; }
.workspace-chat .prose h2 { font-size: 1.071em; line-height: 1.333; }
.workspace-chat .prose :is(h3, h4) { font-size: 1em; line-height: inherit; }
.workspace-chat .prose :is(ul, ol) { padding-left: 20px; }
.workspace-chat .prose :is(ul, ol) > li + li { margin-top: 8px !important; }
.workspace-chat .prose a { color: inherit; text-decoration: underline; text-decoration-color: var(--cdt-line-strong); text-underline-offset: 3px; }
.workspace-chat .prose a:hover { text-decoration-color: currentColor; }
.workspace-chat .prose blockquote { border-left: 2px solid var(--cdt-selected); padding-left: 12px; font-style: normal; color: var(--cdt-text-2); }
.workspace-chat .prose hr { border-color: var(--cdt-line); }
.workspace-chat .prose :not(pre) > code {
  padding: 1px 4px;
  border: 0;
  border-radius: 4px;
  background: var(--cdt-code-inline);
  color: inherit;
  font-family: var(--cdt-mono);
  font-size: .9em;
  font-weight: 400;
}
.workspace-chat .prose div:has(> pre) {
  border: 1px solid var(--cdt-border);
  border-radius: 8px;
  background: var(--cdt-code-bg);
  box-shadow: none;
}
.workspace-chat .prose div:has(> pre) > div:first-child:not(:has(pre)) { padding: 8px 12px 0 16px; font-family: var(--cdt-sans); font-size: 12px; color: var(--cdt-text-3); }
.workspace-chat .prose pre, .workspace-chat .prose pre code { font-family: var(--cdt-mono) !important; font-weight: 400; }
.workspace-chat .prose pre { font-size: 13px !important; line-height: 1.5 !important; }
.workspace-chat .prose div:has(> table) { border: 1px solid var(--cdt-line); border-radius: 8px; }
.workspace-chat .prose thead { background: var(--cdt-hover); }
.workspace-chat .prose :is(th, td) { border-color: var(--cdt-line); }

/* your messages, as in Desktop: 12px radius, 12/16 padding, a light fill, sans */
.workspace-chat .workspace-user-bubble {
  border: 0;
  border-radius: 12px !important;
  padding: 12px 16px;
  background: var(--cdt-bubble);
  box-shadow: none;
  color: var(--cdt-text);
}
.workspace-chat .workspace-user-bubble .prose,
.workspace-chat .workspace-user-bubble .font-serif {
  font-family: var(--cdt-sans);
  font-size: var(--cdt-msg-size);
  line-height: var(--cdt-msg-leading);
  font-weight: 400;
}
@media (min-width: 640px) { .workspace-chat .chat-message.user > div { max-width: 85% !important; } }
@media (hover: hover) {
  .workspace-user-actions { opacity: 0; transition: opacity .15s ease-out; }
  .chat-message.user:hover .workspace-user-actions, .workspace-user-actions:focus-within { opacity: 1; }
}
.workspace-user-actions, .workspace-assistant-actions { gap: 4px; font-size: 13px; color: var(--cdt-text-2); }
.workspace-assistant-actions { margin-top: 8px; }
.workspace-assistant-actions button, .workspace-user-actions button, .cdt-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 24px;
  padding: 0 4px;
  border-radius: 6px;
  color: var(--cdt-text-2);
}
.workspace-assistant-actions button:hover, .workspace-user-actions button:hover, .cdt-action:hover { background: var(--cdt-hover); color: var(--cdt-text); }
.workspace-assistant-actions svg, .workspace-user-actions svg, .cdt-action svg { width: 16px; height: 16px; }
.workspace-assistant-actions > span[title] { font-size: 13px; font-weight: 400; letter-spacing: 0; color: var(--cdt-text-2); }
.workspace-message-time { font-size: 13px; color: var(--cdt-text-2); }
.cdt-action[data-active=true] { color: var(--cdt-clay); }
.workspace-chat .chat-message.tool button { font-family: var(--cdt-sans); font-size: 14px; color: var(--cdt-text-2); }
.workspace-chat .chat-message.tool button:hover { color: var(--cdt-text); }
.workspace-response-process > summary { font-family: var(--cdt-sans); font-size: 14px; color: var(--cdt-text-2); }

/* ---------- dragging conversations in the sidebar ---------- */
html[data-cdt-dragging], html[data-cdt-dragging] * { cursor: grabbing !important; -webkit-user-select: none !important; user-select: none !important; }
html[data-cdt-dragging=none], html[data-cdt-dragging=none] * { cursor: no-drop !important; }
aside.workspace-sidebar .workspace-nav-row { -webkit-touch-callout: none; }
.workspace-nav-row[data-cdt-drag-source] { opacity: .4; }
.cdt-drag-ghost {
  position: fixed;
  z-index: 10060;
  max-width: 240px;
  padding: 6px 10px;
  overflow: hidden;
  border-radius: 8px;
  background: var(--cdt-raised);
  box-shadow: var(--cdt-pop-shadow);
  color: var(--cdt-text);
  font: 14px/1.4 var(--cdt-sans);
  white-space: nowrap;
  text-overflow: ellipsis;
  pointer-events: none;
  transform: translate(12px, -50%);
}
.cdt-drop-line { position: fixed; z-index: 10059; height: 2px; border-radius: 1px; background: var(--cdt-clay); pointer-events: none; transform: translateY(-1px); }
[data-cdt-drop-target] { border-radius: 8px; background: rgb(217 119 87 / 8%) !important; box-shadow: inset 0 0 0 1.5px rgb(217 119 87 / 55%); }
.cdt-pin-drop { margin: 0 0 10px; padding: 9px 8px; border: 1.5px dashed var(--cdt-line-strong); border-radius: 8px; text-align: center; font-size: 13px; color: var(--cdt-text-2); }

/* ---------- composer: shared ---------- */
.chat-composer-shell form[data-slot=prompt-input] {
  border: 0 !important;
  border-radius: 14px !important;
  background: var(--cdt-raised) !important;
  box-shadow: var(--cdt-composer-shadow) !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}
.chat-composer-shell form[data-slot=prompt-input]:focus-within { box-shadow: var(--cdt-composer-shadow-focus) !important; }
.workspace-chat-home .chat-composer-shell form[data-slot=prompt-input] { border-radius: 20px !important; }
.chat-composer-shell form [aria-hidden=true].rounded-xl { border-radius: 14px; }
.workspace-input-row { align-items: flex-end; gap: 4px; padding: 8px; min-height: 44px; }
.workspace-input-row textarea,
.workspace-input-row div.chat-input-placeholder { font-family: var(--cdt-sans); font-size: 15px; line-height: 21px; }
.workspace-input-row textarea { min-height: 28px; padding: 3.5px 0; color: var(--cdt-text); }
.workspace-input-row textarea::placeholder { color: var(--cdt-text-3); }
.workspace-input-row div.chat-input-placeholder { padding: 11.5px 76px 11.5px 46px; }
.workspace-add-trigger { width: 28px; height: 28px; margin-right: 6px; border-radius: 8px; color: var(--cdt-text); box-shadow: none; }
.workspace-add-trigger svg { width: 20px; height: 20px; }
.workspace-add-trigger:hover { background: var(--cdt-hover); }
.workspace-input-row .workspace-send { width: 28px; height: 28px; border-radius: 8px; box-shadow: none; }
.workspace-input-row .workspace-send[type=button] { background: var(--cdt-text); color: var(--cdt-page); }
.cdt-mic {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  color: var(--cdt-text-2);
}
.cdt-mic:hover { background: var(--cdt-hover); color: var(--cdt-text); }
.cdt-mic svg { width: 20px; height: 20px; }
.cdt-mic[data-recording=true] { color: #fff; background: var(--cdt-clay); animation: cdt-pulse 1.4s ease-in-out infinite; }
@keyframes cdt-pulse { 50% { box-shadow: 0 0 0 5px rgb(217 119 87 / 25%); } }
@media (prefers-reduced-motion: reduce) { .cdt-mic[data-recording=true] { animation: none; } }
.workspace-chat-home .workspace-input-row:has(> .cdt-mic) { grid-template-columns: 1fr 32px 32px; grid-template-areas: "input input input" "add mic send"; }
.workspace-chat-home .workspace-input-row > .cdt-mic { grid-area: mic; align-self: center; justify-self: center; }
.workspace-composer-options { padding-top: 4px; min-height: 36px; gap: 6px; align-items: center; }
.workspace-composer-select { padding: 3px 6px; border-radius: 6px; font-size: 14px; color: var(--cdt-text); }
.workspace-composer-select > .capitalize { color: var(--cdt-text-2); }
.workspace-composer-select:hover { background: var(--cdt-hover); color: var(--cdt-text); }

/* ---------- composer: Code tab ----------
   one row card: "+" inside left, dictation inside right; the clay send button
   only appears once there is a draft, as in Desktop. */
html[data-cdt-mode=code] .workspace-input-row .workspace-send[type=submit] { background: var(--cdt-clay); color: #fff; }
html[data-cdt-mode=code] .workspace-input-row .workspace-send[type=submit]:hover:not(:disabled) { background: var(--cdt-clay-strong); }
html[data-cdt-mode=code] .workspace-chat:not(.workspace-chat-home) .workspace-input-row .workspace-send[type=submit]:disabled { display: none; }
html[data-cdt-mode=code] .workspace-chat:not(.workspace-chat-home) form:has(.workspace-send[type=submit]:not(:disabled)) .cdt-mic:not([data-recording=true]) { display: none; }

/* ---------- composer: Chat tab ----------
   one row box with only the text and the return-key send; "+", dictation and
   the disclaimer sit on the row below, the model and mode on its right. */
html[data-cdt-mode=chat] .workspace-chat:not(.workspace-chat-home) .chat-composer-shell form[data-slot=prompt-input] { overflow: visible !important; }
html[data-cdt-mode=chat] .workspace-chat:not(.workspace-chat-home) .workspace-input-row { padding-left: 16px; }
html[data-cdt-mode=chat] .workspace-chat:not(.workspace-chat-home) .workspace-input-row div.chat-input-placeholder { padding-left: 16px; }
html[data-cdt-mode=chat] .workspace-chat:not(.workspace-chat-home) .workspace-input-row > .workspace-add-trigger {
  position: absolute;
  z-index: 2;
  left: 4px;
  top: calc(100% + 10px);
  margin: 0;
}
html[data-cdt-mode=chat] .workspace-chat:not(.workspace-chat-home) .workspace-composer-options { justify-content: flex-start; padding-left: 36px; }
html[data-cdt-mode=chat] .workspace-chat:not(.workspace-chat-home) .workspace-input-row > .workspace-add-trigger { top: calc(100% + 8px); }
html[data-cdt-mode=chat] .workspace-input-row .workspace-send[type=submit] { background: transparent; color: var(--cdt-text); }
html[data-cdt-mode=chat] .workspace-input-row .workspace-send[type=submit]:hover:not(:disabled) { background: var(--cdt-hover); }
html[data-cdt-mode=chat] .workspace-input-row .workspace-send[type=submit]:disabled { background: transparent; color: var(--cdt-text-3); opacity: 1; }
html[data-cdt-mode=chat] .workspace-input-row .workspace-send[type=submit] > svg { display: none; }
html[data-cdt-mode=chat] .workspace-input-row .workspace-send[type=submit]::before {
  content: "";
  width: 18px;
  height: 18px;
  background: currentColor;
  -webkit-mask: ${ICON_RETURN} center / contain no-repeat;
  mask: ${ICON_RETURN} center / contain no-repeat;
}
.cdt-disclaimer { flex: 1; min-width: 0; overflow: hidden; text-align: center; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; color: var(--cdt-text-3); }
@media (max-width: 640px) { .cdt-disclaimer { display: none; } }
/* Desktop's Chat replies carry no model name or time under them */
html[data-cdt-mode=chat] .workspace-assistant-actions > span[title],
html[data-cdt-mode=chat] .workspace-assistant-actions .workspace-message-time { display: none; }
`;
}

function applyLook() {
  if (!state.api) return;
  const css = buildCss(state.settings, prefersCjk());
  if (css === state.lastCss) return;
  state.lastCss = css;
  state.api.style.set('claude-desktop-theme', css);
}

// ------------------------------------------------------------------ fonts

function notifyFonts() {
  for (const fn of state.fontListeners) {
    try { fn(state.fontStatus); } catch { /* listener gone */ }
  }
}

async function openFontCache() {
  try {
    if (typeof caches === 'undefined') return null;
    const name = `${FONT_CACHE}-2`;
    for (const old of await caches.keys()) {
      if (old.startsWith(`${FONT_CACHE}-`) && old !== name) await caches.delete(old);
    }
    return await caches.open(name);
  } catch {
    return null;
  }
}

async function readFontBytes(api, cache, file) {
  const key = new URL(`/__claude-desktop-theme__/${file}`, location.origin).toString();
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) return await hit.arrayBuffer();
    } catch { /* fall through to the network */ }
  }
  const res = await api.assets.fetch(file);
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const bytes = await res.arrayBuffer();
  if (cache) {
    try {
      await cache.put(key, new Response(bytes.slice(0), { headers: { 'Content-Type': 'font/woff2' } }));
    } catch { /* quota or private mode: fine without a cache */ }
  }
  return bytes;
}

async function loadFonts(api) {
  if (state.fontStatus === 'loading' || state.fontStatus === 'loaded') return;
  if (typeof FontFace === 'undefined' || !document.fonts) {
    state.fontStatus = 'failed';
    notifyFonts();
    return;
  }
  state.fontStatus = 'loading';
  notifyFonts();
  const cache = await openFontCache();
  // fonts/sans.woff2 comes first: without it no fonts were added, so stop
  // after one request instead of logging six 404s on every page load.
  let first;
  try {
    first = await readFontBytes(api, cache, FONTS[0].file);
  } catch (err) {
    if (api.signal?.aborted) return;
    if (err?.status !== 404) console.warn('[claude-desktop-theme] font failed to load:', err);
    state.fontStatus = err?.status === 404 ? 'missing' : 'failed';
    notifyFonts();
    return;
  }
  const results = await Promise.allSettled(FONTS.map(async (f, i) => {
    const bytes = i === 0 ? first : await readFontBytes(api, cache, f.file);
    const face = new FontFace(f.family, bytes, { style: f.style, weight: '300 800', display: 'swap' });
    await face.load();
    return face;
  }));
  if (api.signal?.aborted) return;
  for (const r of results) {
    if (r.status === 'fulfilled') {
      document.fonts.add(r.value);
      state.faces.push(r.value);
    } else if (r.reason?.status !== 404) {
      console.warn('[claude-desktop-theme] font failed to load:', r.reason);
    }
  }
  state.fontStatus = state.faces.length > 0 ? 'loaded' : 'failed';
  notifyFonts();
}

function unloadFonts() {
  for (const face of state.faces) {
    try { document.fonts.delete(face); } catch { /* already gone */ }
  }
  state.faces = [];
  state.fontStatus = 'idle';
}

// ------------------------------------------------------------ enhancements
// Desktop features ClaudeWeb lacks, added to its DOM and kept there by one
// throttled MutationObserver. Every node the plugin adds carries
// data-cdt-feature so it can be found and removed again.

const SVG = (paths) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const ICONS = {
  back: SVG('<path d="m15 18-6-6 6-6"/>'),
  forward: SVG('<path d="m9 18 6-6-6-6"/>'),
  mic: SVG('<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>'),
  stop: SVG('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
  speaker: SVG('<path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.4 18.4a9 9 0 0 0 0-12.8"/>'),
  server: SVG('<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>'),
  folder: SVG('<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>'),
};

const enh = {
  observer: null,
  scheduled: false,
  recognition: null,
  recButton: null,
  speakingButton: null,
  contextOpened: false,
};

function notify(message, tone = 'info') {
  try {
    state.api?.ui?.notify?.(message, tone);
  } catch {
    console.warn('[claude-desktop-theme]', message);
  }
}

function makeButton(feature, icon, label, className) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.dataset.cdtFeature = feature;
  b.setAttribute('aria-label', label);
  b.title = label;
  b.innerHTML = icon;
  return b;
}

function removeFeature(name) {
  document.querySelectorAll(`[data-cdt-feature="${name}"]`).forEach((n) => n.remove());
}

function detectMode() {
  const tabs = document.querySelector('.workspace-mode-tabs[data-mode]');
  let mode = null;
  if (tabs) mode = tabs.getAttribute('data-mode') === 'chat' ? 'chat' : 'code';
  else if (document.querySelector('.workspace-header-project, .workspace-project-tree')) mode = 'code';
  const root = document.documentElement;
  if (mode && root.dataset.cdtMode !== mode) root.dataset.cdtMode = mode;
  return root.dataset.cdtMode || 'code';
}

// ‹ › next to the sidebar controls, as in Desktop's title bar
function ensureNav() {
  for (const tools of document.querySelectorAll('.workspace-sidebar-tools')) {
    if (tools.querySelector(':scope > [data-cdt-feature="nav"]')) continue;
    const wrap = document.createElement('span');
    wrap.className = 'cdt-nav';
    wrap.dataset.cdtFeature = 'nav';
    wrap.style.display = 'inline-flex';
    const back = makeButton('nav-back', ICONS.back, L().back, 'workspace-icon-button');
    const fwd = makeButton('nav-forward', ICONS.forward, L().forward, 'workspace-icon-button');
    back.addEventListener('click', () => history.back());
    fwd.addEventListener('click', () => history.forward());
    wrap.append(back, fwd);
    tools.insertBefore(wrap, tools.querySelector(':scope > .workspace-mode-tabs'));
  }
}

// ----- dictation (Web Speech API)

function setNativeValue(textarea, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  setter.call(textarea, value);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function setRecording(button, on) {
  if (!button) return;
  if (on) button.dataset.recording = 'true';
  else delete button.dataset.recording;
  const label = on ? L().dictateStop : L().dictate;
  button.setAttribute('aria-label', label);
  button.title = label;
  button.innerHTML = on ? ICONS.stop : ICONS.mic;
}

function stopDictation() {
  const rec = enh.recognition;
  const button = enh.recButton;
  enh.recognition = null;
  enh.recButton = null;
  setRecording(button, false);
  if (rec) {
    try { rec.stop(); } catch { /* already stopped */ }
  }
}

function dictationLang() {
  if (uiLocale() === 'zh' || prefersCjk()) return 'zh-CN';
  return navigator.language || 'en-US';
}

function dictationError(code) {
  const t = L();
  if (code === 'not-allowed' || code === 'service-not-allowed') return t.micDenied;
  if (code === 'network') return t.micNetwork;
  if (code === 'no-speech') return t.micNoSpeech;
  if (code === 'audio-capture') return t.micNoDevice;
  return t.micError(code);
}

function toggleDictation(form, button) {
  if (enh.recognition) {
    const same = enh.recButton === button;
    stopDictation();
    if (same) return;
  }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    notify(L().dictateUnsupported, 'error');
    return;
  }
  const textarea = form.querySelector('textarea');
  if (!textarea) return;
  const rec = new Recognition();
  rec.lang = dictationLang();
  rec.continuous = true;
  rec.interimResults = true;
  const base = textarea.value;
  const sep = base && !/\s$/.test(base) && !/[　-鿿＀-￯]$/.test(base) ? ' ' : '';
  rec.onresult = (event) => {
    let text = '';
    for (let i = 0; i < event.results.length; i += 1) text += event.results[i][0].transcript;
    setNativeValue(textarea, base + sep + text);
  };
  rec.onerror = (event) => {
    if (event.error !== 'aborted') notify(dictationError(event.error), 'error');
  };
  rec.onend = () => {
    if (enh.recognition !== rec) return;
    enh.recognition = null;
    enh.recButton = null;
    setRecording(button, false);
    textarea.focus();
  };
  try {
    rec.start();
  } catch (err) {
    notify(dictationError(err?.name || 'start'), 'error');
    return;
  }
  enh.recognition = rec;
  enh.recButton = button;
  setRecording(button, true);
}

// Code tab: inside the card, left of send. Chat tab: first on the row below.
function ensureMic(mode) {
  for (const form of document.querySelectorAll('form[data-slot="prompt-input"]')) {
    const container = form.parentElement;
    const row = form.querySelector('.workspace-input-row');
    if (!container || !row) continue;
    const options = container.querySelector(':scope > .workspace-composer-options');
    const home = !!form.closest('.workspace-chat-home');
    const place = mode === 'chat' && !home && options ? 'options' : 'row';
    let mic = container.querySelector('[data-cdt-feature="mic"]');
    if (mic && mic.dataset.place !== place) {
      if (enh.recButton === mic) stopDictation();
      mic.remove();
      mic = null;
    }
    if (mic) continue;
    mic = makeButton('mic', ICONS.mic, L().dictate, 'cdt-mic');
    mic.dataset.place = place;
    mic.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleDictation(form, mic);
    });
    if (place === 'options') options.insertBefore(mic, options.firstChild);
    else row.insertBefore(mic, row.querySelector(':scope > .workspace-send'));
  }
}

// Chat tab: "Claude 是 AI，可能会犯错。" in the middle of the row below
function ensureDisclaimer(mode) {
  for (const options of document.querySelectorAll('.chat-composer-shell .workspace-composer-options')) {
    const want = mode === 'chat' && !options.closest('.workspace-chat-home');
    let note = options.querySelector(':scope > [data-cdt-feature="disclaimer"]');
    if (!want) {
      note?.remove();
      continue;
    }
    if (!note) {
      note = document.createElement('span');
      note.className = 'cdt-disclaimer';
      note.dataset.cdtFeature = 'disclaimer';
      const mic = options.querySelector(':scope > [data-cdt-feature="mic"]');
      options.insertBefore(note, mic ? mic.nextSibling : options.firstChild);
    }
    if (note.textContent !== L().disclaimer) note.textContent = L().disclaimer;
  }
}

// Chat tab: the placeholder reads "回复" inside a conversation
function ensurePlaceholder(mode) {
  const reply = L().reply;
  for (const ta of document.querySelectorAll('form[data-slot="prompt-input"] textarea')) {
    const want = mode === 'chat' && !ta.closest('.workspace-chat-home');
    const current = ta.getAttribute('placeholder');
    if (want) {
      if (current !== reply && !ta.hasAttribute('data-has-suggestion')) {
        ta.dataset.cdtPlaceholder = current || '';
        ta.setAttribute('placeholder', reply);
      }
    } else if (ta.dataset.cdtPlaceholder !== undefined) {
      if (current === reply) ta.setAttribute('placeholder', ta.dataset.cdtPlaceholder);
      delete ta.dataset.cdtPlaceholder;
    }
  }
}

function restorePlaceholders() {
  for (const ta of document.querySelectorAll('textarea[data-cdt-placeholder]')) {
    if (ta.getAttribute('placeholder') === STRINGS.zh.reply || ta.getAttribute('placeholder') === STRINGS.en.reply) {
      ta.setAttribute('placeholder', ta.dataset.cdtPlaceholder);
    }
    delete ta.dataset.cdtPlaceholder;
  }
}

// ----- read aloud (speechSynthesis)

function replyTextFor(actionsRow) {
  const parts = [];
  let el = actionsRow.previousElementSibling;
  while (el && !el.matches('[data-user-turn-key], details')) {
    const prose = el.querySelector('.chat-message.assistant .prose');
    if (prose) parts.unshift(prose.innerText);
    el = el.previousElementSibling;
  }
  return parts.join('\n').trim();
}

function speechChunks(text) {
  const sentences = text.replace(/\s+\n/g, '\n').split(/(?<=[。！？!?；;.\n])/);
  const chunks = [];
  let cur = '';
  for (const s of sentences) {
    if ((cur + s).length > 180 && cur) {
      chunks.push(cur);
      cur = s;
    } else {
      cur += s;
    }
  }
  if (cur.trim()) chunks.push(cur);
  return chunks.map((c) => c.trim()).filter(Boolean);
}

function setSpeaking(button, on) {
  if (!button) return;
  if (on) button.dataset.active = 'true';
  else delete button.dataset.active;
  const label = on ? L().stopReading : L().readAloud;
  button.setAttribute('aria-label', label);
  button.title = label;
}

function toggleSpeak(row, button) {
  const synth = window.speechSynthesis;
  if (enh.speakingButton) {
    const same = enh.speakingButton === button;
    setSpeaking(enh.speakingButton, false);
    enh.speakingButton = null;
    synth.cancel();
    if (same) return;
  }
  const text = replyTextFor(row);
  if (!text) return;
  const lang = /[㐀-鿿]/.test(text) ? 'zh-CN' : (navigator.language || 'en-US');
  const voices = synth.getVoices();
  const voice = voices.find((v) => v.lang === lang) || voices.find((v) => v.lang && v.lang.slice(0, 2) === lang.slice(0, 2));
  const chunks = speechChunks(text);
  const finish = () => {
    if (enh.speakingButton === button) {
      enh.speakingButton = null;
      setSpeaking(button, false);
    }
  };
  enh.speakingButton = button;
  setSpeaking(button, true);
  chunks.forEach((chunk, i) => {
    const u = new SpeechSynthesisUtterance(chunk);
    u.lang = lang;
    if (voice) u.voice = voice;
    u.onerror = (event) => {
      if (enh.speakingButton !== button) return;
      if (event.error !== 'interrupted' && event.error !== 'canceled') {
        notify(voices.length ? L().speakError(event.error) : L().speakNoVoice, 'error');
      }
      synth.cancel();
      finish();
    };
    if (i === chunks.length - 1) u.onend = finish;
    synth.speak(u);
  });
}

function ensureSpeakers() {
  if (!('speechSynthesis' in window)) return;
  for (const row of document.querySelectorAll('.workspace-assistant-actions')) {
    if (row.querySelector(':scope > [data-cdt-feature="speak"]')) continue;
    const button = makeButton('speak', ICONS.speaker, L().readAloud, 'cdt-action');
    button.addEventListener('click', (event) => {
      event.preventDefault();
      toggleSpeak(row, button);
    });
    const first = row.firstElementChild;
    row.insertBefore(button, first ? first.nextSibling : null);
  }
}

function stopSpeaking() {
  if (enh.speakingButton) setSpeaking(enh.speakingButton, false);
  enh.speakingButton = null;
  try { window.speechSynthesis?.cancel(); } catch { /* nothing playing */ }
}

// ----- Code tab: Environment section at the top of the right panel

function ensureEnvironment(mode) {
  for (const aside of document.querySelectorAll('aside.workspace-inspector-overview')) {
    let section = aside.querySelector(':scope > [data-cdt-feature="env"]');
    if (mode !== 'code') {
      section?.remove();
      continue;
    }
    // ClaudeWeb passes { name: projectId, path }: show "folder · parent" as Desktop does.
    const project = state.api?.context?.project || null;
    const path = project ? String(project.path || project.fullPath || '').replace(/[\\/]+$/, '') : '';
    const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
    const folderName = cut >= 0 ? path.slice(cut + 1) : path;
    const parent = cut > 0 ? path.slice(0, cut) : cut === 0 ? '/' : '';
    const key = `${uiLocale()}|${location.hostname}|${path}`;
    if (section && section.dataset.key === key) continue;
    if (!section) {
      section = document.createElement('section');
      section.className = 'cdt-env';
      section.dataset.cdtFeature = 'env';
      aside.insertBefore(section, aside.firstChild);
    }
    section.dataset.key = key;
    const title = document.createElement('h3');
    title.textContent = L().env;
    const host = document.createElement('div');
    host.className = 'cdt-env-row';
    host.innerHTML = ICONS.server;
    const hostLabel = document.createElement('span');
    hostLabel.textContent = L().server;
    const hostName = document.createElement('small');
    hostName.textContent = location.hostname;
    host.append(hostLabel, hostName);
    section.replaceChildren(title, host);
    if (path) {
      const folder = document.createElement('div');
      folder.className = 'cdt-env-row';
      folder.innerHTML = ICONS.folder;
      const label = document.createElement('span');
      label.textContent = folderName;
      label.title = path;
      if (parent) {
        const dim = document.createElement('span');
        dim.className = 'cdt-env-dim';
        dim.textContent = ` · ${parent}`;
        label.append(dim);
      }
      folder.append(label);
      section.append(folder);
    }
  }
}

// ----- Code tab: the context details are open, as in Desktop (once per load)

function ensureContextOpen(mode) {
  if (enh.contextOpened || mode !== 'code') return;
  const heading = document.querySelector('aside.workspace-inspector-overview button.workspace-inspector-heading:has(.workspace-context-capsule)');
  if (!heading) return;
  enh.contextOpened = true;
  if (heading.getAttribute('aria-expanded') === 'false') heading.click();
}

// ----- right panel: Desktop's context breakdown
// ClaudeWeb already receives the CLI's breakdown (exact tokens per category,
// MCP tools, memory files) but prints it as "336.1k". This draws Desktop's
// version from the same data: "已使用 36%  36.1万 / 100万", a thin stacked bar,
// categories largest first, then the buffer / free space and the deferred
// tools, then the MCP tools and memory files lists. Without the data (another
// ClaudeWeb version) ClaudeWeb's own view stays.

const CTX_TEXT = {
  zh: {
    used: (p) => `已使用 ${p}%`,
    pending: '分类明细会在 Claude 返回数据后显示。',
    mcpTools: 'MCP 工具',
    memoryFiles: '记忆文件',
    names: {
      messages: '消息', 'system tools': '系统工具', 'mcp tools': 'MCP 工具', skills: 'Skills', 'system prompt': '系统提示词',
      'mcp server instructions': 'MCP 服务器指令', 'memory files': '记忆文件', 'custom agents': '自定义代理', 'slash commands': '斜杠命令',
      'autocompact buffer': '自动压缩缓冲区', 'auto-compact buffer': '自动压缩缓冲区', 'free space': '可用空间',
      'system tools (deferred)': '系统工具（延迟加载）', 'mcp tools (deferred)': 'MCP 工具（延迟加载）',
    },
  },
  en: {
    used: (p) => `${p}% used`,
    pending: 'The breakdown appears once Claude reports it.',
    mcpTools: 'MCP tools',
    memoryFiles: 'Memory files',
    names: {},
  },
};

// Desktop colours each category itself. The CLI's own colours are terminal
// theme keys ("purple_FOR_SUBAGENTS_ONLY", "inactive", "warning"…), so they
// are only used for plain colour names or hex values.
const CTX_BY_NAME = { messages: '#257de0', 'system tools': '#f47230', 'mcp tools': '#00b894', skills: '#f2a600' };
const CTX_COLORS = { blue: '#257de0', orange: '#f47230', cyan: '#00b894', green: '#00b894', teal: '#00b894', yellow: '#f2a600', purple: '#8f6cd8', red: '#e5484d' };

const ctxState = { details: null, observer: null, box: null, html: '', open: { mcp: false, mem: false } };

const ctxNum = (v) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

function ctxTokens(n) {
  const one = (x) => (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, '');
  if (uiLocale() === 'zh') return n >= 10000 ? `${one(n / 10000)}万` : Math.round(n).toLocaleString('en-US');
  if (n >= 1e6) return `${one(n / 1e6)}M`;
  return n >= 10000 ? `${one(n / 1000)}k` : Math.round(n).toLocaleString('en-US');
}

function ctxColor(cat) {
  const name = cat.name.toLowerCase();
  if (/free space/.test(name)) return 'var(--cdt-ctx-track)';
  if (/buffer/.test(name) || cat.isDeferred) return 'var(--cdt-ctx-soft)';
  if (CTX_BY_NAME[name]) return CTX_BY_NAME[name];
  const c = String(cat.color || '').toLowerCase();
  if (/^#[0-9a-f]{3,8}$/.test(c)) return c;
  return CTX_COLORS[c] || 'var(--cdt-ctx-grey)';
}

const htmlEsc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The workspace context that holds { contextUsage, contextDetails, ... }.
function contextSource() {
  let f = reactFiber(document.querySelector('aside.workspace-inspector-overview'));
  for (let n = 0; f && n < 250; n += 1, f = f.return) {
    const v = f.memoizedProps?.value;
    if (v && typeof v === 'object' && 'contextDetails' in v && 'contextUsage' in v) return v;
  }
  return null;
}

function contextHtml(source, details) {
  const t = CTX_TEXT[uiLocale()];
  const m = source.contextDetails && typeof source.contextDetails === 'object' ? source.contextDetails : null;
  const p = source.contextUsage && typeof source.contextUsage === 'object' ? source.contextUsage : null;
  const used = ctxNum(m?.totalTokens ?? p?.used);
  const max = ctxNum(m?.maxTokens ?? p?.total ?? p?.limit);
  if (!(max > 0)) return '';
  const pct = (x) => (x / max) * 100;
  const bar = (segs) => `<div class="cdt-ctx-bar">${segs.filter((g) => g.tokens > 0).map((g) => `<i style="width:${Math.min(100, pct(g.tokens)).toFixed(3)}%;min-width:2px;background:${g.color}"></i>`).join('')}</div>`;
  let html = `<div class="cdt-ctx-used"><span>${htmlEsc(t.used(Math.round(pct(used))))}</span><span>${htmlEsc(ctxTokens(used))} / ${htmlEsc(ctxTokens(max))}</span></div>`;
  const cats = (Array.isArray(m?.categories) ? m.categories : [])
    .filter((c) => c && typeof c === 'object')
    .map((c) => ({ name: String(c.name || ''), tokens: ctxNum(c.tokens), color: c.color, isDeferred: Boolean(c.isDeferred) }));
  if (!cats.length) {
    const note = details.querySelector('.workspace-context-unavailable')?.textContent?.trim();
    return `${html}${bar([{ tokens: used, color: CTX_COLORS.blue }])}${note ? `<p class="cdt-ctx-note">${htmlEsc(note)}</p>` : ''}`;
  }
  const reserve = (c) => /free space|buffer/i.test(c.name);
  const main = cats.filter((c) => !c.isDeferred && !reserve(c)).sort((a, b) => b.tokens - a.tokens);
  const kept = cats.filter((c) => !c.isDeferred && reserve(c)).sort((a, b) => Number(/buffer/i.test(b.name)) - Number(/buffer/i.test(a.name)));
  const deferred = cats.filter((c) => c.isDeferred).sort((a, b) => b.tokens - a.tokens);
  html += bar([...main, ...kept.filter((c) => /buffer/i.test(c.name))].map((c) => ({ tokens: c.tokens, color: ctxColor(c) })));
  const label = (name) => t.names[name.toLowerCase()] || name;
  const row = (c) => `<div class="cdt-ctx-row"><i style="background:${ctxColor(c)}"></i><span title="${htmlEsc(label(c.name))}">${htmlEsc(label(c.name))}</span><b>${htmlEsc(ctxTokens(c.tokens))}</b><em>${c.isDeferred ? '—' : `${pct(c.tokens).toFixed(1)}%`}</em></div>`;
  html += main.map(row).join('');
  if (kept.length) html += `<div class="cdt-ctx-gap"></div>${kept.map(row).join('')}`;
  if (deferred.length) html += `<div class="cdt-ctx-gap-s"></div>${deferred.map(row).join('')}`;
  const list = (key, title, items) => `<details class="cdt-ctx-more" data-key="${key}"${ctxState.open[key] ? ' open' : ''}><summary><span>${htmlEsc(title)}</span><b>${items.length}</b></summary>${items.map(([text, tokens]) => `<div title="${htmlEsc(text)}"><span>${htmlEsc(text)}</span><b>${htmlEsc(ctxTokens(ctxNum(tokens)))}</b></div>`).join('')}</details>`;
  const tools = (Array.isArray(m.mcpTools) ? m.mcpTools : []).filter(Boolean).map((x) => [`${x.serverName ? `${x.serverName} · ` : ''}${x.name ?? ''}`, x.tokens]);
  const files = (Array.isArray(m.memoryFiles) ? m.memoryFiles : []).filter(Boolean).map((x) => [x.path ?? '', x.tokens]);
  if (tools.length || files.length) html += '<div class="cdt-ctx-gap-s"></div>';
  if (tools.length) html += list('mcp', t.mcpTools, tools);
  if (files.length) html += list('mem', t.memoryFiles, files);
  return html;
}

function clearContextPanel() {
  ctxState.observer?.disconnect();
  ctxState.observer = null;
  ctxState.box?.remove();
  ctxState.box = null;
  ctxState.html = '';
  if (ctxState.details) delete ctxState.details.dataset.cdtCtx;
  ctxState.details = null;
}

function ensureContextPanel() {
  const details = document.querySelector('aside.workspace-inspector-overview .workspace-context-details');
  if (details !== ctxState.details) {
    clearContextPanel();
    if (!details) return;
    ctxState.details = details;
    // ClaudeWeb updates the numbers in place (text changes), which the page-wide observer ignores
    ctxState.observer = new MutationObserver((records) => {
      if (records.every((r) => ctxState.box && ctxState.box.contains(r.target))) return;
      scheduleEnhance();
    });
    ctxState.observer.observe(details, { childList: true, subtree: true, characterData: true });
  }
  const source = contextSource();
  const html = source ? contextHtml(source, details) : '';
  if (!html) {
    ctxState.box?.remove();
    ctxState.box = null;
    ctxState.html = '';
    delete details.dataset.cdtCtx;
    return;
  }
  if (!ctxState.box || !details.contains(ctxState.box)) {
    const box = document.createElement('div');
    box.className = 'cdt-ctx';
    box.dataset.cdtFeature = 'ctx';
    box.addEventListener('toggle', (event) => {
      const d = event.target;
      if (d?.matches?.('details[data-key]')) ctxState.open[d.dataset.key] = d.open;
    }, true);
    details.prepend(box);
    ctxState.box = box;
    ctxState.html = '';
  }
  if (html !== ctxState.html) {
    ctxState.box.innerHTML = html;
    ctxState.html = html;
  }
  details.dataset.cdtCtx = '';
}

// ----- side chats in long sessions
// ClaudeWeb sends the whole conversation (every message, tool input and tool
// output) as the side chat's context and its server refuses more than
// 2,000,000 characters, so long sessions get "could not create the side chat".
// The request is trimmed on its way out instead: tool payloads and thinking are
// shortened first, then the oldest messages are left out (with a note saying
// so), always keeping the recent conversation. Nothing else is touched.

const SIDE_CHAT_LIMIT = 1_950_000;
const sideFix = { original: null, wrapper: null };

function clip(value, max) {
  let str = value;
  if (typeof str !== 'string') {
    try { str = JSON.stringify(value ?? ''); } catch { str = String(value); }
  }
  return str.length > max ? `${str.slice(0, max)}\n…[${str.length - max} more characters left out]` : str;
}

// returns { context, trimmed, omitted } with context.length <= SIDE_CHAT_LIMIT
function fitSideChatContext(context) {
  let messages;
  try { messages = JSON.parse(context); } catch { messages = null; }
  if (!Array.isArray(messages)) return { context: context.slice(-SIDE_CHAT_LIMIT), trimmed: true, omitted: 0 };
  const shrink = (list, max) => list.map((m) => {
    if (!m || typeof m !== 'object') return m;
    const out = { ...m };
    if (out.tool && typeof out.tool === 'object') out.tool = { name: out.tool.name, input: clip(out.tool.input, max), result: clip(out.tool.result, max) };
    if (out.kind && out.kind !== 'text' && typeof out.text === 'string') out.text = clip(out.text, max);
    if (typeof out.text === 'string' && out.text.length > max * 10) out.text = clip(out.text, max * 10);
    return out;
  });
  let list = messages;
  for (const max of [4000, 1500, 400]) {
    list = shrink(messages, max);
    const text = JSON.stringify(list);
    if (text.length <= SIDE_CHAT_LIMIT) return { context: text, trimmed: true, omitted: 0 };
  }
  // still too long: keep the most recent messages that fit, after a note
  const note = (n) => ({ role: 'system', kind: 'text', text: `[${n} earlier messages of the main conversation were left out to fit the side chat's size limit]`, attachments: [] });
  let lo = 1;
  let hi = list.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (JSON.stringify([note(mid), ...list.slice(mid)]).length <= SIDE_CHAT_LIMIT) hi = mid;
    else lo = mid + 1;
  }
  const kept = [note(lo), ...list.slice(lo)];
  const text = JSON.stringify(kept);
  return text.length <= SIDE_CHAT_LIMIT
    ? { context: text, trimmed: true, omitted: lo }
    : { context: text.slice(-SIDE_CHAT_LIMIT), trimmed: true, omitted: lo };
}

function startSideChatFix() {
  if (sideFix.wrapper || typeof window.fetch !== 'function') return;
  const original = window.fetch;
  const wrapper = function fetch(input, init) {
    try {
      const url = typeof input === 'string' ? input : input?.url;
      const method = String(init?.method || input?.method || 'GET').toUpperCase();
      if (method === 'POST' && url && typeof init?.body === 'string' && init.body.length > SIDE_CHAT_LIMIT
        && new URL(url, location.href).pathname === '/api/side-chats') {
        const body = JSON.parse(init.body);
        if (typeof body?.context === 'string' && body.context.length > SIDE_CHAT_LIMIT) {
          const fitted = fitSideChatContext(body.context);
          body.context = fitted.context;
          init = { ...init, body: JSON.stringify(body) };
          notify(fitted.omitted ? L().sideChatTrimmedOld(fitted.omitted) : L().sideChatTrimmed, 'info');
        }
      }
    } catch (err) {
      console.warn('[claude-desktop-theme] side chat context:', err);
    }
    return original.call(this, input, init);
  };
  sideFix.original = original;
  sideFix.wrapper = wrapper;
  window.fetch = wrapper;
}

function stopSideChatFix() {
  if (!sideFix.wrapper) return;
  if (window.fetch === sideFix.wrapper) window.fetch = sideFix.original;
  sideFix.wrapper = null;
  sideFix.original = null;
}

// ----- dragging conversations in the sidebar
// Drop a conversation on Pinned to pin it (or reorder the pins), on one of
// ClaudeWeb's sections to move it there (or reorder the section), or back on
// Recents to unpin it / take it out of its section. Each change goes through
// ClaudeWeb's own state and save path, exactly as its menus would make it, so
// it is stored on the server and reaches other devices. Recents keep
// ClaudeWeb's automatic order (activity, creation or name), as in Desktop.
// ClaudeWeb exposes no API for this, so the rows and setters are found through
// React's fibers; if they cannot be found the drop does nothing.

const drag = { listening: false, pending: null, active: null, raf: 0, suppressUntil: 0 };

function reactFiber(el) {
  if (!el) return null;
  const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
  return key ? el[key] : null;
}

// Row keys: "pinned:<project>:<session>", "section-<id>:<project>:<session>",
// "recent:<project>:<session>", "project:<project>:<session>"
function rowInfo(row) {
  const key = reactFiber(row)?.key;
  if (typeof key !== 'string') return null;
  const parts = key.split(':');
  if (parts.length < 3) return null;
  const sessionId = parts.pop();
  const projectId = parts.pop();
  const list = parts.join(':');
  if (!sessionId) return null;
  if (list === 'pinned' || list === 'recent' || list === 'project') return { list, projectId, sessionId };
  if (list.startsWith('section-')) return { list: 'section', sectionId: list.slice(8), projectId, sessionId };
  return null;
}

function workspaceContext() {
  let f = reactFiber(document.querySelector('aside.workspace-sidebar'));
  for (let n = 0; f && n < 150; n += 1, f = f.return) {
    const v = f.memoizedProps?.value;
    if (v && typeof v === 'object' && typeof v.toggleSessionPin === 'function' && Array.isArray(v.pinnedSessionIds)) return v;
  }
  return null;
}

// The sidebar keeps its sections in a hook: the memo holding { sections,
// sessionSections, ... } is followed by the callback that saves it.
function sectionSetter() {
  let f = reactFiber(document.querySelector('aside.workspace-sidebar'));
  for (let n = 0; f && n < 40; n += 1, f = f.return) {
    if (f.tag !== 0 && f.tag !== 11 && f.tag !== 15) continue;
    for (let h = f.memoizedState, i = 0; h && i < 400; h = h.next, i += 1) {
      const v = h.memoizedState;
      if (Array.isArray(v) && v[0] && typeof v[0] === 'object' && Array.isArray(v[0].sections)
        && v[0].sessionSections && typeof v[0].sessionSections === 'object') {
        const next = h.next?.memoizedState;
        return Array.isArray(next) && typeof next[0] === 'function' ? next[0] : null;
      }
    }
  }
  return null;
}

function sidebarRows() {
  return [...document.querySelectorAll('aside.workspace-sidebar .workspace-nav-row')]
    .map((row) => ({ row, info: rowInfo(row) }))
    .filter((r) => r.info);
}

// toggleSessionPin appends; reorder by unpinning from the first difference and
// pinning again in the wanted order.
function applyPinnedOrder(ctx, desired) {
  const current = ctx.pinnedSessionIds.filter((id) => typeof id === 'string');
  let i = 0;
  while (i < current.length && i < desired.length && current[i] === desired[i]) i += 1;
  if (i === current.length && i === desired.length) return;
  for (const id of current.slice(i)) ctx.toggleSessionPin(id);
  for (const id of desired.slice(i)) ctx.toggleSessionPin(id);
}

function pinAt(ctx, sessionId, beforeId) {
  const current = ctx.pinnedSessionIds.filter((id) => typeof id === 'string');
  const desired = current.filter((id) => id !== sessionId);
  let at = beforeId && beforeId !== sessionId ? desired.indexOf(beforeId) : -1;
  if (at < 0) {
    // after the last pin shown in this mode; pins of the other mode keep their places
    const shown = sidebarRows().filter((r) => r.info.list === 'pinned' && r.info.sessionId !== sessionId);
    const last = shown.length ? shown[shown.length - 1].info.sessionId : null;
    at = last && desired.includes(last) ? desired.indexOf(last) + 1 : desired.length;
  }
  desired.splice(at, 0, sessionId);
  applyPinnedOrder(ctx, desired);
}

function unpinSession(ctx, sessionId) {
  if (ctx.pinnedSessionIds.includes(sessionId)) ctx.toggleSessionPin(sessionId);
}

// Order inside a section follows the order of sessionSections' entries.
function moveToSection(setSections, sessionId, sectionId, beforeId) {
  setSections((prev) => {
    const entries = Object.entries(prev.sessionSections || {}).filter(([id]) => id !== sessionId);
    if (sectionId) {
      let at = beforeId ? entries.findIndex(([id, sec]) => id === beforeId && sec === sectionId) : -1;
      if (at < 0) {
        let last = -1;
        entries.forEach(([, sec], idx) => { if (sec === sectionId) last = idx; });
        at = last >= 0 ? last + 1 : entries.length;
      }
      entries.splice(at, 0, [sessionId, sectionId]);
    }
    return { ...prev, sessionSections: Object.fromEntries(entries) };
  });
}

function navigation() {
  return document.querySelector('aside.workspace-sidebar nav.workspace-navigation');
}

function containerOf(host) {
  if (!host) return null;
  if (host.matches('[data-cdt-feature="pin-drop"]')) return { kind: 'pinned', el: host };
  if (host.classList.contains('workspace-conversation-section')) {
    const id = reactFiber(host)?.key;
    return id ? { kind: 'section', sectionId: String(id), el: host } : null;
  }
  if (host.classList.contains('workspace-recents')) return { kind: 'recent', el: host };
  const rows = [...host.querySelectorAll('.workspace-nav-row')].map(rowInfo);
  if (rows.some((r) => r && r.list === 'pinned')) return { kind: 'pinned', el: host };
  if (host.querySelector('.workspace-project-tree')) return { kind: 'project', el: host };
  return null;
}

function dropTargetAt(x, y, source) {
  const nav = navigation();
  const el = document.elementFromPoint(x, y);
  if (!nav || !el || !nav.contains(el)) return null;
  const c = containerOf(el.closest('[data-cdt-feature="pin-drop"]') || el.closest('section'));
  if (!c || c.kind === 'project') return null;
  if (c.kind === 'recent') {
    return source.list === 'pinned' || source.list === 'section' ? { ...c, beforeId: null, line: null } : null;
  }
  const rows = [...c.el.querySelectorAll('.workspace-nav-row')]
    .map((row) => ({ row, info: rowInfo(row) }))
    .filter((r) => r.info && r.info.list === c.kind && (c.kind !== 'section' || r.info.sectionId === c.sectionId));
  let beforeId = null;
  let line = null;
  for (const r of rows) {
    const b = r.row.getBoundingClientRect();
    if (y < b.top + b.height / 2) {
      beforeId = r.info.sessionId;
      line = { top: b.top, left: b.left, width: b.width };
      break;
    }
  }
  if (!beforeId && rows.length) {
    const b = rows[rows.length - 1].row.getBoundingClientRect();
    line = { top: b.bottom, left: b.left, width: b.width };
  }
  return { ...c, beforeId, line };
}

function performDrop(source, target) {
  const ctx = workspaceContext();
  if (target.kind === 'pinned') {
    if (!ctx) return false;
    pinAt(ctx, source.sessionId, target.beforeId);
    return true;
  }
  if (target.kind === 'section') {
    const setSections = sectionSetter();
    if (!setSections) return false;
    moveToSection(setSections, source.sessionId, target.sectionId, target.beforeId);
    if (source.list === 'pinned' && ctx) unpinSession(ctx, source.sessionId);
    return true;
  }
  if (target.kind === 'recent') {
    if (source.list === 'pinned') {
      if (!ctx) return false;
      unpinSession(ctx, source.sessionId);
    } else if (source.list === 'section') {
      const setSections = sectionSetter();
      if (!setSections) return false;
      moveToSection(setSections, source.sessionId, null, null);
    }
    return true;
  }
  return false;
}

function scrollParent(el) {
  for (let n = el?.parentElement; n && n !== document.body; n = n.parentElement) {
    const style = getComputedStyle(n);
    if (/(auto|scroll)/.test(style.overflowY) && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}

function moveDrag(x, y) {
  const a = drag.active;
  if (!a) return;
  a.x = x;
  a.y = y;
  a.ghost.style.left = `${x}px`;
  a.ghost.style.top = `${y}px`;
  const t = dropTargetAt(x, y, a.info);
  const highlight = t && !t.line ? t.el : null;
  if (a.highlight && a.highlight !== highlight) delete a.highlight.dataset.cdtDropTarget;
  if (highlight) highlight.dataset.cdtDropTarget = 'true';
  a.highlight = highlight;
  if (t && t.line) {
    a.line.style.top = `${t.line.top}px`;
    a.line.style.left = `${t.line.left}px`;
    a.line.style.width = `${t.line.width}px`;
    a.line.hidden = false;
  } else {
    a.line.hidden = true;
  }
  a.target = t;
  document.documentElement.dataset.cdtDragging = t ? 'true' : 'none';
}

function autoScroll() {
  const a = drag.active;
  if (!a) return;
  if (a.scroller) {
    const r = a.scroller.getBoundingClientRect();
    const edge = 40;
    let dy = 0;
    if (a.y < r.top + edge) dy = -Math.ceil((r.top + edge - a.y) / 4);
    else if (a.y > r.bottom - edge) dy = Math.ceil((a.y - (r.bottom - edge)) / 4);
    if (dy) {
      a.scroller.scrollTop += dy;
      moveDrag(a.x, a.y);
    }
  }
  drag.raf = requestAnimationFrame(autoScroll);
}

function beginDrag(x, y) {
  const p = drag.pending;
  if (!p) return;
  clearTimeout(p.timer);
  drag.pending = null;
  const ghost = document.createElement('div');
  ghost.className = 'cdt-drag-ghost';
  ghost.dataset.cdtFeature = 'drag';
  ghost.textContent = p.row.querySelector('.workspace-nav-main')?.title || p.row.textContent.trim();
  const line = document.createElement('div');
  line.className = 'cdt-drop-line';
  line.dataset.cdtFeature = 'drag';
  line.hidden = true;
  document.body.append(ghost, line);
  // nothing pinned yet: offer a place to drop at the top of the list
  let pinZone = null;
  const nav = navigation();
  if (nav && !sidebarRows().some((r) => r.info.list === 'pinned')) {
    pinZone = document.createElement('div');
    pinZone.className = 'cdt-pin-drop';
    pinZone.dataset.cdtFeature = 'pin-drop';
    pinZone.textContent = L().dropToPin;
    nav.insertBefore(pinZone, nav.firstChild);
  }
  p.row.dataset.cdtDragSource = 'true';
  drag.active = { ...p, ghost, line, pinZone, target: null, highlight: null, scroller: scrollParent(p.row), x, y };
  if (p.type !== 'mouse') navigator.vibrate?.(10);
  moveDrag(x, y);
  drag.raf = requestAnimationFrame(autoScroll);
}

function endDrag(drop) {
  const a = drag.active;
  drag.active = null;
  cancelAnimationFrame(drag.raf);
  if (!a) return;
  a.ghost.remove();
  a.line.remove();
  a.pinZone?.remove();
  if (a.highlight) delete a.highlight.dataset.cdtDropTarget;
  delete a.row.dataset.cdtDragSource;
  delete document.documentElement.dataset.cdtDragging;
  drag.suppressUntil = Date.now() + 400;
  if (!drop || !a.target) return;
  try {
    if (!performDrop(a.info, a.target)) notify(L().dragFailed, 'error');
  } catch (err) {
    console.warn('[claude-desktop-theme] drag:', err);
    notify(L().dragFailed, 'error');
  }
}

function cancelPending() {
  if (drag.pending) clearTimeout(drag.pending.timer);
  drag.pending = null;
}

function onDragPointerDown(event) {
  if (drag.active || event.button !== 0 || !event.isPrimary) return;
  const target = event.target;
  const row = target?.closest?.('aside.workspace-sidebar .workspace-nav-row');
  if (!row || target.closest('.workspace-row-tools, input, textarea, [contenteditable="true"]')) return;
  const info = rowInfo(row);
  if (!info) return;
  cancelPending();
  const pending = { row, info, x: event.clientX, y: event.clientY, pointerId: event.pointerId, type: event.pointerType, timer: 0 };
  // touch and pen: hold still for a moment, so a swipe still scrolls the list
  if (event.pointerType !== 'mouse') pending.timer = setTimeout(() => beginDrag(pending.x, pending.y), 380);
  drag.pending = pending;
}

function onDragPointerMove(event) {
  const p = drag.pending;
  if (p && event.pointerId === p.pointerId) {
    const moved = Math.hypot(event.clientX - p.x, event.clientY - p.y);
    if (p.type === 'mouse') {
      if (moved >= 5) beginDrag(event.clientX, event.clientY);
    } else if (moved > 8) {
      cancelPending();
    }
  }
  if (drag.active && event.pointerId === drag.active.pointerId) {
    event.preventDefault();
    moveDrag(event.clientX, event.clientY);
  }
}

function onDragPointerUp(event) {
  if (drag.active && event.pointerId === drag.active.pointerId) endDrag(event.type === 'pointerup');
  else cancelPending();
}

function onDragKeyDown(event) {
  if (event.key === 'Escape' && drag.active) {
    event.preventDefault();
    event.stopPropagation();
    endDrag(false);
  }
}

function onDragTouchMove(event) {
  if (drag.active) event.preventDefault();
}

function onDragClick(event) {
  if (Date.now() < drag.suppressUntil && event.target?.closest?.('aside.workspace-sidebar')) {
    event.preventDefault();
    event.stopPropagation();
    drag.suppressUntil = 0;
  }
}

function onDragContextMenu(event) {
  if (drag.active || (drag.pending && drag.pending.type !== 'mouse')) event.preventDefault();
}

const DRAG_LISTENERS = [
  [document, 'pointerdown', onDragPointerDown, { capture: true }],
  [window, 'pointermove', onDragPointerMove, { capture: true, passive: false }],
  [window, 'pointerup', onDragPointerUp, { capture: true }],
  [window, 'pointercancel', onDragPointerUp, { capture: true }],
  [window, 'keydown', onDragKeyDown, { capture: true }],
  [document, 'touchmove', onDragTouchMove, { capture: true, passive: false }],
  [document, 'click', onDragClick, { capture: true }],
  [document, 'contextmenu', onDragContextMenu, { capture: true }],
];

function startDragging() {
  if (drag.listening) return;
  drag.listening = true;
  for (const [target, type, fn, opts] of DRAG_LISTENERS) target.addEventListener(type, fn, opts);
}

function stopDragging() {
  if (!drag.listening) return;
  drag.listening = false;
  for (const [target, type, fn, opts] of DRAG_LISTENERS) target.removeEventListener(type, fn, opts);
  endDrag(false);
  cancelPending();
  removeFeature('pin-drop');
  removeFeature('drag');
}

function enhanceAll() {
  if (!state.api) return;
  const s = state.settings;
  const mode = detectMode();
  const steps = [
    ['nav', s.navButtons, () => ensureNav()],
    ['mic', s.dictation, () => ensureMic(mode)],
    ['disclaimer', true, () => ensureDisclaimer(mode)],
    ['speak', s.readAloud, () => ensureSpeakers()],
    ['env', s.environment, () => ensureEnvironment(mode)],
    ['ctx', s.panelLayout, () => ensureContextPanel()],
    ['sidechat', s.sideChatFit, () => startSideChatFix()],
  ];
  for (const [name, on, run] of steps) {
    try {
      if (on) run();
      else {
        if (name === 'mic') stopDictation();
        if (name === 'speak') stopSpeaking();
        if (name === 'ctx') clearContextPanel();
        if (name === 'sidechat') stopSideChatFix();
        removeFeature(name);
      }
    } catch (err) {
      console.warn(`[claude-desktop-theme] ${name}:`, err);
    }
  }
  if (s.dragSessions) startDragging();
  else stopDragging();
  try { ensurePlaceholder(mode); } catch (err) { console.warn('[claude-desktop-theme] placeholder:', err); }
  if (s.expandContext) {
    try { ensureContextOpen(mode); } catch (err) { console.warn('[claude-desktop-theme] context:', err); }
  }
}

function scheduleEnhance() {
  if (enh.scheduled) return;
  enh.scheduled = true;
  requestAnimationFrame(() => {
    enh.scheduled = false;
    enhanceAll();
  });
}

function startEnhancements() {
  if (enh.observer || typeof MutationObserver === 'undefined') return;
  enh.observer = new MutationObserver(scheduleEnhance);
  enh.observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-mode', 'placeholder', 'aria-expanded'],
  });
  scheduleEnhance();
}

function stopEnhancements() {
  enh.observer?.disconnect();
  enh.observer = null;
  stopDictation();
  stopSpeaking();
  restorePlaceholders();
  stopDragging();
  clearContextPanel();
  stopSideChatFix();
  for (const name of ['nav', 'mic', 'disclaimer', 'speak', 'env', 'ctx']) removeFeature(name);
  delete document.documentElement.dataset.cdtMode;
}

// -------------------------------------------------------------- lifecycle

export async function activate(api) {
  state.api = api;
  state.settings = loadSettings(api);
  detectMode();
  applyLook();
  // Fonts load in the background so a slow connection never delays the look.
  loadFonts(api).catch((err) => {
    console.warn('[claude-desktop-theme] fonts unavailable:', err);
    state.fontStatus = 'failed';
    notifyFonts();
  });
  startEnhancements();
  if (typeof api.onContextChange === 'function') {
    const off = api.onContextChange(() => {
      applyLook();
      scheduleEnhance();
    });
    api.signal?.addEventListener('abort', () => { try { off?.(); } catch { /* noop */ } }, { once: true });
  }
}

export function deactivate() {
  stopEnhancements();
  unloadFonts();
  state.fontListeners.clear();
  state.lastCss = null;
  state.api = null;
}

// The overlay slot keeps the theme active on every page; it draws nothing.
export function mountLayer() {}
export function unmountLayer() {}

// --------------------------------------------------------- settings panel

const PANEL_TEXT = {
  zh: {
    intro: '让 ClaudeWeb 的样子和用法与 Claude Desktop 一致，聊天模式对应 Desktop 的 Chat 页，代码模式对应 Code 页。跟随 ClaudeWeb 的明暗主题：「暖白」和「浅色」对应 Desktop 浅色，「深色」对应 Desktop 深色。',
    palette: '配色',
    warm: '暖·经典 Claude 米色（默认）',
    subtle: '微暖（Desktop 新设计的暖灰）',
    neutral: '中性灰（Desktop 最新的配色）',
    replyFont: 'Claude 回复字体',
    sans: '无衬线（Desktop 默认）',
    serif: '衬线',
    sidebar: '侧边栏',
    attached: '贴边（Desktop 默认）',
    floating: '悬浮圆角卡片',
    size: '正文字号',
    sizeHint: (n) => (n === 15 ? `${n}px（Desktop 默认）` : `${n}px`),
    features: 'Desktop 功能',
    dictation: '语音输入（麦克风按钮）',
    readAloud: '朗读 Claude 的回复',
    navButtons: '左上角前进 / 后退按钮',
    environment: '代码模式右侧栏显示「环境」',
    expandContext: '代码模式自动展开上下文明细',
    hideClawd: '隐藏输入框旁的像素小动物',
    dragSessions: '拖动会话：拖到「置顶」或分区里，并调整顺序',
    panelLayout: '右侧栏按 Desktop 排版：环境一组，上下文显示「已使用」和分类明细',
    sideChatFit: '长会话也能开侧边聊天（超过 ClaudeWeb 的上限时自动精简上下文）',
    fonts: '字体',
    status: {
      idle: '尚未加载',
      loading: '正在加载 fonts/ 文件夹里的字体…',
      loaded: '正在使用 fonts/ 文件夹里的字体',
      missing: 'fonts/ 文件夹里没有字体，正在使用 ClaudeWeb 自带的 Inter / Source Serif 4',
      failed: '字体加载失败，正在使用备用字体',
    },
    reset: '恢复默认',
  },
  en: {
    intro: 'Makes ClaudeWeb look and work like Claude Desktop: Chat mode follows Desktop\'s Chat tab and Code mode its Code tab. It follows the ClaudeWeb theme: Warm and Light map to Desktop light, Dark to Desktop dark.',
    palette: 'Palette',
    warm: 'Warm: classic Claude cream (default)',
    subtle: 'Subtle warm greys (Desktop\'s newer design)',
    neutral: 'Neutral grey (Desktop\'s newest palette)',
    replyFont: 'Claude reply font',
    sans: 'Sans (Desktop default)',
    serif: 'Serif',
    sidebar: 'Sidebar',
    attached: 'Attached (Desktop default)',
    floating: 'Floating rounded card',
    size: 'Message text size',
    sizeHint: (n) => (n === 15 ? `${n}px (Desktop default)` : `${n}px`),
    features: 'Desktop features',
    dictation: 'Dictation (microphone button)',
    readAloud: 'Read Claude\'s replies aloud',
    navButtons: 'Back / forward buttons',
    environment: 'Environment section in Code mode\'s right panel',
    expandContext: 'Open the context details in Code mode',
    hideClawd: 'Hide the pixel pet by the composer',
    dragSessions: 'Drag conversations to Pinned or a section, and reorder them',
    panelLayout: 'Right panel laid out as in Desktop: one Environment group, context usage and breakdown',
    sideChatFit: 'Side chats in long sessions (context trimmed to ClaudeWeb\'s limit)',
    fonts: 'Fonts',
    status: {
      idle: 'Not loaded yet',
      loading: 'Loading the fonts in the fonts/ folder…',
      loaded: 'Using the fonts in the fonts/ folder',
      missing: 'No fonts in the fonts/ folder; using the Inter and Source Serif 4 that ClaudeWeb ships',
      failed: 'Fonts failed to load; using fallbacks',
    },
    reset: 'Reset to defaults',
  },
};

let panelCleanup = null;

export function mountSettings(container, api) {
  const t = /^zh/i.test(api?.context?.locale || document.documentElement.lang || '') ? PANEL_TEXT.zh : PANEL_TEXT.en;

  const root = document.createElement('div');
  root.style.cssText = 'display:flex;flex-direction:column;gap:20px;padding:16px 20px 24px;font:14px/1.5 var(--cdt-sans, system-ui);color:hsl(var(--foreground));';

  const intro = document.createElement('p');
  intro.textContent = t.intro;
  intro.style.cssText = 'margin:0;color:hsl(var(--muted-foreground));font-size:13px;';
  root.appendChild(intro);

  const controls = [];
  const update = (patch) => {
    state.settings = sanitize({ ...state.settings, ...patch });
    saveSettings(api, state.settings);
    applyLook();
    scheduleEnhance();
    render();
  };

  const group = (label) => {
    const fs = document.createElement('fieldset');
    fs.style.cssText = 'border:0;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;';
    const lg = document.createElement('legend');
    lg.textContent = label;
    lg.style.cssText = 'padding:0;margin-bottom:6px;font-weight:500;';
    fs.appendChild(lg);
    root.appendChild(fs);
    return fs;
  };

  const option = (fs, type, name, value, label) => {
    const row = document.createElement('label');
    row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:7px 10px;border-radius:8px;cursor:pointer;border:1px solid hsl(var(--border));';
    const input = document.createElement('input');
    input.type = type;
    input.name = `cdt-${name}`;
    input.style.accentColor = 'var(--cdt-clay, #d97757)';
    input.addEventListener('change', () => {
      if (type === 'checkbox') update({ [name]: input.checked });
      else if (input.checked) update({ [name]: value });
    });
    const span = document.createElement('span');
    span.textContent = label;
    row.append(input, span);
    fs.appendChild(row);
    controls.push({ input, row, type, name, value });
  };

  const g0 = group(t.palette);
  option(g0, 'radio', 'palette', 'warm', t.warm);
  option(g0, 'radio', 'palette', 'subtle', t.subtle);
  option(g0, 'radio', 'palette', 'neutral', t.neutral);

  const g1 = group(t.replyFont);
  option(g1, 'radio', 'replyFont', 'sans', t.sans);
  option(g1, 'radio', 'replyFont', 'serif', t.serif);

  const g2 = group(t.sidebar);
  option(g2, 'radio', 'sidebar', 'attached', t.attached);
  option(g2, 'radio', 'sidebar', 'floating', t.floating);

  const g3 = group(t.size);
  for (const n of [14, 15, 16, 17]) option(g3, 'radio', 'textSize', n, t.sizeHint(n));

  const g4 = group(t.features);
  for (const k of ['dragSessions', 'dictation', 'readAloud', 'navButtons', 'environment', 'panelLayout', 'expandContext', 'sideChatFit', 'hideClawd']) option(g4, 'checkbox', k, true, t[k]);

  const g5 = group(t.fonts);
  const fontLine = document.createElement('div');
  fontLine.style.cssText = 'font-size:13px;color:hsl(var(--muted-foreground));';
  g5.appendChild(fontLine);
  const sample = document.createElement('div');
  sample.style.cssText = 'display:flex;flex-direction:column;gap:4px;padding:10px 12px;border-radius:8px;background:var(--cdt-bubble, hsl(var(--muted)));';
  for (const [family, text] of [['var(--cdt-sans)', 'Sans — The quick brown fox 敏捷的狐狸'], ['var(--cdt-serif)', 'Serif — The quick brown fox 敏捷的狐狸'], ['var(--cdt-mono)', 'Mono — const answer = 42;']]) {
    const line = document.createElement('div');
    line.textContent = text;
    line.style.fontFamily = family;
    sample.appendChild(line);
  }
  g5.appendChild(sample);

  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = t.reset;
  reset.style.cssText = 'align-self:flex-start;padding:6px 12px;border-radius:8px;border:1px solid hsl(var(--border));background:transparent;color:inherit;cursor:pointer;font:inherit;';
  reset.addEventListener('click', () => update({ ...DEFAULTS }));
  root.appendChild(reset);

  function render() {
    for (const c of controls) {
      const on = c.type === 'checkbox' ? state.settings[c.name] === true : state.settings[c.name] === c.value;
      c.input.checked = on;
      c.row.style.background = on ? 'var(--cdt-hover, hsl(var(--muted)))' : 'transparent';
    }
    fontLine.textContent = t.status[state.fontStatus] || '';
  }
  const onFonts = () => render();
  state.fontListeners.add(onFonts);
  render();

  container.appendChild(root);
  panelCleanup = () => {
    state.fontListeners.delete(onFonts);
    root.remove();
  };
}

export function unmountSettings() {
  if (panelCleanup) panelCleanup();
  panelCleanup = null;
}
