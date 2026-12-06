// GPS source: Android foreground-service watcher (keeps working with the screen off) or the browser Geolocation API.
// Emits normalised fixes: { lat, lon, speed (m/s|null), heading (deg|null), accuracy, time }.
import { bearing, destination, distance } from './geo.js';

import { plugin } from './native.js';

export class LocationSource {
  constructor(onFix, onError) {
    this.onFix = onFix;
    this.onError = onError;
    this.watchId = null;
    this.prev = null;
    this.sim = null;
  }

  get running() { return this.watchId != null || this.sim != null; }

  normalise(raw) {
    const fix = { lat: raw.lat, lon: raw.lon, accuracy: raw.accuracy ?? 99, time: raw.time || Date.now(), speed: raw.speed, heading: raw.heading };
    const prev = this.prev;
    if (prev && fix.time > prev.time) {
      const d = distance(prev, fix);
      const dt = (fix.time - prev.time) / 1000;
      if ((fix.speed == null || Number.isNaN(fix.speed)) && dt > 0 && dt < 10) fix.speed = d / dt;
      if ((fix.heading == null || Number.isNaN(fix.heading)) && d > 3) fix.heading = bearing(prev, fix);
    }
    if (fix.speed != null && fix.speed < 0.5) fix.speed = 0;
    if (fix.heading == null && prev) fix.heading = prev.heading;
    this.prev = fix;
    return fix;
  }

  async start({ background = true } = {}) {
    this.stop();
    const bg = plugin('BackgroundGeolocation');
    if (bg) {
      this.watchId = await bg.addWatcher({
        backgroundMessage: background ? 'Đang theo dõi tốc độ và cảnh báo camera. Chạm để mở.' : undefined,
        backgroundTitle: 'SiriRoad đang cảnh báo',
        requestPermissions: true,
        stale: false,
        distanceFilter: 0,
      }, (loc, err) => {
        if (err) {
          this.onError?.(err.code === 'NOT_AUTHORIZED' ? 'denied' : err.message || 'error');
          return;
        }
        if (loc) this.onFix(this.normalise({ lat: loc.latitude, lon: loc.longitude, accuracy: loc.accuracy, time: loc.time, speed: loc.speed, heading: loc.bearing }));
      });
      this.kind = 'native';
      return;
    }
    if (!navigator.geolocation) { this.onError?.('unsupported'); return; }
    this.watchId = navigator.geolocation.watchPosition(
      (p) => this.onFix(this.normalise({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, time: p.timestamp, speed: p.coords.speed, heading: p.coords.heading })),
      (e) => this.onError?.(e.code === 1 ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 },
    );
    this.kind = 'web';
  }

  stop() {
    if (this.sim) { clearInterval(this.sim.timer); this.sim = null; }
    if (this.watchId == null) return;
    if (this.kind === 'native') plugin('BackgroundGeolocation')?.removeWatcher({ id: this.watchId });
    else navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
  }

  openSettings() { plugin('BackgroundGeolocation')?.openSettings(); }

  // Demo drive: straight road heading north, accelerating past the limit near a demo camera.
  simulate(start, onDone) {
    this.stop();
    this.prev = null;
    const profile = (t) => (t < 8 ? 20 + t * 5 : t < 30 ? 60 : t < 45 ? 60 + (t - 30) * 1.4 : t < 70 ? 82 : t < 80 ? 82 - (t - 70) * 4 : 42);
    let t = 0;
    let odo = 0;
    this.sim = {
      timer: setInterval(() => {
        const kmh = profile(t);
        odo += kmh / 3.6;
        const p = destination(start, 0, odo);
        this.onFix(this.normalise({ ...p, accuracy: 5, time: Date.now(), speed: kmh / 3.6, heading: 0 }));
        if (++t > 100) { this.stop(); onDone?.(); }
      }, 1000),
    };
  }
}
