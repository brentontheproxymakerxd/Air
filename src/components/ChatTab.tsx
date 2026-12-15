import React, { useEffect, useRef, useState } from 'react';
import { Hash, RotateCcw, Send, SmilePlus, Users } from 'lucide-react';
import type { ChatChannelId, ChatMember, ChatMessage, UserSession } from '../types/air';
import { INITIAL_CHAT_MESSAGES, loadChatMessages, saveChatMessages } from '../utils/storage';

interface ChatTabProps {
  session: UserSession;
}

const CHANNELS: Array<{ id: ChatChannelId; label: string; topic: string }> = [
  { id: 'general', label: 'general', topic: 'Hangout, tips, and theme showcases' },
  { id: 'announcements', label: 'announcements', topic: 'Air platform releases and updates' },
  { id: 'game-squads', label: 'game-squads', topic: 'Find co-op partners and arcade rivals' },
  { id: 'music-requests', label: 'music-requests', topic: 'Share YouTube playlists and lo-fi tracks' },
];

const SIMULATED_MEMBERS: ChatMember[] = [
  {
    id: 'm1',
    name: 'Skyler Chen',
    role: 'Admin',
    status: 'online',
    activity: 'Managing Air Hub',
    avatarColor: '#0284c7',
  },
  {
    id: 'm2',
    name: 'Maya Lin',
    role: 'Moderator',
    status: 'online',
    activity: 'Listening to Synthwave',
    avatarColor: '#0d9488',
  },
  {
    id: 'm3',
    name: 'Aria Sato',
    role: 'DJ',
    status: 'playing',
    activity: 'Curating #music-requests',
    avatarColor: '#7c3aed',
  },
  {
    id: 'm4',
    name: 'Jordan Vega',
    role: 'Member',
    status: 'playing',
    activity: 'Playing Lumin Arcade',
    avatarColor: '#d97706',
  },
  {
    id: 'm5',
    name: 'Devon Brooks',
    role: 'Member',
    status: 'idle',
    activity: 'Away · 12m',
    avatarColor: '#4f46e5',
  },
];

const QUICK_EMOJIS = ['👍', '🔥', '☁️', '🎧', '🎮', '✨'];

