import React, { useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { MusicTrack } from '../types/air';

interface YTPlayer {
  loadVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: () => void;
            onStateChange?: (event: { data: number }) => void;
            onError?: (event: { data: number }) => void;
          };
        }
      ) => YTPlayer;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface MiniPlayerProps {
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  volume: number;
  isMuted: boolean;
  onPlayStateSync: (playing: boolean) => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onClose: () => void;
  onOpenMusicTab: () => void;
}

export const MiniPlayer: React.FC<MiniPlayerProps> = ({
  currentTrack,
  isPlaying,
  volume,
  isMuted,
  onPlayStateSync,
  onTogglePlay,
  onNext,
  onPrev,
  onVolumeChange,
  onToggleMute,
  onClose,
  onOpenMusicTab,
}) => {
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayer | null>(null);
  const playerReadyRef = useRef<boolean>(false);
  const pendingVideoRef = useRef<string | null>(null);
  const [expandedVideo, setExpandedVideo] = useState<boolean>(false);
  const [playerError, setPlayerError] = useState<string>('');

  const latestRef = useRef({
    isPlaying,
    volume,
    isMuted,
    onPlayStateSync,
    onNext,
  });
  latestRef.current = {
    isPlaying,
    volume,
    isMuted,
    onPlayStateSync,
    onNext,
  };

  // Load YouTube IFrame Player API once while currentTrack is active
  useEffect(() => {
    if (!currentTrack) {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore destroy errors
        }
        ytPlayerRef.current = null;
        playerReadyRef.current = false;
      }
      return;
    }

    const initPlayer = () => {
      if (!playerContainerRef.current || ytPlayerRef.current || !window.YT?.Player) {
        return;
      }
      ytPlayerRef.current = new window.YT.Player(playerContainerRef.current, {
        width: '100%',
        height: '100%',
        videoId: currentTrack.videoId,
        playerVars: {
          autoplay: 1,
          controls: 1,
          playsinline: 1,
          enablejsapi: 1,
          modestbranding: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            playerReadyRef.current = true;
            setPlayerError('');
            ytPlayerRef.current?.setVolume(latestRef.current.volume);
            if (latestRef.current.isMuted) {
              ytPlayerRef.current?.mute();
            } else {
              ytPlayerRef.current?.unMute();
            }
            if (pendingVideoRef.current) {
              ytPlayerRef.current?.loadVideoById(pendingVideoRef.current);
              pendingVideoRef.current = null;
            } else if (latestRef.current.isPlaying) {
              ytPlayerRef.current?.playVideo();
            }
          },
          onStateChange: (event) => {
            if (event.data === 1) {
              setPlayerError('');
              latestRef.current.onPlayStateSync(true);
            } else if (event.data === 2) {
              latestRef.current.onPlayStateSync(false);
            } else if (event.data === 0) {
              latestRef.current.onNext();
            }
          },
          onError: (event) => {
            const code = event.data;
            if (code === 101 || code === 150 || code === 100) {
              setPlayerError('Video cannot be embedded; skipping...');
              window.setTimeout(() => {
                latestRef.current.onNext();
              }, 1200);
            } else {
              setPlayerError('Playback error — click play on video or open on YouTube.');
              latestRef.current.onPlayStateSync(false);
            }
          },
        },
      });
    };

    if (window.YT?.Player) {
      initPlayer();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prevCallback) prevCallback();
      initPlayer();
    };

    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.body.appendChild(tag);
    }
  }, [Boolean(currentTrack)]);

  // Switch track video ID without unmounting the player
  useEffect(() => {
    if (!currentTrack) return;
    setPlayerError('');
    if (ytPlayerRef.current && playerReadyRef.current) {
      ytPlayerRef.current.loadVideoById(currentTrack.videoId);
    } else {
      pendingVideoRef.current = currentTrack.videoId;
    }
  }, [currentTrack?.videoId]);

  // Sync play/pause
  useEffect(() => {
    if (!ytPlayerRef.current || !playerReadyRef.current) return;
    if (isPlaying) {
      ytPlayerRef.current.playVideo();
    } else {
      ytPlayerRef.current.pauseVideo();
    }
  }, [isPlaying]);

  // Sync volume & mute
  useEffect(() => {
    if (!ytPlayerRef.current || !playerReadyRef.current) return;
    ytPlayerRef.current.setVolume(volume);
    if (isMuted) ytPlayerRef.current.mute();
    else ytPlayerRef.current.unMute();
  }, [volume, isMuted]);

  if (!currentTrack) return null;

  return (
    <div className="air-glass-strong rounded-2xl px-3.5 py-2.5 flex flex-col gap-2.5 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {/* Visible compact YouTube video frame ensures browsers allow unmuted autoplay */}
          <div
            className={`rounded-xl overflow-hidden bg-black shrink-0 border border-[var(--air-border)] transition-all ${
              expandedVideo ? 'w-64 sm:w-80 aspect-video' : 'w-24 sm:w-28 aspect-video'
            }`}
          >
            <div ref={playerContainerRef} className="w-full h-full" />
          </div>

          <button
            type="button"
            onClick={onOpenMusicTab}
            className="min-w-0 text-left cursor-pointer flex-1"
          >
            <p className="text-xs font-semibold text-[var(--air-text)] truncate">
              {currentTrack.title}
            </p>
            <p className="text-[11px] text-[var(--air-text-muted)] truncate">
              {currentTrack.artist}
            </p>
            {playerError && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 truncate mt-0.5">
                {playerError}
              </p>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Previous track"
            className="p-2 rounded-xl text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-white cursor-pointer"
            style={{ backgroundColor: 'var(--air-accent)' }}
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Next track"
            className="p-2 rounded-xl text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>

          <div className="hidden sm:flex items-center gap-1.5 ml-1 air-glass-subtle rounded-xl px-2.5 h-8">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              className="text-[var(--air-text-muted)] hover:text-[var(--air-text)] cursor-pointer"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              aria-label="Mini player volume"
              className="w-16 accent-[var(--air-accent)] cursor-pointer"
            />
          </div>

          <button
            type="button"
            onClick={() => setExpandedVideo((v) => !v)}
            aria-label={expandedVideo ? 'Shrink video preview' : 'Expand video preview'}
            title={expandedVideo ? 'Shrink video' : 'Expand video'}
            className="p-1.5 rounded-xl text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] cursor-pointer"
          >
            {expandedVideo ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <a
            href={`https://www.youtube.com/watch?v=${currentTrack.videoId}`}
            target="_blank"
            rel="noreferrer"
            aria-label="Watch on YouTube"
            title="Watch on YouTube"
            className="p-1.5 rounded-xl text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)]"
          >
            <ExternalLink className="w-4 h-4" />
          </a>

          <button
            type="button"
            onClick={() => {
              ytPlayerRef.current?.pauseVideo();
              onClose();
            }}
            aria-label="Close mini player"
            className="p-1.5 rounded-xl text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
