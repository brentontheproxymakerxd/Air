import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BareMuxConnection } from '@mercuryworkshop/bare-mux';
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Home,
  Loader2,
  RotateCw,
  Search,
  Shield,
} from 'lucide-react';
import type { AirSettings, MusicTrack, ProxyBookmark, ProxyTransport } from '../types/air';
import { AirLogo } from './AirLogo';
import { GoogleWorkspaceProxyView, detectGoogleProxyApp } from './GoogleWorkspaceProxyView';
import { YouTubeProxyView, detectYouTubeProxyTarget } from './YouTubeProxyView';

interface ProxyTabProps {
  settings: AirSettings;
  onChangeTransport: (transport: ProxyTransport) => void;
  workspaceToken: string | null;
  onConnectWorkspace: () => Promise<string | null>;
  onClearWorkspaceToken: () => void;
  onPlayMusicTrack?: (track: MusicTrack) => void;
}

const BOOKMARKS: ProxyBookmark[] = [
  { id: 'gg', label: 'Google Search', url: 'https://www.google.com', shortCode: 'G' },
  { id: 'gem', label: 'Gemini', url: 'https://gemini.google.com', shortCode: 'Ai' },
  { id: 'yt', label: 'YouTube', url: 'https://www.youtube.com', shortCode: 'YT' },
  { id: 'gv', label: 'Google Drive', url: 'https://drive.google.com', shortCode: 'Dr' },
  { id: 'gd', label: 'Google Docs', url: 'https://docs.google.com', shortCode: 'Dc' },
  { id: 'gsht', label: 'Google Sheets', url: 'https://sheets.google.com', shortCode: 'Sh' },
  { id: 'gsld', label: 'Google Slides', url: 'https://slides.google.com', shortCode: 'Sl' },
  { id: 'gcal', label: 'Google Calendar', url: 'https://calendar.google.com', shortCode: 'Ca' },
  { id: 'gm', label: 'Gmail', url: 'https://mail.google.com', shortCode: 'Gm' },
  { id: 'gt', label: 'Google Translate', url: 'https://translate.google.com', shortCode: 'Tr' },
  { id: 'gs', label: 'Google Scholar', url: 'https://scholar.google.com', shortCode: 'Sc' },
  { id: 'wk', label: 'Wikipedia', url: 'https://en.wikipedia.org', shortCode: 'W' },
];

const TRANSPORT_LABELS: Record<ProxyTransport, string> = {
  builtin: 'Air Relay',
  scramjet: 'Scramjet + Wisp',
  ultraviolet: 'Ultraviolet',
  direct: 'Direct Embed',
};

function normalizeTargetInput(rawInput: string, searchEngineUrl: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (!trimmed.includes(' ') && /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return `${searchEngineUrl}${encodeURIComponent(trimmed)}`;
}

function encodeXorUv(url: string): string {
  let result = '';
  for (let i = 0; i < url.length; i += 1) {
    result += i % 2 ? String.fromCharCode(url.charCodeAt(i) ^ 2) : url[i];
  }
  return encodeURIComponent(result);
}

function resolveDefaultWispUrl(customWispUrl: string): string {
  const trimmed = customWispUrl.trim();
  if (trimmed) {
    return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
  }
  if (typeof window === 'undefined') return 'ws://localhost:3000/wisp/';
  const proto = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
  return `${proto}${window.location.host}/wisp/`;
}

function sendSwConfig(
  worker: ServiceWorker,
  wispUrl: string,
  prefix: string
): Promise<{ ok: boolean }> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => {
      reject(new Error('Scramjet service worker configuration timed out.'));
    }, 4000);

    channel.port1.onmessage = (ev) => {
      window.clearTimeout(timer);
      resolve((ev.data as { ok: boolean }) || { ok: true });
    };

    worker.postMessage(
      {
        type: 'air-scramjet-config',
        wispUrl,
        prefix,
      },
      [channel.port2]
    );
  });
}

