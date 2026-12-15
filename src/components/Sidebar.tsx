import React from 'react';
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  Gamepad2,
  Globe,
  LogOut,
  MessageSquare,
  Moon,
  Music,
  Settings,
  Sun,
} from 'lucide-react';
import type { NavTab, UserSession } from '../types/air';
import { AirLogo } from './AirLogo';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  session: UserSession;
  onSignOut: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'proxy', label: 'Proxy', icon: Globe },
  { id: 'games', label: 'Games', icon: Gamepad2 },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'ai', label: 'AI Assistant', icon: Bot },
  { id: 'music', label: 'Music', icon: Music },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  darkMode,
  onToggleDarkMode,
  session,
  onSignOut,
}) => {
  return (
    <>
      {/* Desktop collapsible glass sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 air-glass-strong rounded-2xl transition-all duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[236px]'
        } p-3 justify-between`}
      >
        <div>
          {/* Brand + Collapse */}
          <div
            className={`flex items-center ${
              collapsed ? 'justify-center' : 'justify-between px-1.5'
            } h-11 mb-4`}
          >
            <button
              type="button"
              onClick={() => onSelectTab('proxy')}
              className="flex items-center gap-2 text-[var(--air-accent)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--air-accent)] rounded-lg"
              title="Air Home"
            >
              <AirLogo
                size={30}
                showWordmark={!collapsed}
                wordmarkClassName="text-xl text-[var(--air-text)]"
              />
            </button>
            {!collapsed && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="p-1.5 rounded-lg text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
          </div>

          {collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="w-full flex justify-center p-2 mb-3 rounded-xl text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}

          {/* Navigation Links */}
          <nav aria-label="Primary navigation" className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  title={collapsed ? item.label : undefined}
                  className={`w-full flex items-center ${
                    collapsed ? 'justify-center px-0' : 'justify-start px-3'
                  } gap-3 h-10 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-white shadow-sm'
                      : 'text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)]'
                  }`}
                  style={active ? { backgroundColor: 'var(--air-accent)' } : undefined}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer Controls & Clear Sign Out */}
        <div className="space-y-2.5 pt-3 border-t border-[var(--air-border)]">
          <div
            className={`flex items-center ${
              collapsed ? 'justify-center' : 'gap-2.5 px-2'
            } py-1 rounded-xl`}
          >
            {session.avatarUrl ? (
              <img
                src={session.avatarUrl}
                alt={session.name}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover shrink-0 border border-[var(--air-border)]"
              />
            ) : (
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                style={{ backgroundColor: 'var(--air-accent)' }}
              >
                {session.avatarText}
              </div>
            )}
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--air-text)] truncate">{session.name}</p>
                <p className="text-[11px] text-[var(--air-text-muted)] truncate">
                  {session.authMethod === 'google' ? session.email || 'Google Account' : 'Guest Session'}
                </p>
              </div>
            )}
          </div>

          <div className={`flex items-center ${collapsed ? 'flex-col gap-1.5' : 'gap-1.5'}`}>
            <button
              type="button"
              onClick={onToggleDarkMode}
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="flex-1 w-full flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-xl text-xs font-medium text-[var(--air-text)] air-glass-subtle hover:bg-[var(--air-accent-soft)] transition-colors cursor-pointer whitespace-nowrap"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5 shrink-0" /> : <Moon className="w-3.5 h-3.5 shrink-0" />}
              {!collapsed && <span>{darkMode ? 'Light' : 'Dark'}</span>}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              title="Sign Out of Air"
              className="flex-1 w-full flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-xl text-xs font-semibold text-[var(--air-text)] air-glass-subtle hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              {!collapsed && <span>Sign Out</span>}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile compact bottom glass dock */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-2 inset-x-2 z-40 air-glass-strong rounded-2xl px-2 py-1.5 flex items-center justify-around shadow-lg"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center min-w-[48px] min-h-[44px] px-2 py-1 rounded-xl text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active ? 'text-white' : 'text-[var(--air-text-muted)]'
              }`}
              style={active ? { backgroundColor: 'var(--air-accent)' } : undefined}
            >
              <Icon className="w-4 h-4 mb-0.5 shrink-0" />
              <span>{item.id === 'ai' ? 'AI' : item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
