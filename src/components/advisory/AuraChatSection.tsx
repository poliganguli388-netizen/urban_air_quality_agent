import { useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import type { ChatMessage } from '../../types/airQuality';
import { formatClockTime } from '../../utils/formatting';

interface AuraChatSectionProps {
  chatMessages: ChatMessage[];
  onSendChat: (question: string) => void;
  isChatting: boolean;
  hasSnapshot: boolean;
}

export function AuraChatSection({
  chatMessages,
  onSendChat,
  isChatting,
  hasSnapshot,
}: AuraChatSectionProps) {
  const [chatInput, setChatInput] = useState('');

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || isChatting || !hasSnapshot) return;
    onSendChat(trimmed);
    setChatInput('');
  };

  return (
    <section className="aura-card p-5 sm:p-6">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
          Ask Aura Follow-Up Questions
        </h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          Grounded in current station telemetry
        </span>
      </div>

      {chatMessages.length > 0 && (
        <div
          aria-live="polite"
          aria-label="Follow-up conversation messages"
          className="mb-4 space-y-3 max-h-80 overflow-y-auto pr-1"
        >
          {chatMessages.map((msg) => (
            <div
              key={msg.id}
              className={`p-3.5 rounded-xl text-sm leading-relaxed border ${
                msg.role === 'user'
                  ? 'bg-slate-50/90 dark:bg-[#0B0F18] border-slate-200/80 dark:border-white/[0.08] text-slate-900 dark:text-slate-100 ml-8'
                  : 'bg-gradient-to-br from-sky-50/80 to-cyan-50/50 dark:from-sky-500/[0.1] dark:to-cyan-500/[0.06] border-sky-200/80 dark:border-sky-500/20 text-slate-800 dark:text-slate-200 mr-4'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 mb-1">
                <span>{msg.role === 'user' ? 'Resident' : 'Aura Advisor'}</span>
                <span>{formatClockTime(msg.timestamp)}</span>
              </div>
              <p className="whitespace-pre-wrap">{msg.content}</p>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleChatSubmit} className="flex gap-2.5">
        <label htmlFor="aura-followup" className="sr-only">
          Ask a follow-up air quality question
        </label>
        <input
          id="aura-followup"
          type="text"
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          placeholder="Ask about stroller walks, HEPA CADR sizing, cycling routes, or mask fit..."
          className="flex-1 h-10 px-3.5 text-sm bg-slate-50/90 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
        <button
          type="submit"
          disabled={isChatting || !chatInput.trim() || !hasSnapshot}
          className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-gradient-to-r from-sky-600 to-cyan-600 hover:from-sky-500 hover:to-cyan-500 dark:from-sky-400 dark:to-cyan-400 dark:text-slate-950 disabled:opacity-50 rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
        >
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isChatting ? 'Sending...' : 'Ask Aura'}</span>
        </button>
      </form>
    </section>
  );
}
