// Decides what to warn about from the current fix. Pure logic: the caller speaks/beeps the returned events.
import { angleDiff, bearing, distance, spokenDistance } from './geo.js';
import { POI_TYPES, isExpired } from './poi-types.js';

export const DEFAULTS = { warnDistance: 500, nearDistance: 150, tolerance: 5, overspeedRepeatMs: 12000, overspeedDelayMs: 1500, zoneLengthM: 2000 };

export function isAhead(pos, heading, poi, dist) {
  if (heading == null) return dist < 300;
  const toPoi = bearing(pos, poi);
  if (angleDiff(heading, toPoi) > (dist < 60 ? 75 : 40)) return false;
  if (poi.dir != null && angleDiff(heading, poi.dir) > 50) return false;
  return true;
}

export function farText(poi, dist) {
  const t = POI_TYPES[poi.type] || POI_TYPES.hazard;
  return `Phía trước ${spokenDistance(dist)} có ${t.speak}${poi.limit ? `, giới hạn ${poi.limit} ki lô mét trên giờ` : ''}.`;
}

export function nearText(poi, limit) {
  const t = POI_TYPES[poi.type] || POI_TYPES.hazard;
  return `Chú ý! ${t.speak} ngay phía trước. Giảm tốc độ xuống dưới ${poi.limit || limit} ki lô mét trên giờ.`;
}

export function overspeedText(limit) {
  return `Bạn đang vượt quá tốc độ. Tốc độ cho phép ${limit} ki lô mét trên giờ.`;
}

export class AlertEngine {
  constructor(options = {}) {
    this.opt = { ...DEFAULTS, ...options };
    this.poiState = new Map();
    this.zone = null;
    this.overSince = null;
    this.overActive = false;
    this.lastOverSpeak = 0;
  }

  configure(options) { Object.assign(this.opt, options); }

  reset() { this.poiState.clear(); this.zone = null; this.overSince = null; this.overActive = false; }

  // roadLimit: { limit, source } from the map, or null. odometer: metres travelled this session.
  effectiveLimit(roadLimit, odometer, fallback) {
    if (this.zone && odometer - this.zone.atOdo > this.opt.zoneLengthM) this.zone = null;
    if (this.zone) return { limit: this.zone.limit, source: 'sign' };
    if (roadLimit) return roadLimit;
    return fallback ? { limit: fallback, source: 'default' } : null;
  }

  update({ pos, heading = null, speedKmh = 0, roadLimit = null, fallbackLimit = null, pois = [], odometer = 0, now = Date.now() }) {
    const events = [];
    const ahead = [];
    const moving = speedKmh >= 5;
    for (const poi of pois) {
      if (isExpired(poi, now)) continue;
      const dist = distance(pos, poi);
      const st = this.poiState.get(poi.id);
      if (dist > this.opt.warnDistance + 500) { if (st) this.poiState.delete(poi.id); continue; }
      const front = isAhead(pos, moving ? heading : null, poi, dist);
      if (st && !st.passed && (!front || dist > st.minDist + 40) && st.minDist < 80) {
        st.passed = true;
        if (POI_TYPES[poi.type]?.setsZone && poi.limit) {
          this.zone = { limit: poi.limit, atOdo: odometer };
          events.push({ kind: 'zone', poi, limit: poi.limit, text: `Tốc độ tối đa ${poi.limit} ki lô mét trên giờ.` });
        }
      }
      if (!front || (st && st.passed)) continue;
      ahead.push({ poi, dist });
      if (dist > this.opt.warnDistance) continue;
      const s = st || { stage: null, minDist: dist, passed: false };
      s.minDist = Math.min(s.minDist, dist);
      if (!s.stage) {
        s.stage = 'far';
        events.push({ kind: 'poi', stage: 'far', poi, dist, text: farText(poi, dist) });
      }
      const limit = poi.limit || this.effectiveLimit(roadLimit, odometer, fallbackLimit)?.limit;
      if (s.stage === 'far' && dist <= this.opt.nearDistance && limit && speedKmh > limit + this.opt.tolerance) {
        s.stage = 'near';
        events.push({ kind: 'poi', stage: 'near', poi, dist, text: nearText(poi, limit) });
      }
      this.poiState.set(poi.id, s);
    }
    ahead.sort((a, b) => a.dist - b.dist);

    const eff = this.effectiveLimit(roadLimit, odometer, fallbackLimit);
    const over = Boolean(eff && speedKmh > eff.limit + this.opt.tolerance);
    if (over) {
      this.overSince ??= now;
      if (!this.overActive && now - this.overSince >= this.opt.overspeedDelayMs) {
        this.overActive = true;
        this.lastOverSpeak = now;
        events.push({ kind: 'overspeed', stage: 'start', limit: eff.limit, text: overspeedText(eff.limit) });
      } else if (this.overActive && now - this.lastOverSpeak >= this.opt.overspeedRepeatMs) {
        this.lastOverSpeak = now;
        events.push({ kind: 'overspeed', stage: 'repeat', limit: eff.limit, text: overspeedText(eff.limit) });
      }
    } else {
      if (this.overActive) events.push({ kind: 'overspeed', stage: 'end' });
      this.overSince = null;
      this.overActive = false;
    }
    return { events, ahead, limit: eff, overspeed: this.overActive };
  }
}