export const ChatTab: React.FC<ChatTabProps> = ({ session }) => {
  const [activeChannel, setActiveChannel] = useState<ChatChannelId>('general');
  const [messagesByChannel, setMessagesByChannel] = useState<Record<ChatChannelId, ChatMessage[]>>(
    () => loadChatMessages()
  );
  const [draft, setDraft] = useState<string>('');
  const [pickerMessageId, setPickerMessageId] = useState<string | null>(null);
  const [showMobileMembers, setShowMobileMembers] = useState<boolean>(false);

  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const currentChannelMeta = CHANNELS.find((c) => c.id === activeChannel) ?? CHANNELS[0];
  const currentMessages = messagesByChannel[activeChannel] ?? [];

  useEffect(() => {
    saveChatMessages(messagesByChannel);
  }, [messagesByChannel]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeChannel, currentMessages.length]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;

    const now = new Date();
    const timestamp = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const newMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      channelId: activeChannel,
      author: session.name,
      role: 'Host',
      avatarColor: '#0284c7',
      content: text,
      timestamp,
      reactions: [],
    };

    setMessagesByChannel((prev) => ({
      ...prev,
      [activeChannel]: [...(prev[activeChannel] ?? []), newMsg],
    }));
    setDraft('');
  };

  const toggleReaction = (messageId: string, emoji: string) => {
    setMessagesByChannel((prev) => {
      const list = prev[activeChannel] ?? [];
      const updated = list.map((msg) => {
        if (msg.id !== messageId) return msg;
        const existing = msg.reactions.find((r) => r.emoji === emoji);
        if (!existing) {
          return {
            ...msg,
            reactions: [...msg.reactions, { emoji, count: 1, reactedByMe: true }],
          };
        }
        const nextReactions = msg.reactions
          .map((r) => {
            if (r.emoji !== emoji) return r;
            const nextReacted = !r.reactedByMe;
            const nextCount = nextReacted ? r.count + 1 : r.count - 1;
            return { ...r, count: nextCount, reactedByMe: nextReacted };
          })
          .filter((r) => r.count > 0);
        return { ...msg, reactions: nextReactions };
      });
      return { ...prev, [activeChannel]: updated };
    });
    setPickerMessageId(null);
  };

  const resetCurrentChannel = () => {
    setMessagesByChannel((prev) => ({
      ...prev,
      [activeChannel]: INITIAL_CHAT_MESSAGES[activeChannel],
    }));
  };

  return (
    <div className="air-glass-strong rounded-2xl overflow-hidden flex flex-col lg:flex-row h-[79vh] min-h-[540px]">
      {/* Left Channel List */}
      <div className="w-full lg:w-56 shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--air-border)] p-3 flex flex-col justify-between">
        <div>
          <div className="px-2 py-1.5 mb-2 flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[var(--air-text)]">
              Air Community
            </h2>
            <button
              type="button"
              onClick={() => setShowMobileMembers((v) => !v)}
              className="lg:hidden p-1.5 rounded-lg text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] cursor-pointer"
              aria-label="Toggle members list"
            >
              <Users className="w-4 h-4" />
            </button>
          </div>
          <div className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0">
            {CHANNELS.map((ch) => {
              const active = activeChannel === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setActiveChannel(ch.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)]'
                  }`}
                  style={active ? { backgroundColor: 'var(--air-accent)' } : undefined}
                >
                  <Hash className="w-4 h-4 shrink-0 opacity-80" />
                  <span>{ch.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={resetCurrentChannel}
          className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset #{currentChannelMeta.label}
        </button>
      </div>

      {/* Main Message Feed */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Channel Header */}
        <div className="px-4 py-3 border-b border-[var(--air-border)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Hash className="w-4 h-4 text-[var(--air-accent)] shrink-0" />
            <h1 className="font-display text-base font-bold text-[var(--air-text)] whitespace-nowrap">
              {currentChannelMeta.label}
            </h1>
            <span className="text-[var(--air-text-muted)] hidden sm:inline">·</span>
            <p className="text-xs text-[var(--air-text-muted)] truncate hidden sm:block">
              {currentChannelMeta.topic}
            </p>
          </div>
          <span className="text-xs text-[var(--air-text-muted)] tabular-nums whitespace-nowrap shrink-0">
            {SIMULATED_MEMBERS.length + 1} members online
          </span>
        </div>

        {/* Feed */}
        <div className="flex-1 overflow-y-auto air-scroll p-4 space-y-4">
          {currentMessages.map((msg) => (
            <div key={msg.id} className="group flex items-start gap-3">
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 mt-0.5"
                style={{ backgroundColor: msg.avatarColor }}
              >
                {msg.author
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-baseline gap-2 mb-0.5">
                  <span className="text-sm font-semibold text-[var(--air-text)]">
                    {msg.author}
                  </span>
                  <span className="text-xs font-medium text-[var(--air-accent)]">
                    {msg.role}
                  </span>
                  <span aria-hidden="true" className="text-xs text-[var(--air-text-muted)]">
                    ·
                  </span>
                  <span className="text-xs text-[var(--air-text-muted)] font-mono tabular-nums">
                    {msg.timestamp}
                  </span>
                </div>

                <p className="text-sm text-[var(--air-text)] leading-relaxed break-words">
                  {msg.content}
                </p>

                {/* Reactions Row */}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 relative">
                  {msg.reactions.map((reaction) => (
                    <button
                      key={reaction.emoji}
                      type="button"
                      onClick={() => toggleReaction(msg.id, reaction.emoji)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium transition-colors cursor-pointer tabular-nums border ${
                        reaction.reactedByMe
                          ? 'border-[var(--air-accent)] bg-[var(--air-accent-soft)] text-[var(--air-text)]'
                          : 'border-[var(--air-border)] air-glass-subtle text-[var(--air-text-muted)] hover:text-[var(--air-text)]'
                      }`}
                    >
                      <span>{reaction.emoji}</span>
                      <span>{reaction.count}</span>
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() =>
                      setPickerMessageId((id) => (id === msg.id ? null : msg.id))
                    }
                    aria-label="Add reaction"
                    className="inline-flex items-center justify-center w-6 h-6 rounded-lg text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] transition-colors cursor-pointer"
                  >
                    <SmilePlus className="w-3.5 h-3.5" />
                  </button>

                  {pickerMessageId === msg.id && (
                    <div className="air-glass-strong rounded-xl px-2 py-1 flex items-center gap-1 shadow-md z-20">
                      {QUICK_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => toggleReaction(msg.id, em)}
                          className="w-7 h-7 rounded-lg hover:bg-[var(--air-accent-soft)] flex items-center justify-center text-sm cursor-pointer"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
          <div ref={feedEndRef} />
        </div>

        {/* Bottom Message Input */}
        <form onSubmit={handleSend} className="p-3 border-t border-[var(--air-border)] flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`Message #${currentChannelMeta.label}...`}
            className="flex-1 h-11 px-4 rounded-xl text-sm air-glass-subtle text-[var(--air-text)] placeholder:text-[var(--air-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)]"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="h-11 px-4 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 transition-opacity"
            style={{ backgroundColor: 'var(--air-accent)' }}
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>

      {/* Right Member Sidebar */}
      <aside
        className={`${
          showMobileMembers ? 'block' : 'hidden'
        } lg:block w-full lg:w-60 shrink-0 border-t lg:border-t-0 lg:border-l border-[var(--air-border)] p-3 overflow-y-auto air-scroll`}
      >
        <h3 className="text-xs font-semibold text-[var(--air-text-muted)] px-2 mb-3">
          Active Members — {SIMULATED_MEMBERS.length + 1}
        </h3>

        <div className="space-y-2.5">
          {/* Current signed-in user */}
          <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl bg-[var(--air-accent-soft)]">
            <div className="relative shrink-0">
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white"
                style={{ backgroundColor: 'var(--air-accent)' }}
              >
                {session.avatarText}
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--air-text)] truncate">
                {session.name} (You)
              </p>
              <p className="text-[11px] text-[var(--air-text-muted)] truncate">
                Online · Air Hub
              </p>
            </div>
          </div>

          {SIMULATED_MEMBERS.map((member) => (
            <div key={member.id} className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl">
              <div className="relative shrink-0">
                <div
                  className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white"
                  style={{ backgroundColor: member.avatarColor }}
                >
                  {member.name
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)}
                </div>
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                    member.status === 'online'
                      ? 'bg-emerald-500'
                      : member.status === 'playing'
                        ? 'bg-sky-500'
                        : 'bg-amber-500'
                  }`}
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--air-text)] truncate">
                  {member.name}
                </p>
                <p className="text-[11px] text-[var(--air-text-muted)] truncate">
                  {member.role} · {member.activity}
                </p>
              </div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
};
