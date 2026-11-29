import { useCallback, useEffect, useRef, useState } from 'react';
import { useGeminiLiveVoice } from '../hooks/useGeminiLiveVoice';
import type { AirQualitySnapshot, DemographicProfile } from '../types/airQuality';
import { fetchJson } from '../utils/apiClient';
import {
  GroundedAlertsCard,
  type GroundedAlertResponse,
} from './voice/GroundedAlertsCard';
import { LiveVoiceAdvisorCard } from './voice/LiveVoiceAdvisorCard';

interface VoiceAndSearchPanelProps {
  snapshot: AirQualitySnapshot | null;
  demographic: DemographicProfile;
}

export function VoiceAndSearchPanel({ snapshot, demographic }: VoiceAndSearchPanelProps) {
  const voice = useGeminiLiveVoice(snapshot, demographic);

  const [searchQuery, setSearchQuery] = useState('');
  const [alertData, setAlertData] = useState<GroundedAlertResponse | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const lastSearchedKeyRef = useRef<string | null>(null);

  const runGroundedSearch = useCallback(
    async (overrideQuery?: string) => {
      if (!snapshot) return;
      setIsSearching(true);
      setSearchError(null);
      try {
        const data = await fetchJson<GroundedAlertResponse>('/api/search-alerts', {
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
        setAlertData(data);
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Live environmental search failed.');
      } finally {
        setIsSearching(false);
      }
    },
    [snapshot, searchQuery]
  );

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
      <LiveVoiceAdvisorCard
        snapshot={snapshot}
        voiceName={voice.voiceName}
        onVoiceChange={voice.setVoiceName}
        liveStatus={voice.liveStatus}
        liveError={voice.liveError}
        isMuted={voice.isMuted}
        onToggleMuted={voice.toggleMuted}
        micLevel={voice.micLevel}
        transcript={voice.transcript}
        onStart={() => void voice.startLiveSession()}
        onStop={voice.stopLiveSession}
        onSendTextNudge={voice.sendTextNudge}
      />

      <GroundedAlertsCard
        snapshot={snapshot}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        alertData={alertData}
        isSearching={isSearching}
        searchError={searchError}
        onRunSearch={(q) => void runGroundedSearch(q)}
      />
    </div>
  );
}
