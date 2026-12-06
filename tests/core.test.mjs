import { test } from 'node:test';
import assert from 'node:assert/strict';
import { angleDiff, bearing, destination, distance, distanceToSegment, spokenDistance } from '../www/js/geo.js';
import { limitForWay, parseMaxspeed } from '../www/js/limits.js';
import { matchRoad } from '../www/js/roads.js';
import { AlertEngine } from '../www/js/alerts.js';
import { isExpired } from '../www/js/poi-types.js';

const HN = { lat: 21.0285, lon: 105.8542 };

test('geo basics', () => {
  const p = destination(HN, 90, 1000);
  assert.ok(Math.abs(distance(HN, p) - 1000) < 1);
  assert.ok(Math.abs(bearing(HN, p) - 90) < 0.1);
  assert.equal(angleDiff(350, 10), 20);
  assert.equal(angleDiff(10, 190), 180);
  const a = destination(HN, 0, -500), b = destination(HN, 0, 500);
  assert.ok(Math.abs(distanceToSegment(destination(HN, 90, 20), a, b) - 20) < 0.5);
  assert.equal(spokenDistance(480), '500 mét');
  assert.equal(spokenDistance(1240), '1 phẩy 2 ki lô mét');
});

test('speed limits', () => {
  assert.equal(parseMaxspeed('60'), 60);
  assert.equal(parseMaxspeed('30 mph'), 48);
  assert.equal(parseMaxspeed('VN:urban'), 50);
  assert.equal(parseMaxspeed('none'), null);
  assert.deepEqual(limitForWay({ highway: 'primary', maxspeed: '70' }, 'car'), { limit: 70, source: 'posted' });
  assert.equal(limitForWay({ highway: 'primary', maxspeed: '70' }, 'moped').limit, 40);
  assert.equal(limitForWay({ highway: 'residential' }, 'car').limit, 50);
  assert.equal(limitForWay({ highway: 'trunk', oneway: 'yes', lanes: '2' }, 'car').limit, 90);
  assert.equal(limitForWay({ highway: 'trunk' }, 'moto').limit, 60);
  assert.equal(limitForWay({ highway: 'primary', maxspeed: '80', 'maxspeed:motorcycle': '60' }, 'moto').limit, 60);
});

test('road matching prefers the road under the car and its direction', () => {
  const ns = { id: 1, tags: { highway: 'primary', maxspeed: '60' }, pts: [destination(HN, 0, -300), destination(HN, 0, 300)] };
  const ew = { id: 2, tags: { highway: 'residential' }, pts: [destination(HN, 270, 300), destination(HN, 90, 300)] };
  assert.equal(matchRoad([ns, ew], destination(HN, 0, 100), 0).road.id, 1);
  assert.equal(matchRoad([ns, ew], destination(HN, 90, 100), 90).road.id, 2);
  assert.equal(matchRoad([ns, ew], destination(HN, 45, 500), 0), null);
});

test('alert engine: camera ahead, near warning, passing, overspeed', () => {
  const eng = new AlertEngine({ warnDistance: 500, overspeedDelayMs: 0 });
  const cam = { id: 'c1', type: 'speed_camera', limit: 60, ...destination(HN, 0, 600) };
  const behind = { id: 'c2', type: 'speed_camera', limit: 60, ...destination(HN, 180, 300) };
  let t = 0;
  const step = (m, speed) => eng.update({ pos: destination(HN, 0, m), heading: 0, speedKmh: speed, pois: [cam, behind], fallbackLimit: 80, odometer: m, now: (t += 1000) });

  let r = step(0, 50);
  assert.equal(r.events.length, 0);
  assert.equal(r.ahead[0].poi.id, 'c1');
  r = step(150, 50);
  assert.equal(r.events.length, 1);
  assert.match(r.events[0].text, /Phía trước 450 mét có camera bắn tốc độ, giới hạn 60/);
  assert.equal(step(200, 50).events.length, 0, 'announced once');
  r = step(480, 75);
  assert.ok(r.events.some((e) => e.stage === 'near'));
  r = step(700, 50);
  assert.equal(r.ahead.length, 0, 'camera passed');
  r = step(800, 95);
  assert.ok(r.events.some((e) => e.kind === 'overspeed' && e.limit === 80));
  r = step(820, 70);
  assert.ok(r.events.some((e) => e.kind === 'overspeed' && e.stage === 'end'));
});

test('speed limit sign sets a zone limit after passing it', () => {
  const eng = new AlertEngine({ overspeedDelayMs: 0 });
  const sign = { id: 's', type: 'speed_limit', limit: 40, ...destination(HN, 0, 300) };
  let t = 0;
  for (const m of [0, 100, 200, 280, 300, 330, 360]) eng.update({ pos: destination(HN, 0, m), heading: 0, speedKmh: 30, pois: [sign], odometer: m, now: (t += 1000) });
  const r = eng.update({ pos: destination(HN, 0, 400), heading: 0, speedKmh: 50, pois: [sign], fallbackLimit: 80, odometer: 400, now: (t += 1000) });
  assert.deepEqual(r.limit, { limit: 40, source: 'sign' });
  assert.ok(r.overspeed);
});

test('police reports expire', () => {
  assert.ok(isExpired({ type: 'police', createdAt: 0 }, 5 * 3600e3));
  assert.ok(!isExpired({ type: 'speed_camera', createdAt: 0 }, 5 * 3600e3));
});

test('OSM areas are merged once and de-duplicated; roads carry bounding boxes', async () => {
  const { OsmData, parseOverpass } = await import('../www/js/osm.js');
  const json = { elements: [
    { type: 'way', id: 1, tags: { highway: 'primary', maxspeed: '60' }, geometry: [{ lat: 21, lon: 105.8 }, { lat: 21.01, lon: 105.8 }] },
    { type: 'node', id: 7, lat: 21.005, lon: 105.8, tags: { highway: 'speed_camera', maxspeed: '50' } },
  ] };
  const data = parseOverpass(json);
  assert.deepEqual(data.roads[0].bbox, { minLat: 21, maxLat: 21.01, minLon: 105.8, maxLon: 105.8 });
  const osm = new OsmData();
  osm.areas.push({ center: { lat: 21, lon: 105.8 }, radius: 2000, ...data }, { center: { lat: 21.01, lon: 105.8 }, radius: 1200, ...parseOverpass(json) });
  assert.ok(osm.covered({ lat: 21.005, lon: 105.8 }));
  assert.ok(!osm.covered({ lat: 21.05, lon: 105.8 }));
  osm.rebuild();
  assert.equal(osm.roads.length, 1);
  assert.equal(osm.pois.length, 1);
  assert.equal(osm.pois[0].limit, 50);
  assert.equal(osm.version, 1);
});

test('road matching skips roads whose bounding box is far away', async () => {
  const { matchRoad } = await import('../www/js/roads.js');
  const near = { id: 'near', tags: { highway: 'primary' }, pts: [{ lat: 21, lon: 105.8 }, { lat: 21.01, lon: 105.8 }] };
  const far = { id: 'far', tags: { highway: 'primary' }, pts: [{ lat: 22, lon: 106 }, { lat: 22.01, lon: 106 }] };
  const m = matchRoad([far, near], { lat: 21.005, lon: 105.80005 }, 0);
  assert.equal(m.road.id, 'near');
  assert.ok(far.bbox, 'bbox computed lazily for roads without one');
  assert.equal(matchRoad([far], { lat: 21.005, lon: 105.8 }, 0), null);
});
