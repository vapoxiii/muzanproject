// Carte d'une course : MapLibre et le fond OpenFreeMap (gratuit, sans clé ni cookie, données
// OpenStreetMap), redessiné aux couleurs de l'app en thème sombre. Sans réseau ou sans WebGL,
// le tracé seul, dessiné en SVG (même interface).
//
// mountMap(el, { live }) → contrôleur { kind, setTrack(pts, segs), setPos(pos, acc), showRun(pts, segs), resize(), destroy() }
// pts : [{ lat, lng }] ; segs : indices où commence un nouveau tronçon.

import { svgPath, bounds } from './geo.js';

export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const LOAD_TIMEOUT = 9000;

let libP = null;
function lib() { return (libP = libP || import('./carte.js').catch((e) => { libP = null; throw e; })); }

const isDark = () => typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark';

// Le style OpenFreeMap (schéma OpenMapTiles) aux couleurs de l'app : fond graphite, eau bleu nuit,
// routes discrètes, textes gris lavande. Les couleurs calculées (expressions) sont remplacées.
export function recolor(style, dark) {
  const s = JSON.parse(JSON.stringify(style));
  for (const L of s.layers || []) {
    const sl = L['source-layer'] || '', id = String(L.id || '');
    const p = (L.paint = L.paint || {});
    if (!dark) { if (L.type === 'background') p['background-color'] = '#F3F0F8'; continue; }
    if (L.type === 'background') p['background-color'] = '#1B1923';
    else if (L.type === 'fill') {
      delete p['fill-pattern'];
      p['fill-color'] = sl === 'water' ? '#13202B'
        : sl === 'building' ? '#25222E'
        : /park|wood|forest|grass|landcover/.test(sl + ' ' + id) ? '#1B2420'
        : '#1F1D27';
      if ('fill-outline-color' in p) p['fill-outline-color'] = p['fill-color'];
    } else if (L.type === 'line') {
      delete p['line-pattern'];
      p['line-color'] = sl === 'waterway' ? '#1B2C3A'
        : sl === 'boundary' ? '#4A4460'
        : /casing/.test(id) ? '#24212C'
        : /motorway|trunk|primary|major/.test(id) ? '#4C4759'
        : /path|track|foot|pedestrian|cycle/.test(id) ? '#3C3748'
        : '#383443';
    } else if (L.type === 'symbol') {
      const lay = L.layout || {};
      if (lay['text-field'] != null) {
        p['text-color'] = sl === 'water_name' || /water/.test(id) ? '#5D7890' : '#A49DB5';
        p['text-halo-color'] = '#1B1923';
        p['text-halo-width'] = 1.2;
      }
      if (lay['icon-image'] != null) p['icon-opacity'] = 0.5;
    } else if (L.type === 'fill-extrusion') p['fill-extrusion-color'] = '#2A2733';
  }
  return s;
}

const styles = {};
async function loadStyle(dark) {
  const k = dark ? 'd' : 'l';
  if (!styles[k]) {
    styles[k] = fetch(MAP_STYLE).then((r) => { if (!r.ok) throw new Error('style ' + r.status); return r.json(); })
      .then((js) => recolor(js, dark)).catch((e) => { delete styles[k]; throw e; });
  }
  return styles[k];
}

function lines(pts, segs) {
  const out = [];
  let cur = [];
  const cut = new Set(segs || []);
  pts.forEach((p, i) => {
    if (cut.has(i) && cur.length) { out.push(cur); cur = []; }
    cur.push([p.lng, p.lat]);
  });
  if (cur.length) out.push(cur);
  return { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: out.filter((l) => l.length > 1) } };
}
function dot(cls) { const e = document.createElement('div'); e.className = 'rm-dot ' + cls; return e; }

