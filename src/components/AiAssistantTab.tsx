import React, { useEffect, useRef, useState } from 'react';
import { Bot, Check, Copy, Send, Trash2 } from 'lucide-react';
import type { AiChatMessage, NavTab } from '../types/air';
import { loadAiMessages, saveAiMessages } from '../utils/storage';

// Replace or set in Settings to call the Gemini REST endpoint directly from the browser
const PLACEHOLDER_GEMINI_API_KEY = 'YOUR_GEMINI_API_KEY';

interface AiAssistantTabProps {
  geminiApiKey: string;
  onOpenSettings: (tab: NavTab) => void;
}

const STARTER_PROMPTS = [
  'Explain how web proxies like Ultraviolet and Scramjet work',
  'Write a clean TypeScript debounce hook with an example',
  'Give me 3 focus tips for a late-night study session',
];

async function callServerGemini(messages: AiChatMessage[]): Promise<string> {
  const res = await fetch('/api/gemini/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    }),
  });

  const data = (await res.json()) as { text?: string; error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Server Gemini error (${res.status})`);
  }
  if (!data.text) {
    throw new Error('Gemini returned an empty response.');
  }
  return data.text;
}

async function requestGeminiReply(
  messages: AiChatMessage[],
  customKey: string
): Promise<string> {
  const trimmedKey = customKey.trim();

  // If user configured a Gemini API key in Settings, try direct REST endpoint first,
  // and automatically fall back to Air's server-side /api/gemini/chat if that key fails.
  if (trimmedKey && trimmedKey !== PLACEHOLDER_GEMINI_API_KEY) {
    const contents = messages.map((msg) => ({
      role: msg.role === 'user' ? 'user' : 'model',
      parts: [{ text: msg.content }],
    }));

    for (const model of ['gemini-3.5-flash-lite', 'gemini-2.5-flash']) {
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          trimmedKey
        )}`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: 'You are Air Assistant, a helpful, concise AI assistant built into the Air web hub. Use clean Markdown and fenced code blocks where helpful.',
                },
              ],
            },
            contents,
          }),
        });

        if (res.ok) {
          const data = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const text =
            data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() || '';
          if (text) return text;
        }
      } catch {
        // Fall through to next model or server endpoint
      }
    }

    try {
      return await callServerGemini(messages);
    } catch (serverErr) {
      throw serverErr instanceof Error
        ? serverErr
        : new Error('Unable to reach Gemini with the Settings key or server key.');
    }
  }

  return callServerGemini(messages);
}

const CodeBlock: React.FC<{ language: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="my-2.5 rounded-xl overflow-hidden border border-[var(--air-border)] bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900 border-b border-slate-800 text-xs text-slate-400">
        <span className="font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-xs leading-relaxed font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
};

