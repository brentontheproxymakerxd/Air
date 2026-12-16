import React, { useState } from 'react';
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Moon,
  Palette,
  RotateCcw,
  Shield,
  Sun,
} from 'lucide-react';
import type { AirSettings, CloakPresetId, ProxyTransport, ThemeId, UserSession } from '../types/air';
import { CLOAK_PRESETS, DEFAULT_SETTINGS, launchAboutBlank } from '../utils/storage';
import { THEME_BACKDROP_IMAGES } from './ThemeBackdrop';

interface SettingsTabProps {
  settings: AirSettings;
  session: UserSession;
  onUpdateSettings: (partial: Partial<AirSettings>) => void;
  onSignOut: () => void;
}

const THEMES: Array<{
  id: ThemeId;
  name: string;
  description: string;
  swatchLight: string;
  swatchDark: string;
}> = [
  {
    id: 'clouds',
    name: 'Clouds',
    description: 'Aerial daylight sky and billowing cloud layers',
    swatchLight: 'linear-gradient(135deg, #b9e4fe, #ffffff)',
    swatchDark: 'linear-gradient(135deg, #050f1e, #1e3a5f)',
  },
  {
    id: 'skyline',
    name: 'City Skyline',
    description: 'Twilight harbor skyline with warm lit city towers',
    swatchLight: 'linear-gradient(135deg, #fdba8c, #a5b4fc)',
    swatchDark: 'linear-gradient(135deg, #140b24, #572540)',
  },
  {
    id: 'mountain',
    name: 'Mountain',
    description: 'Snow-capped alpine peaks and drifting valley mist',
    swatchLight: 'linear-gradient(135deg, #bfdbfe, #94a3b8)',
    swatchDark: 'linear-gradient(135deg, #070d18, #1e304d)',
  },
  {
    id: 'lake',
    name: 'Lake',
    description: 'Emerald mountain lake and calm pine shoreline reflections',
    swatchLight: 'linear-gradient(135deg, #a7f3d0, #5eead4)',
    swatchDark: 'linear-gradient(135deg, #031717, #0d4542)',
  },
];

