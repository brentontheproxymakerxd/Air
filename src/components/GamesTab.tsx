import React, { useEffect, useState } from 'react';
import { Gamepad2, RotateCw } from 'lucide-react';

declare global {
  interface Window {
    Lumin?: {
      init: (options: { container: string; theme: string }) => void;
    };
  }
}

const LUMIN_SCRIPT_URL = 'https://cdn.jsdelivr.net/gh/luminsdk/script@latest/lumin.min.js';

export const GamesTab: React.FC = () => {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [initAttempt, setInitAttempt] = useState<number>(0);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');

    const initLumin = () => {
      if (cancelled) return;
      if (window.Lumin && typeof window.Lumin.init === 'function') {
        try {
          const containerEl = document.getElementById('games');
          if (containerEl) {
            containerEl.innerHTML = '';
          }
          // Exact Lumin SDK initialization requested
          window.Lumin.init({ container: '#games', theme: 'dark' });
          setStatus('ready');
        } catch {
          setStatus('error');
        }
      } else {
        setStatus('error');
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${LUMIN_SCRIPT_URL}"]`
    );

    if (window.Lumin) {
      initLumin();
      return () => {
        cancelled = true;
      };
    }

    if (existingScript) {
      existingScript.addEventListener('load', initLumin);
      existingScript.addEventListener('error', () => {
        if (!cancelled) setStatus('error');
      });
      return () => {
        cancelled = true;
        existingScript.removeEventListener('load', initLumin);
      };
    }

    const script = document.createElement('script');
    script.src = LUMIN_SCRIPT_URL;
    script.async = true;
    script.onload = initLumin;
    script.onerror = () => {
      if (!cancelled) setStatus('error');
    };
    document.body.appendChild(script);

    return () => {
      cancelled = true;
    };
  }, [initAttempt]);

  return (
    <div className="flex flex-col gap-3 h-full">
      <div className="air-glass-strong rounded-2xl px-4 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <Gamepad2 className="w-5 h-5 text-[var(--air-accent)] shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-lg font-bold text-[var(--air-text)] truncate">
              Games Arcade
            </h1>
            <p className="text-xs text-[var(--air-text-muted)] truncate">
              Powered by Lumin SDK embedded library
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setInitAttempt((n) => n + 1)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium air-glass-subtle text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCw className="w-3.5 h-3.5" />
          Reload Library
        </button>
      </div>

      <div className="air-glass-strong rounded-2xl p-3 sm:p-4 flex-1 relative overflow-hidden">
        {status === 'loading' && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/30 backdrop-blur-sm rounded-2xl">
            <div className="air-glass-strong rounded-xl px-5 py-3 text-sm font-medium text-[var(--air-text)]">
              Loading Lumin game catalog...
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="mb-3 rounded-xl p-4 air-glass-subtle text-sm text-[var(--air-text-muted)] flex flex-wrap items-center justify-between gap-3">
            <span>
              Unable to reach <code className="font-mono text-xs">{LUMIN_SCRIPT_URL}</code> from this network or sandbox. Click Reload Library once external CDN access is enabled.
            </span>
          </div>
        )}

        {/* Exact requested Lumin SDK container with responsive sizing */}
        <div
          id="games"
          style={{ width: '100%', minHeight: '80vh' }}
          className="w-full min-h-[80vh] rounded-xl overflow-hidden bg-slate-950/90"
        />
      </div>
    </div>
  );
};
