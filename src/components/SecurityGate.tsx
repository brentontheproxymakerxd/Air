import React, { useEffect, useRef, useState } from 'react';
import { Check, KeyRound, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import type { AirSettings, ThemeId, UserSession } from '../types/air';
import { provisionedGoogleClientId, signInWithGooglePopup } from '../firebase';
import { AirLogo } from './AirLogo';
import { ThemeBar } from './ThemeBar';

// ============================================================================
// GOOGLE reCAPTCHA v2 & GOOGLE SIGN-IN CONFIGURATION
// Default uses Google's official public v2 checkbox site key so the real
// interactive reCAPTCHA widget renders immediately. Replace with your own
// domain-specific site key in Settings or inline below for production.
// ============================================================================
const GOOGLE_RECAPTCHA_TEST_SITE_KEY = '6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI';

declare global {
  interface Window {
    grecaptcha?: {
      render: (
        container: HTMLElement,
        parameters: {
          sitekey: string;
          theme?: 'light' | 'dark';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => number;
      reset: (widgetId?: number) => void;
    };
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              width?: number;
              text?: string;
            }
          ) => void;
        };
      };
    };
  }
}

interface SecurityGateProps {
  settings: AirSettings;
  onUnlock: (session: UserSession, workspaceToken?: string | null) => void;
  onUpdateSettings: (partial: Partial<AirSettings>) => void;
}

function decodeJwtPayload(token: string): Record<string, string> | null {
  try {
    const base64Url = token.split('.')[1];
    if (!base64Url) return null;
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
        .join('')
    );
    return JSON.parse(jsonPayload) as Record<string, string>;
  } catch {
    return null;
  }
}

