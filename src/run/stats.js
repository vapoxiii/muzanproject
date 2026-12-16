// Bilan d'une course à partir de son tracé : splits au kilomètre, dénivelé, meilleurs efforts,
// calories ; et la fiche enregistrée (tracé compacté). Fonctions pures.
//
// Tracé « plein » : points [t, lat, lng, alt, d, m, s] (voir track.js). Un tracé venu d'ailleurs
// (montre, Apple Santé) passe d'abord par fromRoute() pour avoir la même forme.

import { dist, encodePath, decodePath, encodeInts, decodeInts } from './geo.js';
import { P, F, TRACK_DEFAULTS } from './track.js';

export const EFFORTS = [
  { d: 1000, k: '1k', n: '1 km' },
  { d: 5000, k: '5k', n: '5 km' },
  { d: 10000, k: '10k', n: '10 km' },
  { d: 21097.5, k: 'semi', n: 'Semi-marathon' },
  { d: 42195, k: 'marathon', n: 'Marathon' },
];

// Temps actif cumulé (ms) à chaque point : la durée entre deux points d'un même tronçon compte,
// le passage d'un tronçon à l'autre (une pause) ne compte pas.
export function activeTimes(pts) {
  const out = new Array(pts.length);
  let acc = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i > 0 && pts[i][P.s] === pts[i - 1][P.s]) acc += pts[i][P.t] - pts[i - 1][P.t];
    out[i] = acc;
  }
  return out;
}

// Altitude lissée (moyenne glissante) puis dénivelé positif cumulé à chaque point (seuil d'hystérésis)
export function gainSeries(pts, { win = 5, thr = 3 } = {}) {
  const n = pts.length, out = new Array(n).fill(0);
  const alt = pts.map((p) => p[P.alt]);
  let ref = null, gain = 0;
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - (win >> 1)); j <= Math.min(n - 1, i + (win >> 1)); j++) if (alt[j] != null) { s += alt[j]; c++; }
    const a = c ? s / c : null;
    if (a != null) {
      if (ref == null) ref = a;
      else if (a > ref + thr) { gain += a - ref; ref = a; }
      else if (a < ref - thr) ref = a;
    }
    out[i] = gain;
  }
  return out;
}

// Valeur de ys interpolée là où xs (croissant) vaut x
function interp(xs, ys, x, from = 0) {
  let i = from;
  while (i < xs.length - 1 && xs[i + 1] < x) i++;
  if (i >= xs.length - 1) return { v: ys[xs.length - 1], i };
  const x0 = xs[i], x1 = xs[i + 1];
  const f = x1 > x0 ? (x - x0) / (x1 - x0) : 0;
  return { v: ys[i] + (ys[i + 1] - ys[i]) * Math.min(1, Math.max(0, f)), i };
}

// Splits au kilomètre : [distance (m), temps en mouvement (s), dénivelé + (m)] ; le dernier peut être partiel
export function splits(pts, gains = gainSeries(pts), unit = 1000) {
  if (pts.length < 2) return [];
  const D = pts.map((p) => p[P.d]), M = pts.map((p) => p[P.m]);
  const total = D[D.length - 1], out = [];
  let prevM = 0, prevG = 0, from = 0;
  const full = Math.floor(total / unit);
  for (let k = 1; k <= full; k++) {
    const m = interp(D, M, k * unit, from); from = m.i;
    const g = interp(D, gains, k * unit, from);
    out.push([unit, Math.round((m.v - prevM) / 1000), Math.round(g.v - prevG)]);
    prevM = m.v; prevG = g.v;
  }
  const rest = total - full * unit;
  if (rest >= 50) out.push([Math.round(rest), Math.round((M[M.length - 1] - prevM) / 1000), Math.round(gains[gains.length - 1] - prevG)]);
  return out;
}

