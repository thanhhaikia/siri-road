import { destination, distance, formatDistance } from './geo.js';
import { VEHICLES, limitForWay } from './limits.js';
import { matchRoad } from './roads.js';
import { AlertEngine } from './alerts.js';
import { POI_TYPES, QUICK_REPORT, isExpired, poiLabel } from './poi-types.js';
import { OsmData } from './osm.js';
import { LocationSource } from './location.js';
import { store } from './store.js';
import { beep, hasVietnameseVoice, setRate, speak, unlockAudio } from './voice.js';
import { isNative, plugin } from './native.js';

const $ = (id) => document.getElementById(id);
const DEFAULT_CENTER = { lat: 21.0285, lon: 105.8542 };
const SOURCE_LABEL = { posted: 'Biển báo trên bản đồ', estimated: 'Ước tính theo loại đường', sign: 'Biển vừa đi qua', default: 'Mặc định (cài đặt)' };

let settings = store.settings();
let userPois = store.pois();
let demoPois = [];
const osm = new OsmData();
const engine = new AlertEngine();
let fix = null;
let road = null;
let trip = null;
let simulating = false;
let lastEval = null;

// ---------- trip ----------
function newTrip() { return { start: Date.now(), dist: 0, max: 0, over: 0, speedSum: 0, samples: 0, last: null }; }
function tripUpdate(f) {
  if (!trip) return;
  const kmh = (f.speed || 0) * 3.6;
  if (trip.last && f.accuracy < 50) {
    const d = distance(trip.last, f);
    if (d < 300 && kmh > 2) trip.dist += d;
  }
  if (f.accuracy < 50) trip.last = f;
  trip.max = Math.max(trip.max, kmh);
  if (kmh > 2) { trip.speedSum += kmh; trip.samples++; }
}
function finishTrip() {
  if (!trip) return;
  if (trip.dist > 100 && !simulating) {
    store.addTrip({ start: trip.start, end: Date.now(), dist: Math.round(trip.dist), max: Math.round(trip.max), avg: trip.samples ? Math.round(trip.speedSum / trip.samples) : 0, over: trip.over });
  }
  trip = null;
  renderLists();
}

// ---------- tracking ----------
const loc = new LocationSource(onFix, (err) => {
  setGps('error', err === 'denied' ? 'Chưa cấp quyền vị trí' : 'Không có GPS');
  if (err === 'denied') {
    toast('Hãy cho phép SiriRoad truy cập vị trí');
    if (isNative()) setTimeout(() => loc.openSettings(), 1500);
  }
});

async function startTracking() {
  unlockAudio();
  engine.reset();
  trip = newTrip();
  setGps('wait', 'Đang tìm GPS…');
  $('btnStart').textContent = 'Dừng';
  $('btnStart').classList.add('on');
  if (settings.keepAwake) plugin('KeepAwake')?.keepAwake().catch(() => {});
  try { await loc.start({ background: settings.background }); } catch (e) { setGps('error', 'Lỗi GPS'); }
  speak('Siri Road bắt đầu cảnh báo. Chúc bạn thượng lộ bình an.');
}

function stopTracking() {
  loc.stop();
  simulating = false;
  demoPois = [];
  finishTrip();
  plugin('KeepAwake')?.allowSleep().catch(() => {});
  $('btnStart').textContent = 'Bắt đầu';
  $('btnStart').classList.remove('on');
  $('btnDemo').textContent = '▶ Chạy thử';
  setGps('off', 'GPS tắt');
  fix = null;
  render(null);
}

function startDemo() {
  if (loc.running) stopTracking();
  unlockAudio();
  const start = fix || mapCenter() || DEFAULT_CENTER;
  const s = { lat: start.lat, lon: start.lon };
  demoPois = [
    { id: 'demo-1', type: 'speed_camera', limit: 60, ...destination(s, 0, 1100), demo: true },
    { id: 'demo-2', type: 'speed_limit', limit: 40, ...destination(s, 0, 1500), demo: true },
    { id: 'demo-3', type: 'police', ...destination(s, 0, 1700), demo: true },
  ];
  simulating = true;
  engine.reset();
  trip = newTrip();
  $('btnStart').textContent = 'Dừng';
  $('btnStart').classList.add('on');
  $('btnDemo').textContent = '■ Dừng chạy thử';
  setGps('ok', 'Chạy thử');
  speak('Bắt đầu chạy thử. Xe sẽ tăng tốc và đi qua một camera bắn tốc độ.');
  loc.simulate(s, () => { toast('Kết thúc chạy thử'); stopTracking(); });
}

