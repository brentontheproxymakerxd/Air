import type { AirSettings, ChatChannelId, ChatMessage, CloakPresetId, AiChatMessage, UserSession } from '../types/air';

const SETTINGS_KEY = 'air_settings_v1';
const AUTH_KEY = 'air_session_v1';
const CHAT_KEY = 'air_chat_messages_v1';
const AI_CHAT_KEY = 'air_ai_messages_v1';

export const DEFAULT_SETTINGS: AirSettings = {
  theme: 'clouds',
  darkMode: false,
  sidebarCollapsed: false,
  cloakPreset: 'default',
  customCloakTitle: '',
  geminiApiKey: '',
  youtubeApiKey: '',
  googleClientId: '',
  recaptchaSiteKey: '',
  proxyTransport: 'builtin',
  ultravioletPrefix: '/uv/service/',
  scramjetPrefix: '/scramjet/',
  wispUrl: '',
  searchEngineUrl: 'https://www.google.com/search?q=',
};

export const CLOAK_PRESETS: Record<
  Exclude<CloakPresetId, 'custom'>,
  { label: string; title: string; faviconBg: string; faviconFg: string; glyph: string }
> = {
  default: {
    label: 'Air (Default)',
    title: 'Air — Web Proxy & Entertainment Hub',
    faviconBg: '#0ea5e9',
    faviconFg: '#ffffff',
    glyph: 'A',
  },
  'google-drive': {
    label: 'Google Drive',
    title: 'Home - Google Drive',
    faviconBg: '#1a73e8',
    faviconFg: '#ffffff',
    glyph: 'D',
  },
  canvas: {
    label: 'Canvas',
    title: 'Dashboard',
    faviconBg: '#e13f2b',
    faviconFg: '#ffffff',
    glyph: 'C',
  },
  classroom: {
    label: 'Google Classroom',
    title: 'Home',
    faviconBg: '#1e8e3e',
    faviconFg: '#ffffff',
    glyph: 'G',
  },
  wikipedia: {
    label: 'Wikipedia',
    title: 'Wikipedia, the free encyclopedia',
    faviconBg: '#334155',
    faviconFg: '#ffffff',
    glyph: 'W',
  },
};

