// Vietnamese default speed limits (Thông tư 38/2024/TT-BGTVT, effective 01/01/2025)
// used when the road has no posted limit in the map data. Values in km/h.
export const VEHICLES = {
  car: { label: 'Ô tô con / xe tải ≤ 3,5 tấn', outsideDivided: 90, outside: 80 },
  bus: { label: 'Xe khách > 28 chỗ / xe tải > 3,5 tấn', outsideDivided: 80, outside: 70 },
  heavy: { label: 'Xe buýt, đầu kéo, xe chuyên dùng', outsideDivided: 70, outside: 60 },
  moto: { label: 'Xe mô tô (xe máy)', outsideDivided: 70, outside: 60 },
  moped: { label: 'Xe gắn máy (≤ 50 cc), xe máy điện', outsideDivided: 40, outside: 40 },
};

const URBAN = new Set(['residential', 'living_street', 'unclassified', 'tertiary', 'tertiary_link', 'service']);

// Parse an OSM maxspeed tag ("60", "60 mph", "VN:urban", "60;50") into km/h, or null.
export function parseMaxspeed(value) {
  if (value == null) return null;
  const s = String(value).trim().toLowerCase();
  if (s === 'vn:urban') return 50;
  if (s === 'vn:rural') return 80;
  if (s === 'vn:motorway') return 120;
  const m = s.match(/^(\d{1,3})(?:\s*(mph|km\/h|kmh))?/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!n) return null;
  return m[2] === 'mph' ? Math.round(n * 1.609) : n;
}

// Best limit for a vehicle on an OSM way. Returns { limit, source: 'posted'|'estimated' } or null.
export function limitForWay(tags, vehicle = 'car') {
  if (!tags) return null;
  const v = VEHICLES[vehicle] || VEHICLES.car;
  const posted = parseMaxspeed(vehicle === 'moto' || vehicle === 'moped' ? tags['maxspeed:motorcycle'] ?? tags.maxspeed : tags.maxspeed);
  if (posted) return { limit: vehicle === 'moped' ? Math.min(posted, 40) : posted, source: 'posted' };
  const hw = tags.highway;
  if (!hw) return null;
  if (hw === 'living_street') return { limit: Math.min(20, v.outside), source: 'estimated' };
  if (hw === 'motorway' || hw === 'motorway_link') {
    return { limit: vehicle === 'moto' || vehicle === 'moped' ? v.outside : hw === 'motorway' ? 100 : 60, source: 'estimated' };
  }
  const divided = tags.oneway === 'yes' && Number(tags.lanes || 1) >= 2;
  if (URBAN.has(hw)) return { limit: Math.min(divided ? 60 : 50, v.outside), source: 'estimated' };
  // trunk / primary / secondary: assume outside residential areas.
  return { limit: divided ? v.outsideDivided : v.outside, source: 'estimated' };
}