// ---- MapLibre ----
async function maplibre(el, { live, dark }) {
  const [{ Map, Marker, LngLatBounds }, style] = await Promise.all([lib(), loadStyle(dark)]);
  const map = new Map({
    container: el, style, center: [2.35, 48.85], zoom: live ? 16 : 13, attributionControl: { compact: true },
    dragRotate: false, pitchWithRotate: false, touchPitch: false, fadeDuration: 0,
  });
  map.touchZoomRotate.disableRotation();
  try {
    await new Promise((ok, ko) => {
      const t = setTimeout(() => ko(new Error('carte trop lente')), LOAD_TIMEOUT);
      map.once('load', () => { clearTimeout(t); ok(); });
      map.once('error', (e) => { if (!map.loaded()) { clearTimeout(t); ko(e && e.error ? e.error : new Error('carte')); } });
    });
  } catch (e) {
    try { map.remove(); } catch (err) { /* rien */ }
    throw e;
  }
  map.addSource('trace', { type: 'geojson', data: lines([], []) });
  map.addLayer({ id: 'trace-bord', type: 'line', source: 'trace', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': dark ? '#0E0C14' : '#FFFFFF', 'line-width': 8, 'line-opacity': 0.85 } });
  map.addLayer({ id: 'trace', type: 'line', source: 'trace', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': dark ? '#A27BFF' : '#7B4DE6', 'line-width': 4.5 } });
  let pos = null, start = null, end = null, follow = true, touched = 0, lastPos = null;
  map.on('dragstart', () => { touched = Date.now(); });
  const marker = (cls, ll) => new Marker({ element: dot(cls) }).setLngLat(ll).addTo(map);
  return {
    kind: 'map',
    setTrack(pts, segs) {
      map.getSource('trace').setData(lines(pts, segs));
      if (pts.length) {
        const a = [pts[0].lng, pts[0].lat];
        if (!start) start = marker('rm-start', a); else start.setLngLat(a);
      }
    },
    setPos(p, acc) {
      if (!p) return;
      lastPos = p;
      const ll = [p.lng, p.lat];
      if (!pos) { pos = marker('rm-me', ll); map.jumpTo({ center: ll, zoom: 16 }); } else pos.setLngLat(ll);
      pos.getElement().classList.toggle('weak', !(acc <= 35));
      if (follow && Date.now() - touched > 12000) map.easeTo({ center: ll, duration: 700 });
    },
    recenter() { touched = 0; if (lastPos) map.easeTo({ center: [lastPos.lng, lastPos.lat], duration: 500 }); },
    showRun(pts, segs) {
      follow = false;
      this.setTrack(pts, segs);
      if (!pts.length) return;
      const e = pts[pts.length - 1];
      if (!end) end = marker('rm-end', [e.lng, e.lat]); else end.setLngLat([e.lng, e.lat]);
      const b = bounds(pts);
      map.fitBounds(new LngLatBounds([b.w, b.s], [b.e, b.n]), { padding: 36, duration: 0, maxZoom: 16 });
    },
    resize() { map.resize(); },
    destroy() { try { map.remove(); } catch (e) { /* rien */ } },
  };
}

// ---- Repli : le tracé seul, en SVG ----
function svgMap(el, { live }) {
  el.classList.add('rm-svg');
  let pts = [], segs = [], me = null, ended = false;
  const gid = 'rmG' + Math.random().toString(36).slice(2, 8);
  const draw = () => {
    const w = Math.max(120, el.clientWidth || 320), h = Math.max(120, el.clientHeight || 240);
    const all = me && live ? [...pts, me] : pts;
    if (!all.length) { el.innerHTML = '<div class="rm-wait">' + (live ? 'Le tracé s’affiche dès que tu bouges' : 'Pas de tracé GPS') + '</div>'; return; }
    // en direct : le cadre suit tout le trajet et la position (au moins 400 m de côté) ; le tracé s'arrête
    // au dernier point enregistré, la position est le point violet
    const withMe = !!(me && live);
    const fr = svgPath(all, w, h, { pad: 28, segs, minSpan: live ? 400 : 150 });
    const mine = withMe ? fr.end : null;
    const n = pts.length ? { ...fr, d: withMe ? fr.d.replace(/ L[^ML]*$/, '') : fr.d } : null;
    el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
      <defs><pattern id="${gid}" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M28 0H0V28" fill="none" class="rm-grid"/></pattern></defs>
      <rect width="100%" height="100%" fill="url(#${gid})"/>
      ${n ? `<path d="${n.d}" class="rm-bord"/><path d="${n.d}" class="rm-line"/>` : ''}
      ${n ? `<circle cx="${n.start[0]}" cy="${n.start[1]}" r="6" class="rm-s"/>` : ''}
      ${n && ended ? `<circle cx="${n.end[0]}" cy="${n.end[1]}" r="6" class="rm-e"/>` : ''}
      ${mine ? `<circle cx="${mine[0]}" cy="${mine[1]}" r="12" class="rm-halo"/><circle cx="${mine[0]}" cy="${mine[1]}" r="6.5" class="rm-pos"/>` : ''}
    </svg>`;
  };
  let raf = 0;
  const later = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };
  draw();
  return {
    kind: 'svg',
    setTrack(p, s) { pts = p; segs = s || []; later(); },
    setPos(p) { me = p; later(); },
    recenter() {},
    showRun(p, s) { pts = p; segs = s || []; ended = true; draw(); },
    resize() { later(); },
    destroy() { el.innerHTML = ''; el.classList.remove('rm-svg'); },
  };
}

// Monte une carte dans el ; sans réseau, sans WebGL ou trop lente : le tracé SVG.
// dark : fond sombre (par défaut celui du thème ; toujours sombre pendant la course)
export async function mountMap(el, { live = false, svgOnly = false, dark = isDark() } = {}) {
  if (!svgOnly && typeof navigator !== 'undefined' && navigator.onLine !== false) {
    try {
      const m = await maplibre(el, { live, dark });
      el.classList.add('rm-gl');
      return m;
    } catch (e) {
      console.warn('Carte indisponible, tracé seul', e);
      el.innerHTML = '';
    }
  }
  return svgMap(el, { live });
}
