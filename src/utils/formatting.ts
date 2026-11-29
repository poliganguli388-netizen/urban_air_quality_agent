export function formatShortHour(isoOrDate: string | Date): string {
  try {
    const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) {
      if (typeof isoOrDate === 'string') {
        const match = isoOrDate.match(/T(\d{2}:\d{2})/);
        return match ? match[1] : isoOrDate.slice(11, 16);
      }
      return '';
    }
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  } catch {
    return '';
  }
}

export function formatClockTime(isoOrDate: string | Date): string {
  try {
    const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) {
      return typeof isoOrDate === 'string' ? isoOrDate : '';
    }
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return typeof isoOrDate === 'string' ? isoOrDate : '';
  }
}

export function formatCoordinates(latitude: number, longitude: number): string {
  const latDir = latitude >= 0 ? 'N' : 'S';
  const lonDir = longitude >= 0 ? 'E' : 'W';
  return `${Math.abs(latitude).toFixed(2)}°${latDir}, ${Math.abs(longitude).toFixed(2)}°${lonDir}`;
}