export const SettingsTab: React.FC<SettingsTabProps> = ({
  settings,
  session,
  onUpdateSettings,
  onSignOut,
}) => {
  const [revealKeys, setRevealKeys] = useState<boolean>(false);
  const [blankNotice, setBlankNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);

  const handleAboutBlank = () => {
    const result = launchAboutBlank();
    setBlankNotice({ ok: result.launched, text: result.message });
  };

  const triggerSavedPulse = () => {
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1600);
  };

  return (
    <div className="space-y-5 pb-8 max-w-5xl">
      {/* Header & Account Sign Out */}
      <div className="air-glass-strong rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-[var(--air-text)]">
            Appearance, Privacy & API Settings
          </h1>
          <p className="text-sm text-[var(--air-text-muted)]">
            Signed in as <span className="font-medium text-[var(--air-text)]">{session.name}</span>
            {session.email ? ` (${session.email})` : ''} · Settings save automatically.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <Check className="w-3.5 h-3.5" />
              Saved
            </span>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold air-glass-subtle text-[var(--air-text)] hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out of Air
          </button>
        </div>
      </div>

      {/* Section 1: Theme Switcher + Dark Mode */}
      <section className="air-glass-strong rounded-2xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Palette className="w-5 h-5 text-[var(--air-accent)]" />
            <div>
              <h2 className="font-display text-base font-bold text-[var(--air-text)]">
                Photorealistic Theme
              </h2>
              <p className="text-xs text-[var(--air-text-muted)]">
                Switch scenic backgrounds and frosted glass palette across all views.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onUpdateSettings({ darkMode: !settings.darkMode });
              triggerSavedPulse();
            }}
            className="inline-flex items-center gap-2.5 px-4 py-2 rounded-xl text-xs font-semibold air-glass-subtle text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] transition-colors cursor-pointer whitespace-nowrap"
          >
            {settings.darkMode ? (
              <>
                <Moon className="w-4 h-4 text-[var(--air-accent)]" />
                <span>Dark Mode: On</span>
              </>
            ) : (
              <>
                <Sun className="w-4 h-4 text-[var(--air-accent)]" />
                <span>Light Mode: On</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {THEMES.map((theme) => {
            const active = settings.theme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => {
                  onUpdateSettings({ theme: theme.id });
                  triggerSavedPulse();
                }}
                className={`text-left air-glass-subtle rounded-2xl p-3 transition-all cursor-pointer ${
                  active ? 'ring-2 ring-[var(--air-accent)]' : 'hover:bg-[var(--air-accent-soft)]'
                }`}
              >
                <div
                  className="relative h-24 w-full rounded-xl mb-3 border border-[var(--air-border)] overflow-hidden flex items-end justify-end p-2"
                  style={{
                    background: settings.darkMode ? theme.swatchDark : theme.swatchLight,
                  }}
                >
                  <img
                    src={THEME_BACKDROP_IMAGES[theme.id]}
                    alt={`${theme.name} theme preview`}
                    referrerPolicy="no-referrer"
                    className={`absolute inset-0 w-full h-full object-cover ${
                      settings.darkMode ? 'brightness-[0.55]' : 'brightness-100'
                    }`}
                  />
                  {active && (
                    <span
                      className="relative z-10 w-6 h-6 rounded-full flex items-center justify-center text-white shadow"
                      style={{ backgroundColor: 'var(--air-accent)' }}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>
                <p className="font-display text-sm font-bold text-[var(--air-text)] mb-0.5">
                  {theme.name}
                </p>
                <p className="text-xs text-[var(--air-text-muted)] leading-relaxed">
                  {theme.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 2: Tab Cloaking & About:Blank */}
      <section className="air-glass-strong rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <Shield className="w-5 h-5 text-[var(--air-accent)]" />
          <div>
            <h2 className="font-display text-base font-bold text-[var(--air-text)]">
              Privacy & Tab Cloaking
            </h2>
            <p className="text-xs text-[var(--air-text-muted)]">
              Disguise the browser tab title and favicon or launch inside an about:blank window.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label htmlFor="cloak-preset" className="block text-xs font-semibold text-[var(--air-text)]">
              Tab Cloak Preset
            </label>
            <select
              id="cloak-preset"
              value={settings.cloakPreset}
              onChange={(e) => {
                onUpdateSettings({ cloakPreset: e.target.value as CloakPresetId });
                triggerSavedPulse();
              }}
              className="w-full h-10 px-3.5 rounded-xl text-sm air-glass-subtle text-[var(--air-text)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)]"
            >
              {(Object.keys(CLOAK_PRESETS) as Array<Exclude<CloakPresetId, 'custom'>>).map(
                (key) => (
                  <option key={key} value={key} className="text-slate-900 bg-white">
                    {CLOAK_PRESETS[key].label}
                  </option>
                )
              )}
              <option value="custom" className="text-slate-900 bg-white">
                Custom Title
              </option>
            </select>

            {settings.cloakPreset === 'custom' && (
              <input
                type="text"
                value={settings.customCloakTitle}
                onChange={(e) => onUpdateSettings({ customCloakTitle: e.target.value })}
                placeholder="Enter custom browser tab title..."
                className="w-full h-10 px-3.5 rounded-xl text-sm air-glass-subtle text-[var(--air-text)] placeholder:text-[var(--air-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)]"
              />
            )}
          </div>

          <div className="flex flex-col justify-between air-glass-subtle rounded-xl p-4 gap-3">
            <div>
              <p className="text-xs font-semibold text-[var(--air-text)] mb-1">
                About:Blank Stealth Launcher
              </p>
              <p className="text-xs text-[var(--air-text-muted)] leading-relaxed">
                Opens Air inside a blank tab frame so the URL does not remain visible in the address bar.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAboutBlank}
              className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'var(--air-accent)' }}
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open in about:blank
            </button>
          </div>
        </div>

        {blankNotice && (
          <p
            className={`text-xs font-medium ${
              blankNotice.ok
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {blankNotice.text}
          </p>
        )}
      </section>

      {/* Section 3: API Keys & Proxy Transport */}
      <section className="air-glass-strong rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-[var(--air-accent)]" />
            <div>
              <h2 className="font-display text-base font-bold text-[var(--air-text)]">
                API Keys & Proxy Backends
              </h2>
              <p className="text-xs text-[var(--air-text-muted)]">
                Configure your live Google, Gemini, YouTube, reCAPTCHA, and proxy prefixes.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setRevealKeys((r) => !r)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium air-glass-subtle text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] cursor-pointer"
          >
            {revealKeys ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {revealKeys ? 'Hide Keys' : 'Show Keys'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="key-gemini" className="block text-xs font-semibold text-[var(--air-text)] mb-1">
              Gemini API Key (gemini-2.5-flash)
            </label>
            <input
              id="key-gemini"
              type={revealKeys ? 'text' : 'password'}
              value={settings.geminiApiKey}
              onChange={(e) => {
                onUpdateSettings({ geminiApiKey: e.target.value });
                triggerSavedPulse();
              }}
              placeholder="YOUR_GEMINI_API_KEY (optional if set in server Secrets)"
              className="w-full h-10 px-3.5 rounded-xl text-xs font-mono air-glass-subtle text-[var(--air-text)] placeholder:text-[var(--air-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)]"
            />
          </div>

          <div>
            <label htmlFor="key-youtube" className="block text-xs font-semibold text-[var(--air-text)] mb-1">
              YouTube Data API v3 Key (optional)
            </label>
            <input
              id="key-youtube"
              type={revealKeys ? 'text' : 'password'}
              value={settings.youtubeApiKey}
              onChange={(e) => {
                onUpdateSettings({ youtubeApiKey: e.target.value });
                triggerSavedPulse();
              }}
              placeholder="YOUR_YOUTUBE_API_KEY"
              className="w-full h-10 px-3.5 rounded-xl text-xs font-mono air-glass-subtle text-[var(--air-text)] placeholder:text-[var(--air-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)]"
            />
          </div>

          <div>
            <label htmlFor="key-google-client" className="block text-xs font-semibold text-[var(--air-text)] mb-1">
              Google Sign-In Client ID (optional override)
            </label>
            <input
              id="key-google-client"
              type="text"
              value={settings.googleClientId}
              onChange={(e) => {
                onUpdateSettings({ googleClientId: e.target.value });
                triggerSavedPulse();
              }}
              placeholder="YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com"
              className="w-full h-10 px-3.5 rounded-xl text-xs font-mono air-glass-subtle text-[var(--air-text)] placeholder:text-[var(--air-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)]"
            />
          </div>

          <div>
            <label htmlFor="key-recaptcha" className="block text-xs font-semibold text-[var(--air-text)] mb-1">
              Google reCAPTCHA v2 Site Key (optional override)
            </label>
            <input
              id="key-recaptcha"
              type="text"
              value={settings.recaptchaSiteKey}
              onChange={(e) => {
                onUpdateSettings({ recaptchaSiteKey: e.target.value });
                triggerSavedPulse();
              }}
              placeholder="Leave blank to use Google test v2 key"
              className="w-full h-10 px-3.5 rounded-xl text-xs font-mono air-glass-subtle text-[var(--air-text)] placeholder:text-[var(--air-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)]"
            />
          </div>

          <div>
            <label htmlFor="uv-prefix" className="block text-xs font-semibold text-[var(--air-text)] mb-1">
              Ultraviolet Service Prefix
            </label>
            <input
              id="uv-prefix"
              type="text"
              value={settings.ultravioletPrefix}
              onChange={(e) => {
                onUpdateSettings({ ultravioletPrefix: e.target.value });
                triggerSavedPulse();
              }}
              placeholder="/uv/service/"
              className="w-full h-10 px-3.5 rounded-xl text-xs font-mono air-glass-subtle text-[var(--air-text)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)]"
            />
          </div>

          <div>
            <label htmlFor="sj-prefix" className="block text-xs font-semibold text-[var(--air-text)] mb-1">
              Scramjet Service Prefix
            </label>
            <input
              id="sj-prefix"
              type="text"
              value={settings.scramjetPrefix}
              onChange={(e) => {
                onUpdateSettings({ scramjetPrefix: e.target.value });
                triggerSavedPulse();
              }}
              placeholder="/scramjet/"
              className="w-full h-10 px-3.5 rounded-xl text-xs font-mono air-glass-subtle text-[var(--air-text)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)]"
            />
          </div>

          <div>
            <label htmlFor="wisp-url" className="block text-xs font-semibold text-[var(--air-text)] mb-1">
              Wisp Server URL (blank = built-in /wisp/)
            </label>
            <input
              id="wisp-url"
              type="text"
              value={settings.wispUrl}
              onChange={(e) => {
                onUpdateSettings({ wispUrl: e.target.value });
                triggerSavedPulse();
              }}
              placeholder="Auto (ws/wss://current-host/wisp/)"
              className="w-full h-10 px-3.5 rounded-xl text-xs font-mono air-glass-subtle text-[var(--air-text)] placeholder:text-[var(--air-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)]"
            />
          </div>

          <div>
            <label htmlFor="default-transport" className="block text-xs font-semibold text-[var(--air-text)] mb-1">
              Default Proxy Transport
            </label>
            <select
              id="default-transport"
              value={settings.proxyTransport}
              onChange={(e) => {
                onUpdateSettings({ proxyTransport: e.target.value as ProxyTransport });
                triggerSavedPulse();
              }}
              className="w-full h-10 px-3.5 rounded-xl text-sm air-glass-subtle text-[var(--air-text)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)]"
            >
              <option value="builtin" className="text-slate-900 bg-white">
                Air Built-in Relay (/api/proxy)
              </option>
              <option value="scramjet" className="text-slate-900 bg-white">
                Scramjet + Wisp (Service Worker)
              </option>
              <option value="ultraviolet" className="text-slate-900 bg-white">
                Ultraviolet
              </option>
              <option value="direct" className="text-slate-900 bg-white">
                Direct Embed
              </option>
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={() => {
                onUpdateSettings(DEFAULT_SETTINGS);
                triggerSavedPulse();
              }}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl text-xs font-semibold air-glass-subtle text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset All Settings to Defaults
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
