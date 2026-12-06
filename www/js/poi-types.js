// Warning point categories. `speak` is the Vietnamese phrase used in voice alerts.
// `ttlHours` makes community-style reports expire (e.g. police checkpoints move).
export const POI_TYPES = {
  speed_camera: { label: 'Camera tốc độ', short: 'Camera', icon: '📷', color: '#ef4444', speak: 'camera bắn tốc độ', hasLimit: true },
  red_light_camera: { label: 'Camera đèn đỏ', short: 'Đèn đỏ', icon: '🚦', color: '#f97316', speak: 'camera giám sát đèn đỏ' },
  surveillance: { label: 'Camera phạt nguội', short: 'Phạt nguội', icon: '🎥', color: '#f59e0b', speak: 'camera phạt nguội' },
  police: { label: 'Trạm CSGT', short: 'CSGT', icon: '👮', color: '#3b82f6', speak: 'cảnh sát giao thông', ttlHours: 4 },
  speed_limit: { label: 'Biển hạn chế tốc độ', short: 'Biển tốc độ', icon: '⛔', color: '#dc2626', speak: 'biển hạn chế tốc độ', hasLimit: true, setsZone: true },
  residential: { label: 'Bắt đầu khu dân cư', short: 'Khu dân cư', icon: '🏘️', color: '#a855f7', speak: 'khu đông dân cư', hasLimit: true, setsZone: true },
  school: { label: 'Trường học', short: 'Trường học', icon: '🏫', color: '#eab308', speak: 'trường học, chú ý trẻ em' },
  black_spot: { label: 'Điểm đen tai nạn', short: 'Điểm đen', icon: '⚠️', color: '#e11d48', speak: 'điểm đen tai nạn, hãy giảm tốc độ' },
  curve: { label: 'Khúc cua nguy hiểm', short: 'Khúc cua', icon: '↪️', color: '#f43f5e', speak: 'khúc cua nguy hiểm' },
  rail_crossing: { label: 'Đường sắt cắt ngang', short: 'Đường sắt', icon: '🚆', color: '#64748b', speak: 'giao cắt đường sắt, chú ý quan sát' },
  toll: { label: 'Trạm thu phí', short: 'Thu phí', icon: '💳', color: '#10b981', speak: 'trạm thu phí' },
  hazard: { label: 'Nguy hiểm / sự cố', short: 'Nguy hiểm', icon: '🚧', color: '#fb923c', speak: 'chướng ngại vật hoặc sự cố trên đường', ttlHours: 6 },
};

export const QUICK_REPORT = ['speed_camera', 'police', 'hazard'];

export function poiLabel(poi) {
  const t = POI_TYPES[poi.type] || POI_TYPES.hazard;
  return poi.limit ? `${t.label} ${poi.limit} km/h` : t.label;
}

export function isExpired(poi, now = Date.now()) {
  const ttl = POI_TYPES[poi.type]?.ttlHours;
  return Boolean(ttl && poi.createdAt != null && now - poi.createdAt > ttl * 3600e3);
}