// Meilleur temps (s, temps actif) sur chaque distance de référence couverte par la course
export function bestEfforts(pts, efforts = EFFORTS) {
  const D = pts.map((p) => p[P.d]), E = activeTimes(pts), out = {};
  const total = D.length ? D[D.length - 1] : 0;
  for (const ef of efforts) {
    if (total < ef.d) continue;
    let best = Infinity, i = 0;
    for (let j = 1; j < D.length; j++) {
      const target = D[j] - ef.d;
      if (target < 0) continue;
      while (i < j - 1 && D[i + 1] <= target) i++;
      const f = D[i + 1] > D[i] ? (target - D[i]) / (D[i + 1] - D[i]) : 0;
      const tStart = E[i] + (E[i + 1] - E[i]) * Math.min(1, Math.max(0, f));
      const t = E[j] - tStart;
      if (t > 0 && t < best) best = t;
    }
    if (best < Infinity) out[ef.k] = Math.round(best / 1000);
  }
  return out;
}

// Calories en plus d'une journée de repos : coût net de la course à pied (≈ 1 kcal/kg/km),
// de la marche (≈ 0,55) selon la vitesse moyenne, plus la montée. Arrondi à 10.
export function runKcal({ dist: d, mov, gain = 0 }, weight) {
  const kg = Number.isFinite(weight) && weight >= 30 && weight <= 250 ? weight : 75;
  const km = d / 1000, v = mov > 0 ? d / mov : 0;
  const f = v >= 1.9 ? 1 : 0.55;
  return Math.max(0, Math.round((kg * km * f + kg * (gain / 100) * 0.5) / 10) * 10);
}

// Points gardés pour la fiche : un tous les `step` mètres environ, plus les bouts de chaque tronçon
export function thin(pts, step = 5) {
  const out = [];
  pts.forEach((p, i) => {
    const prev = out[out.length - 1], next = pts[i + 1];
    const edge = !prev || prev[P.s] !== p[P.s] || !next || next[P.s] !== p[P.s];
    if (edge || p[P.d] - prev[P.d] >= step) out.push(p);
  });
  return out;
}

// Tracé du bilan, à partir des mesures gardées : chaque position est la moyenne (pondérée par la
// précision) des mesures voisines du même tronçon, avant et après — lissage centré, donc sans le retard
// du filtre de l'écran en direct. Puis mêmes règles que le direct (pas minimal, temps en mouvement).
export function smoothFixes(fx, { win = 2, minStep = TRACK_DEFAULTS.minStep, moveSpeed = TRACK_DEFAULTS.moveSpeed } = {}) {
  const out = [];
  // bornes du tronçon de chaque mesure : la fenêtre reste centrée (plus étroite près des bouts)
  const a = new Array(fx.length), b = new Array(fx.length);
  for (let i = 0; i < fx.length; i++) a[i] = i > 0 && fx[i - 1][F.s] === fx[i][F.s] ? a[i - 1] : i;
  for (let i = fx.length - 1; i >= 0; i--) b[i] = i < fx.length - 1 && fx[i + 1][F.s] === fx[i][F.s] ? b[i + 1] : i;
  let d = 0, m = 0;
  for (let i = 0; i < fx.length; i++) {
    const f = fx[i], k = Math.min(win, i - a[i], b[i] - i);
    let sw = 0, la = 0, ln = 0;
    for (let j = i - k; j <= i + k; j++) {
      const w = 1 / (fx[j][F.acc] * fx[j][F.acc]);
      sw += w; la += fx[j][F.lat] * w; ln += fx[j][F.lng] * w;
    }
    const here = { lat: la / sw, lng: ln / sw };
    const last = out[out.length - 1];
    if (!last || last[P.s] !== f[F.s]) { out.push([f[F.t], here.lat, here.lng, f[F.alt], d, m, f[F.s]]); continue; }
    const dt = f[F.t] - last[P.t];
    if (dt <= 0) continue;
    const dd = dist({ lat: last[P.lat], lng: last[P.lng] }, here);
    const isEnd = i === fx.length - 1 || fx[i + 1][F.s] !== f[F.s];
    if (dd < minStep && !isEnd) continue;
    d += dd;
    if (dd / (dt / 1000) >= moveSpeed) m += dt;
    out.push([f[F.t], here.lat, here.lng, f[F.alt], d, m, f[F.s]]);
  }
  return out;
}