function allPois() {
  const now = Date.now();
  const list = [...userPois.filter((p) => !isExpired(p, now)), ...demoPois];
  if (settings.useOsm && !simulating) list.push(...osm.pois);
  return list;
}

function onFix(f) {
  fix = f;
  setGps(f.accuracy <= 30 ? 'ok' : 'wait', simulating ? 'Chạy thử' : `GPS ±${Math.round(f.accuracy)} m`);
  tripUpdate(f);
  if (settings.useOsm && !simulating) osm.ensure(f);
  const kmh = (f.speed || 0) * 3.6;
  const roads = settings.useOsm && !simulating ? osm.roads : [];
  const m = roads.length ? matchRoad(roads, f, kmh > 5 ? f.heading : null, road?.id, Math.min(50, 25 + f.accuracy / 2)) : null;
  road = m?.road || null;
  const roadLimit = road ? limitForWay(road.tags, settings.vehicle) : null;
  const res = engine.update({
    pos: f, heading: f.heading, speedKmh: kmh, roadLimit, fallbackLimit: Number(settings.fallbackLimit) || null,
    pois: allPois(), odometer: trip?.dist || 0, now: Date.now(),
  });
  for (const ev of res.events) handleEvent(ev);
  lastEval = res;
  render(res);
  updateMap();
}

function handleEvent(ev) {
  if (ev.kind === 'overspeed') {
    if (ev.stage === 'end') return;
    if (ev.stage === 'start' && trip) trip.over++;
    if (settings.beep) beep(3, 1400);
    if (settings.voice) speak(ev.text, { priority: true });
    return;
  }
  if (ev.kind === 'poi') {
    if (settings.beep) beep(ev.stage === 'near' ? 2 : 1, ev.stage === 'near' ? 1500 : 900);
    if (settings.voice) speak(ev.text, { priority: ev.stage === 'near' });
    return;
  }
  if (ev.kind === 'zone' && settings.voice) speak(ev.text);
}

// ---------- rendering ----------
function setGps(state, text) {
  $('gps').className = `gps ${state}`;
  $('gps').querySelector('span').textContent = text;
}

const RING = 2 * Math.PI * 88;
function render(res) {
  const kmh = fix ? Math.round((fix.speed || 0) * 3.6) : 0;
  const limit = res?.limit?.limit;
  const over = Boolean(res?.overspeed);
  const near = limit && kmh > limit - 3 && !over;
  $('speed').textContent = kmh;
  const bar = $('speedBar');
  bar.style.strokeDasharray = `${RING * 0.75} ${RING}`;
  bar.style.strokeDashoffset = `${RING * 0.75 * (1 - Math.min(kmh, 160) / 160)}`;
  $('speedo').className = `speedo ${over ? 'over' : near ? 'near' : ''}`;
  $('flash').classList.toggle('on', over);
  $('limit').textContent = limit || '--';
  $('limitSign').classList.toggle('none', !limit);
  $('limitSrc').textContent = limit ? SOURCE_LABEL[res.limit.source] : osm.status === 'loading' ? 'Đang tải dữ liệu đường…' : 'Chưa có dữ liệu';
  $('road').textContent = road ? road.tags.name || road.tags.ref || 'Đường chưa có tên' : fix ? (osm.status === 'error' ? 'Không tải được bản đồ (kiểm tra mạng)' : 'Chưa xác định đường') : 'Nhấn “Bắt đầu” để bật cảnh báo';

  const next = res?.ahead?.[0];
  if (next) {
    const t = POI_TYPES[next.poi.type] || POI_TYPES.hazard;
    $('nextIcon').textContent = t.icon;
    $('nextIcon').style.background = t.color;
    $('nextLabel').textContent = poiLabel(next.poi) + (next.poi.demo ? ' (chạy thử)' : '');
    $('nextDist').textContent = formatDistance(next.dist);
    $('nextBar').style.width = `${Math.max(3, 100 - (next.dist / Math.max(1000, settings.warnDistance)) * 100)}%`;
    $('next').classList.toggle('alert', next.dist <= settings.warnDistance);
  } else {
    $('nextIcon').textContent = '✓';
    $('nextIcon').style.background = '';
    $('nextLabel').textContent = 'Không có cảnh báo phía trước';
    $('nextDist').textContent = '';
    $('nextBar').style.width = '0';
    $('next').classList.remove('alert');
  }
  renderTrip();
  // HUD
  $('hudSpeed').textContent = kmh;
  $('hudSpeed').classList.toggle('over', over);
  $('hudLimit').textContent = limit || '--';
  $('hudNext').textContent = next ? `${(POI_TYPES[next.poi.type] || POI_TYPES.hazard).icon} ${formatDistance(next.dist)}` : '';
}

