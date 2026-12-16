export type NavTab = 'proxy' | 'games' | 'chat' | 'ai' | 'music' | 'settings';

export type ThemeId = 'clouds' | 'skyline' | 'mountain' | 'lake';

export type ProxyTransport = 'builtin' | 'ultraviolet' | 'scramjet' | 'direct';

export type CloakPresetId = 'default' | 'google-drive' | 'canvas' | 'classroom' | 'wikipedia' | 'custom';

export interface AirSettings {
  theme: ThemeId;
  darkMode: boolean;
  sidebarCollapsed: boolean;
  cloakPreset: CloakPresetId;
  customCloakTitle: string;
  geminiApiKey: string;
  youtubeApiKey: string;
  googleClientId: string;
  recaptchaSiteKey: string;
  proxyTransport: ProxyTransport;
  ultravioletPrefix: string;
  scramjetPrefix: string;
  wispUrl: string;
  searchEngineUrl: string;
}

export interface UserSession {
  authenticated: boolean;
  name: string;
  email: string;
  avatarText: string;
  avatarUrl?: string;
  authMethod: 'google' | 'preview';
  recaptchaVerified: boolean;
}

export interface ProxyBookmark {
  id: string;
  label: string;
  url: string;
  shortCode: string;
}

export type ChatChannelId = 'general' | 'announcements' | 'game-squads' | 'music-requests';

export interface ChatReaction {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

export interface ChatMessage {
  id: string;
  channelId: ChatChannelId;
  author: string;
  role: 'Admin' | 'Moderator' | 'Member' | 'DJ' | 'Host';
  avatarColor: string;
  content: string;
  timestamp: string;
  reactions: ChatReaction[];
}

export interface ChatMember {
  id: string;
  name: string;
  role: 'Admin' | 'Moderator' | 'Member' | 'DJ';
  status: 'online' | 'idle' | 'playing';
  activity?: string;
  avatarColor: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  isError?: boolean;
}

export interface MusicTrack {
  id: string;
  videoId: string;
  title: string;
  artist: string;
  durationLabel: string;
  thumbnailUrl?: string;
  accentFrom: string;
  accentTo: string;
  isDemo?: boolean;
}
