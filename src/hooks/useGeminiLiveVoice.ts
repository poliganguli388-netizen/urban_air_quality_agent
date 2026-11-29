import { useCallback, useEffect, useRef, useState } from 'react';
import type { AirQualitySnapshot, DemographicProfile } from '../types/airQuality';
import { base64Pcm16ToFloat32, float32ToPcm16Base64 } from '../utils/audioPcm';

export type AuraVoiceName = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';
export type LiveVoiceStatus = 'idle' | 'connecting' | 'connected' | 'error';

export interface TranscriptLine {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

export function useGeminiLiveVoice(
  snapshot: AirQualitySnapshot | null,
  demographic: DemographicProfile
) {
  const [voiceName, setVoiceName] = useState<AuraVoiceName>('Zephyr');
  const [liveStatus, setLiveStatus] = useState<LiveVoiceStatus>('idle');
  const [liveError, setLiveError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const isMutedRef = useRef(false);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const liveStatusRef = useRef<LiveVoiceStatus>('idle');

  const updateLiveStatus = useCallback((next: LiveVoiceStatus) => {
    liveStatusRef.current = next;
    setLiveStatus(next);
  }, []);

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
    nextStartTimeRef.current = outputCtxRef.current ? outputCtxRef.current.currentTime : 0;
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
        // Ignore close errors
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

  const startLiveSession = useCallback(async () => {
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
        const msg = JSON.parse(String(event.data)) as {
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
          const textChunk = msg.inputTranscript;
          setTranscript((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === 'user') {
              return [...prev.slice(0, -1), { ...last, text: `${last.text} ${textChunk}`.trim() }];
            }
            return [...prev, { id: `u-${Date.now()}`, role: 'user', text: textChunk }];
          });
        }
        if (msg.outputTranscript) {
          const textChunk = msg.outputTranscript;
          setTranscript((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === 'assistant') {
              return [...prev.slice(0, -1), { ...last, text: `${last.text}${textChunk}` }];
            }
            return [...prev, { id: `a-${Date.now()}`, role: 'assistant', text: textChunk }];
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
  }, [
    cleanupMediaResources,
    clearAudioQueue,
    demographic,
    schedulePcmOutput,
    snapshot,
    stopLiveSession,
    updateLiveStatus,
    voiceName,
  ]);

  const sendTextNudge = useCallback((trimmed: string) => {
    if (!trimmed || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return false;
    wsRef.current.send(JSON.stringify({ text: trimmed }));
    setTranscript((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: trimmed }]);
    return true;
  }, []);

  return {
    voiceName,
    setVoiceName,
    liveStatus,
    liveError,
    isMuted,
    toggleMuted: () => setIsMuted((m) => !m),
    micLevel,
    transcript,
    startLiveSession,
    stopLiveSession,
    sendTextNudge,
  };
}