function renderTrip() {
  const t = trip;
  $('stDist').textContent = t ? formatDistance(t.dist) : '0 km';
  const s = t ? Math.floor((Date.now() - t.start) / 1000) : 0;
  $('stTime').textContent = `${String(Math.floor(s / 3600) ? Math.floor(s / 3600) + ':' : '')}${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  $('stMax').textContent = t ? Math.round(t.max) : 0;
  $('stOver').textContent = t ? t.over : 0;
}
setInterval(() => { if (trip) renderTrip(); }, 1000);

let toastTimer;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

// ---------- tabs ----------
let currentTab = 'drive';
function showTab(name) {
  currentTab = name;
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
  if (name === 'map') { initMap(); setTimeout(() => map.invalidateSize(), 50); updateMap(true); }
  if (name === 'trips') renderLists();
}
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

// ---------- map ----------
let map = null, meMarker = null, poiLayer = null, follow = true, pickedLatLng = null;
function initMap() {
  if (map || !window.L) return;
  const c = fix || DEFAULT_CENTER;
  map = L.map('map', { zoomControl: false, attributionControl: true }).setView([c.lat, c.lon], 15);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  poiLayer = L.layerGroup().addTo(map);
  meMarker = L.marker([c.lat, c.lon], { icon: L.divIcon({ className: 'me', html: '<i></i>', iconSize: [26, 26] }) }).addTo(map);
  map.on('dragstart', () => setFollow(false));
  map.on('contextmenu', (e) => openPoiDialog({ lat: e.latlng.lat, lon: e.latlng.lng }, false));
}
function mapCenter() { if (!map) return null; const c = map.getCenter(); return { lat: c.lat, lon: c.lng }; }
function setFollow(v) { follow = v; $('btnFollow').classList.toggle('on', v); if (v) updateMap(true); }
let poiDrawKey = '';
const iconCache = {};
function poiIcon(type) {
  const t = POI_TYPES[type] || POI_TYPES.hazard;
  return (iconCache[type] ??= L.divIcon({ className: 'poi', html: `<span style="background:${t.color}">${t.icon}</span>`, iconSize: [30, 30] }));
}
function updateMap(force = false) {
  if (!map || currentTab !== 'map') return;
  if (fix) {
    meMarker.setLatLng([fix.lat, fix.lon]);
    const el = meMarker.getElement()?.querySelector('i');
    if (el) el.style.transform = `rotate(${fix.heading || 0}deg)`;
    if (follow) map.panTo([fix.lat, fix.lon], { animate: !force });
  }
  const pois = allPois();
  const key = `${osm.version}|${simulating}|${userPois.length}|${demoPois.length}|${pois.length}`;
  if (!force && key === poiDrawKey) return;
  poiDrawKey = key;
  poiLayer.clearLayers();
  for (const p of pois) {
    const m = L.marker([p.lat, p.lon], { icon: poiIcon(p.type) });
    const src = p.source === 'osm' ? 'OpenStreetMap' : p.demo ? 'Chạy thử' : 'Bạn thêm';
    const del = p.source === 'user' ? `<br><button class="pop-del" data-id="${p.id}">Xóa điểm này</button>` : '';
    m.bindPopup(`<b>${poiLabel(p)}</b><br>${p.note ? escapeHtml(p.note) + '<br>' : ''}<small>${src}</small>${del}`);
    poiLayer.addLayer(m);
  }
}
document.addEventListener('click', (e) => {
  const id = e.target?.dataset?.id;
  if (e.target.classList?.contains('pop-del') && id) { removePoi(id); map?.closePopup(); }
});
$('btnFollow').addEventListener('click', () => setFollow(true));
$('btnAddHere').addEventListener('click', () => openPoiDialog(fix || mapCenter(), Boolean(fix)));

// ---------- warning points ----------
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

function quickReport(type) {
  if (!fix) { toast('Cần bật GPS (nhấn Bắt đầu) để báo nhanh'); return; }
  if (simulating) { toast('Không lưu điểm khi đang chạy thử'); return; }
  const moving = (fix.speed || 0) * 3.6 > 5;
  const p = store.addPoi({ type, lat: fix.lat, lon: fix.lon, dir: moving && fix.heading != null ? Math.round(fix.heading) : undefined, limit: type === 'speed_camera' ? lastEval?.limit?.limit : undefined });
  userPois = store.pois();
  toast(`Đã lưu: ${poiLabel(p)}`);
  speak(`Đã lưu ${POI_TYPES[type].label}`);
}

let dlgTarget = null;
function openPoiDialog(pos, withDir) {
  if (!pos) { toast('Chưa có vị trí'); return; }
  dlgTarget = pos;
  $('poiDirWrap').hidden = !(withDir && fix?.heading != null);
  $('poiNote').value = '';
  $('poiLimit').value = '';
  syncLimitField();
  $('dlgPoi').showModal();
}
function syncLimitField() { $('poiLimitWrap').hidden = !POI_TYPES[$('poiType').value]?.hasLimit; }
$('poiType').addEventListener('change', syncLimitField);
$('dlgPoi').addEventListener('close', () => {
  if ($('dlgPoi').returnValue !== 'ok' || !dlgTarget) return;
  const type = $('poiType').value;
  const limit = POI_TYPES[type].hasLimit && $('poiLimit').value ? Number($('poiLimit').value) : undefined;
  const dir = !$('poiDirWrap').hidden && $('poiDir').checked ? Math.round(fix.heading) : undefined;
  store.addPoi({ type, lat: dlgTarget.lat, lon: dlgTarget.lon, limit, dir, note: $('poiNote').value.trim() || undefined });
  userPois = store.pois();
  toast('Đã thêm điểm cảnh báo');
  updateMap(true);
  renderLists();
});

function removePoi(id) {
  store.removePoi(id);
  userPois = store.pois();
  toast('Đã xóa điểm');
  updateMap(true);
  renderLists();
}

function renderLists() {
  const pois = store.pois();
  $('poiList').innerHTML = pois.length ? pois.slice().reverse().map((p) => {
    const t = POI_TYPES[p.type] || POI_TYPES.hazard;
    const d = fix ? ` · cách ${formatDistance(distance(fix, p))}` : '';
    const exp = isExpired(p) ? ' · <i>đã hết hạn</i>' : '';
    return `<li><span class="ico" style="background:${t.color}">${t.icon}</span><div><b>${poiLabel(p)}</b><small>${p.note ? escapeHtml(p.note) + ' · ' : ''}${new Date(p.createdAt).toLocaleDateString('vi-VN')}${d}${exp}</small></div><button data-del="${p.id}" class="x">✕</button></li>`;
  }).join('') : '<li class="empty">Chưa có điểm nào. Dùng nút “Báo nhanh” khi lái xe hoặc nhấn giữ trên bản đồ.</li>';
  const trips = store.trips();
  $('tripList').innerHTML = trips.length ? trips.map((t) => {
    const mins = Math.round((t.end - t.start) / 60000);
    return `<li><span class="ico">🛣️</span><div><b>${formatDistance(t.dist)} · ${mins} phút</b><small>${new Date(t.start).toLocaleString('vi-VN')} · TB ${t.avg} km/h · tối đa ${t.max} km/h · vượt tốc ${t.over} lần</small></div></li>`;
  }).join('') : '<li class="empty">Chưa có hành trình.</li>';
}
$('poiList').addEventListener('click', (e) => { const id = e.target.dataset.del; if (id && confirm('Xóa điểm cảnh báo này?')) removePoi(id); });
$('btnClearTrips').addEventListener('click', () => { if (confirm('Xóa toàn bộ lịch sử hành trình?')) { store.clearTrips(); renderLists(); } });

$('btnExport').addEventListener('click', async () => {
  const data = JSON.stringify({ app: 'SiriRoad', version: 1, pois: store.pois() }, null, 1);
  const name = `siriroad-diem-canh-bao-${new Date().toISOString().slice(0, 10)}.json`;
  const fs = plugin('Filesystem');
  if (fs) {
    try {
      await fs.writeFile({ path: name, data, directory: 'DOCUMENTS', encoding: 'utf8' });
      toast(`Đã lưu vào Tài liệu/${name}`);
      return;
    } catch { /* fall back to download */ }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  a.download = name;
  a.click();
  toast('Đã xuất file');
});
$('fileImport').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const json = JSON.parse(await file.text());
    const incoming = (json.pois || json).filter((p) => POI_TYPES[p.type] && Number.isFinite(p.lat) && Number.isFinite(p.lon));
    const list = store.pois();
    const ids = new Set(list.map((p) => p.id));
    let added = 0;
    for (const p of incoming) if (!ids.has(p.id)) { list.push({ ...p, id: p.id || `u-${Math.random().toString(36).slice(2)}`, source: 'user', createdAt: p.createdAt || Date.now() }); added++; }
    store.savePois(list);
    userPois = list;
    toast(`Đã nhập ${added} điểm`);
    renderLists();
  } catch { toast('File không hợp lệ'); }
  e.target.value = '';
});

// ---------- settings ----------
function initSettings() {
  $('setVehicle').innerHTML = Object.entries(VEHICLES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  $('poiType').innerHTML = Object.entries(POI_TYPES).map(([k, v]) => `<option value="${k}">${v.icon} ${v.label}</option>`).join('');
  const bind = { setVehicle: 'vehicle', setTolerance: 'tolerance', setWarnDistance: 'warnDistance', setFallback: 'fallbackLimit', setRate: 'speechRate' };
  const toggles = { setVoice: 'voice', setBeep: 'beep', setKeepAwake: 'keepAwake', setBackground: 'background', setOsm: 'useOsm', setMirror: 'hudMirror' };
  for (const [id, key] of Object.entries(bind)) {
    $(id).value = String(settings[key]);
    $(id).addEventListener('change', () => { settings[key] = key === 'vehicle' ? $(id).value : Number($(id).value); applySettings(); });
  }
  for (const [id, key] of Object.entries(toggles)) {
    $(id).checked = Boolean(settings[key]);
    $(id).addEventListener('change', () => { settings[key] = $(id).checked; applySettings(); });
  }
  applySettings(false);
}
function applySettings(save = true) {
  if (save) store.saveSettings(settings);
  engine.configure({ warnDistance: Number(settings.warnDistance), tolerance: Number(settings.tolerance) });
  setRate(Number(settings.speechRate));
  $('hudInner').classList.toggle('mirror', settings.hudMirror);
  if (loc.running && !simulating) {
    if (settings.keepAwake) plugin('KeepAwake')?.keepAwake().catch(() => {});
    else plugin('KeepAwake')?.allowSleep().catch(() => {});
  }
}
$('btnTestVoice').addEventListener('click', async () => {
  unlockAudio();
  speak('Phía trước 500 mét có camera bắn tốc độ, giới hạn 60 ki lô mét trên giờ.', { priority: true });
  if (!(await hasVietnameseVoice())) toast('Máy chưa có giọng tiếng Việt: vào Cài đặt > Chuyển văn bản thành giọng nói để tải');
});

// ---------- HUD ----------
$('btnHud').addEventListener('click', () => {
  $('hud').hidden = false;
  document.documentElement.requestFullscreen?.().catch(() => {});
});
$('hudClose').addEventListener('click', () => { $('hud').hidden = true; document.exitFullscreen?.().catch(() => {}); });

// ---------- boot ----------
$('quickBtns').innerHTML = QUICK_REPORT.map((k) => `<button data-q="${k}" style="--c:${POI_TYPES[k].color}"><span>${POI_TYPES[k].icon}</span>${POI_TYPES[k].short}</button>`).join('')
  + '<button data-q="more" style="--c:#475569"><span>＋</span>Khác</button>';
$('quickBtns').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.q === 'more') openPoiDialog(fix, true);
  else quickReport(b.dataset.q);
});
$('btnStart').addEventListener('click', () => (loc.running ? stopTracking() : startTracking()));
$('btnDemo').addEventListener('click', () => (simulating ? stopTracking() : startDemo()));
$('btnWelcome').addEventListener('click', () => {
  localStorage.setItem('siriroad.welcomed', '1');
  $('welcome').hidden = true;
  startTracking();
});
if (!localStorage.getItem('siriroad.welcomed')) $('welcome').hidden = false;

const app = plugin('App');
app?.addListener('backButton', () => {
  if (!$('hud').hidden) { $('hud').hidden = true; return; }
  if ($('dlgPoi').open) { $('dlgPoi').close(); return; }
  if (currentTab !== 'drive') { showTab('drive'); return; }
  app.minimizeApp();
});

initSettings();
render(null);
renderLists();
window.siriRoad = { engine, osm, store, get fix() { return fix; } };
