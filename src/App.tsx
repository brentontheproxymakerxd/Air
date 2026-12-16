import { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import type { AirSettings, MusicTrack, NavTab, ThemeId, UserSession } from './types/air';
import {
  applyTabCloak,
  loadSession,
  loadSettings,
  saveSession,
  saveSettings,
} from './utils/storage';
import {
  OperationType,
  auth,
  clearWorkspaceAccessToken,
  connectGoogleWorkspace,
  db,
  getWorkspaceAccessToken,
  handleFirestoreError,
  signOutFirebase,
  subscribeToAuth,
} from './firebase';
import { ThemeBackdrop } from './components/ThemeBackdrop';
import { ThemeBar } from './components/ThemeBar';
import { SecurityGate } from './components/SecurityGate';
import { Sidebar } from './components/Sidebar';
import { ProxyTab } from './components/ProxyTab';
import { GamesTab } from './components/GamesTab';
import { ChatTab } from './components/ChatTab';
import { AiAssistantTab } from './components/AiAssistantTab';
import { DEMO_TRACKS, MusicTab } from './components/MusicTab';
import { MiniPlayer } from './components/MiniPlayer';
import { SettingsTab } from './components/SettingsTab';
import { AirLogo } from './components/AirLogo';

export default function App() {
  const [settings, setSettings] = useState<AirSettings>(() => loadSettings());
  const [session, setSession] = useState<UserSession | null>(() => loadSession());
  const [activeTab, setActiveTab] = useState<NavTab>('proxy');
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(() =>
    getWorkspaceAccessToken()
  );

  // Persistent Music Player State across all tabs
  const [tracks, setTracks] = useState<MusicTrack[]>(DEMO_TRACKS);
  const [currentTrack, setCurrentTrack] = useState<MusicTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(75);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  // Sync theme and dark class onto <html>
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);
    root.classList.toggle('dark', settings.darkMode);
    saveSettings(settings);
  }, [settings]);

  // Sync Tab Cloaking title & favicon
  useEffect(() => {
    applyTabCloak(settings.cloakPreset, settings.customCloakTitle);
  }, [settings.cloakPreset, settings.customCloakTitle]);

  // Keep Firebase Auth state synced and hydrate cloud theme preference for Google users
  useEffect(() => {
    const unsubscribe = subscribeToAuth(async (firebaseUser) => {
      if (!firebaseUser) {
        clearWorkspaceAccessToken();
        setWorkspaceToken(null);
        return;
      }

      const userPath = `users/${firebaseUser.uid}`;
      try {
        const snap = await getDoc(doc(db, 'users', firebaseUser.uid));
        if (snap.exists()) {
          const data = snap.data() as { theme?: ThemeId; darkMode?: boolean };
          if (data.theme || typeof data.darkMode === 'boolean') {
            setSettings((prev) => ({
              ...prev,
              theme: data.theme ?? prev.theme,
              darkMode: typeof data.darkMode === 'boolean' ? data.darkMode : prev.darkMode,
            }));
          }
        }
      } catch (error) {
        if (error instanceof Error && error.message.includes('insufficient permissions')) {
          handleFirestoreError(error, OperationType.GET, userPath);
        }
      }
    });

    return unsubscribe;
  }, []);

  const persistCloudTheme = async (theme: ThemeId, darkMode: boolean) => {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) return;

    const userPath = `users/${currentUser.uid}`;
    try {
      await setDoc(
        doc(db, 'users', currentUser.uid),
        {
          uid: currentUser.uid,
          theme,
          darkMode,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, userPath);
    }
  };

  const updateSettings = (partial: Partial<AirSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      if (partial.theme !== undefined || partial.darkMode !== undefined) {
        void persistCloudTheme(next.theme, next.darkMode);
      }
      return next;
    });
  };

  const handleUnlock = (newSession: UserSession, token?: string | null) => {
    setSession(newSession);
    saveSession(newSession);
    if (token) {
      setWorkspaceToken(token);
    }
  };

  const handleConnectWorkspace = async (): Promise<string | null> => {
    const { user, accessToken } = await connectGoogleWorkspace();
    setWorkspaceToken(accessToken);
    setSession((prev) => {
      if (!prev) return prev;
      const displayName = user.displayName || prev.name;
      const updated: UserSession = {
        ...prev,
        name: displayName,
        email: user.email || prev.email,
        avatarUrl: user.photoURL || prev.avatarUrl,
        authMethod: 'google',
      };
      saveSession(updated);
      return updated;
    });
    return accessToken;
  };

  const handleClearWorkspaceToken = () => {
    clearWorkspaceAccessToken();
    setWorkspaceToken(null);
  };

  const handleSignOut = () => {
    setSession(null);
    saveSession(null);
    clearWorkspaceAccessToken();
    setWorkspaceToken(null);
    setIsPlaying(false);
    setCurrentTrack(null);
    void signOutFirebase();
  };

  const handleSelectTrack = (track: MusicTrack) => {
    if (currentTrack?.videoId === track.videoId) {
      setIsPlaying((prev) => !prev);
      return;
    }
    setCurrentTrack(track);
    setIsPlaying(true);
  };

  const handleNextTrack = () => {
    if (!currentTrack || tracks.length === 0) return;
    const idx = tracks.findIndex((t) => t.videoId === currentTrack.videoId);
    const nextIdx = idx >= 0 ? (idx + 1) % tracks.length : 0;
    setCurrentTrack(tracks[nextIdx]);
    setIsPlaying(true);
  };

  const handlePrevTrack = () => {
    if (!currentTrack || tracks.length === 0) return;
    const idx = tracks.findIndex((t) => t.videoId === currentTrack.videoId);
    const prevIdx = idx >= 0 ? (idx - 1 + tracks.length) % tracks.length : 0;
    setCurrentTrack(tracks[prevIdx]);
    setIsPlaying(true);
  };

  return (
    <div className="min-h-screen w-full relative isolate text-[var(--air-text)]">
      <ThemeBackdrop theme={settings.theme} darkMode={settings.darkMode} />

      <div className="relative z-10 min-h-screen w-full">
        {!session?.authenticated ? (
          <SecurityGate
            settings={settings}
            onUnlock={handleUnlock}
            onUpdateSettings={updateSettings}
          />
        ) : (
          <div className="min-h-screen w-full max-w-[1600px] mx-auto p-3 sm:p-4 md:p-5 flex flex-col md:flex-row gap-4 pb-20 md:pb-5">
          {/* Mobile Compact Header */}
          <header className="md:hidden air-glass-strong rounded-2xl px-4 py-2.5 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setActiveTab('proxy')}
              className="flex items-center gap-2 text-[var(--air-accent)] cursor-pointer"
            >
              <AirLogo size={26} showWordmark wordmarkClassName="text-lg text-[var(--air-text)]" />
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => updateSettings({ darkMode: !settings.darkMode })}
                className="px-2.5 py-1.5 rounded-xl text-xs font-medium air-glass-subtle text-[var(--air-text)] cursor-pointer"
              >
                {settings.darkMode ? 'Light' : 'Dark'}
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-2.5 py-1.5 rounded-xl text-xs font-semibold air-glass-subtle text-[var(--air-text)] hover:text-rose-500 cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </header>

          {/* Left Collapsible Glass Sidebar */}
          <Sidebar
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            collapsed={settings.sidebarCollapsed}
            onToggleCollapse={() =>
              updateSettings({ sidebarCollapsed: !settings.sidebarCollapsed })
            }
            darkMode={settings.darkMode}
            onToggleDarkMode={() => updateSettings({ darkMode: !settings.darkMode })}
            session={session}
            onSignOut={handleSignOut}
          />

          {/* Main Workspace Area */}
          <div className="flex-1 min-w-0 flex flex-col gap-3">
            {/* Always-Visible Theme Switcher + Sign Out Bar */}
            <ThemeBar
              theme={settings.theme}
              darkMode={settings.darkMode}
              onSelectTheme={(theme) => updateSettings({ theme })}
              onToggleDarkMode={() => updateSettings({ darkMode: !settings.darkMode })}
              onSignOut={handleSignOut}
            />

            <main className="flex-1 min-w-0">
              {activeTab === 'proxy' && (
                <ProxyTab
                  settings={settings}
                  onChangeTransport={(proxyTransport) => updateSettings({ proxyTransport })}
                  workspaceToken={workspaceToken}
                  onConnectWorkspace={handleConnectWorkspace}
                  onClearWorkspaceToken={handleClearWorkspaceToken}
                  onPlayMusicTrack={handleSelectTrack}
                />
              )}

              {activeTab === 'games' && <GamesTab />}

              {activeTab === 'chat' && <ChatTab session={session} />}

              {activeTab === 'ai' && (
                <AiAssistantTab
                  geminiApiKey={settings.geminiApiKey}
                  onOpenSettings={setActiveTab}
                />
              )}

              {activeTab === 'music' && (
                <MusicTab
                  youtubeApiKey={settings.youtubeApiKey}
                  tracks={tracks}
                  onUpdateTracks={setTracks}
                  currentTrack={currentTrack}
                  isPlaying={isPlaying}
                  volume={volume}
                  isMuted={isMuted}
                  onSelectTrack={handleSelectTrack}
                  onTogglePlay={() => setIsPlaying((p) => !p)}
                  onVolumeChange={(val) => {
                    setVolume(val);
                    if (val > 0 && isMuted) setIsMuted(false);
                  }}
                  onToggleMute={() => setIsMuted((m) => !m)}
                  onOpenSettings={setActiveTab}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsTab
                  settings={settings}
                  session={session}
                  onUpdateSettings={updateSettings}
                  onSignOut={handleSignOut}
                />
              )}
            </main>

            {/* Cross-Tab Persistent Music Mini-Player */}
            <MiniPlayer
              currentTrack={currentTrack}
              isPlaying={isPlaying}
              volume={volume}
              isMuted={isMuted}
              onPlayStateSync={setIsPlaying}
              onTogglePlay={() => setIsPlaying((p) => !p)}
              onNext={handleNextTrack}
              onPrev={handlePrevTrack}
              onVolumeChange={(val) => {
                setVolume(val);
                if (val > 0 && isMuted) setIsMuted(false);
              }}
              onToggleMute={() => setIsMuted((m) => !m)}
              onClose={() => {
                setIsPlaying(false);
                setCurrentTrack(null);
              }}
              onOpenMusicTab={() => setActiveTab('music')}
            />
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
