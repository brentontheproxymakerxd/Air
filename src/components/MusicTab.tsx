import React, { useState } from 'react';
import { Disc3, Music, Pause, Play, Search, Volume2, VolumeX } from 'lucide-react';
import type { MusicTrack, NavTab } from '../types/air';

const PLACEHOLDER_YOUTUBE_API_KEY = 'YOUR_YOUTUBE_API_KEY';

const QUICK_SEARCH_TOPICS = [
  'Lo-Fi Hip Hop Beats',
  'Synthwave Retrowave',
  'Jazz Hop Chill',
  'Ambient Study Music',
  'Video Game Soundtracks',
];

export const DEMO_TRACKS: MusicTrack[] = [
  {
    id: 'demo-1',
    videoId: 'jfKfPfyJRdk',
    title: 'lofi hip hop radio — beats to relax/study to',
    artist: 'Lofi Girl',
    durationLabel: 'Live Stream',
    thumbnailUrl: 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg',
    accentFrom: '#0284c7',
    accentTo: '#38bdf8',
    isDemo: true,
  },
  {
    id: 'demo-2',
    videoId: '4xDzrJKXOOY',
    title: 'synthwave radio — chill synth / retro beats',
    artist: 'Lofi Girl Synthwave',
    durationLabel: 'Live Stream',
    thumbnailUrl: 'https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg',
    accentFrom: '#7c3aed',
    accentTo: '#f472b6',
    isDemo: true,
  },
  {
    id: 'demo-3',
    videoId: 'lTRiuFIWV54',
    title: '1 A.M Study Session — Chill Lofi Hip Hop',
    artist: 'Lofi Girl',
    durationLabel: '1:00:54',
    thumbnailUrl: 'https://i.ytimg.com/vi/lTRiuFIWV54/hqdefault.jpg',
    accentFrom: '#0d9488',
    accentTo: '#2dd4bf',
    isDemo: true,
  },
  {
    id: 'demo-4',
    videoId: 'DWcJFNfaw9c',
    title: 'Cloudburst Piano & Rain Soundscape',
    artist: 'Calm Horizon',
    durationLabel: '32:40',
    thumbnailUrl: 'https://i.ytimg.com/vi/DWcJFNfaw9c/hqdefault.jpg',
    accentFrom: '#2563eb',
    accentTo: '#93c5fd',
    isDemo: true,
  },
  {
    id: 'demo-5',
    videoId: '7NOSDKb0HlU',
    title: 'Alpine Morning — Acoustic Instrumental',
    artist: 'ChilledCow Archive',
    durationLabel: '58:05',
    thumbnailUrl: 'https://i.ytimg.com/vi/7NOSDKb0HlU/hqdefault.jpg',
    accentFrom: '#d97706',
    accentTo: '#fbbf24',
    isDemo: true,
  },
  {
    id: 'demo-6',
    videoId: 'rUxyKA_-grg',
    title: 'Deep Focus — Minimalist Electronic',
    artist: 'Lofi Girl Focus',
    durationLabel: 'Live Stream',
    thumbnailUrl: 'https://i.ytimg.com/vi/rUxyKA_-grg/hqdefault.jpg',
    accentFrom: '#4f46e5',
    accentTo: '#818cf8',
    isDemo: true,
  },
];

interface MusicTabProps {
  youtubeApiKey: string;
  tracks: MusicTrack[];
  onUpdateTracks: (tracks: MusicTrack[]) => void;
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  volume: number;
  isMuted: boolean;
  onSelectTrack: (track: MusicTrack) => void;
  onTogglePlay: () => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onOpenSettings: (tab: NavTab) => void;
}

