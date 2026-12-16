import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  HardDrive,
  Languages,
  Loader2,
  Mail,
  Presentation,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';

export type GoogleProxyAppKind =
  | 'drive'
  | 'docs'
  | 'sheets'
  | 'slides'
  | 'calendar'
  | 'gmail'
  | 'translate'
  | 'gemini';

interface ParsedGoogleTarget {
  kind: GoogleProxyAppKind;
  resourceId?: string;
}

export function detectGoogleProxyApp(rawUrl: string): ParsedGoogleTarget | null {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();

    if (host === 'gemini.google.com') {
      return { kind: 'gemini' };
    }
    if (host === 'translate.google.com') {
      return { kind: 'translate' };
    }
    if (host === 'drive.google.com') {
      const match = /\/(?:file\/d|folders)\/([a-zA-Z0-9_-]+)/.exec(u.pathname);
      return { kind: 'drive', resourceId: match?.[1] };
    }
    if (host === 'docs.google.com') {
      if (u.pathname.startsWith('/spreadsheets')) {
        const match = /\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/.exec(u.pathname);
        return { kind: 'sheets', resourceId: match?.[1] };
      }
      if (u.pathname.startsWith('/presentation')) {
        const match = /\/presentation\/d\/([a-zA-Z0-9_-]+)/.exec(u.pathname);
        return { kind: 'slides', resourceId: match?.[1] };
      }
      const match = /\/document\/d\/([a-zA-Z0-9_-]+)/.exec(u.pathname);
      return { kind: 'docs', resourceId: match?.[1] };
    }
    if (host === 'sheets.google.com') {
      const match = /\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/.exec(u.pathname);
      return { kind: 'sheets', resourceId: match?.[1] };
    }
    if (host === 'slides.google.com') {
      const match = /\/presentation\/d\/([a-zA-Z0-9_-]+)/.exec(u.pathname);
      return { kind: 'slides', resourceId: match?.[1] };
    }
    if (host === 'calendar.google.com') {
      return { kind: 'calendar' };
    }
    if (host === 'mail.google.com' || host === 'gmail.com' || host === 'www.gmail.com') {
      return { kind: 'gmail' };
    }
    return null;
  } catch {
    return null;
  }
}

interface GoogleWorkspaceProxyViewProps {
  targetUrl: string;
  workspaceToken: string | null;
  onConnectWorkspace: () => Promise<string | null>;
  onClearWorkspaceToken: () => void;
  onNavigate: (url: string) => void;
  onTunnelRawWeb: () => void;
}

interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
  owners?: Array<{ displayName?: string }>;
}

interface DocsParagraphElement {
  textRun?: {
    content?: string;
    textStyle?: { bold?: boolean; italic?: boolean; link?: { url?: string } };
  };
}

interface DocsStructuralElement {
  paragraph?: {
    paragraphStyle?: { namedStyleType?: string };
    bullet?: { listId?: string };
    elements?: DocsParagraphElement[];
  };
  table?: {
    tableRows?: Array<{
      tableCells?: Array<{
        content?: DocsStructuralElement[];
      }>;
    }>;
  };
}

interface GoogleDocData {
  documentId: string;
  title: string;
  body?: { content?: DocsStructuralElement[] };
}

interface GoogleSheetMeta {
  properties?: { title?: string };
  sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
}

interface GoogleSlidePage {
  objectId: string;
  pageElements?: Array<{
    objectId?: string;
    shape?: {
      text?: {
        textElements?: Array<{ textRun?: { content?: string } }>;
      };
    };
    table?: {
      tableRows?: Array<{
        tableCells?: Array<{
          text?: { textElements?: Array<{ textRun?: { content?: string } }> };
        }>;
      }>;
    };
  }>;
}

interface GooglePresentationData {
  presentationId: string;
  title: string;
  slides?: GoogleSlidePage[];
}

interface CalendarItem {
  id: string;
  summary: string;
  primary?: boolean;
}

