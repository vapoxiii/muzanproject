// Géométrie des tracés de course : distances, encodage compact, projection pour les miniatures.
// Fonctions pures, sans DOM ni stockage.

const R = 6371008.8;   // rayon moyen de la Terre (m)
const rad = (d) => (d * Math.PI) / 180;

// Distance entre deux points { lat, lng } (m), formule de haversine
export function dist(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

// ---- Encodage compact (algorithme des « polylines » : entiers signés en caractères imprimables) ----
function pushInt(v, out) {
  let s = v < 0 ? ~(v * 2) : v * 2;
  while (s >= 0x20) { out.push(String.fromCharCode((0x20 | (s & 0x1f)) + 63)); s = Math.floor(s / 32); }
  out.push(String.fromCharCode(s + 63));
}
function readInts(str) {
  const out = [];
  let i = 0;
  while (i < str.length) {
    let res = 0, mul = 1, b;
    do { b = str.charCodeAt(i++) - 63; res += (b & 0x1f) * mul; mul *= 32; } while (b >= 0x20 && i < str.length);
    out.push(res % 2 ? -(res + 1) / 2 : res / 2);
  }
  return out;
}
// Suite d'entiers → texte (chaque valeur codée par écart avec la précédente)
export function encodeInts(arr) {
  const out = [];
  let prev = 0;
  for (const v of arr) { const n = Math.round(v); pushInt(n - prev, out); prev = n; }
  return out.join('');
}
export function decodeInts(str) {
  let prev = 0;
  return readInts(String(str || '')).map((d) => (prev += d));
}
// Tracé [{lat, lng}] → texte, précision 1e-5° (environ un mètre)
export function encodePath(pts) {
  const out = [];
  let la = 0, ln = 0;
  for (const p of pts) {
    const a = Math.round(p.lat * 1e5), b = Math.round(p.lng * 1e5);
    pushInt(a - la, out); pushInt(b - ln, out);
    la = a; ln = b;
  }
  return out.join('');
}
export function decodePath(str) {
  const v = readInts(String(str || '')), out = [];
  let la = 0, ln = 0;
  for (let i = 0; i + 1 < v.length; i += 2) { la += v[i]; ln += v[i + 1]; out.push({ lat: la / 1e5, lng: ln / 1e5 }); }
  return out;
}

// Rectangle englobant
export function bounds(pts) {
  let s = Infinity, w = Infinity, n = -Infinity, e = -Infinity;
  for (const p of pts) { if (p.lat < s) s = p.lat; if (p.lat > n) n = p.lat; if (p.lng < w) w = p.lng; if (p.lng > e) e = p.lng; }
  return pts.length ? { s, w, n, e } : null;
}

// Projection dans un cadre w × h (marge pad) : chemin SVG « M x y L … », proportions gardées.
// segs : indices où commence un nouveau tronçon (pause) ; un tronçon = un « M ».
// minSpan : étendue minimale (m) du dessin, pour qu'un petit trajet ne remplisse pas tout le cadre
export function svgPath(pts, w, h, { pad = 6, segs = [], minPx = 1.2, minSpan = 0 } = {}) {
  const b0 = bounds(pts);
  if (!b0) return { d: '', start: null, end: null };
  const b = { ...b0 };
  const k = Math.cos(rad((b.s + b.n) / 2));
  if (minSpan > 0) {
    const half = minSpan / 2 / 111195, cy = (b.s + b.n) / 2, cx = (b.w + b.e) / 2;
    if (b.n - b.s < 2 * half) { b.s = cy - half; b.n = cy + half; }
    if ((b.e - b.w) * k < 2 * half) { b.w = cx - half / k; b.e = cx + half / k; }
  }
  const gw = Math.max((b.e - b.w) * k, 1e-9), gh = Math.max(b.n - b.s, 1e-9);
  const sc = Math.min((w - 2 * pad) / gw, (h - 2 * pad) / gh);
  const ox = (w - gw * sc) / 2, oy = (h - gh * sc) / 2;
  const xy = (p) => [ox + (p.lng - b.w) * k * sc, oy + (b.n - p.lat) * sc];
  const cut = new Set(segs);
  let d = '', last = null;
  pts.forEach((p, i) => {
    const [x, y] = xy(p);
    const isEnd = i === pts.length - 1 || cut.has(i + 1);
    if (i === 0 || cut.has(i)) { d += (d ? ' ' : '') + 'M' + x.toFixed(1) + ' ' + y.toFixed(1); last = [x, y]; return; }
    if (!isEnd && Math.hypot(x - last[0], y - last[1]) < minPx) return;
    d += ' L' + x.toFixed(1) + ' ' + y.toFixed(1); last = [x, y];
  });
  return { d, start: xy(pts[0]), end: xy(pts[pts.length - 1]) };
}
