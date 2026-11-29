export interface NearbyRefuge {
  id: string;
  name: string;
  address: string;
  location: { lat: number; lng: number };
  primaryType: string;
  googleMapsURI?: string;
}

export interface RouteSummary {
  destinationName: string;
  travelMode: 'WALKING' | 'BICYCLING' | 'DRIVING';
  distanceMeters: number;
  durationMillis: number;
}

export function isQuotaError(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return (
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('Quota') ||
    text.includes('429')
  );
}

export function triggerQuotaBannerIfNeeded(err: unknown): void {
  if (isQuotaError(err)) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}
