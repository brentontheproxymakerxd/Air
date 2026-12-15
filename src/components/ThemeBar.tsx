import React from 'react';
import { Building2, Cloud, LogOut, Moon, Mountain, Sun, Waves } from 'lucide-react';
import type { ThemeId } from '../types/air';

interface ThemeBarProps {
  theme: ThemeId;
  darkMode: boolean;
  onSelectTheme: (theme: ThemeId) => void;
  onToggleDarkMode: () => void;
  onSignOut?: () => void;
}

const THEME_OPTIONS: Array<{
  id: ThemeId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'clouds', label: 'Clouds', icon: Cloud },
  { id: 'skyline', label: 'City Skyline', icon: Building2 },
  { id: 'mountain', label: 'Mountain', icon: Mountain },
  { id: 'lake', label: 'Lake', icon: Waves },
];

export const ThemeBar: React.FC<ThemeBarProps> = ({
  theme,
  darkMode,
  onSelectTheme,
  onToggleDarkMode,
  onSignOut,
}) => {
  return (
    <div className="air-glass-strong rounded-2xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {THEME_OPTIONS.map((item) => {
          const Icon = item.icon;
          const active = theme === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTheme(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'text-white shadow-sm'
                  : 'text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)]'
              }`}
              style={active ? { backgroundColor: 'var(--air-accent)' } : undefined}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleDarkMode}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold air-glass-subtle text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {darkMode ? (
            <Sun className="w-3.5 h-3.5 text-[var(--air-accent)]" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-[var(--air-accent)]" />
          )}
          <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
        </button>

        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold air-glass-subtle text-[var(--air-text)] hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Sign Out</span>
          </button>
        )}
      </div>
    </div>
  );
};
