import { useState, type FormEvent } from 'react';
import { Loader2, Mic, MicOff, PhoneCall, PhoneOff, Send, Volume2 } from 'lucide-react';
import type { AuraVoiceName, LiveVoiceStatus, TranscriptLine } from '../../hooks/useGeminiLiveVoice';
import type { AirQualitySnapshot } from '../../types/airQuality';

interface LiveVoiceAdvisorCardProps {
  snapshot: AirQualitySnapshot | null;
  voiceName: AuraVoiceName;
  onVoiceChange: (v: AuraVoiceName) => void;
  liveStatus: LiveVoiceStatus;
  liveError: string | null;
  isMuted: boolean;
  onToggleMuted: () => void;
  micLevel: number;
  transcript: TranscriptLine[];
  onStart: () => void;
  onStop: () => void;
  onSendTextNudge: (text: string) => boolean;
}

export function LiveVoiceAdvisorCard({
  snapshot,
  voiceName,
  onVoiceChange,
  liveStatus,
  liveError,
  isMuted,
  onToggleMuted,
  micLevel,
  transcript,
  onStart,
  onStop,
  onSendTextNudge,
}: LiveVoiceAdvisorCardProps) {
  const [textNudge, setTextNudge] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = textNudge.trim();
    if (onSendTextNudge(trimmed)) {
      setTextNudge('');
    }
  };

  return (
    <div className="lg:col-span-6 aura-card p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            Real-Time Voice Advisor
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Low-latency duplex voice conversation grounded in{' '}
            {snapshot ? `${snapshot.location.name} (AQI ${snapshot.usAqi ?? 'N/A'})` : 'live station telemetry'}.
          </p>
        </div>

        <select
          aria-label="Aura voice persona"
          value={voiceName}
          disabled={liveStatus === 'connected' || liveStatus === 'connecting'}
          onChange={(e) => onVoiceChange(e.target.value as AuraVoiceName)}
          className="h-9 px-3 text-xs font-medium bg-slate-50/90 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] rounded-xl text-slate-800 dark:text-slate-200"
        >
          <option value="Zephyr">Voice: Zephyr (Calm)</option>
          <option value="Kore">Voice: Kore (Clear)</option>
          <option value="Puck">Voice: Puck (Warm)</option>
          <option value="Charon">Voice: Charon (Deep)</option>
          <option value="Fenrir">Voice: Fenrir (Crisp)</option>
        </select>
      </div>

      <div className="aura-subcard p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {liveStatus === 'connected' ? (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl cursor-pointer shadow-xs"
            >
              <PhoneOff className="w-3.5 h-3.5" aria-hidden="true" />
              End Voice Session
            </button>
          ) : (
            <button
              type="button"
              onClick={onStart}
              disabled={liveStatus === 'connecting'}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 disabled:opacity-60 rounded-xl cursor-pointer shadow-xs"
            >
              {liveStatus === 'connecting' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {liveStatus === 'connecting' ? 'Connecting Audio...' : 'Start Live Voice Call'}
            </button>
          )}

          {liveStatus === 'connected' && (
            <button
              type="button"
              aria-pressed={isMuted}
              onClick={onToggleMuted}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border cursor-pointer ${
                isMuted
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800'
                  : 'bg-white dark:bg-[#121723] text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-white/[0.08]'
              }`}
            >
              {isMuted ? (
                <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Mic className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              )}
              {isMuted ? 'Muted' : 'Mic Live'}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono text-slate-500">MIC</span>
          <div className="w-24 h-2 bg-slate-200 dark:bg-white/[0.08] rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-75"
              style={{ width: `${micLevel}%` }}
            />
          </div>
        </div>
      </div>

      {liveError && (
        <div
          role="status"
          aria-live="polite"
          className="p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300"
        >
          {liveError}
        </div>
      )}

      <div
        aria-live="polite"
        aria-label="Live voice conversation transcript"
        className="aura-subcard p-3.5 h-72 overflow-y-auto space-y-2.5"
      >
        {transcript.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400 px-6">
            <p className="font-semibold text-slate-700 dark:text-slate-300">
              Hands-Free Environmental Health Briefing
            </p>
            <p className="mt-1 leading-relaxed">
              Start a live voice call to ask Aura about outdoor running windows, N95 fit, indoor HEPA ventilation, or child commute precautions.
            </p>
          </div>
        ) : (
          transcript.map((line) => (
            <div
              key={line.id}
              className={`p-2.5 rounded-xl text-xs leading-relaxed ${
                line.role === 'user'
                  ? 'bg-sky-50 dark:bg-sky-500/10 text-sky-950 dark:text-sky-100 ml-8'
                  : 'bg-white dark:bg-[#121723] border border-slate-200/80 dark:border-white/[0.08] text-slate-800 dark:text-slate-200 mr-8'
              }`}
            >
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-0.5">
                {line.role === 'user' ? 'Resident' : 'Aura'}
              </span>
              {line.text}
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <label htmlFor="voice-text-nudge" className="sr-only">
          Send text prompt to live voice advisor
        </label>
        <input
          id="voice-text-nudge"
          type="text"
          value={textNudge}
          onChange={(e) => setTextNudge(e.target.value)}
          disabled={liveStatus !== 'connected'}
          placeholder={
            liveStatus === 'connected'
              ? 'Type a quick prompt for Aura to answer aloud...'
              : 'Start live voice call to speak or type...'
          }
          className="flex-1 h-9 px-3.5 text-xs bg-slate-50/90 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] rounded-xl text-slate-900 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-sky-600"
        />
        <button
          type="submit"
          disabled={liveStatus !== 'connected' || !textNudge.trim()}
          className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 disabled:opacity-50 rounded-xl cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
          Send
        </button>
      </form>
    </div>
  );
}