export const SecurityGate: React.FC<SecurityGateProps> = ({
  settings,
  onUnlock,
  onUpdateSettings,
}) => {
  const recaptchaSiteKey =
    settings.recaptchaSiteKey.trim() || GOOGLE_RECAPTCHA_TEST_SITE_KEY;
  const isUsingTestRecaptchaKey = !settings.recaptchaSiteKey.trim();
  const googleClientId =
    settings.googleClientId.trim() || provisionedGoogleClientId;

  const [devBypass, setDevBypass] = useState<boolean>(false);
  const [captchaToken, setCaptchaToken] = useState<string>('');
  const [captchaLoadError, setCaptchaLoadError] = useState<boolean>(false);
  const [showKeyEditor, setShowKeyEditor] = useState<boolean>(false);
  const [showPreviewFallback, setShowPreviewFallback] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authMessage, setAuthMessage] = useState<string>('');
  const [previewName, setPreviewName] = useState<string>('Alex Rivera');

  const recaptchaHostRef = useRef<HTMLDivElement | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  const isHumanVerified = Boolean(captchaToken) || devBypass;

  // Render the real Google reCAPTCHA v2 widget whenever site key or darkMode changes
  useEffect(() => {
    const host = recaptchaHostRef.current;
    if (!host) return;

    let cancelled = false;
    let attempts = 0;
    setCaptchaToken('');
    setCaptchaLoadError(false);

    const mountWidget = () => {
      if (cancelled || !recaptchaHostRef.current) return;
      if (window.grecaptcha?.render) {
        try {
          recaptchaHostRef.current.innerHTML = '';
          const mountNode = document.createElement('div');
          mountNode.className = 'g-recaptcha';
          mountNode.setAttribute('data-sitekey', recaptchaSiteKey);
          recaptchaHostRef.current.appendChild(mountNode);

          window.grecaptcha.render(mountNode, {
            sitekey: recaptchaSiteKey,
            theme: settings.darkMode ? 'dark' : 'light',
            callback: (token: string) => {
              if (!cancelled) {
                setCaptchaToken(token);
                setAuthMessage('');
              }
            },
            'expired-callback': () => {
              if (!cancelled) setCaptchaToken('');
            },
            'error-callback': () => {
              if (!cancelled) setCaptchaLoadError(true);
            },
          });
        } catch {
          if (!cancelled) setCaptchaLoadError(true);
        }
        return;
      }

      attempts += 1;
      if (attempts > 25) {
        if (!cancelled) setCaptchaLoadError(true);
        return;
      }
      setTimeout(mountWidget, 250);
    };

    mountWidget();
    return () => {
      cancelled = true;
    };
  }, [recaptchaSiteKey, settings.darkMode]);

  // Also wire Google Identity Services SDK when custom Client ID is supplied
  useEffect(() => {
    if (!googleClientId || !googleBtnRef.current) return;

    let cancelled = false;
    let attempts = 0;

    const initGsi = () => {
      if (cancelled || !googleBtnRef.current) return;
      if (window.google?.accounts?.id) {
        try {
          window.google.accounts.id.initialize({
            client_id: googleClientId,
            callback: (response) => {
              if (!isHumanVerified) {
                setAuthMessage('Complete the Google reCAPTCHA checkbox first.');
                return;
              }
              const payload = decodeJwtPayload(response.credential);
              const fullName = payload?.name || 'Google User';
              const email = payload?.email || 'signed-in@google.com';
              const initials = fullName
                .split(' ')
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();

              onUnlock({
                authenticated: true,
                name: fullName,
                email,
                avatarText: initials || 'GU',
                avatarUrl: payload?.picture,
                authMethod: 'google',
                recaptchaVerified: true,
              });
            },
          });
        } catch {
          // Primary Firebase Google popup remains active
        }
        return;
      }

      attempts += 1;
      if (attempts < 20) {
        setTimeout(initGsi, 300);
      }
    };

    initGsi();
    return () => {
      cancelled = true;
    };
  }, [googleClientId, isHumanVerified, onUnlock]);

  const handleRealGoogleSignIn = async () => {
    if (!isHumanVerified) {
      setAuthMessage('Please complete the reCAPTCHA verification checkbox above first.');
      return;
    }

    setIsSigningIn(true);
    setAuthMessage('');
    try {
      const { user, accessToken } = await signInWithGooglePopup();
      const displayName = user.displayName || user.email?.split('@')[0] || 'Google User';
      const initials = displayName
        .split(' ')
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();

      onUnlock(
        {
          authenticated: true,
          name: displayName,
          email: user.email || '',
          avatarText: initials || 'G',
          avatarUrl: user.photoURL || undefined,
          authMethod: 'google',
          recaptchaVerified: true,
        },
        accessToken
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (msg.includes('popup-blocked') || msg.includes('popup-closed-by-user')) {
        setAuthMessage(
          'Google Sign-In popup was closed or blocked. Allow popups for this site or use Preview Sign-In below.'
        );
      } else {
        setAuthMessage(msg);
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handlePreviewSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isHumanVerified) {
      setAuthMessage('Please complete the reCAPTCHA checkbox or enable the development bypass.');
      return;
    }
    const cleanName = previewName.trim() || 'Alex Rivera';
    const initials = cleanName
      .split(' ')
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

    onUnlock({
      authenticated: true,
      name: cleanName,
      email: `${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '.')}@air.local`,
      avatarText: initials || 'AR',
      authMethod: 'preview',
      recaptchaVerified: isHumanVerified,
    });
  };

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center p-4 sm:p-8 gap-4">
      {/* Visible Theme Switcher right on the Security Gate */}
      <div className="w-full max-w-2xl">
        <ThemeBar
          theme={settings.theme}
          darkMode={settings.darkMode}
          onSelectTheme={(theme: ThemeId) => onUpdateSettings({ theme })}
          onToggleDarkMode={() => onUpdateSettings({ darkMode: !settings.darkMode })}
        />
      </div>

      <div className="w-full max-w-md air-glass-strong rounded-2xl p-6 sm:p-8 shadow-xl">
        {/* Brand Header */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3 text-[var(--air-accent)]">
            <AirLogo size={36} showWordmark wordmarkClassName="text-2xl text-[var(--air-text)]" />
          </div>
          <button
            type="button"
            onClick={() => setShowKeyEditor((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium air-glass-subtle text-[var(--air-text-muted)] hover:text-[var(--air-text)] cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{showKeyEditor ? 'Hide Keys' : 'reCAPTCHA Key'}</span>
          </button>
        </div>

        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--air-text)] mb-1">
          Verify & Sign In
        </h1>
        <p className="text-sm text-[var(--air-text-muted)] leading-relaxed mb-5">
          Pass Google reCAPTCHA and sign in with your Google account to unlock Air.
        </p>

        {showKeyEditor && (
          <div className="air-glass-subtle rounded-xl p-3.5 mb-4 space-y-2">
            <label htmlFor="gate-recaptcha-key" className="block text-xs font-semibold text-[var(--air-text)]">
              Custom reCAPTCHA v2 Site Key (optional)
            </label>
            <input
              id="gate-recaptcha-key"
              type="text"
              value={settings.recaptchaSiteKey}
              onChange={(e) => onUpdateSettings({ recaptchaSiteKey: e.target.value })}
              placeholder={GOOGLE_RECAPTCHA_TEST_SITE_KEY}
              className="w-full h-9 px-3 rounded-lg text-xs font-mono air-glass-subtle text-[var(--air-text)] placeholder:text-[var(--air-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)]"
            />
            <p className="text-[11px] text-[var(--air-text-muted)] leading-relaxed">
              Leave blank to use Google&apos;s official v2 test site key, or paste your own v2 Checkbox site key.
            </p>
          </div>
        )}

        {/* Step 1: Real Google reCAPTCHA v2 Widget */}
        <div className="air-glass-subtle rounded-xl p-4 mb-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--air-text)]">
              <ShieldCheck className="w-4 h-4 text-[var(--air-accent)] shrink-0" />
              <span>Google reCAPTCHA</span>
            </div>
            {isHumanVerified && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
                <Check className="w-3.5 h-3.5" />
                Verified
              </span>
            )}
          </div>

          {/* Live Google reCAPTCHA Container */}
          <div className="flex justify-center overflow-x-auto py-1">
            <div ref={recaptchaHostRef} className="min-h-[78px] flex items-center justify-center" />
          </div>

          {captchaLoadError && (
            <p className="mt-2 text-xs text-amber-600 dark:text-amber-400 leading-relaxed">
              Google reCAPTCHA could not load (blocked by browser privacy shield or network). Enable the bypass toggle below to continue.
            </p>
          )}

          {isUsingTestRecaptchaKey && !captchaLoadError && (
            <p className="mt-2 text-[11px] text-[var(--air-text-muted)] text-center">
              Using Google official v2 test widget
            </p>
          )}

          {/* Development bypass toggle */}
          <label className="mt-3 pt-3 border-t border-[var(--air-border)] flex items-center justify-between gap-3 cursor-pointer select-none">
            <span className="text-xs font-medium text-[var(--air-text-muted)]">
              Development bypass (if reCAPTCHA is blocked)
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={devBypass}
              onClick={() => {
                setDevBypass((prev) => !prev);
                setAuthMessage('');
              }}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                devBypass ? 'bg-[var(--air-accent)]' : 'bg-slate-400/40 dark:bg-slate-600/60'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  devBypass ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </label>
        </div>

        {/* Step 2: Real Sign in with Google */}
        <div className="space-y-3">
          {authMessage && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400 leading-relaxed">
              {authMessage}
            </p>
          )}

          <button
            type="button"
            onClick={() => void handleRealGoogleSignIn()}
            disabled={isSigningIn}
            className="w-full h-11 px-4 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold text-sm flex items-center justify-center gap-3 shadow-sm transition-colors cursor-pointer disabled:opacity-55"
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
            <span className="whitespace-nowrap">
              {isSigningIn ? 'Signing in with Google...' : 'Sign in with Google'}
            </span>
          </button>

          <div ref={googleBtnRef} className="hidden" aria-hidden="true" />

          {/* Optional Preview Fallback */}
          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={() => setShowPreviewFallback((v) => !v)}
              className="text-xs font-medium text-[var(--air-text-muted)] hover:text-[var(--air-text)] underline underline-offset-2 cursor-pointer"
            >
              {showPreviewFallback ? 'Hide guest preview sign-in' : 'Use guest preview sign-in instead'}
            </button>
          </div>

          {showPreviewFallback && (
            <form onSubmit={handlePreviewSignIn} className="pt-2 space-y-2.5 border-t border-[var(--air-border)]">
              <input
                type="text"
                value={previewName}
                onChange={(e) => setPreviewName(e.target.value)}
                placeholder="Display name"
                className="w-full px-3.5 py-2 rounded-xl text-sm air-glass-subtle text-[var(--air-text)] placeholder:text-[var(--air-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)]"
              />
              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--air-accent)' }}
              >
                Continue as Guest Preview
              </button>
            </form>
          )}
        </div>

        <div className="mt-5 pt-4 border-t border-[var(--air-border)] flex items-center justify-between text-xs text-[var(--air-text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" />
            Google Auth + reCAPTCHA
          </span>
          <span className="inline-flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5" />
            4 live themes above
          </span>
        </div>
      </div>
    </div>
  );
};
