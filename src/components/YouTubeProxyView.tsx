import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Disc3,
  ExternalLink,
  Globe,
  Loader2,
  Play,
  Search,
  Youtube,
} from 'lucide-react';
import type { MusicTrack } from '../types/air';

export interface YouTubeProxyTarget {
  mode: 'home' | 'search' | 'watch';
  videoId?: string;
  query?: string;
}

export function detectYouTubeProxyTarget(rawUrl: string): YouTubeProxyTarget | null {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    const isYoutubeHost =
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtu.be';

    if (!isYoutubeHost) return null;

    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      if (id) return { mode: 'watch', videoId: id };
      return { mode: 'home' };
    }

    if (u.pathname === '/watch') {
      const v = u.searchParams.get('v')?.trim();
      if (v) return { mode: 'watch', videoId: v };
    }

    const shortsOrEmbed = /^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]+)/.exec(u.pathname);
    if (shortsOrEmbed?.[1]) {
      return { mode: 'watch', videoId: shortsOrEmbed[1] };
    }

    if (u.pathname === '/results') {
      const q = u.searchParams.get('search_query')?.trim() || '';
      return { mode: 'search', query: q };
    }

    return { mode: 'home' };
  } catch {
    return null;
  }
}

interface YouTubeVideoItem {
  id: string;
  videoId: string;
  title: string;
  artist: string;
  durationLabel: string;
  thumbnailUrl?: string;
}

interface YouTubeProxyViewProps {
  targetUrl: string;
  onNavigate: (url: string) => void;
  onTunnelRawWeb: () => void;
  onSendToMusicPlayer?: (track: MusicTrack) => void;
}

const QUICK_TOPICS = ['Trending', 'Music', 'Gaming', 'Tech', 'Lofi Beats', 'Science'];

