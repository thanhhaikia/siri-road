// localStorage persistence for settings, user warning points and trip history.
const KEY = { settings: 'siriroad.settings', pois: 'siriroad.pois', trips: 'siriroad.trips' };

export const DEFAULT_SETTINGS = {
  vehicle: 'car',
  tolerance: 5,
  warnDistance: 500,
  fallbackLimit: 60,
  voice: true,
  beep: true,
  speechRate: 1,
  keepAwake: true,
  background: true,
  useOsm: true,
  hudMirror: false,
};

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export const store = {
  settings() { return { ...DEFAULT_SETTINGS, ...read(KEY.settings, {}) }; },
  saveSettings(s) { write(KEY.settings, s); },
  pois() { return read(KEY.pois, []); },
  savePois(list) { write(KEY.pois, list); },
  addPoi(poi) {
    const list = this.pois();
    const full = { id: `u-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, createdAt: Date.now(), source: 'user', ...poi };
    list.push(full);
    this.savePois(list);
    return full;
  },
  removePoi(id) { this.savePois(this.pois().filter((p) => p.id !== id)); },
  trips() { return read(KEY.trips, []); },
  addTrip(trip) { write(KEY.trips, [trip, ...this.trips()].slice(0, 50)); },
  clearTrips() { write(KEY.trips, []); },
};
