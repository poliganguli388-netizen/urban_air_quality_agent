/// <reference types="google.maps" />
import { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink } from 'lucide-react';
import { QUICK_CITIES } from '../../constants/auraDefaults';
import type { AirQualitySnapshot } from '../../types/airQuality';
import { sanitizeExternalUrl } from '../../utils/validation';
import {
  triggerQuotaBannerIfNeeded,
  type NearbyRefuge,
  type RouteSummary,
} from './mapHelpers';

interface MapCanvasControllerProps {
  snapshot: AirQualitySnapshot | null;
  onSelectCity: (loc: {
    name: string;
    region?: string;
    country?: string;
    latitude: number;
    longitude: number;
  }) => void;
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

export function MapCanvasController({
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
            strokeColor:
              travelMode === 'WALKING' ? '#059669' : travelMode === 'BICYCLING' ? '#0284c7' : '#d97706',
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
                    Google Maps <ExternalLink className="w-3 h-3" aria-hidden="true" />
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