export const ProxyTab: React.FC<ProxyTabProps> = ({
  settings,
  onChangeTransport,
  workspaceToken,
  onConnectWorkspace,
  onClearWorkspaceToken,
  onPlayMusicTrack,
}) => {
  const [omnibox, setOmnibox] = useState<string>('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [rawTunnelUrl, setRawTunnelUrl] = useState<string | null>(null);

  const [scramjetStatus, setScramjetStatus] = useState<'idle' | 'initializing' | 'ready' | 'error'>(
    'idle'
  );
  const [scramjetMessage, setScramjetMessage] = useState<string>('');
  const [wispReachable, setWispReachable] = useState<boolean | null>(null);

  const activeTargetUrl = historyIndex >= 0 ? history[historyIndex] : '';
  const activeWispUrl = useMemo(() => resolveDefaultWispUrl(settings.wispUrl), [settings.wispUrl]);

  const googleAppMatch = useMemo(
    () => (activeTargetUrl ? detectGoogleProxyApp(activeTargetUrl) : null),
    [activeTargetUrl]
  );

  const youtubeTargetMatch = useMemo(
    () => (activeTargetUrl ? detectYouTubeProxyTarget(activeTargetUrl) : null),
    [activeTargetUrl]
  );

  const useGoogleAppViewport = Boolean(
    googleAppMatch && rawTunnelUrl !== activeTargetUrl && settings.proxyTransport !== 'direct'
  );

  const useYoutubeViewport = Boolean(
    youtubeTargetMatch && rawTunnelUrl !== activeTargetUrl && settings.proxyTransport !== 'direct'
  );

  const initScramjet = useCallback(async () => {
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator)) {
      setScramjetStatus('error');
      setScramjetMessage(
        'Service Workers are unavailable in this browser context. Use Air Relay (/api/proxy) or open in a top-level tab.'
      );
      return;
    }

    setScramjetStatus('initializing');
    setScramjetMessage('');

    try {
      const statusRes = await fetch('/api/wisp/status');
      setWispReachable(statusRes.ok);

      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;

      if (typeof SharedWorker !== 'undefined') {
        try {
          const connection = new BareMuxConnection('/baremux/worker.js');
          await connection.setTransport('/epoxy/index.mjs', [{ wisp: activeWispUrl, wisp_v2: true }]);
        } catch {
          // Non-fatal: SW uses direct EpoxyTransport over Wisp
        }
      }

      const worker =
        navigator.serviceWorker.controller ||
        registration.active ||
        registration.waiting ||
        registration.installing;

      if (worker) {
        if (worker.state === 'installing' || worker.state === 'installed') {
          await new Promise<void>((resolve) => {
            const onState = () => {
              if (worker.state === 'activated') {
                worker.removeEventListener('statechange', onState);
                resolve();
              }
            };
            worker.addEventListener('statechange', onState);
            window.setTimeout(resolve, 1500);
          });
        }
        await sendSwConfig(worker, activeWispUrl, settings.scramjetPrefix);
      }

      setScramjetStatus('ready');
    } catch (err) {
      setScramjetStatus('error');
      setScramjetMessage(
        err instanceof Error
          ? err.message
          : 'Failed to initialize Scramjet service worker.'
      );
    }
  }, [activeWispUrl, settings.scramjetPrefix]);

  useEffect(() => {
    if (settings.proxyTransport === 'scramjet') {
      void initScramjet();
    }
  }, [settings.proxyTransport, initScramjet]);

  // Keep omnibox URL synced when user clicks links or submits searches inside the iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type === 'air-proxy-navigate' && typeof data.url === 'string' && data.url) {
        setOmnibox(data.url);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const iframeSrc = useMemo(() => {
    if (!activeTargetUrl) return '';
    switch (settings.proxyTransport) {
      case 'ultraviolet': {
        const prefix = settings.ultravioletPrefix.endsWith('/')
          ? settings.ultravioletPrefix
          : `${settings.ultravioletPrefix}/`;
        return `${prefix}${encodeXorUv(activeTargetUrl)}`;
      }
      case 'scramjet': {
        const prefix = settings.scramjetPrefix.endsWith('/')
          ? settings.scramjetPrefix
          : `${settings.scramjetPrefix}/`;
        return `${prefix}${encodeURIComponent(activeTargetUrl)}`;
      }
      case 'direct':
        return activeTargetUrl;
      case 'builtin':
      default:
        return `/api/proxy?url=${encodeURIComponent(activeTargetUrl)}`;
    }
  }, [activeTargetUrl, settings.proxyTransport, settings.ultravioletPrefix, settings.scramjetPrefix]);

  const navigateTo = (raw: string) => {
    const resolved = normalizeTargetInput(raw, settings.searchEngineUrl);
    if (!resolved) return;

    setRawTunnelUrl(null);
    const nextHistory = history.slice(0, historyIndex + 1);
    nextHistory.push(resolved);
    setHistory(nextHistory);
    setHistoryIndex(nextHistory.length - 1);
    setOmnibox(resolved);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigateTo(omnibox);
  };

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex >= 0 && historyIndex < history.length - 1;

  const handleBack = () => {
    if (!canGoBack) return;
    setRawTunnelUrl(null);
    const nextIdx = historyIndex - 1;
    setHistoryIndex(nextIdx);
    setOmnibox(history[nextIdx]);
  };

  const handleForward = () => {
    if (!canGoForward) return;
    setRawTunnelUrl(null);
    const nextIdx = historyIndex + 1;
    setHistoryIndex(nextIdx);
    setOmnibox(history[nextIdx]);
  };

  const handleHome = () => {
    setRawTunnelUrl(null);
    setHistoryIndex(-1);
    setOmnibox('');
  };

  const waitingOnScramjet =
    !useGoogleAppViewport &&
    !useYoutubeViewport &&
    settings.proxyTransport === 'scramjet' &&
    scramjetStatus !== 'ready';

  return (
    <div className="flex flex-col h-full min-h-[76vh] gap-3">
      {/* Top Browser Toolbar */}
      <div className="air-glass-strong rounded-2xl p-2.5 sm:px-3.5 flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleBack}
            disabled={!canGoBack}
            aria-label="Back"
            className="p-2 rounded-xl text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-default"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleForward}
            disabled={!canGoForward}
            aria-label="Forward"
            className="p-2 rounded-xl text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-default"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            disabled={!activeTargetUrl}
            aria-label="Reload viewport"
            className="p-2 rounded-xl text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-default"
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleHome}
            aria-label="Proxy home"
            className="p-2 rounded-xl text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] transition-colors cursor-pointer"
          >
            <Home className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-w-[200px] flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--air-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={omnibox}
              onChange={(e) => setOmnibox(e.target.value)}
              placeholder="Search Google, open Drive/Docs/Gmail, or enter a URL..."
              className="w-full h-10 pl-10 pr-4 rounded-xl text-sm air-glass-subtle text-[var(--air-text)] placeholder:text-[var(--air-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)] font-mono"
            />
          </div>
          <button
            type="submit"
            className="h-10 px-4 rounded-xl text-sm font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--air-accent)' }}
          >
            Go
          </button>
        </form>

        {/* Transport Selector */}
        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="proxy-transport" className="sr-only">
            Proxy transport
          </label>
          <div className="flex items-center gap-1.5 air-glass-subtle rounded-xl px-2.5 h-10">
            <Shield className="w-3.5 h-3.5 text-[var(--air-accent)] shrink-0" />
            <select
              id="proxy-transport"
              value={settings.proxyTransport}
              onChange={(e) => onChangeTransport(e.target.value as ProxyTransport)}
              className="bg-transparent text-xs font-medium text-[var(--air-text)] focus:outline-none cursor-pointer"
            >
              {(Object.keys(TRANSPORT_LABELS) as ProxyTransport[]).map((key) => (
                <option key={key} value={key} className="text-slate-900 bg-white">
                  {TRANSPORT_LABELS[key]}
                </option>
              ))}
            </select>
          </div>
          {activeTargetUrl && (
            <a
              href={activeTargetUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="Open original URL in new tab"
              title="Open original URL in new tab"
              className="p-2.5 rounded-xl air-glass-subtle text-[var(--air-text-muted)] hover:text-[var(--air-text)] transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
        </div>
      </div>

      {/* Main Viewport Area */}
      {!activeTargetUrl ? (
        <div className="flex-1 air-glass rounded-2xl p-6 sm:p-10 flex flex-col items-center justify-center text-center">
          <div className="text-[var(--air-accent)] mb-4">
            <AirLogo size={68} />
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--air-text)] mb-2">
            Air Web Proxy
          </h1>
          <p className="text-sm sm:text-base text-[var(--air-text-muted)] max-w-lg mb-8 leading-relaxed">
            Search the web, open Google Apps inside the proxy, or tunnel any site via Air Relay or Scramjet + Wisp.
          </p>

          {/* Centered Search / URL Omnibox */}
          <form onSubmit={handleSubmit} className="w-full max-w-2xl mb-8">
            <div className="air-glass-strong rounded-2xl p-2 flex items-center gap-2 shadow-lg">
              <Search className="w-5 h-5 text-[var(--air-text-muted)] ml-3 shrink-0" />
              <input
                type="text"
                value={omnibox}
                onChange={(e) => setOmnibox(e.target.value)}
                placeholder="Search Google, open Docs/Drive/Gmail, or enter a URL..."
                className="flex-1 bg-transparent py-2.5 px-2 text-sm sm:text-base text-[var(--air-text)] placeholder:text-[var(--air-text-muted)] focus:outline-none"
              />
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer transition-opacity hover:opacity-90"
                style={{ backgroundColor: 'var(--air-accent)' }}
              >
                Launch
              </button>
            </div>
          </form>

          {/* Quick-Access Google Apps & Web Bookmarks */}
          <div className="w-full max-w-4xl">
            <p className="text-xs font-medium text-[var(--air-text-muted)] mb-3">
              Google Apps & Quick Access
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {BOOKMARKS.map((bm) => (
                <button
                  key={bm.id}
                  type="button"
                  onClick={() => navigateTo(bm.url)}
                  className="air-glass-subtle hover:bg-[var(--air-accent-soft)] rounded-xl px-3 py-3 flex items-center gap-2.5 transition-colors cursor-pointer group text-left"
                >
                  <span
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold text-white shrink-0 transition-transform group-hover:scale-105"
                    style={{ backgroundColor: 'var(--air-accent)' }}
                  >
                    {bm.shortCode}
                  </span>
                  <span className="text-xs font-semibold text-[var(--air-text)] truncate">
                    {bm.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 air-glass-strong rounded-2xl overflow-hidden flex flex-col min-h-[64vh]">
          <div className="px-4 py-2 border-b border-[var(--air-border)] flex items-center justify-between gap-4 text-xs text-[var(--air-text-muted)]">
            <span className="truncate font-mono">{omnibox || activeTargetUrl}</span>
            <span className="whitespace-nowrap shrink-0">
              {useGoogleAppViewport
                ? 'Mode: Google Apps Proxy'
                : useYoutubeViewport
                  ? 'Mode: YouTube Proxy'
                  : settings.proxyTransport === 'scramjet'
                    ? `Transport: Scramjet (${wispReachable ? 'Wisp connected' : 'Wisp'})`
                    : `Transport: ${TRANSPORT_LABELS[settings.proxyTransport]}`}
            </span>
          </div>

          {useGoogleAppViewport ? (
            <GoogleWorkspaceProxyView
              key={`${activeTargetUrl}-${reloadNonce}`}
              targetUrl={activeTargetUrl}
              workspaceToken={workspaceToken}
              onConnectWorkspace={onConnectWorkspace}
              onClearWorkspaceToken={onClearWorkspaceToken}
              onNavigate={navigateTo}
              onTunnelRawWeb={() => setRawTunnelUrl(activeTargetUrl)}
            />
          ) : useYoutubeViewport ? (
            <YouTubeProxyView
              key={`${activeTargetUrl}-${reloadNonce}`}
              targetUrl={activeTargetUrl}
              onNavigate={navigateTo}
              onTunnelRawWeb={() => setRawTunnelUrl(activeTargetUrl)}
              onSendToMusicPlayer={onPlayMusicTrack}
            />
          ) : waitingOnScramjet ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3">
              {scramjetStatus === 'error' ? (
                <>
                  <p className="text-sm font-semibold text-[var(--air-text)]">
                    Scramjet Service Worker could not start
                  </p>
                  <p className="text-xs text-[var(--air-text-muted)] max-w-md">
                    {scramjetMessage}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                    <button
                      type="button"
                      onClick={() => void initScramjet()}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: 'var(--air-accent)' }}
                    >
                      Retry Scramjet
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeTransport('builtin')}
                      className="px-4 py-2 rounded-xl text-xs font-semibold air-glass-subtle text-[var(--air-text)] cursor-pointer"
                    >
                      Switch to Air Relay
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <Loader2 className="w-6 h-6 animate-spin text-[var(--air-accent)]" />
                  <p className="text-sm font-medium text-[var(--air-text)]">
                    Connecting Scramjet Service Worker to Wisp...
                  </p>
                  <p className="text-xs font-mono text-[var(--air-text-muted)]">
                    {activeWispUrl}
                  </p>
                </>
              )}
            </div>
          ) : (
            <iframe
              key={`${iframeSrc}-${reloadNonce}`}
              src={iframeSrc}
              title="Air Proxy Viewport"
              className="w-full flex-1 bg-white min-h-[60vh] border-0"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-top-navigation-by-user-activation"
            />
          )}
        </div>
      )}
    </div>
  );
};
