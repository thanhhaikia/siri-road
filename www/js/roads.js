// Matches the current GPS fix to the most likely road from downloaded OSM ways.
import { angleDiff, bearing, distanceToSegment } from './geo.js';

export function roadBBox(pts) {
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (const p of pts) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
  }
  return { minLat, maxLat, minLon, maxLon };
}

export function matchRoad(roads, pos, heading, prevId = null, maxDist = 30) {
  let best = null;
  const dLat = maxDist / 111320;
  const dLon = dLat / Math.max(0.1, Math.cos((pos.lat * Math.PI) / 180));
  for (const road of roads) {
    const pts = road.pts;
    const bb = (road.bbox ??= roadBBox(pts));
    if (pos.lat < bb.minLat - dLat || pos.lat > bb.maxLat + dLat || pos.lon < bb.minLon - dLon || pos.lon > bb.maxLon + dLon) continue;
    for (let i = 1; i < pts.length; i++) {
      const d = distanceToSegment(pos, pts[i - 1], pts[i]);
      if (d > maxDist) continue;
      let cost = d;
      if (heading != null) {
        const segBrg = bearing(pts[i - 1], pts[i]);
        const diff = road.tags.oneway === 'yes' ? angleDiff(heading, segBrg) : Math.min(angleDiff(heading, segBrg), 180 - angleDiff(heading, segBrg));
        if (diff > 60 && d > 8) continue;
        cost += diff * 0.25;
      }
      if (road.id === prevId) cost -= 5;
      if (!best || cost < best.cost) best = { road, dist: d, cost };
    }
  }
  return best;
}
