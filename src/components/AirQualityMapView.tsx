import { useMemo, useState } from 'react';
import { APIProvider, Map as GoogleMap } from '@vis.gl/react-google-maps';
import {
  Compass,
  Footprints,
  Loader2,
  MapPin,
  Navigation,
  Trees,
  Wind,
} from 'lucide-react';
import { QUICK_CITIES, getAqiMeta } from '../constants/auraDefaults';
import type { AirQualitySnapshot } from '../types/airQuality';
import { DestinationAutocomplete } from './map/DestinationAutocomplete';
import { MapCanvasController } from './map/MapCanvasController';
import type { NearbyRefuge, RouteSummary } from './map/mapHelpers';

interface AirQualityMapViewProps {
  snapshot: AirQualitySnapshot | null;
  onSelectCity: (loc: {
    name: string;
    region?: string;
    country?: string;
    latitude: number;
    longitude: number;
  }) => void;
}

export function AirQualityMapView({ snapshot, onSelectCity }: AirQualityMapViewProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  const defaultLat = snapshot?.location.latitude ?? QUICK_CITIES[0].latitude;
  const defaultLng = snapshot?.location.longitude ?? QUICK_CITIES[0].longitude;
  const defaultCenter = useMemo(
    () => ({ lat: defaultLat, lng: defaultLng }),
    [defaultLat, defaultLng]
  );

  const [refugeFilter, setRefugeFilter] = useState<'indoor' | 'outdoor'>(() =>
    snapshot?.usAqi !== null && (snapshot?.usAqi ?? 0) > 100 ? 'indoor' : 'outdoor'
  );
  const [refuges, setRefuges] = useState<NearbyRefuge[]>([]);
  const [selectedRefuge, setSelectedRefuge] = useState<NearbyRefuge | null>(null);
  const [placesLoading, setPlacesLoading] = useState(false);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const [searchNonce, setSearchNonce] = useState(0);

  const [routeDestination, setRouteDestination] = useState<{
    lat: number;
    lng: number;
    name: string;
  } | null>(null);
  const [travelMode, setTravelMode] = useState<'WALKING' | 'BICYCLING' | 'DRIVING'>('WALKING');
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const aqiMeta = getAqiMeta(snapshot?.usAqi ?? null);

  if (!apiKey) {
    return (
      <div className="aura-card p-8 text-center space-y-2">
        <MapPin className="w-6 h-6 mx-auto text-slate-400" aria-hidden="true" />
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Google Maps Configuration Pending
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          The Google Maps API key is not yet injected into the runtime environment. Restart the workspace or check Maps configuration to load interactive mapping.
        </p>
      </div>
    );
  }

  return (
    <APIProvider apiKey={apiKey}>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar: Clean-Air Refuges & Low-Exposure Routing */}
        <div className="lg:col-span-4 space-y-4">
          <div className="aura-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Hyper-Local Clean-Air Map
                </h2>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  {snapshot ? `${snapshot.location.name} · US AQI ${snapshot.usAqi ?? 'N/A'}` : 'Loading station...'}
                </p>
              </div>
              {snapshot && (
                <span className={`text-xs font-semibold shrink-0 ${aqiMeta.textColor}`}>
                  {snapshot.category}
                </span>
              )}
            </div>

            {/* Refuge Filter Switch */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Nearby Clean-Air Discovery (4.5 km radius)
              </div>
              <div role="group" aria-label="Clean-air refuge filter" className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={refugeFilter === 'outdoor'}
                  onClick={() => setRefugeFilter('outdoor')}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                    refugeFilter === 'outdoor'
                      ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                      : 'bg-slate-50/90 dark:bg-[#0B0F18] text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <Trees className="w-3.5 h-3.5" aria-hidden="true" />
                  Parks & Green Zones
                </button>
                <button
                  type="button"
                  aria-pressed={refugeFilter === 'indoor'}
                  onClick={() => setRefugeFilter('indoor')}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                    refugeFilter === 'indoor'
                      ? 'bg-slate-900 dark:bg-sky-500 dark:text-slate-950 text-white border-slate-900 dark:border-sky-500 shadow-xs'
                      : 'bg-slate-50/90 dark:bg-[#0B0F18] text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <Wind className="w-3.5 h-3.5" aria-hidden="true" />
                  Indoor HEPA Shelters
                </button>
              </div>
            </div>

            {/* Destination Autocomplete & Travel Mode */}
            <div className="pt-3 border-t border-slate-200/75 dark:border-white/[0.08] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Commute & Exposure Route Planner
                </span>
                {routeDestination && (
                  <button
                    type="button"
                    onClick={() => {
                      setRouteDestination(null);
                      setRouteSummary(null);
                    }}
                    className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    Clear route
                  </button>
                )}
              </div>

              <DestinationAutocomplete
                center={defaultCenter}
                onPickDestination={(dest) => setRouteDestination(dest)}
              />

              <div role="group" aria-label="Travel mode" className="grid grid-cols-3 gap-1.5">
                {(['WALKING', 'BICYCLING', 'DRIVING'] as const).map((tm) => (
                  <button
                    key={tm}
                    type="button"
                    aria-pressed={travelMode === tm}
                    onClick={() => setTravelMode(tm)}
                    className={`px-2 py-1.5 text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                      travelMode === tm
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white'
                        : 'bg-slate-50/90 dark:bg-[#0B0F18] text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-white/[0.08]'
                    }`}
                  >
                    {tm === 'WALKING' ? 'Walk' : tm === 'BICYCLING' ? 'Bike' : 'Drive'}
                  </button>
                ))}
              </div>

              {routeLoading && (
                <div role="status" aria-live="polite" className="text-xs text-slate-500 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  Computing route via Google Routes API...
                </div>
              )}
              {routeError && (
                <div role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                  {routeError}
                </div>
              )}
              {routeSummary && (
                <div
                  aria-live="polite"
                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-white">
                    <span className="truncate">{routeSummary.destinationName}</span>
                    <Navigation className="w-3.5 h-3.5 text-sky-600 shrink-0" aria-hidden="true" />
                  </div>
                  <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    <span>{(routeSummary.distanceMeters / 1000).toFixed(2)} km</span>
                    <span>{Math.max(1, Math.round(routeSummary.durationMillis / 60000))} min</span>
                    <span>
                      {snapshot && (snapshot.usAqi ?? 0) > 150 && routeSummary.travelMode !== 'DRIVING'
                        ? 'N95 advised'
                        : snapshot?.dominantPollutant.key === 'nitrogen_dioxide' &&
                            routeSummary.travelMode === 'WALKING'
                          ? 'Prefer side streets'
                          : 'Standard precaution'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Nearby Clean-Air Results List */}
          <div className="aura-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {refugeFilter === 'outdoor' ? 'Nearby Green Parks' : 'Nearby Filtered Refuges'} ({refuges.length})
              </h3>
              <button
                type="button"
                onClick={() => setSearchNonce((n) => n + 1)}
                className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Refresh
              </button>
            </div>

            {placesLoading ? (
              <div
                role="status"
                aria-live="polite"
                className="py-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2"
              >
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Scanning nearby locations...
              </div>
            ) : placesError ? (
              <div role="alert" className="text-xs text-rose-600 dark:text-rose-400 py-2">
                {placesError}
              </div>
            ) : refuges.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center">
                No matching places returned within 4.5 km of this station.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-white/[0.06] max-h-72 overflow-y-auto">
                {refuges.map((place) => (
                  <li key={place.id} className="py-2.5 flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedRefuge(place)}
                      className="text-left flex-1 min-w-0 cursor-pointer group"
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:text-sky-700 dark:group-hover:text-sky-400 truncate">
                        {place.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {place.address}
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Route to ${place.name}`}
                      onClick={() =>
                        setRouteDestination({
                          lat: place.location.lat,
                          lng: place.location.lng,
                          name: place.name,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-900 hover:text-white dark:hover:bg-sky-500 dark:hover:text-slate-950 text-slate-700 dark:text-slate-200 rounded-lg transition-colors shrink-0 cursor-pointer"
                    >
                      <Footprints className="w-3 h-3" aria-hidden="true" />
                      Route
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Right Main Column: Interactive Google Map (explicit height) */}
        <section aria-label="Interactive station and refuge map" className="lg:col-span-8 aura-card overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200/75 dark:border-white/[0.08] flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
              <Compass className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              Interactive Station & Refuge Map
            </span>
            <span>Click any city pin to switch live telemetry</span>
          </div>
          <div className="w-full h-[560px]">
            <GoogleMap
              mapId="DEMO_MAP_ID"
              defaultCenter={defaultCenter}
              defaultZoom={13}
              gestureHandling="greedy"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{ width: '100%', height: '100%' }}
            >
              <MapCanvasController
                snapshot={snapshot}
                onSelectCity={onSelectCity}
                refuges={refuges}
                setRefuges={setRefuges}
                selectedRefuge={selectedRefuge}
                setSelectedRefuge={setSelectedRefuge}
                routeOrigin={defaultCenter}
                routeDestination={routeDestination}
                setRouteDestination={setRouteDestination}
                travelMode={travelMode}
                onRouteSummary={setRouteSummary}
                onPlacesStatus={(loading, error) => {
                  setPlacesLoading(loading);
                  setPlacesError(error);
                }}
                onRouteStatus={(loading, error) => {
                  setRouteLoading(loading);
                  setRouteError(error);
                }}
                refugeFilter={refugeFilter}
                searchNonce={searchNonce}
              />
            </GoogleMap>
          </div>
        </section>
      </div>
    </APIProvider>
  );
}
