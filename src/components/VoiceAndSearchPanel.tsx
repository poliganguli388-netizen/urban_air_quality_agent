import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ExternalLink,
  Globe,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Search,
  Send,
  Volume2,
} from 'lucide-react';
import type { AirQualitySnapshot, DemographicProfile } from '../types/airQuality';
import { sanitizeExternalUrl } from '../utils/validation';

interface VoiceAndSearchPanelProps {
  snapshot: AirQualitySnapshot | null;
  demographic: DemographicProfile;
}

interface TranscriptLine {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface GroundedAlertResponse {
  summary: string;
  sources: Array<{ title: string; uri: string }>;
  searchedAt: string;
}

function float32ToPcm16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

export function VoiceAndSearchPanel({ snapshot, demographic }: VoiceAndSearchPanelProps) {
  // Real-time Gemini Live state
  const [voiceName, setVoiceName] = useState<'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir'>('Zephyr');
  const [liveStatus, setLiveStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [liveError, setLiveError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [textNudge, setTextNudge] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const isMutedRef = useRef(false);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);

  // Google Search Grounded Alerts state
  const [searchQuery, setSearchQuery] = useState('');
  const [alertData, setAlertData] = useState<GroundedAlertResponse | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const liveStatusRef = useRef<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const lastSearchedKeyRef = useRef<string | null>(null);

  const updateLiveStatus = useCallback(
    (next: 'idle' | 'connecting' | 'connected' | 'error') => {
      liveStatusRef.current = next;
      setLiveStatus(next);
    },
    []
  );

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  const clearAudioQueue = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Ignore already stopped sources
      }
    });
    activeSourcesRef.current = [];
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const cleanupMediaResources = useCallback(() => {
    clearAudioQueue();
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    setMicLevel(0);
  }, [clearAudioQueue]);

  const stopLiveSession = useCallback(() => {
    cleanupMediaResources();
    if (wsRef.current) {
      wsRef.current.onopen = null;
      wsRef.current.onmessage = null;
      wsRef.current.onerror = null;
      wsRef.current.onclose = null;
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    updateLiveStatus('idle');
  }, [cleanupMediaResources, updateLiveStatus]);

  useEffect(() => {
    return () => {
      stopLiveSession();
    };
  }, [stopLiveSession]);

  const schedulePcmOutput = useCallback((base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const float32 = base64Pcm16ToFloat32(base64Audio);
    if (float32.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime + 0.015, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + audioBuffer.duration;
    activeSourcesRef.current.push(source);
    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
    };
  }, []);

  const startLiveSession = async () => {
    stopLiveSession();
    setLiveError(null);
    updateLiveStatus('connecting');
    setTranscript([]);

    try {
      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      let micStream: MediaStream | null = null;
      try {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = micStream;
      } catch {
        setLiveError(
          'Microphone access unavailable or declined — you can still type messages below to hear Aura speak.'
        );
      }

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'init',
            airQuality: snapshot,
            demographic,
            voiceName,
          })
        );

        if (micStream && inputCtxRef.current) {
          const source = inputCtxRef.current.createMediaStreamSource(micStream);
          const processor = inputCtxRef.current.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          processor.onaudioprocess = (e) => {
            const channel = e.inputBuffer.getChannelData(0);
            let sum = 0;
            for (let i = 0; i < channel.length; i++) sum += channel[i] * channel[i];
            const rms = Math.sqrt(sum / channel.length);
            setMicLevel(isMutedRef.current ? 0 : Math.min(100, Math.round(rms * 420)));

            if (
              isMutedRef.current ||
              liveStatusRef.current !== 'connected' ||
              !wsRef.current ||
              wsRef.current.readyState !== WebSocket.OPEN
            ) {
              return;
            }
            const b64 = float32ToPcm16Base64(channel);
            wsRef.current.send(JSON.stringify({ audio: b64 }));
          };

          source.connect(processor);
          processor.connect(inputCtxRef.current.destination);
        }
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data) as {
          status?: string;
          audio?: string;
          inputTranscript?: string;
          outputTranscript?: string;
          interrupted?: boolean;
          error?: string;
        };

        if (msg.status === 'connected') {
          updateLiveStatus('connected');
        } else if (msg.status === 'closed') {
          cleanupMediaResources();
          updateLiveStatus('idle');
        }
        if (msg.error) {
          setLiveError(msg.error);
          cleanupMediaResources();
          updateLiveStatus('error');
        }
        if (msg.interrupted) {
          clearAudioQueue();
        }
        if (msg.audio) {
          schedulePcmOutput(msg.audio);
        }
        if (msg.inputTranscript) {
          setTranscript((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === 'user') {
              return [
                ...prev.slice(0, -1),
                { ...last, text: `${last.text} ${msg.inputTranscript}`.trim() },
              ];
            }
            return [...prev, { id: `u-${Date.now()}`, role: 'user', text: msg.inputTranscript! }];
          });
        }
        if (msg.outputTranscript) {
          setTranscript((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === 'assistant') {
              return [
                ...prev.slice(0, -1),
                { ...last, text: `${last.text}${msg.outputTranscript}` },
              ];
            }
            return [
              ...prev,
              { id: `a-${Date.now()}`, role: 'assistant', text: msg.outputTranscript! },
            ];
          });
        }
      };

      ws.onerror = () => {
        setLiveError('WebSocket connection error during voice session.');
        cleanupMediaResources();
        updateLiveStatus('error');
      };

      ws.onclose = () => {
        cleanupMediaResources();
        wsRef.current = null;
        if (liveStatusRef.current !== 'error') {
          updateLiveStatus('idle');
        }
      };
    } catch (err) {
      cleanupMediaResources();
      setLiveError(err instanceof Error ? err.message : 'Unable to launch Live Voice session.');
      updateLiveStatus('error');
    }
  };

  const handleSendTextNudge = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = textNudge.trim();
    if (!trimmed || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ text: trimmed }));
    setTranscript((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: trimmed }]);
    setTextNudge('');
  };

  const runGroundedSearch = useCallback(
    async (overrideQuery?: string) => {
      if (!snapshot) return;
      setIsSearching(true);
      setSearchError(null);
      try {
        const res = await fetch('/api/search-alerts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            locationName: snapshot.location.name,
            country: snapshot.location.country,
            usAqi: snapshot.usAqi,
            dominantPollutant: snapshot.dominantPollutant.symbol,
            customQuery: overrideQuery ?? searchQuery,
          }),
        });
        const data = (await res.json()) as GroundedAlertResponse & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || `Search error (${res.status})`);
        }
        setAlertData(data);
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Live environmental search failed.');
      } finally {
        setIsSearching(false);
      }
    },
    [snapshot, searchQuery]
  );

  // Trigger grounded search automatically when opening panel or switching cities
  useEffect(() => {
    if (!snapshot) return;
    const locKey = `${snapshot.location.name}|${snapshot.location.latitude.toFixed(3)}|${snapshot.location.longitude.toFixed(3)}`;
    if (lastSearchedKeyRef.current !== locKey) {
      lastSearchedKeyRef.current = locKey;
      setAlertData(null);
      setSearchError(null);
      void runGroundedSearch('');
    }
  }, [snapshot, runGroundedSearch]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Real-Time Gemini Live Voice Advisor */}
      <div className="lg:col-span-6 aura-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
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
            onChange={(e) => setVoiceName(e.target.value as typeof voiceName)}
            className="h-9 px-3 text-xs font-medium bg-slate-50/90 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] rounded-xl text-slate-800 dark:text-slate-200"
          >
            <option value="Zephyr">Voice: Zephyr (Calm)</option>
            <option value="Kore">Voice: Kore (Clear)</option>
            <option value="Puck">Voice: Puck (Warm)</option>
            <option value="Charon">Voice: Charon (Deep)</option>
            <option value="Fenrir">Voice: Fenrir (Crisp)</option>
          </select>
        </div>

        {/* Voice Controls */}
        <div className="aura-subcard p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {liveStatus === 'connected' ? (
              <button
                type="button"
                onClick={stopLiveSession}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl cursor-pointer shadow-xs"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                End Voice Session
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startLiveSession()}
                disabled={liveStatus === 'connecting'}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 disabled:opacity-60 rounded-xl cursor-pointer shadow-xs"
              >
                {liveStatus === 'connecting' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <PhoneCall className="w-3.5 h-3.5" />
                )}
                {liveStatus === 'connecting' ? 'Connecting Audio...' : 'Start Live Voice Call'}
              </button>
            )}

            {liveStatus === 'connected' && (
              <button
                type="button"
                aria-pressed={isMuted}
                onClick={() => setIsMuted((m) => !m)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border cursor-pointer ${
                  isMuted
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800'
                    : 'bg-white dark:bg-[#121723] text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-white/[0.08]'
                }`}
              >
                {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-emerald-600" />}
                {isMuted ? 'Muted' : 'Mic Live'}
              </button>
            )}
          </div>

          {/* Input Audio Bar */}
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

        {/* Live Transcript Stream */}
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

        {/* Optional text prompt inside live voice session */}
        <form onSubmit={handleSendTextNudge} className="flex items-center gap-2">
          <input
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
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </form>
      </div>

      {/* Right: Google Search Grounded Environmental Alerts */}
      <div className="lg:col-span-6 aura-card p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Live Local Environmental News & Alerts
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Google Search Grounding checks real-time wildfire smoke advisories, public health notices, and pollen alerts for {snapshot?.location.name ?? 'your city'}.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runGroundedSearch();
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search alerts for ${snapshot?.location.name ?? 'city'} (e.g., wildfire smoke, pollen)...`}
              className="w-full h-9 pl-8 pr-3 text-xs bg-slate-50/90 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <button
            type="submit"
            disabled={isSearching || !snapshot}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl cursor-pointer shrink-0 shadow-xs"
          >
            {isSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
            Search Web
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {[
            'Active air quality alerts',
            'Wildfire smoke plume forecast',
            'Pollen & allergy advisory',
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setSearchQuery(preset);
                void runGroundedSearch(preset);
              }}
              className="px-2.5 py-1 text-[11px] font-medium bg-slate-50/90 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              {preset}
            </button>
          ))}
        </div>

        {searchError && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300"
          >
            {searchError}
          </div>
        )}

        <div aria-live="polite" className="aura-subcard p-4 min-h-[260px] space-y-4">
          {isSearching ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
              Querying live public advisories via Google Search Grounding...
            </div>
          ) : alertData ? (
            <>
              <div className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                {alertData.summary}
              </div>

              {alertData.sources.length > 0 && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Grounded Web Sources ({alertData.sources.length})
                  </div>
                  <ul className="space-y-1.5">
                    {alertData.sources.slice(0, 6).map((src) => {
                      const safeHref = sanitizeExternalUrl(src.uri);
                      if (!safeHref) return null;
                      return (
                        <li key={safeHref}>
                          <a
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs text-sky-700 dark:text-sky-400 hover:underline break-all"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span>{src.title}</span>
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <div className="py-16 text-center text-xs text-slate-500">
              Select a city or click Search Web to retrieve verified local environmental advisories.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
