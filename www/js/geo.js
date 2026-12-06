// Pure geometry helpers (WGS84, metres, degrees). No DOM access so they can be unit-tested in Node.
const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

export function distance(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearing(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

// Smallest absolute difference between two headings, 0..180.
export function angleDiff(a, b) {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

export function destination(p, brg, dist) {
  const d = dist / R;
  const t = rad(brg);
  const lat1 = rad(p.lat);
  const lon1 = rad(p.lon);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(t));
  const lon2 = lon1 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: deg(lat2), lon: ((deg(lon2) + 540) % 360) - 180 };
}

// Distance from p to segment a-b using a local equirectangular projection (fine for < a few km).
export function distanceToSegment(p, a, b) {
  const kx = Math.cos(rad(p.lat)) * R;
  const ky = R;
  const ax = rad(a.lon - p.lon) * kx, ay = rad(a.lat - p.lat) * ky;
  const bx = rad(b.lon - p.lon) * kx, by = rad(b.lat - p.lat) * ky;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  const x = ax + t * dx, y = ay + t * dy;
  return Math.hypot(x, y);
}

export function formatDistance(m) {
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',')} km`;
}

// Vietnamese spoken form, e.g. 500 -> "500 mét", 1200 -> "1,2 ki lô mét".
export function spokenDistance(m) {
  if (m < 1000) return `${Math.max(50, Math.round(m / 50) * 50)} mét`;
  return `${(Math.round(m / 100) / 10).toString().replace('.', ' phẩy ')} ki lô mét`;
}
