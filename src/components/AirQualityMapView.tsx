/// <reference types="google.maps" />
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  ExternalLink,
  Footprints,
  Loader2,
  MapPin,
  Navigation,
  Search,
  Trees,
  Wind,
} from 'lucide-react';
import { QUICK_CITIES, getAqiMeta } from '../constants/auraDefaults';
import type { AirQualitySnapshot } from '../types/airQuality';
import { sanitizeExternalUrl } from '../utils/validation';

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

interface NearbyRefuge {
  id: string;
  name: string;
  address: string;
  location: { lat: number; lng: number };
  primaryType: string;
  googleMapsURI?: string;
}

interface RouteSummary {
  destinationName: string;
  travelMode: 'WALKING' | 'BICYCLING' | 'DRIVING';
  distanceMeters: number;
  durationMillis: number;
}

function isQuotaError(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return (
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('Quota') ||
    text.includes('429')
  );
}

function triggerQuotaBannerIfNeeded(err: unknown) {
  if (isQuotaError(err)) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

interface MapCanvasControllerProps {
  snapshot: AirQualitySnapshot | null;
  onSelectCity: AirQualityMapViewProps['onSelectCity'];
  refuges: NearbyRefuge[];
  setRefuges: (items: NearbyRefuge[]) => void;
  selectedRefuge: NearbyRefuge | null;
  setSelectedRefuge: (item: NearbyRefuge | null) => void;
  routeOrigin: { lat: number; lng: number };
  routeDestination: { lat: number; lng: number; name: string } | null;
  setRouteDestination: (dest: { lat: number; lng: number; name: string } | null) => void;
  travelMode: 'WALKING' | 'BICYCLING' | 'DRIVING';
  onRouteSummary: (summary: RouteSummary | null) => void;
  onPlacesStatus: (loading: boolean, error: string | null) => void;
  onRouteStatus: (loading: boolean, error: string | null) => void;
  refugeFilter: 'indoor' | 'outdoor';
  searchNonce: number;
}

function MapCanvasController({
  snapshot,
  onSelectCity,
  refuges,
  setRefuges,
  selectedRefuge,
  setSelectedRefuge,
  routeOrigin,
  routeDestination,
  setRouteDestination,
  travelMode,
  onRouteSummary,
  onPlacesStatus,
  onRouteStatus,
  refugeFilter,
  searchNonce,
}: MapCanvasControllerProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const [selectedPresetName, setSelectedPresetName] = useState<string | null>(null);

  const onRouteSummaryRef = useRef(onRouteSummary);
  onRouteSummaryRef.current = onRouteSummary;
  const onPlacesStatusRef = useRef(onPlacesStatus);
  onPlacesStatusRef.current = onPlacesStatus;
  const onRouteStatusRef = useRef(onRouteStatus);
  onRouteStatusRef.current = onRouteStatus;

  // Recenter map and close stale InfoWindows whenever active city coordinates change
  useEffect(() => {
    setSelectedRefuge(null);
    setSelectedPresetName(null);
    if (!map || !snapshot) return;
    map.panTo({
      lat: snapshot.location.latitude,
      lng: snapshot.location.longitude,
    });
    map.setZoom(13);
  }, [map, snapshot?.location.latitude, snapshot?.location.longitude, setSelectedRefuge]);

  // Places API (New): Place.searchNearby for clean-air parks or indoor HEPA shelters
  useEffect(() => {
    if (!placesLib || !snapshot) return;
    let cancelled = false;

    const runNearbySearch = async () => {
      onPlacesStatusRef.current(true, null);
      try {
        const includedPrimaryTypes =
          refugeFilter === 'outdoor'
            ? ['park', 'botanical_garden', 'hiking_area']
            : ['library', 'museum', 'shopping_mall'];

        const request = {
          fields: [
            'id',
            'displayName',
            'location',
            'formattedAddress',
            'googleMapsURI',
            'primaryType',
          ],
          locationRestriction: {
            center: {
              lat: snapshot.location.latitude,
              lng: snapshot.location.longitude,
            },
            radius: 4500,
          },
          includedPrimaryTypes,
          maxResultCount: 8,
          rankPreference: placesLib.SearchNearbyRankPreference.DISTANCE,
          internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
        };

        const { places } = await placesLib.Place.searchNearby(request as never);
        if (cancelled) return;

        const mapped: NearbyRefuge[] = ((places ?? []) as google.maps.places.Place[])
          .filter((p) => Boolean(p.location))
          .map((p, idx) => ({
            id: p.id || `place_${idx}`,
            name: p.displayName || 'Clean-Air Location',
            address: p.formattedAddress || 'Address available on Google Maps',
            location: {
              lat: p.location!.lat(),
              lng: p.location!.lng(),
            },
            primaryType: p.primaryType || refugeFilter,
            googleMapsURI: p.googleMapsURI ?? undefined,
          }));

        setRefuges(mapped);
        onPlacesStatusRef.current(false, null);
      } catch (err) {
        if (cancelled) return;
        triggerQuotaBannerIfNeeded(err);
        onPlacesStatusRef.current(
          false,
          err instanceof Error ? err.message : 'Unable to fetch nearby clean-air places.'
        );
      }
    };

    void runNearbySearch();
    return () => {
      cancelled = true;
    };
  }, [
    placesLib,
    snapshot?.location.latitude,
    snapshot?.location.longitude,
    refugeFilter,
    searchNonce,
    setRefuges,
  ]);

  // Routes API: Route.computeRoutes + primaryRoute.createPolylines()
  useEffect(() => {
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    if (!routesLib || !map || !routeDestination) {
      onRouteSummaryRef.current(null);
      return;
    }

    let cancelled = false;
    onRouteStatusRef.current(true, null);

    const request = {
      origin: { lat: routeOrigin.lat, lng: routeOrigin.lng },
      destination: { lat: routeDestination.lat, lng: routeDestination.lng },
      travelMode,
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
    };

    (routesLib.Route as unknown as {
      computeRoutes: (req: unknown) => Promise<{
        routes?: Array<{
          distanceMeters?: number;
          durationMillis?: number;
          viewport?: google.maps.LatLngBounds;
          createPolylines: () => google.maps.Polyline[];
        }>;
      }>;
    })
      .computeRoutes(request)
      .then(({ routes }) => {
        if (cancelled) return;
        onRouteStatusRef.current(false, null);
        const primaryRoute = routes?.[0];
        if (!primaryRoute) {
          onRouteStatusRef.current(false, 'No route returned for this destination and travel mode.');
          onRouteSummaryRef.current(null);
          return;
        }

        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((poly) => {
          poly.setOptions({
            strokeColor: travelMode === 'WALKING' ? '#059669' : travelMode === 'BICYCLING' ? '#0284c7' : '#d97706',
            strokeWeight: 5,
            strokeOpacity: 0.9,
          });
          poly.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }

        onRouteSummaryRef.current({
          destinationName: routeDestination.name,
          travelMode,
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        triggerQuotaBannerIfNeeded(err);
        onRouteStatusRef.current(
          false,
          err instanceof Error ? err.message : 'Unable to compute route right now.'
        );
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [
    routesLib,
    map,
    routeOrigin.lat,
    routeOrigin.lng,
    routeDestination?.lat,
    routeDestination?.lng,
    routeDestination?.name,
    travelMode,
  ]);

  const activeAqiColor =
    snapshot && snapshot.usAqi !== null
      ? snapshot.usAqi <= 50
        ? '#059669'
        : snapshot.usAqi <= 100
          ? '#d97706'
          : snapshot.usAqi <= 150
            ? '#ea580c'
            : '#e11d48'
      : '#0284c7';

  return (
    <>
      {/* Active Monitored City Pin */}
      {snapshot && (
        <AdvancedMarker
          position={{
            lat: snapshot.location.latitude,
            lng: snapshot.location.longitude,
          }}
          title={`${snapshot.location.name} — US AQI ${snapshot.usAqi ?? 'N/A'}`}
          onClick={() => setSelectedPresetName(snapshot.location.name)}
        >
          <Pin
            background={activeAqiColor}
            borderColor="#ffffff"
            glyphColor="#ffffff"
            glyphText={snapshot.usAqi !== null ? String(Math.round(snapshot.usAqi)) : 'AQ'}
          />
        </AdvancedMarker>
      )}

      {/* Global Quick-City Station Pins */}
      {QUICK_CITIES.filter(
        (c) => !snapshot || c.name.toLowerCase() !== snapshot.location.name.toLowerCase()
      ).map((city) => (
        <AdvancedMarker
          key={city.name}
          position={{ lat: city.latitude, lng: city.longitude }}
          title={`Switch station to ${city.name}`}
          onClick={() => setSelectedPresetName(city.name)}
        >
          <Pin
            background="#334155"
            borderColor="#cbd5e1"
            glyphColor="#ffffff"
            scale={0.85}
          />
        </AdvancedMarker>
      ))}

      {/* Clean-Air Nearby Refuge Markers */}
      {refuges.map((place) => (
        <AdvancedMarker
          key={place.id}
          position={place.location}
          title={place.name}
          onClick={() => setSelectedRefuge(place)}
        >
          <Pin
            background={refugeFilter === 'outdoor' ? '#0d9488' : '#0369a1'}
            borderColor="#ffffff"
            glyphColor="#ffffff"
            scale={0.9}
          />
        </AdvancedMarker>
      ))}

      {/* Destination Marker if custom autocomplete place is chosen */}
      {routeDestination && (
        <AdvancedMarker
          position={{ lat: routeDestination.lat, lng: routeDestination.lng }}
          title={`Route Destination: ${routeDestination.name}`}
        >
          <Pin
            background="#4f46e5"
            borderColor="#ffffff"
            glyphColor="#ffffff"
            glyphText="B"
          />
        </AdvancedMarker>
      )}

      {selectedRefuge && (
        <InfoWindow
          position={selectedRefuge.location}
          onCloseClick={() => setSelectedRefuge(null)}
        >
          <div className="max-w-xs p-1 text-slate-900 space-y-2">
            <div className="font-semibold text-sm">{selectedRefuge.name}</div>
            <p className="text-xs text-slate-600">{selectedRefuge.address}</p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  setRouteDestination({
                    lat: selectedRefuge.location.lat,
                    lng: selectedRefuge.location.lng,
                    name: selectedRefuge.name,
                  })
                }
                className="px-2.5 py-1 text-xs font-semibold bg-sky-700 text-white rounded hover:bg-sky-800 cursor-pointer"
              >
                Route Here
              </button>
              {(() => {
                const safeMapsUri = sanitizeExternalUrl(selectedRefuge.googleMapsURI);
                if (!safeMapsUri) return null;
                return (
                  <a
                    href={safeMapsUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 underline"
                  >
                    Google Maps <ExternalLink className="w-3 h-3" />
                  </a>
                );
              })()}
            </div>
          </div>
        </InfoWindow>
      )}

      {selectedPresetName && (
        <InfoWindow
          position={
            snapshot && selectedPresetName === snapshot.location.name
              ? { lat: snapshot.location.latitude, lng: snapshot.location.longitude }
              : (() => {
                  const found = QUICK_CITIES.find((c) => c.name === selectedPresetName);
                  return found
                    ? { lat: found.latitude, lng: found.longitude }
                    : { lat: 34.0522, lng: -118.2437 };
                })()
          }
          onCloseClick={() => setSelectedPresetName(null)}
        >
          <div className="p-1 text-slate-900 space-y-1.5">
            <div className="font-semibold text-sm">{selectedPresetName}</div>
            {snapshot && selectedPresetName === snapshot.location.name ? (
              <p className="text-xs text-slate-600">
                Current AQI: <strong>{snapshot.usAqi ?? 'Unavailable'}</strong> ({snapshot.category})
                · Dominant: {snapshot.dominantPollutant.symbol}
              </p>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const city = QUICK_CITIES.find((c) => c.name === selectedPresetName);
                  if (city) onSelectCity(city);
                  setSelectedPresetName(null);
                }}
                className="px-2.5 py-1 text-xs font-semibold bg-sky-700 text-white rounded hover:bg-sky-800 cursor-pointer"
              >
                Load Station Telemetry
              </button>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface DestinationAutocompleteProps {
  center: { lat: number; lng: number };
  onPickDestination: (dest: { lat: number; lng: number; name: string }) => void;
}

function DestinationAutocomplete({ center, onPickDestination }: DestinationAutocompleteProps) {
  const placesLib = useMapsLibrary('places');
  const [input, setInput] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  useEffect(() => {
    if (!placesLib || input.trim().length < 2) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        setIsLoading(true);
        const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: input.trim(),
          sessionToken: sessionTokenRef.current,
          locationBias: {
            center,
            radius: 25000,
          },
        });
        setSuggestions(res.suggestions ?? []);
      } catch (err) {
        triggerQuotaBannerIfNeeded(err);
        setSuggestions([]);
      } finally {
        setIsLoading(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [placesLib, input, center.lat, center.lng]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location'],
        });
        sessionTokenRef.current = null;
        setSuggestions([]);
        if (place.location) {
          setInput(place.displayName || suggestion.placePrediction.text.text);
          onPickDestination({
            lat: place.location.lat(),
            lng: place.location.lng(),
            name: place.displayName || place.formattedAddress || 'Selected Destination',
          });
        }
      } catch (err) {
        triggerQuotaBannerIfNeeded(err);
      }
    },
    [placesLib, onPickDestination]
  );

  const handleInput = (e: FormEvent<HTMLInputElement>) => {
    setInput((e.target as HTMLInputElement).value);
  };

  return (
    <div className="relative">
      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={input}
        onInput={handleInput}
        placeholder="Search route destination (Places New)..."
        className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50/90 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
      />
      {(isLoading || suggestions.length > 0) && (
        <div className="absolute left-0 right-0 top-10 z-30 bg-white dark:bg-[#121723] border border-slate-200/80 dark:border-white/[0.08] rounded-xl shadow-xl overflow-hidden">
          {isLoading ? (
            <div className="px-3 py-2 text-xs text-slate-500 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Fetching place suggestions...
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto">
              {suggestions.map((s, idx) => (
                <li key={idx}>
                  <button
                    type="button"
                    onClick={() => void handleSelectSuggestion(s)}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    {s.placePrediction?.text.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function AirQualityMapView({ snapshot, onSelectCity }: AirQualityMapViewProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  const defaultLat = snapshot?.location.latitude ?? QUICK_CITIES[0].latitude;
  const defaultLng = snapshot?.location.longitude ?? QUICK_CITIES[0].longitude;
  const defaultCenter = useMemo(
    () => ({ lat: defaultLat, lng: defaultLng }),
    [defaultLat, defaultLng]
  );

  // Automatically recommend indoor clean-air shelters when AQI > 100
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
        <MapPin className="w-6 h-6 mx-auto text-slate-400" />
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
              <div className="grid grid-cols-2 gap-2">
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
                  <Trees className="w-3.5 h-3.5" />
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
                  <Wind className="w-3.5 h-3.5" />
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

              <div className="grid grid-cols-3 gap-1.5">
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
                <div className="text-xs text-slate-500 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Computing route via Google Routes API...
                </div>
              )}
              {routeError && (
                <div className="text-xs text-rose-600 dark:text-rose-400">{routeError}</div>
              )}
              {routeSummary && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-white">
                    <span className="truncate">{routeSummary.destinationName}</span>
                    <Navigation className="w-3.5 h-3.5 text-sky-600 shrink-0" />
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
              <div className="py-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Scanning nearby locations...
              </div>
            ) : placesError ? (
              <div className="text-xs text-rose-600 dark:text-rose-400 py-2">{placesError}</div>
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
                      onClick={() =>
                        setRouteDestination({
                          lat: place.location.lat,
                          lng: place.location.lng,
                          name: place.name,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-900 hover:text-white dark:hover:bg-sky-500 dark:hover:text-slate-950 text-slate-700 dark:text-slate-200 rounded-lg transition-colors shrink-0 cursor-pointer"
                    >
                      <Footprints className="w-3 h-3" />
                      Route
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Right Main Column: Interactive Google Map (explicit height) */}
        <div className="lg:col-span-8 aura-card overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200/75 dark:border-white/[0.08] flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
              <Compass className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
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
        </div>
      </div>
    </APIProvider>
  );
}