export function loadSettings(): AirSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AirSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSession(): UserSession | null {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserSession;
    return parsed?.authenticated ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSession(session: UserSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(AUTH_KEY);
    } else {
      localStorage.setItem(AUTH_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage errors
  }
}

export function applyTabCloak(preset: CloakPresetId, customTitle: string): void {
  if (typeof document === 'undefined') return;

  if (preset === 'custom') {
    document.title = customTitle.trim() || 'Notes';
  } else {
    document.title = CLOAK_PRESETS[preset].title;
  }

  const meta = preset === 'custom' ? CLOAK_PRESETS.default : CLOAK_PRESETS[preset];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${meta.faviconBg}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="${meta.faviconFg}" font-family="system-ui,sans-serif" font-size="34" font-weight="700">${meta.glyph}</text></svg>`;
  const dataUri = `data:image/svg+xml,${encodeURIComponent(svg)}`;

  let link = document.querySelector("link[rel*='icon']") as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.href = dataUri;
}

export function launchAboutBlank(): { launched: boolean; message: string } {
  try {
    const win = window.open('about:blank', '_blank');
    if (!win) {
      return {
        launched: false,
        message: 'Popup blocked by the browser or preview frame. Allow popups for this site to launch an about:blank window.',
      };
    }
    const doc = win.document;
    doc.title = document.title;
    doc.body.style.margin = '0';
    doc.body.style.height = '100vh';
    doc.body.style.overflow = 'hidden';

    const iframe = doc.createElement('iframe');
    iframe.style.border = 'none';
    iframe.style.width = '100%';
    iframe.style.height = '100%';
    iframe.style.margin = '0';
    iframe.src = window.location.href;
    doc.body.appendChild(iframe);

    return { launched: true, message: 'Opened Air inside a cloaked about:blank window.' };
  } catch {
    return {
      launched: false,
      message: 'Unable to open about:blank from this embedded frame. Open the app URL directly in a new browser tab first.',
    };
  }
}

export const INITIAL_CHAT_MESSAGES: Record<ChatChannelId, ChatMessage[]> = {
  general: [
    {
      id: 'g-1',
      channelId: 'general',
      author: 'Skyler Chen',
      role: 'Admin',
      avatarColor: '#0284c7',
      content: 'Welcome to Air Hub! Try switching atmospheric themes in Settings — Mountain and Lake both support full Dark Mode.',
      timestamp: '09:14',
      reactions: [
        { emoji: '☁️', count: 5, reactedByMe: false },
        { emoji: '✨', count: 3, reactedByMe: false },
      ],
    },
    {
      id: 'g-2',
      channelId: 'general',
      author: 'Maya Lin',
      role: 'Moderator',
      avatarColor: '#0d9488',
      content: 'Tip: You can pin the mini-player from the Music tab and keep lo-fi beats running while browsing Proxy or playing games.',
      timestamp: '09:18',
      reactions: [{ emoji: '🎧', count: 4, reactedByMe: true }],
    },
    {
      id: 'g-3',
      channelId: 'general',
      author: 'Devon Brooks',
      role: 'Member',
      avatarColor: '#4f46e5',
      content: 'The Canvas tab cloak + About:Blank launcher saved me during study hall earlier.',
      timestamp: '09:27',
      reactions: [{ emoji: '🔥', count: 2, reactedByMe: false }],
    },
  ],
  announcements: [
    {
      id: 'a-1',
      channelId: 'announcements',
      author: 'Skyler Chen',
      role: 'Admin',
      avatarColor: '#0284c7',
      content: 'Air Hub now includes Gemini 2.5 Flash support in the AI Assistant tab, plus Ultraviolet and Scramjet transport routing in the Proxy omnibox.',
      timestamp: '08:00',
      reactions: [
        { emoji: '🚀', count: 9, reactedByMe: true },
        { emoji: '👏', count: 6, reactedByMe: false },
      ],
    },
  ],
  'game-squads': [
    {
      id: 'gs-1',
      channelId: 'game-squads',
      author: 'Jordan Vega',
      role: 'Member',
      avatarColor: '#d97706',
      content: 'Anyone hopping into the Games arcade for a high-score run? Just loaded up the Lumin catalog.',
      timestamp: '10:05',
      reactions: [{ emoji: '🎮', count: 4, reactedByMe: false }],
    },
  ],
  'music-requests': [
    {
      id: 'mr-1',
      channelId: 'music-requests',
      author: 'Aria Sato',
      role: 'DJ',
      avatarColor: '#7c3aed',
      content: 'Drop your favorite synthwave or ambient study playlists here! Demo tracks work out of the box, or connect a YouTube Data API key in Settings for live search.',
      timestamp: '10:42',
      reactions: [{ emoji: '🎵', count: 7, reactedByMe: false }],
    },
  ],
};

export function loadChatMessages(): Record<ChatChannelId, ChatMessage[]> {
  try {
    const raw = localStorage.getItem(CHAT_KEY);
    if (!raw) return INITIAL_CHAT_MESSAGES;
    const parsed = JSON.parse(raw) as Partial<Record<ChatChannelId, ChatMessage[]>>;
    return {
      general: parsed.general ?? INITIAL_CHAT_MESSAGES.general,
      announcements: parsed.announcements ?? INITIAL_CHAT_MESSAGES.announcements,
      'game-squads': parsed['game-squads'] ?? INITIAL_CHAT_MESSAGES['game-squads'],
      'music-requests': parsed['music-requests'] ?? INITIAL_CHAT_MESSAGES['music-requests'],
    };
  } catch {
    return INITIAL_CHAT_MESSAGES;
  }
}

export function saveChatMessages(messages: Record<ChatChannelId, ChatMessage[]>): void {
  try {
    localStorage.setItem(CHAT_KEY, JSON.stringify(messages));
  } catch {
    // Ignore storage errors
  }
}

export function loadAiMessages(): AiChatMessage[] {
  try {
    const raw = localStorage.getItem(AI_CHAT_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as AiChatMessage[];
  } catch {
    return [];
  }
}

export function saveAiMessages(messages: AiChatMessage[]): void {
  try {
    localStorage.setItem(AI_CHAT_KEY, JSON.stringify(messages));
  } catch {
    // Ignore storage errors
  }
}