export const YouTubeProxyView: React.FC<YouTubeProxyViewProps> = ({
  targetUrl,
  onNavigate,
  onTunnelRawWeb,
  onSendToMusicPlayer,
}) => {
  const parsed = useMemo(
    () => detectYouTubeProxyTarget(targetUrl) ?? { mode: 'home' as const },
    [targetUrl]
  );

  const [searchInput, setSearchInput] = useState<string>(parsed.query || '');
  const [videos, setVideos] = useState<YouTubeVideoItem[]>([]);
  const [activeVideo, setActiveVideo] = useState<YouTubeVideoItem | null>(null);
  const [loadingList, setLoadingList] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (parsed.query) {
      setSearchInput(parsed.query);
    }
  }, [parsed.query]);

  const loadVideos = useCallback(async (q: string) => {
    setLoadingList(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(q)}`);
      const data = (await res.json()) as {
        videos?: YouTubeVideoItem[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `YouTube search failed (${res.status})`);
      }
      setVideos(data.videos ?? []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load YouTube results.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  // Load selected watch video details when URL points to a video
  useEffect(() => {
    if (parsed.mode !== 'watch' || !parsed.videoId) {
      setActiveVideo(null);
      return;
    }

    const videoId = parsed.videoId;
    const existing = videos.find((v) => v.videoId === videoId);
    if (existing) {
      setActiveVideo(existing);
      return;
    }

    setActiveVideo({
      id: `yt-${videoId}`,
      videoId,
      title: 'Loading video...',
      artist: 'YouTube',
      durationLabel: 'YouTube',
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    });

    void fetch(`/api/youtube/video?v=${encodeURIComponent(videoId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { video?: YouTubeVideoItem } | null) => {
        if (data?.video) {
          setActiveVideo(data.video);
        }
      })
      .catch(() => {
        // Keep basic metadata fallback
      });
  }, [parsed.mode, parsed.videoId, videos]);

  // Initial search or trending feed load
  useEffect(() => {
    const initialQuery =
      parsed.mode === 'search' && parsed.query
        ? parsed.query
        : 'trending music videos gaming tech';
    if (videos.length === 0 || parsed.mode === 'search') {
      void loadVideos(initialQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed.mode, parsed.query]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    onNavigate(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`);
  };

  const handleSelectVideo = (video: YouTubeVideoItem) => {
    setActiveVideo(video);
    onNavigate(`https://www.youtube.com/watch?v=${video.videoId}`);
  };

  const handleSendToMiniPlayer = (video: YouTubeVideoItem) => {
    if (!onSendToMusicPlayer) return;
    onSendToMusicPlayer({
      id: video.id,
      videoId: video.videoId,
      title: video.title,
      artist: video.artist,
      durationLabel: video.durationLabel || 'YouTube',
      thumbnailUrl: video.thumbnailUrl,
      accentFrom: '#dc2626',
      accentTo: '#ef4444',
      isDemo: false,
    });
  };

  return (
    <div className="flex-1 flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 min-h-[60vh]">
      {/* YouTube Proxy Toolbar */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-red-600 text-white flex items-center justify-center shrink-0">
            <Youtube className="w-5 h-5" />
          </div>
          <span className="font-display text-sm font-bold tracking-tight">YouTube Proxy</span>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex-1 min-w-[200px] max-w-xl flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search YouTube videos, channels, or music..."
              className="w-full h-9 pl-9 pr-3 rounded-lg text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>
          <button
            type="submit"
            disabled={loadingList}
            className="h-9 px-3.5 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-700 text-white cursor-pointer disabled:opacity-50"
          >
            {loadingList ? 'Searching...' : 'Search'}
          </button>
        </form>

        <button
          type="button"
          onClick={onTunnelRawWeb}
          title="Load raw youtube.com through the web tunnel"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5" />
          <span>Raw Web Tunnel</span>
        </button>
      </div>

      {/* Topic Pills */}
      <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
        {QUICK_TOPICS.map((topic) => (
          <button
            key={topic}
            type="button"
            onClick={() => {
              setSearchInput(topic);
              onNavigate(`https://www.youtube.com/results?search_query=${encodeURIComponent(topic)}`);
            }}
            className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-red-600 hover:text-white transition-colors cursor-pointer"
          >
            {topic}
          </button>
        ))}
      </div>

      <div className="flex-1 p-4 sm:p-5 overflow-auto space-y-5">
        {/* Active Video Player */}
        {activeVideo && (
          <div className="max-w-4xl mx-auto space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onNavigate('https://www.youtube.com')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Browse</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {onSendToMusicPlayer && (
                  <button
                    type="button"
                    onClick={() => handleSendToMiniPlayer(activeVideo)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 text-white hover:bg-sky-700 cursor-pointer"
                  >
                    <Disc3 className="w-3.5 h-3.5" />
                    <span>Play in Mini-Player</span>
                  </button>
                )}
                <a
                  href={`https://www.youtube.com/watch?v=${activeVideo.videoId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <span>Open on YouTube</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <div className="w-full aspect-video rounded-2xl overflow-hidden bg-black shadow-lg border border-slate-200 dark:border-slate-800">
              <iframe
                key={activeVideo.videoId}
                src={`https://www.youtube.com/embed/${encodeURIComponent(
                  activeVideo.videoId
                )}?autoplay=1&rel=0&modestbranding=1&playsinline=1`}
                title={activeVideo.title}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            </div>

            <div className="space-y-0.5">
              <h2 className="font-display text-base sm:text-lg font-bold">{activeVideo.title}</h2>
              <p className="text-xs text-slate-500">{activeVideo.artist}</p>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {/* Loading state */}
        {loadingList && videos.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-red-600" />
            <span className="text-xs font-medium">Loading live YouTube videos...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {videos.map((video) => {
              const isSelected = activeVideo?.videoId === video.videoId;
              const thumbUrl =
                video.thumbnailUrl || `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`;
              return (
                <button
                  key={video.id}
                  type="button"
                  onClick={() => handleSelectVideo(video)}
                  className={`text-left rounded-2xl overflow-hidden border transition-all hover:-translate-y-0.5 cursor-pointer group bg-slate-50 dark:bg-slate-900 ${
                    isSelected
                      ? 'border-red-600 ring-2 ring-red-500/40'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="relative aspect-video w-full bg-slate-900 overflow-hidden flex items-center justify-center">
                    {!brokenThumbs[video.id] ? (
                      <img
                        src={thumbUrl}
                        alt={video.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenThumbs((prev) => ({ ...prev, [video.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Youtube className="w-10 h-10 text-red-500" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent flex items-end justify-between p-2.5">
                      <span className="px-2 py-0.5 rounded bg-black/75 text-[11px] font-mono text-white">
                        {video.durationLabel}
                      </span>
                      <span className="w-8 h-8 rounded-full bg-red-600 text-white flex items-center justify-center shadow transition-transform group-hover:scale-105">
                        <Play className="w-3.5 h-3.5 ml-0.5" />
                      </span>
                    </div>
                  </div>
                  <div className="p-3">
                    <h3 className="text-sm font-bold line-clamp-2 mb-1">{video.title}</h3>
                    <p className="text-xs text-slate-500 truncate">{video.artist}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