function renderInlineFormatting(text: string): React.ReactNode[] {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('`') && token.endsWith('`') && token.length >= 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded-md text-[12px] font-mono bg-slate-900/10 dark:bg-white/10 text-[var(--air-accent)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith('**') && token.endsWith('**') && token.length >= 4) {
      return (
        <strong key={idx} className="font-semibold">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('*') && token.endsWith('*') && token.length >= 2) {
      return (
        <em key={idx} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

const MarkdownContent: React.FC<{ content: string }> = ({ content }) => {
  const segments = content.split(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g);
  const nodes: React.ReactNode[] = [];

  for (let i = 0; i < segments.length; i += 3) {
    const prose = segments[i];
    if (prose) {
      const lines = prose.split('\n');
      lines.forEach((line, lineIdx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          nodes.push(<div key={`${i}-sp-${lineIdx}`} className="h-2" />);
          return;
        }
        if (trimmed.startsWith('### ')) {
          nodes.push(
            <h4 key={`${i}-h3-${lineIdx}`} className="font-display text-sm font-bold mt-2 mb-1">
              {renderInlineFormatting(trimmed.slice(4))}
            </h4>
          );
          return;
        }
        if (trimmed.startsWith('## ')) {
          nodes.push(
            <h3 key={`${i}-h2-${lineIdx}`} className="font-display text-base font-bold mt-2.5 mb-1">
              {renderInlineFormatting(trimmed.slice(3))}
            </h3>
          );
          return;
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          nodes.push(
            <div key={`${i}-li-${lineIdx}`} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[var(--air-accent)] shrink-0" />
              <span className="leading-relaxed">{renderInlineFormatting(trimmed.slice(2))}</span>
            </div>
          );
          return;
        }
        const orderedMatch = /^(\d+)\.\s+(.*)$/.exec(trimmed);
        if (orderedMatch) {
          nodes.push(
            <div key={`${i}-ol-${lineIdx}`} className="flex items-start gap-2 pl-1">
              <span className="font-mono text-xs font-semibold text-[var(--air-accent)] mt-0.5 shrink-0">
                {orderedMatch[1]}.
              </span>
              <span className="leading-relaxed">{renderInlineFormatting(orderedMatch[2])}</span>
            </div>
          );
          return;
        }
        nodes.push(
          <p key={`${i}-p-${lineIdx}`} className="leading-relaxed">
            {renderInlineFormatting(line)}
          </p>
        );
      });
    }

    if (i + 2 < segments.length) {
      const lang = segments[i + 1] || 'code';
      const code = segments[i + 2].replace(/\n$/, '');
      nodes.push(<CodeBlock key={`${i}-code`} language={lang} code={code} />);
    }
  }

  return <div className="text-sm space-y-1 break-words">{nodes}</div>;
};

export const AiAssistantTab: React.FC<AiAssistantTabProps> = ({
  geminiApiKey,
  onOpenSettings,
}) => {
  const [messages, setMessages] = useState<AiChatMessage[]>(() => loadAiMessages());
  const [input, setInput] = useState<string>('');
  const [isTyping, setIsTyping] = useState<boolean>(false);

  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    saveAiMessages(messages);
  }, [messages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isTyping]);

  const sendMessage = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || isTyping) return;

    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: AiChatMessage = {
      id: `ai-u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: now,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setIsTyping(true);

    try {
      const reply = await requestGeminiReply(
        nextHistory.filter((m) => !m.isError),
        geminiApiKey
      );
      const replyTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-a-${Date.now()}`,
          role: 'assistant',
          content: reply,
          timestamp: replyTime,
        },
      ]);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to reach Gemini API.';
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-e-${Date.now()}`,
          role: 'assistant',
          content: `${errMsg}\n\nYou can check or paste a Gemini API key in **Settings** if needed.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isError: true,
        },
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <div className="air-glass-strong rounded-2xl flex flex-col h-[79vh] min-h-[540px] overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[var(--air-border)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: 'var(--air-accent)' }}
          >
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <h1 className="font-display text-base font-bold text-[var(--air-text)]">
              Air AI Assistant
            </h1>
            <p className="text-xs text-[var(--air-text-muted)]">
              Gemini AI ·{' '}
              {geminiApiKey.trim() ? 'Using key from Settings' : 'Connected'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenSettings('settings')}
            className="px-3 py-1.5 rounded-xl text-xs font-medium air-glass-subtle text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] transition-colors whitespace-nowrap cursor-pointer"
          >
            API Key Settings
          </button>
          <button
            type="button"
            onClick={() => setMessages([])}
            disabled={messages.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium air-glass-subtle text-[var(--air-text-muted)] hover:text-[var(--air-text)] hover:bg-[var(--air-accent-soft)] disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer disabled:cursor-default"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Chat
          </button>
        </div>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto air-scroll p-4 sm:p-5 space-y-4">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-8">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center text-white mb-4"
              style={{ backgroundColor: 'var(--air-accent)' }}
            >
              <Bot className="w-6 h-6" />
            </div>
            <h2 className="font-display text-xl font-bold text-[var(--air-text)] mb-1.5">
              Ask Air Assistant anything
            </h2>
            <p className="text-sm text-[var(--air-text-muted)] mb-6 leading-relaxed">
              Ask questions, write code, or brainstorm with Markdown and code block formatting.
            </p>

            <div className="w-full space-y-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="w-full text-left px-4 py-3 rounded-xl text-sm air-glass-subtle hover:bg-[var(--air-accent-soft)] text-[var(--air-text)] transition-colors cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 ${
                    isUser
                      ? 'text-white'
                      : msg.isError
                        ? 'air-glass-subtle border border-rose-500/40 text-[var(--air-text)]'
                        : 'air-glass-subtle text-[var(--air-text)]'
                  }`}
                  style={isUser ? { backgroundColor: 'var(--air-accent)' } : undefined}
                >
                  <div className="flex items-center justify-between gap-4 mb-1 text-[11px] opacity-80">
                    <span className="font-semibold">{isUser ? 'You' : 'Air Assistant'}</span>
                    <span className="font-mono tabular-nums">{msg.timestamp}</span>
                  </div>
                  {isUser ? (
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    <MarkdownContent content={msg.content} />
                  )}
                </div>
              </div>
            );
          })
        )}

        {isTyping && (
          <div className="flex justify-start">
            <div className="air-glass-subtle rounded-2xl px-4 py-3 inline-flex items-center gap-2 text-xs text-[var(--air-text-muted)]">
              <span className="flex items-center gap-1" aria-hidden="true">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--air-accent)] animate-bounce [animation-delay:-0.3s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--air-accent)] animate-bounce [animation-delay:-0.15s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--air-accent)] animate-bounce" />
              </span>
              <span>Gemini is thinking...</span>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-[var(--air-border)] flex items-center gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Air Assistant anything..."
          disabled={isTyping}
          className="flex-1 h-11 px-4 rounded-xl text-sm air-glass-subtle text-[var(--air-text)] placeholder:text-[var(--air-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--air-accent)] disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!input.trim() || isTyping}
          className="h-11 px-4 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 transition-opacity"
          style={{ backgroundColor: 'var(--air-accent)' }}
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
};
