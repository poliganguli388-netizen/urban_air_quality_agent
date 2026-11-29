import type http from 'http';
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import type { AirQualitySnapshot, DemographicProfile } from '../types/airQuality.ts';
import { clampString, isValidDemographicProfile } from '../utils/validation.ts';
import { getAiClient, getDemographicContext } from './aqiDomain.ts';

const ALLOWED_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);

export function isSameOriginUpgrade(originHeader: string | undefined, hostHeader: string | undefined): boolean {
  if (!originHeader || !hostHeader) return true;
  try {
    const parsedOrigin = new URL(originHeader);
    return parsedOrigin.host === hostHeader;
  } catch {
    return false;
  }
}

export function attachLiveVoiceServer(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });

  server.on('upgrade', (request, socket, head) => {
    const pathname = (request.url ?? '').split('?')[0];
    if (pathname !== '/live') {
      socket.destroy();
      return;
    }

    if (!isSameOriginUpgrade(request.headers.origin, request.headers.host)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (clientWs) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let liveSessionPromise: Promise<void> | null = null;
    let isClosing = false;

    const sendJson = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const startLiveSession = (initPayload?: {
      airQuality?: AirQualitySnapshot | null;
      demographic?: DemographicProfile;
      voiceName?: string;
    }): Promise<void> => {
      if (liveSessionPromise) return liveSessionPromise;

      liveSessionPromise = (async () => {
        try {
          const ai = getAiClient();
          const aq = initPayload?.airQuality;
          const safeDemographic: DemographicProfile = isValidDemographicProfile(
            initPayload?.demographic
          )
            ? initPayload.demographic
            : 'general';
          const demographicDesc = getDemographicContext(safeDemographic);
          const telemetryContext = aq?.location
            ? `LIVE ENVIRONMENTAL CONTEXT:
Location: ${aq.location.name}${aq.location.country ? `, ${aq.location.country}` : ''}
US AQI: ${aq.usAqi ?? 'Unavailable'} (${aq.category})
Dominant Pollutant: ${aq.dominantPollutant.symbol} (${aq.dominantPollutant.value ?? 'Unavailable'} ${aq.dominantPollutant.unit})
PM2.5: ${aq.pollutants.pm2_5 ?? 'Unavailable'} µg/m³, PM10: ${aq.pollutants.pm10 ?? 'Unavailable'} µg/m³, Ozone O₃: ${aq.pollutants.ozone ?? 'Unavailable'} µg/m³, NO₂: ${aq.pollutants.nitrogen_dioxide ?? 'Unavailable'} µg/m³
Weather: Temp ${aq.weather.temperature ?? 'Unavailable'}°C, Humidity ${aq.weather.humidity ?? 'Unavailable'}%, Wind ${aq.weather.windSpeed ?? 'Unavailable'} km/h
Resident Profile: ${demographicDesc}`
            : `Resident Profile: ${demographicDesc}. Telemetry is not yet loaded.`;

          const voiceName =
            initPayload?.voiceName && ALLOWED_VOICES.has(initPayload.voiceName)
              ? initPayload.voiceName
              : 'Zephyr';

          const session = await ai.live.connect({
            model: 'gemini-3.8-live',
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName } },
              },
              systemInstruction: `You are "Aura", a calm, expert Urban Environmental Health & Air Quality Voice Advisor.
Respond concisely in spoken natural language (2–4 clear sentences per turn unless asked for more detail).
Strictly rely on the live telemetry below, never fabricate missing sensor readings, never diagnose illness or prescribe medications, and remind users with severe respiratory symptoms to seek medical care.\n\n${telemetryContext}`,
            },
            callbacks: {
              onopen: () => {
                sendJson({ status: 'connected' });
              },
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  sendJson({ inputTranscript: content.inputTranscription.text });
                }
                if (content?.outputTranscription?.text) {
                  sendJson({ outputTranscript: content.outputTranscription.text });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendJson({ audio: part.inlineData.data });
                  }
                }
                if (content?.interrupted) {
                  sendJson({ interrupted: true });
                }
                if (content?.turnComplete) {
                  sendJson({ turnComplete: true });
                }
              },
              onerror: (err) => {
                console.error('Gemini Live session error:', err);
                sendJson({ error: 'Live voice session encountered an error.' });
              },
              onclose: () => {
                if (!isClosing) {
                  sendJson({ status: 'closed' });
                }
              },
            },
          });

          if (isClosing) {
            try {
              session.close();
            } catch {
              // Ignore cleanup errors if client already disconnected
            }
            return;
          }

          liveSession = session;
        } catch (err) {
          liveSessionPromise = null;
          const message = err instanceof Error ? err.message : 'Unable to start Gemini Live session.';
          sendJson({ error: message });
        }
      })();

      return liveSessionPromise;
    };

    clientWs.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          audio?: string;
          text?: string;
          airQuality?: AirQualitySnapshot | null;
          demographic?: DemographicProfile;
          voiceName?: string;
        };

        if (msg.type === 'init') {
          if (!liveSession && !liveSessionPromise) {
            await startLiveSession(msg);
          }
          return;
        }

        if (!liveSession) {
          await startLiveSession();
        }

        if (msg.audio && typeof msg.audio === 'string' && msg.audio.length <= 131_072 && liveSession) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text && typeof msg.text === 'string' && liveSession) {
          const safeText = clampString(msg.text, 2000);
          if (safeText) {
            liveSession.sendRealtimeInput({ text: safeText });
          }
        }
      } catch (err) {
        console.error('Live WS message error:', err);
      }
    });

    clientWs.on('close', () => {
      isClosing = true;
      try {
        liveSession?.close();
      } catch {
        // Ignore close cleanup errors
      }
      liveSession = null;
      liveSessionPromise = null;
    });
  });

  return wss;
}
