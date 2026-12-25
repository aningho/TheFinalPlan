/*
 * Distance helpers shared by clustering, hub ordering and transfer estimation.
 */
export type LatLng = { lat: number; lng: number };

const EARTH_RADIUS_KM = 6371;

function toRadians(value: number): number {
  return (value * Math.PI) / 180;
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Component-wise median point; deterministic and robust against outliers. */
export function medianPoint(points: LatLng[]): LatLng | null {
  if (points.length === 0) return null;
  const lats = points.map((point) => point.lat).sort((a, b) => a - b);
  const lngs = points.map((point) => point.lng).sort((a, b) => a - b);
  const middle = Math.floor(points.length / 2);
  const lat = points.length % 2 === 0 ? (lats[middle - 1] + lats[middle]) / 2 : lats[middle];
  const lng = points.length % 2 === 0 ? (lngs[middle - 1] + lngs[middle]) / 2 : lngs[middle];
  return { lat, lng };
}