export const MusicTab: React.FC<MusicTabProps> = ({
  youtubeApiKey,
  tracks,
  onUpdateTracks,
  currentTrack,
  isPlaying,
  volume,
  isMuted,
  onSelectTrack,
  onTogglePlay,
  onVolumeChange,
  onToggleMute,
  onOpenSettings,
}) => {
  const [query, setQuery] = useState<string>('');
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchMessage, setSearchMessage] = useState<string>('');
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});

  const hasLiveYoutubeKey =
    youtubeApiKey.trim() !== '' && youtubeApiKey.trim() !== PLACEHOLDER_YOUTUBE_API_KEY;

  const runYoutubeSearch = async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (!q) {
      onUpdateTracks(DEMO_TRACKS);
      setSearchMessage('');
      return;
    }

    setIsSearching(true);
    setSearchMessage('');
    try {
      if (hasLiveYoutubeKey) {
        try {
          const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&videoCategoryId=10&maxResults=12&q=${encodeURIComponent(
            q
          )}&key=${encodeURIComponent(youtubeApiKey.trim())}`;

          const res = await fetch(url);
          const data = (await res.json()) as {
            items?: Array<{
              id?: { videoId?: string };
              snippet?: {
                title?: string;
                channelTitle?: string;
                thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
              };
            }>;
          };

          if (res.ok && Array.isArray(data.items) && data.items.length > 0) {
            const mapped: MusicTrack[] = data.items
              .filter((item) => item.id?.videoId)
              .map((item, idx) => ({
                id: `yt-${item.id?.videoId}-${idx}`,
                videoId: item.id?.videoId ?? '',
                title: item.snippet?.title || 'Untitled Track',
                artist: item.snippet?.channelTitle || 'YouTube',
                durationLabel: 'YouTube',
                thumbnailUrl:
                  item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.medium?.url,
                accentFrom: '#0284c7',
                accentTo: '#38bdf8',
                isDemo: false,
              }));

            onUpdateTracks(mapped);
            setSearchMessage(`Showing ${mapped.length} YouTube results for "${q}".`);
            return;
          }
        } catch {
          // Fall through cleanly to built-in /api/music/search
        }
      }

      // Live built-in YouTube search via /api/music/search
      const res = await fetch(`/api/music/search?q=${encodeURIComponent(q)}`);
      const data = (await res.json()) as {
        tracks?: Array<{
          id: string;
          videoId: string;
          title: string;
          artist: string;
          durationLabel: string;
          thumbnailUrl?: string;
        }>;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || `YouTube search failed (${res.status})`);
      }

      const mapped: MusicTrack[] = (data.tracks ?? []).map((item) => ({
        id: item.id,
        videoId: item.videoId,
        title: item.title,
        artist: item.artist,
        durationLabel: item.durationLabel,
        thumbnailUrl: item.thumbnailUrl,
        accentFrom: '#0284c7',
        accentTo: '#38bdf8',
        isDemo: false,
      }));

      if (mapped.length === 0) {
        setSearchMessage(`No YouTube tracks found for "${q}".`);
      } else {
        onUpdateTracks(mapped);
        setSearchMessage(`Showing ${mapped.length} live YouTube results for "${q}".`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'YouTube search failed.';
      setSearchMessage(msg);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void runYoutubeSearch(query);
  };

  return (
    <div className="flex flex-col gap-4 pb-6">
      {/* Search & Controls Header */}
      <div className="air-glass-strong rounded-2xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: 'var(--air-accent)' }}
            >
              <Music className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-[var(--air-text)]">
                Air Music Player
              </h1>
              <p className="text-xs text-[var(--air-text-muted)]">
                {hasLiveYoutubeKey
                  ? 'YouTube Data API v3 connected'
                  : 'Live YouTube search enabled · Optional YouTube API key supported in Settings'}
              </p>
            </div>
          </div>

          <form onSubmit={handleSearch} className="flex-1 max-w-xl flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--air-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search any song, artist, or playlist on YouTube..."
                className="w-full h-10 pl-10 pr-4 rounded-xl text-sm air-glass-subtle text-[var(--air-text)] placeholder:text-[var(--air-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)]"
              />
            </div>
            <button
              type="submit"
              disabled={isSearching}
              className="h-10 px-4 rounded-xl text-sm font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--air-accent)' }}
            >
              {isSearching ? 'Searching...' : 'Search YouTube'}
            </button>
            <button
              type="button"
              onClick={() => onOpenSettings('settings')}
              className="h-10 px-3 rounded-xl text-xs font-medium air-glass-subtle text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              API Key
            </button>
          </form>
        </div>

        {/* Quick YouTube Search Topics */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-xs font-medium text-[var(--air-text-muted)] mr-1">
            Quick search:
          </span>
          {QUICK_SEARCH_TOPICS.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => {
                setQuery(topic);
                void runYoutubeSearch(topic);
              }}
              className="px-2.5 py-1 rounded-lg text-xs font-medium air-glass-subtle text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] transition-colors cursor-pointer whitespace-nowrap"
            >
              {topic}
            </button>
          ))}
        </div>
      </div>

      {searchMessage && (
        <div className="air-glass-subtle rounded-xl px-4 py-2.5 text-xs text-[var(--air-text)]">
          {searchMessage}
        </div>
      )}

      {/* Now Playing Spotlight */}
      {currentTrack && (
        <div className="air-glass-strong rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className="w-14 h-14 rounded-xl flex items-center justify-center text-white shrink-0 overflow-hidden"
              style={{
                background: `linear-gradient(135deg, ${currentTrack.accentFrom}, ${currentTrack.accentTo})`,
              }}
            >
              {currentTrack.thumbnailUrl && !brokenThumbs[currentTrack.id] ? (
                <img
                  src={currentTrack.thumbnailUrl}
                  alt={currentTrack.title}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setBrokenThumbs((prev) => ({ ...prev, [currentTrack.id]: true }))
                  }
                  className="w-full h-full object-cover"
                />
              ) : (
                <Disc3 className={`w-7 h-7 ${isPlaying ? 'animate-spin' : ''}`} />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--air-accent)]">Now Playing</p>
              <h2 className="font-display text-base font-bold text-[var(--air-text)] truncate">
                {currentTrack.title}
              </h2>
              <p className="text-xs text-[var(--air-text-muted)] truncate">
                {currentTrack.artist} · {currentTrack.durationLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onTogglePlay}
              className="h-10 px-4 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'var(--air-accent)' }}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <div className="flex items-center gap-2 air-glass-subtle rounded-xl px-3 h-10">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                className="text-[var(--air-text-muted)] hover:text-[var(--air-text)] cursor-pointer"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={isMuted ? 0 : volume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                aria-label="Volume"
                className="w-20 accent-[var(--air-accent)] cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}

      {/* Track Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {tracks.map((track) => {
          const isCurrent = currentTrack?.videoId === track.videoId;
          const showThumb = Boolean(track.thumbnailUrl && !brokenThumbs[track.id]);

          return (
            <button
              key={track.id}
              type="button"
              onClick={() => onSelectTrack(track)}
              className={`text-left air-glass-strong rounded-2xl overflow-hidden transition-transform hover:-translate-y-0.5 cursor-pointer group ${
                isCurrent ? 'ring-2 ring-[var(--air-accent)]' : ''
              }`}
            >
              <div
                className="relative aspect-video w-full overflow-hidden flex items-center justify-center"
                style={{
                  background: `linear-gradient(135deg, ${track.accentFrom}, ${track.accentTo})`,
                }}
              >
                {showThumb ? (
                  <img
                    src={track.thumbnailUrl}
                    alt={track.title}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setBrokenThumbs((prev) => ({ ...prev, [track.id]: true }))
                    }
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-white/90 p-4">
                    <Disc3 className="w-11 h-11 mb-2 opacity-90" />
                    <span className="font-display text-xs font-semibold tracking-wide opacity-90">
                      {track.artist}
                    </span>
                  </div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent flex items-end justify-between p-3">
                  <span className="text-xs font-mono text-white/90 tabular-nums">
                    {track.durationLabel}
                  </span>
                  <span
                    className="w-9 h-9 rounded-full flex items-center justify-center text-white shadow-md transition-transform group-hover:scale-105"
                    style={{ backgroundColor: 'var(--air-accent)' }}
                  >
                    {isCurrent && isPlaying ? (
                      <Pause className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4 ml-0.5" />
                    )}
                  </span>
                </div>
              </div>

              <div className="p-3.5">
                <h3 className="font-display text-sm font-bold text-[var(--air-text)] line-clamp-1 mb-0.5">
                  {track.title}
                </h3>
                <p className="text-xs text-[var(--air-text-muted)] truncate">
                  {track.artist}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
