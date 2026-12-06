// Downloads roads (with speed limits) and fixed warning points around the driver from OpenStreetMap (Overpass API).
import { distance } from './geo.js';
import { limitForWay, parseMaxspeed } from './limits.js';
import { roadBBox } from './roads.js';

const ENDPOINTS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const FETCH_TIMEOUT_MS = 25000;
const MAX_AREAS = 4;
const HIGHWAYS = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link';
export const AREA_RADIUS = 2000;
// Busy public Overpass servers often time out on dense cities; retry with a smaller area before giving up.
const FALLBACK_RADIUS = 1200;

export function buildQuery(lat, lon, r = AREA_RADIUS) {
  const a = `around:${r},${lat.toFixed(5)},${lon.toFixed(5)}`;
  return `[out:json][timeout:25];(way(${a})["highway"~"^(${HIGHWAYS})$"];node(${a})["highway"="speed_camera"];node(${a})["barrier"="toll_booth"];node(${a})["railway"="level_crossing"];node(${a})["hazard"];);out tags geom qt;`;
}

export function parseOverpass(json) {
  const roads = [];
  const pois = [];
  for (const el of json.elements || []) {
    const tags = el.tags || {};
    if (el.type === 'way' && el.geometry?.length > 1) {
      const pts = el.geometry.map((g) => ({ lat: g.lat, lon: g.lon }));
      roads.push({ id: el.id, tags, pts, bbox: roadBBox(pts) });
    } else if (el.type === 'node') {
      const base = { id: `osm-${el.id}`, lat: el.lat, lon: el.lon, source: 'osm' };
      const dir = Number.parseFloat(tags.direction);
      if (Number.isFinite(dir)) base.dir = dir;
      if (tags.highway === 'speed_camera') pois.push({ ...base, type: 'speed_camera', limit: parseMaxspeed(tags.maxspeed) || undefined });
      else if (tags.barrier === 'toll_booth') pois.push({ ...base, type: 'toll', name: tags.name });
      else if (tags.railway === 'level_crossing') pois.push({ ...base, type: 'rail_crossing' });
      else if (tags.hazard) pois.push({ ...base, type: tags.hazard === 'school_zone' ? 'school' : tags.hazard === 'curve' || tags.hazard === 'curves' ? 'curve' : 'black_spot' });
    }
  }
  return { roads, pois };
}

export class OsmData {
  constructor() {
    this.areas = [];
    this.loading = null;
    this.failedAt = 0;
    this.status = 'idle';
    this.roads = [];
    this.pois = [];
    this.version = 0;
  }

  // Merged, de-duplicated views rebuilt only when an area is added/evicted (not on every GPS fix).
  rebuild() {
    const roads = new Map();
    const pois = new Map();
    for (const a of this.areas) {
      for (const r of a.roads) roads.set(r.id, r);
      for (const p of a.pois) pois.set(p.id, p);
    }
    this.roads = [...roads.values()];
    this.pois = [...pois.values()];
    this.version++;
  }

  covered(pos) { return this.areas.some((a) => distance(a.center, pos) < a.radius * 0.6); }

  // Call on every fix; fetches a new area in the background when the driver nears the edge of the loaded data.
  ensure(pos) {
    if (this.loading || this.covered(pos) || Date.now() - this.failedAt < 30000) return;
    this.loading = this.fetchArea(pos).finally(() => { this.loading = null; });
  }

  async fetchArea(pos) {
    this.status = 'loading';
    for (const radius of [AREA_RADIUS, FALLBACK_RADIUS]) {
      const data = await this.fetchFrom(pos, radius);
      if (!data) continue;
      this.areas.push({ center: { lat: pos.lat, lon: pos.lon }, radius, ...data });
      if (this.areas.length > MAX_AREAS) this.areas.shift();
      this.rebuild();
      this.status = 'ok';
      return data;
    }
    this.failedAt = Date.now();
    this.status = 'error';
    return null;
  }

  async fetchFrom(pos, radius) {
    const body = 'data=' + encodeURIComponent(buildQuery(pos.lat, pos.lon, radius));
    for (const url of ENDPOINTS) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
        try {
          const res = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctrl.signal });
          if (!res.ok) continue;
          return parseOverpass(await res.json());
        } finally { clearTimeout(timer); }
      } catch { /* try next endpoint */ }
    }
    return null;
  }
}

export { limitForWay };
