// Downloads roads (with speed limits) and fixed warning points around the driver from OpenStreetMap (Overpass API).
import { distance } from './geo.js';
import { limitForWay, parseMaxspeed } from './limits.js';

const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const HIGHWAYS = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link';
export const AREA_RADIUS = 2000;
const REFETCH_MARGIN = 800;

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
      roads.push({ id: el.id, tags, pts: el.geometry.map((g) => ({ lat: g.lat, lon: g.lon })) });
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
  }

  get roads() { return this.areas.flatMap((a) => a.roads); }
  get pois() {
    const seen = new Set();
    return this.areas.flatMap((a) => a.pois).filter((p) => !seen.has(p.id) && seen.add(p.id));
  }

  covered(pos) { return this.areas.some((a) => distance(a.center, pos) < AREA_RADIUS - REFETCH_MARGIN); }

  // Call on every fix; fetches a new area in the background when the driver nears the edge of the loaded data.
  ensure(pos) {
    if (this.loading || this.covered(pos) || Date.now() - this.failedAt < 30000) return;
    this.loading = this.fetchArea(pos).finally(() => { this.loading = null; });
  }

  async fetchArea(pos) {
    this.status = 'loading';
    const body = 'data=' + encodeURIComponent(buildQuery(pos.lat, pos.lon));
    for (const url of ENDPOINTS) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 30000);
        const res = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctrl.signal });
        clearTimeout(timer);
        if (!res.ok) continue;
        const data = parseOverpass(await res.json());
        this.areas.push({ center: { lat: pos.lat, lon: pos.lon }, ...data });
        if (this.areas.length > 4) this.areas.shift();
        this.status = 'ok';
        return data;
      } catch { /* try next endpoint */ }
    }
    this.failedAt = Date.now();
    this.status = 'error';
    return null;
  }
}

export { limitForWay };