interface CalendarEventItem {
  id: string;
  summary?: string;
  location?: string;
  description?: string;
  htmlLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

interface GmailSummary {
  id: string;
  threadId: string;
  snippet: string;
  subject: string;
  from: string;
  date: string;
}

interface GmailDetail extends GmailSummary {
  textBody: string;
  htmlBody: string;
}

const APP_SWITCHER: Array<{
  kind: GoogleProxyAppKind;
  label: string;
  url: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { kind: 'drive', label: 'Drive', url: 'https://drive.google.com', icon: HardDrive },
  { kind: 'docs', label: 'Docs', url: 'https://docs.google.com', icon: FileText },
  { kind: 'sheets', label: 'Sheets', url: 'https://sheets.google.com', icon: FileSpreadsheet },
  { kind: 'slides', label: 'Slides', url: 'https://slides.google.com', icon: Presentation },
  { kind: 'calendar', label: 'Calendar', url: 'https://calendar.google.com', icon: Calendar },
  { kind: 'gmail', label: 'Gmail', url: 'https://mail.google.com', icon: Mail },
  { kind: 'translate', label: 'Translate', url: 'https://translate.google.com', icon: Languages },
  { kind: 'gemini', label: 'Gemini', url: 'https://gemini.google.com', icon: Sparkles },
];

const TRANSLATE_LANGUAGES = [
  { code: 'auto', label: 'Detect language' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'it', label: 'Italian' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'zh-CN', label: 'Chinese (Simplified)' },
  { code: 'ar', label: 'Arabic' },
  { code: 'hi', label: 'Hindi' },
  { code: 'ru', label: 'Russian' },
];

function decodeBase64Url(input: string): string {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    const binary = atob(normalized + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
}

function extractGmailBodies(payload: unknown): { textBody: string; htmlBody: string } {
  let textBody = '';
  let htmlBody = '';

  const walk = (part: unknown) => {
    if (!part || typeof part !== 'object') return;
    const p = part as {
      mimeType?: string;
      body?: { data?: string };
      parts?: unknown[];
    };
    if (p.mimeType === 'text/plain' && p.body?.data && !textBody) {
      textBody = decodeBase64Url(p.body.data);
    } else if (p.mimeType === 'text/html' && p.body?.data && !htmlBody) {
      htmlBody = decodeBase64Url(p.body.data);
    }
    if (Array.isArray(p.parts)) {
      for (const child of p.parts) {
        walk(child);
      }
    }
  };

  walk(payload);
  return { textBody, htmlBody };
}

function formatMimeLabel(mimeType: string): string {
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Doc';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Sheet';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'Google Slide';
  if (mimeType === 'application/vnd.google-apps.folder') return 'Folder';
  if (mimeType === 'application/pdf') return 'PDF';
  return mimeType.split('.').pop() || 'File';
}

function getTargetUrlForDriveFile(file: DriveFileItem): string {
  if (file.mimeType === 'application/vnd.google-apps.document') {
    return `https://docs.google.com/document/d/${file.id}/edit`;
  }
  if (file.mimeType === 'application/vnd.google-apps.spreadsheet') {
    return `https://sheets.google.com/spreadsheets/d/${file.id}/edit`;
  }
  if (file.mimeType === 'application/vnd.google-apps.presentation') {
    return `https://slides.google.com/presentation/d/${file.id}/edit`;
  }
  return file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`;
}

export const GoogleWorkspaceProxyView: React.FC<GoogleWorkspaceProxyViewProps> = ({
  targetUrl,
  workspaceToken,
  onConnectWorkspace,
  onClearWorkspaceToken,
  onNavigate,
  onTunnelRawWeb,
}) => {
  const parsed = useMemo(
    () => detectGoogleProxyApp(targetUrl) ?? { kind: 'drive' as const },
    [targetUrl]
  );

  const [isConnecting, setIsConnecting] = useState(false);
  const [connectError, setConnectError] = useState('');
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  // Drive / Docs / Sheets / Slides list state
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [docData, setDocData] = useState<GoogleDocData | null>(null);
  const [sheetMeta, setSheetMeta] = useState<GoogleSheetMeta | null>(null);
  const [activeSheetTab, setActiveSheetTab] = useState<string>('');
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [presentation, setPresentation] = useState<GooglePresentationData | null>(null);
  const [activeSlideIndex, setActiveSlideIndex] = useState<number>(0);

  // Calendar state
  const [calendars, setCalendars] = useState<CalendarItem[]>([]);
  const [selectedCalendarId, setSelectedCalendarId] = useState<string>('primary');
  const [events, setEvents] = useState<CalendarEventItem[]>([]);

  // Gmail state
  const [messages, setMessages] = useState<GmailSummary[]>([]);
  const [selectedMessage, setSelectedMessage] = useState<GmailDetail | null>(null);

  // Google Translate state
  const [translateSourceLang, setTranslateSourceLang] = useState('auto');
  const [translateTargetLang, setTranslateTargetLang] = useState('es');
  const [translateInput, setTranslateInput] = useState('');
  const [translateOutput, setTranslateOutput] = useState('');
  const [detectedLang, setDetectedLang] = useState('');
  const [isTranslating, setIsTranslating] = useState(false);
  const [copiedTranslation, setCopiedTranslation] = useState(false);

  // Gemini Web Proxy state
  const [geminiPrompt, setGeminiPrompt] = useState('');
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiTurns, setGeminiTurns] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([]);

  const handleGoogleConnect = async () => {
    setIsConnecting(true);
    setConnectError('');
    try {
      await onConnectWorkspace();
    } catch (err) {
      setConnectError(
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or blocked. Allow popups and try again.'
      );
    } finally {
      setIsConnecting(false);
    }
  };

  const authedFetch = useCallback(
    async (url: string) => {
      if (!workspaceToken) {
        throw new Error('AUTH_REQUIRED');
      }
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${workspaceToken}` },
      });
      if (res.status === 401) {
        onClearWorkspaceToken();
        throw new Error('Session expired. Please sign in with Google again.');
      }
      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(errBody || `Google API returned ${res.status}`);
      }
      return res.json();
    },
    [workspaceToken, onClearWorkspaceToken]
  );

  // Load Drive / Docs / Sheets / Slides / Calendar / Gmail data
  const loadActiveWorkspaceView = useCallback(async () => {
    if (parsed.kind === 'translate' || parsed.kind === 'gemini' || !workspaceToken) return;

    setLoading(true);
    setApiError('');

    try {
      if (parsed.kind === 'drive') {
        const qParts = ['trashed = false'];
        if (searchTerm.trim()) {
          const escaped = searchTerm.trim().replace(/'/g, "\\'");
          qParts.push(`name contains '${escaped}'`);
        }
        const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
          qParts.join(' and ')
        )}&fields=files(id,name,mimeType,modifiedTime,webViewLink,owners)&orderBy=modifiedTime%20desc&pageSize=30`;
        const data = (await authedFetch(url)) as { files?: DriveFileItem[] };
        setDriveFiles(data.files ?? []);
      } else if (parsed.kind === 'docs') {
        if (parsed.resourceId) {
          const doc = (await authedFetch(
            `https://docs.googleapis.com/v1/documents/${encodeURIComponent(parsed.resourceId)}`
          )) as GoogleDocData;
          setDocData(doc);
        } else {
          setDocData(null);
          const qParts = [
            "trashed = false",
            "mimeType = 'application/vnd.google-apps.document'",
          ];
          if (searchTerm.trim()) {
            const escaped = searchTerm.trim().replace(/'/g, "\\'");
            qParts.push(`name contains '${escaped}'`);
          }
          const data = (await authedFetch(
            `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
              qParts.join(' and ')
            )}&fields=files(id,name,mimeType,modifiedTime,webViewLink,owners)&orderBy=modifiedTime%20desc&pageSize=25`
          )) as { files?: DriveFileItem[] };
          setDriveFiles(data.files ?? []);
        }
      } else if (parsed.kind === 'sheets') {
        if (parsed.resourceId) {
          const meta = (await authedFetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
              parsed.resourceId
            )}?fields=properties.title,sheets.properties`
          )) as GoogleSheetMeta;
          setSheetMeta(meta);
          const firstTab = meta.sheets?.[0]?.properties?.title || '';
          setActiveSheetTab(firstTab);
          if (firstTab) {
            const valData = (await authedFetch(
              `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
                parsed.resourceId
              )}/values/${encodeURIComponent(`'${firstTab}'!A1:Z100`)}`
            )) as { values?: string[][] };
            setSheetRows(valData.values ?? []);
          } else {
            setSheetRows([]);
          }
        } else {
          setSheetMeta(null);
          setSheetRows([]);
          const qParts = [
            'trashed = false',
            "mimeType = 'application/vnd.google-apps.spreadsheet'",
          ];
          if (searchTerm.trim()) {
            const escaped = searchTerm.trim().replace(/'/g, "\\'");
            qParts.push(`name contains '${escaped}'`);
          }
          const data = (await authedFetch(
            `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
              qParts.join(' and ')
            )}&fields=files(id,name,mimeType,modifiedTime,webViewLink,owners)&orderBy=modifiedTime%20desc&pageSize=25`
          )) as { files?: DriveFileItem[] };
          setDriveFiles(data.files ?? []);
        }
      } else if (parsed.kind === 'slides') {
        if (parsed.resourceId) {
          const deck = (await authedFetch(
            `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(parsed.resourceId)}`
          )) as GooglePresentationData;
          setPresentation(deck);
          setActiveSlideIndex(0);
        } else {
          setPresentation(null);
          const qParts = [
            'trashed = false',
            "mimeType = 'application/vnd.google-apps.presentation'",
          ];
          if (searchTerm.trim()) {
            const escaped = searchTerm.trim().replace(/'/g, "\\'");
            qParts.push(`name contains '${escaped}'`);
          }
          const data = (await authedFetch(
            `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
              qParts.join(' and ')
            )}&fields=files(id,name,mimeType,modifiedTime,webViewLink,owners)&orderBy=modifiedTime%20desc&pageSize=25`
          )) as { files?: DriveFileItem[] };
          setDriveFiles(data.files ?? []);
        }
      } else if (parsed.kind === 'calendar') {
        const [calRes, evRes] = await Promise.all([
          authedFetch('https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=15') as Promise<{
            items?: CalendarItem[];
          }>,
          authedFetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
              selectedCalendarId
            )}/events?timeMin=${encodeURIComponent(
              new Date().toISOString()
            )}&singleEvents=true&orderBy=startTime&maxResults=25`
          ) as Promise<{ items?: CalendarEventItem[] }>,
        ]);
        setCalendars(calRes.items ?? []);
        setEvents(evRes.items ?? []);
      } else if (parsed.kind === 'gmail') {
        setSelectedMessage(null);
        const query = searchTerm.trim()
          ? `&q=${encodeURIComponent(searchTerm.trim())}`
          : '';
        const listRes = (await authedFetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=15${query}`
        )) as { messages?: Array<{ id: string; threadId: string }> };

        const ids = (listRes.messages ?? []).slice(0, 12);
        const details = await Promise.all(
          ids.map(async (m) => {
            const msg = (await authedFetch(
              `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
                m.id
              )}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`
            )) as {
              id: string;
              threadId: string;
              snippet?: string;
              payload?: { headers?: Array<{ name: string; value: string }> };
            };
            const headers = msg.payload?.headers ?? [];
            const headerVal = (name: string) =>
              headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
            return {
              id: msg.id,
              threadId: msg.threadId,
              snippet: msg.snippet || '',
              subject: headerVal('Subject') || '(No subject)',
              from: headerVal('From') || 'Unknown sender',
              date: headerVal('Date') || '',
            };
          })
        );
        setMessages(details);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load Google Workspace data.';
      if (msg !== 'AUTH_REQUIRED') {
        setApiError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, [parsed.kind, parsed.resourceId, workspaceToken, searchTerm, selectedCalendarId, authedFetch]);

  useEffect(() => {
    void loadActiveWorkspaceView();
  }, [loadActiveWorkspaceView]);

  const handleSelectSheetTab = async (tabTitle: string) => {
    if (!parsed.resourceId) return;
    setActiveSheetTab(tabTitle);
    setLoading(true);
    setApiError('');
    try {
      const valData = (await authedFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          parsed.resourceId
        )}/values/${encodeURIComponent(`'${tabTitle}'!A1:Z100`)}`
      )) as { values?: string[][] };
      setSheetRows(valData.values ?? []);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to load sheet tab.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenGmailMessage = async (summary: GmailSummary) => {
    setLoading(true);
    setApiError('');
    try {
      const full = (await authedFetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          summary.id
        )}?format=full`
      )) as { payload?: { body?: { data?: string }; mimeType?: string; parts?: unknown[] } };
      let { textBody, htmlBody } = extractGmailBodies(full.payload);
      if (!textBody && !htmlBody && full.payload?.body?.data) {
        const decoded = decodeBase64Url(full.payload.body.data);
        if (full.payload.mimeType === 'text/html') htmlBody = decoded;
        else textBody = decoded;
      }
      setSelectedMessage({
        ...summary,
        textBody,
        htmlBody,
      });
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to open email.');
    } finally {
      setLoading(false);
    }
  };

  // Live Google Translate API call
  const runTranslate = useCallback(async (text: string, sl: string, tl: string) => {
    if (!text.trim()) {
      setTranslateOutput('');
      setDetectedLang('');
      return;
    }
    setIsTranslating(true);
    try {
      const res = await fetch('/api/google/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: text, sl, tl }),
      });
      const data = (await res.json()) as {
        translatedText?: string;
        detectedSourceLang?: string;
        error?: string;
      };
      if (!res.ok) {
        setApiError(data.error || 'Translation failed.');
      } else {
        setApiError('');
        setTranslateOutput(data.translatedText || '');
        setDetectedLang(data.detectedSourceLang || '');
      }
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Translation request failed.');
    } finally {
      setIsTranslating(false);
    }
  }, []);

  useEffect(() => {
    if (parsed.kind !== 'translate') return;
    const handle = window.setTimeout(() => {
      void runTranslate(translateInput, translateSourceLang, translateTargetLang);
    }, 320);
    return () => window.clearTimeout(handle);
  }, [parsed.kind, translateInput, translateSourceLang, translateTargetLang, runTranslate]);

  const handleGeminiProxySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = geminiPrompt.trim();
    if (!prompt || geminiLoading) return;
    const nextTurns: Array<{ role: 'user' | 'assistant'; content: string }> = [
      ...geminiTurns,
      { role: 'user', content: prompt },
    ];
    setGeminiTurns(nextTurns);
    setGeminiPrompt('');
    setGeminiLoading(true);
    setApiError('');
    try {
      const res = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: nextTurns }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) {
        throw new Error(data.error || `Gemini error (${res.status})`);
      }
      setGeminiTurns((prev) => [...prev, { role: 'assistant', content: data.text! }]);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Unable to reach Gemini.');
    } finally {
      setGeminiLoading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 min-h-[60vh]">
      {/* Google App Sub-Navigation Bar */}
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 overflow-x-auto">
          {APP_SWITCHER.map((item) => {
            const Icon = item.icon;
            const active = parsed.kind === item.kind;
            return (
              <button
                key={item.kind}
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  onNavigate(item.url);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {parsed.kind !== 'translate' && parsed.kind !== 'gemini' && workspaceToken && (
            <button
              type="button"
              onClick={() => void loadActiveWorkspaceView()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-300/70 dark:hover:bg-slate-700 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          )}
          <button
            type="button"
            onClick={onTunnelRawWeb}
            title="Attempt raw web proxy tunneling instead of Workspace API view"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Raw Web Tunnel</span>
          </button>
        </div>
      </div>

      {/* Gemini Web View (works immediately without Workspace OAuth) */}
      {parsed.kind === 'gemini' ? (
        <div className="flex-1 flex flex-col max-w-4xl w-full mx-auto p-4 sm:p-6 gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <div>
                <h2 className="text-base font-bold">Gemini Web</h2>
                <p className="text-xs text-slate-500">Live Gemini chat inside Air Proxy</p>
              </div>
            </div>
            {geminiTurns.length > 0 && (
              <button
                type="button"
                onClick={() => setGeminiTurns([])}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>

          <div className="flex-1 min-h-[340px] max-h-[52vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-3">
            {geminiTurns.length === 0 ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center gap-2 text-slate-500">
                <Sparkles className="w-7 h-7 text-sky-600 dark:text-sky-400" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Hello, how can Gemini help you?
                </p>
                <p className="text-xs max-w-md">
                  Ask anything directly inside the proxy without Google sign-in gates.
                </p>
              </div>
            ) : (
              geminiTurns.map((t, i) => (
                <div
                  key={i}
                  className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                      t.role === 'user'
                        ? 'bg-sky-600 text-white'
                        : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {t.content}
                  </div>
                </div>
              ))
            )}
            {geminiLoading && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
                <span>Thinking...</span>
              </div>
            )}
          </div>

          {apiError && <p className="text-xs text-rose-600 dark:text-rose-400">{apiError}</p>}

          <form onSubmit={(e) => void handleGeminiProxySubmit(e)} className="flex items-center gap-2">
            <input
              type="text"
              value={geminiPrompt}
              onChange={(e) => setGeminiPrompt(e.target.value)}
              placeholder="Ask Gemini..."
              disabled={geminiLoading}
              className="flex-1 h-10 px-4 rounded-xl text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <button
              type="submit"
              disabled={!geminiPrompt.trim() || geminiLoading}
              className="h-10 px-4 rounded-xl text-sm font-semibold bg-sky-600 text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <Send className="w-4 h-4" />
              <span>Send</span>
            </button>
          </form>
        </div>
      ) : /* Google Translate View (works immediately without sign-in) */
      parsed.kind === 'translate' ? (
        <div className="flex-1 p-5 sm:p-8 max-w-5xl w-full mx-auto space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Languages className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <h2 className="text-lg font-bold">Google Translate</h2>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={translateSourceLang}
                onChange={(e) => setTranslateSourceLang(e.target.value)}
                aria-label="Source language"
                className="h-9 px-3 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                {TRANSLATE_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  if (translateSourceLang === 'auto') return;
                  const prevSource = translateSourceLang;
                  setTranslateSourceLang(translateTargetLang);
                  setTranslateTargetLang(prevSource);
                  setTranslateInput(translateOutput);
                }}
                disabled={translateSourceLang === 'auto'}
                aria-label="Swap languages"
                className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
              </button>

              <select
                value={translateTargetLang}
                onChange={(e) => setTranslateTargetLang(e.target.value)}
                aria-label="Target language"
                className="h-9 px-3 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                {TRANSLATE_LANGUAGES.filter((l) => l.code !== 'auto').map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-4 flex flex-col">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                <span>
                  {detectedLang && translateSourceLang === 'auto'
                    ? `Detected: ${detectedLang.toUpperCase()}`
                    : 'Enter text'}
                </span>
                {translateInput && (
                  <button
                    type="button"
                    onClick={() => setTranslateInput('')}
                    className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <textarea
                value={translateInput}
                onChange={(e) => setTranslateInput(e.target.value)}
                placeholder="Type or paste text to translate..."
                rows={7}
                className="w-full flex-1 bg-transparent resize-none text-sm focus:outline-none"
              />
            </div>

            <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-sky-50/50 dark:bg-slate-900/60 p-4 flex flex-col">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                <span>{isTranslating ? 'Translating...' : 'Translation'}</span>
                {translateOutput && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(translateOutput);
                      setCopiedTranslation(true);
                      setTimeout(() => setCopiedTranslation(false), 1500);
                    }}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    {copiedTranslation ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                )}
              </div>
              <div className="flex-1 text-sm whitespace-pre-wrap leading-relaxed">
                {translateOutput || (
                  <span className="text-slate-400">Translation appears here...</span>
                )}
              </div>
            </div>
          </div>
          {apiError && <p className="text-xs text-rose-600 dark:text-rose-400">{apiError}</p>}
        </div>
      ) : !workspaceToken ? (
        /* Signed-Out / Connect Google Workspace Screen */
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-7 text-center space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-sky-600/10 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
              <HardDrive className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold">Connect Google Workspace in Proxy</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Sign in with your Google account to browse Google Drive, read Docs, view Sheets and Slides, check Calendar events, and read Gmail right inside Air&apos;s proxy.
              </p>
            </div>

            {connectError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{connectError}</p>
            )}

            <button
              type="button"
              onClick={() => void handleGoogleConnect()}
              disabled={isConnecting}
              className="w-full h-11 px-4 rounded-xl bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-sm flex items-center justify-center gap-3 shadow-sm transition-colors cursor-pointer disabled:opacity-55"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>{isConnecting ? 'Connecting Google...' : 'Sign in with Google'}</span>
            </button>

            <button
              type="button"
              onClick={onTunnelRawWeb}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline underline-offset-2 cursor-pointer"
            >
              Or try raw web proxy for public links
            </button>
          </div>
        </div>
      ) : (
        /* Authenticated Live Google Workspace App Viewport */
        <div className="flex-1 p-4 sm:p-6 overflow-auto">
          {apiError && (
            <div className="mb-4 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-300">
              <span>{apiError}</span>
              <button
                type="button"
                onClick={() => void handleGoogleConnect()}
                className="px-3 py-1 rounded-lg bg-rose-600 text-white font-semibold shrink-0 cursor-pointer"
              >
                Reconnect Google
              </button>
            </div>
          )}

          {/* Search bar for Drive / Docs list / Sheets list / Slides list / Gmail */}
          {(parsed.kind === 'drive' ||
            parsed.kind === 'gmail' ||
            ((parsed.kind === 'docs' || parsed.kind === 'sheets' || parsed.kind === 'slides') &&
              !parsed.resourceId)) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadActiveWorkspaceView();
              }}
              className="mb-4 flex items-center gap-2 max-w-xl"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={`Search your ${parsed.kind === 'gmail' ? 'Gmail messages' : 'Google files'}...`}
                  className="w-full h-9 pl-9 pr-3 rounded-lg text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <button
                type="submit"
                className="h-9 px-3.5 rounded-lg text-xs font-semibold bg-sky-600 text-white cursor-pointer"
              >
                Search
              </button>
            </form>
          )}

          {loading && !docData && !sheetMeta && !presentation && !selectedMessage && (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-sky-600" />
              <span className="text-xs font-medium">Loading live Google Workspace data...</span>
            </div>
          )}

          {/* 1. Google Drive & Docs/Sheets/Slides File Picker */}
          {!loading &&
            (parsed.kind === 'drive' ||
              ((parsed.kind === 'docs' || parsed.kind === 'sheets' || parsed.kind === 'slides') &&
                !parsed.resourceId)) && (
              <>
                {driveFiles.length === 0 ? (
                  <div className="py-16 text-center text-sm text-slate-500">
                    No matching files found in your Google Drive.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {driveFiles.map((file) => {
                      const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
                      const isDoc = file.mimeType === 'application/vnd.google-apps.document';
                      const isSheet = file.mimeType === 'application/vnd.google-apps.spreadsheet';
                      const isSlide = file.mimeType === 'application/vnd.google-apps.presentation';
                      const canOpenInProxy = isDoc || isSheet || isSlide;

                      return (
                        <div
                          key={file.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 p-3.5 flex flex-col justify-between gap-3"
                        >
                          <div className="flex items-start gap-2.5">
                            <div className="p-2 rounded-lg bg-sky-600/10 text-sky-600 dark:text-sky-400 shrink-0">
                              {isFolder ? (
                                <FolderOpen className="w-4 h-4" />
                              ) : isSheet ? (
                                <FileSpreadsheet className="w-4 h-4" />
                              ) : isSlide ? (
                                <Presentation className="w-4 h-4" />
                              ) : (
                                <FileText className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold truncate">{file.name}</p>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {formatMimeLabel(file.mimeType)}
                                {file.modifiedTime
                                  ? ` · ${new Date(file.modifiedTime).toLocaleDateString()}`
                                  : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1">
                            {canOpenInProxy ? (
                              <button
                                type="button"
                                onClick={() => onNavigate(getTargetUrlForDriveFile(file))}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 text-white hover:bg-sky-700 cursor-pointer"
                              >
                                Open in Proxy
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-500">
                                {file.owners?.[0]?.displayName || 'Drive item'}
                              </span>
                            )}
                            {file.webViewLink && (
                              <a
                                href={file.webViewLink}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                              >
                                <span>Google Tab</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

          {/* 2. Google Docs Document Reader */}
          {parsed.kind === 'docs' && parsed.resourceId && docData && (
            <div className="max-w-3xl mx-auto space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('https://docs.google.com')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>All Google Docs</span>
                </button>
                <a
                  href={`https://docs.google.com/document/d/${docData.documentId}/edit`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  <span>Edit in Google Docs</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-10 shadow-sm space-y-3">
                <h1 className="text-2xl font-bold pb-3 border-b border-slate-200 dark:border-slate-800">
                  {docData.title}
                </h1>
                {(docData.body?.content ?? []).map((block, idx) => {
                  if (block.paragraph) {
                    const styleType = block.paragraph.paragraphStyle?.namedStyleType || '';
                    const isBullet = Boolean(block.paragraph.bullet);
                    const spans = (block.paragraph.elements ?? []).map((el, i) => {
                      const txt = el.textRun?.content ?? '';
                      if (!txt) return null;
                      const ts = el.textRun?.textStyle;
                      let node: React.ReactNode = txt;
                      if (ts?.bold) node = <strong key={i}>{node}</strong>;
                      if (ts?.italic) node = <em key={i}>{node}</em>;
                      if (ts?.link?.url) {
                        node = (
                          <a
                            key={i}
                            href={ts.link.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sky-600 underline"
                          >
                            {node}
                          </a>
                        );
                      }
                      return <React.Fragment key={i}>{node}</React.Fragment>;
                    });

                    if (styleType === 'HEADING_1') {
                      return (
                        <h2 key={idx} className="text-xl font-bold pt-2">
                          {spans}
                        </h2>
                      );
                    }
                    if (styleType === 'HEADING_2') {
                      return (
                        <h3 key={idx} className="text-lg font-bold pt-1">
                          {spans}
                        </h3>
                      );
                    }
                    return (
                      <p
                        key={idx}
                        className={`text-sm leading-relaxed whitespace-pre-wrap ${
                          isBullet ? 'pl-5 relative before:content-["•"] before:absolute before:left-1.5' : ''
                        }`}
                      >
                        {spans}
                      </p>
                    );
                  }

                  if (block.table?.tableRows) {
                    return (
                      <div key={idx} className="overflow-x-auto my-3">
                        <table className="w-full border-collapse text-xs">
                          <tbody>
                            {block.table.tableRows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                {(row.tableCells ?? []).map((cell, cIdx) => {
                                  const cellText = (cell.content ?? [])
                                    .flatMap((c) => c.paragraph?.elements ?? [])
                                    .map((e) => e.textRun?.content ?? '')
                                    .join('')
                                    .trim();
                                  return (
                                    <td
                                      key={cIdx}
                                      className="border border-slate-300 dark:border-slate-700 px-2.5 py-1.5"
                                    >
                                      {cellText}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  }

                  return null;
                })}
              </article>
            </div>
          )}

          {/* 3. Google Sheets Viewer */}
          {parsed.kind === 'sheets' && parsed.resourceId && sheetMeta && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('https://sheets.google.com')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>All Sheets</span>
                  </button>
                  <h2 className="text-base font-bold">
                    {sheetMeta.properties?.title || 'Spreadsheet'}
                  </h2>
                </div>

                <a
                  href={`https://sheets.google.com/spreadsheets/d/${parsed.resourceId}/edit`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  <span>Edit in Google Sheets</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {sheetMeta.sheets && sheetMeta.sheets.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {sheetMeta.sheets.map((s) => {
                    const title = s.properties?.title || 'Sheet';
                    const isActive = title === activeSheetTab;
                    return (
                      <button
                        key={title}
                        type="button"
                        onClick={() => void handleSelectSheetTab(title)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          isActive
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {title}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 max-h-[54vh]">
                {sheetRows.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    This sheet tab has no populated cells.
                  </div>
                ) : (
                  <table className="min-w-full border-collapse text-xs">
                    <tbody>
                      {sheetRows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className={
                            rIdx === 0
                              ? 'bg-slate-100 dark:bg-slate-800 font-semibold'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                          }
                        >
                          <td className="border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-slate-400 select-none">
                            {rIdx + 1}
                          </td>
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="border border-slate-200 dark:border-slate-800 px-3 py-1.5 whitespace-nowrap"
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* 4. Google Slides Deck Viewer */}
          {parsed.kind === 'slides' && parsed.resourceId && presentation && (
            <div className="max-w-4xl mx-auto space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('https://slides.google.com')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>All Presentations</span>
                  </button>
                  <h2 className="text-base font-bold">{presentation.title}</h2>
                </div>
                <a
                  href={`https://slides.google.com/presentation/d/${presentation.presentationId}/edit`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  <span>Open in Google Slides</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {(presentation.slides ?? []).length === 0 ? (
                <div className="p-12 text-center text-sm text-slate-500">
                  This presentation contains no slides.
                </div>
              ) : (
                <>
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-6 sm:p-10 min-h-[300px] flex flex-col justify-center gap-3 shadow-sm">
                    {(() => {
                      const slide = presentation.slides?.[activeSlideIndex];
                      const texts: string[] = [];
                      for (const el of slide?.pageElements ?? []) {
                        const shapeTxt = (el.shape?.text?.textElements ?? [])
                          .map((te) => te.textRun?.content ?? '')
                          .join('')
                          .trim();
                        if (shapeTxt) texts.push(shapeTxt);
                      }
                      if (texts.length === 0) {
                        return (
                          <p className="text-sm text-slate-500 text-center">
                            Slide {activeSlideIndex + 1} (visual/image slide — open in Google Slides to view full graphics)
                          </p>
                        );
                      }
                      return texts.map((txt, idx) => (
                        <p
                          key={idx}
                          className={
                            idx === 0
                              ? 'text-xl font-bold whitespace-pre-wrap'
                              : 'text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed'
                          }
                        >
                          {txt}
                        </p>
                      ));
                    })()}
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={activeSlideIndex <= 0}
                      onClick={() => setActiveSlideIndex((i) => Math.max(0, i - 1))}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Previous</span>
                    </button>
                    <span className="text-xs font-medium text-slate-500">
                      Slide {activeSlideIndex + 1} of {presentation.slides?.length ?? 0}
                    </span>
                    <button
                      type="button"
                      disabled={activeSlideIndex >= (presentation.slides?.length ?? 1) - 1}
                      onClick={() =>
                        setActiveSlideIndex((i) =>
                          Math.min((presentation.slides?.length ?? 1) - 1, i + 1)
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* 5. Google Calendar Agenda */}
          {!loading && parsed.kind === 'calendar' && (
            <div className="max-w-3xl mx-auto space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold">Upcoming Calendar Events</h2>
                {calendars.length > 0 && (
                  <select
                    value={selectedCalendarId}
                    onChange={(e) => setSelectedCalendarId(e.target.value)}
                    aria-label="Select calendar"
                    className="h-9 px-3 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {calendars.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.summary}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {events.length === 0 ? (
                <div className="py-16 text-center text-sm text-slate-500">
                  No upcoming events on this calendar.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {events.map((ev) => {
                    const startRaw = ev.start?.dateTime || ev.start?.date || '';
                    const when = startRaw ? new Date(startRaw).toLocaleString() : 'Scheduled';
                    return (
                      <div
                        key={ev.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 p-4 flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <p className="text-sm font-semibold">{ev.summary || '(Untitled event)'}</p>
                          <p className="text-xs text-sky-600 dark:text-sky-400 font-medium">{when}</p>
                          {ev.location && (
                            <p className="text-xs text-slate-500">{ev.location}</p>
                          )}
                        </div>
                        {ev.htmlLink && (
                          <a
                            href={ev.htmlLink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-sky-600 shrink-0"
                          >
                            <span>Open</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 6. Gmail Inbox & Message Reader */}
          {!loading && parsed.kind === 'gmail' && (
            <div className="max-w-4xl mx-auto">
              {selectedMessage ? (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setSelectedMessage(null)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Inbox</span>
                  </button>

                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                    <h2 className="text-lg font-bold">{selectedMessage.subject}</h2>
                    <div className="text-xs text-slate-500 pb-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap justify-between gap-2">
                      <span>From: {selectedMessage.from}</span>
                      <span>{selectedMessage.date}</span>
                    </div>
                    {selectedMessage.htmlBody ? (
                      <iframe
                        title="Email body"
                        sandbox=""
                        srcDoc={selectedMessage.htmlBody}
                        className="w-full min-h-[380px] bg-white rounded-lg border border-slate-200"
                      />
                    ) : (
                      <pre className="text-sm whitespace-pre-wrap font-sans leading-relaxed">
                        {selectedMessage.textBody || selectedMessage.snippet}
                      </pre>
                    )}
                  </div>
                </div>
              ) : messages.length === 0 ? (
                <div className="py-16 text-center text-sm text-slate-500">
                  No messages found in your Gmail inbox.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  {messages.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => void handleOpenGmailMessage(m)}
                      className="w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-900/70 transition-colors cursor-pointer space-y-1"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold truncate">{m.from}</span>
                        <span className="text-[11px] text-slate-500 shrink-0">{m.date}</span>
                      </div>
                      <p className="text-sm font-semibold truncate">{m.subject}</p>
                      <p className="text-xs text-slate-500 truncate">{m.snippet}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