// Fiche d'une course terminée, prête à enregistrer (clé course:<id>)
export function packRun(st, { id, weight = null, name = '', now = Date.now() } = {}) {
  const pts = Array.isArray(st.fx) && st.fx.length > 1 ? smoothFixes(st.fx) : st.pts;
  const total = pts.length ? pts[pts.length - 1][P.d] : st.dist;
  const movMs = pts.length ? pts[pts.length - 1][P.m] : st.mov;
  const gains = gainSeries(pts);
  const gain = Math.round(gains.length ? gains[gains.length - 1] : 0);
  const mov = Math.round(movMs / 1000);
  const el = Math.round(Math.max(0, (st.end || now) - st.start - st.paused) / 1000);
  const kept = thin(pts);
  const t0 = st.start;
  const segs = [];
  kept.forEach((p, i) => { if (i > 0 && p[P.s] !== kept[i - 1][P.s]) segs.push(i); });
  const run = {
    v: 1, id: id || runId(st.start), sp: st.sp || 'course', name: String(name || '').slice(0, 60), src: 'gps',
    start: st.start, end: st.end || now, dist: Math.round(total), el, mov, gain,
    kcal: runKcal({ dist: total, mov, gain }, weight),
    splits: splits(pts, gains), best: bestEfforts(pts),
    path: encodePath(kept.map((p) => ({ lat: p[P.lat], lng: p[P.lng] }))),
    ts: encodeInts(kept.map((p) => Math.round((p[P.t] - t0) / 1000))),
    alt: encodeAlt(kept.map((p) => p[P.alt])),
    seg: segs,
  };
  return run;
}
// Altitudes (m) : un trou prend la valeur connue la plus proche ; aucune altitude → ''
function encodeAlt(alts) {
  const first = alts.find((a) => a != null);
  if (first == null) return '';
  let cur = first;
  return encodeInts(alts.map((a) => (a == null ? cur : (cur = a))));
}

// Tracé d'une fiche : [{ lat, lng, t (ms), alt }] et les débuts de tronçon
export function unpackPath(run) {
  const pts = decodePath(run && run.path);
  const ts = decodeInts(run && run.ts), alt = run && run.alt ? decodeInts(run.alt) : [];
  const t0 = (run && run.start) || 0;
  return { pts: pts.map((p, i) => ({ lat: p.lat, lng: p.lng, t: t0 + (ts[i] || 0) * 1000, alt: run.alt ? alt[i] : null })),
    segs: Array.isArray(run && run.seg) ? run.seg : [] };
}

// Tracé venu d'une montre ou d'Apple Santé ([{ lat, lng, t, alt }]) → points « pleins », même calcul
// que l'enregistrement (sans filtre de Kalman : la montre a déjà lissé)
export function fromRoute(route, { maxSpeed = TRACK_DEFAULTS.maxSpeed, moveSpeed = TRACK_DEFAULTS.moveSpeed } = {}) {
  const out = [];
  let d = 0, m = 0, prev = null;
  for (const r of route) {
    if (!r || !Number.isFinite(r.lat) || !Number.isFinite(r.lng) || !Number.isFinite(r.t)) continue;
    if (prev) {
      const dt = (r.t - prev.t) / 1000;
      if (dt <= 0) continue;
      const dd = dist(prev, r);
      if (dd / dt > maxSpeed) continue;
      d += dd;
      if (dd / dt >= moveSpeed) m += dt * 1000;
    }
    out.push([r.t, r.lat, r.lng, Number.isFinite(r.alt) ? r.alt : null, d, m, 0]);
    prev = r;
  }
  return out;
}

export function runId(t) {
  const d = new Date(t || Date.now());
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds())
    + '-' + Math.random().toString(36).slice(2, 6);
}
