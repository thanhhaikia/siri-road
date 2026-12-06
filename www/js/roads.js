// Matches the current GPS fix to the most likely road from downloaded OSM ways.
import { angleDiff, bearing, distanceToSegment } from './geo.js';

export function matchRoad(roads, pos, heading, prevId = null, maxDist = 30) {
  let best = null;
  for (const road of roads) {
    const pts = road.pts;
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
