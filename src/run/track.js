// Enregistrement d'une course, point GPS par point GPS. Fonctions pures : l'heure vient des points
// et des appels (start, pause…), jamais de l'horloge, et l'état se sauvegarde tel quel (JSON) pour
// reprendre une course si l'app est fermée en route.
//
// En direct, le filtre de Kalman suit le coureur avec quelques mètres de retard ; le bilan repart des
// mesures gardées (st.fx), lissées sur une fenêtre centrée, donc sans retard (stats.js, smoothFixes).
// Ce qui est gardé d'un point reçu :
//  - précision annoncée au-delà de maxAcc mètres : ignoré (le signal se cherche) ;
//  - saut impossible (plus de maxSpeed m/s depuis le dernier point retenu) : ignoré ;
//  - sinon il passe dans un filtre de Kalman (le tracé se lisse, le bruit ne gonfle pas la distance),
//    et il n'est ajouté au tracé que s'il s'est éloigné d'au moins minStep mètres du précédent.
// Temps en mouvement : la durée entre deux points du tracé compte si on y avance à moveSpeed m/s ou plus.
// Une pause (bouton) coupe le tracé en tronçons : la distance ne relie pas deux tronçons.
// Un trou sans pause (écran verrouillé dans la web app) est relié en ligne droite au retour du signal.

import { dist } from './geo.js';

export const TRACK_DEFAULTS = { maxAcc: 35, maxSpeed: 12, minStep: 3, moveSpeed: 0.5, q: 2.5, gap: 20000 };

// Point du tracé : [t (ms), lat, lng, alt (m ou null), distance cumulée (m), temps en mouvement cumulé (ms), tronçon]
export const P = { t: 0, lat: 1, lng: 2, alt: 3, d: 4, m: 5, s: 6 };
// Mesure gardée (st.fx) : [t, lat, lng, alt, précision (m), tronçon]
export const F = { t: 0, lat: 1, lng: 2, alt: 3, acc: 4, s: 5 };

export function blankTrack(sp = 'course') {
  return { v: 1, sp, status: 'idle', start: 0, end: 0, paused: 0, pauseAt: 0, seg: 0, pts: [], fx: [], dist: 0, mov: 0,
    kal: null, ok: null, raw: null, gaps: 0, km: 0 };
}

// Démarrer, mettre en pause, reprendre, terminer : modifient l'état reçu (et le renvoient)
export function startTrack(st, t) {
  if (st.status !== 'idle') return st;
  st.status = 'run'; st.start = t; st.paused = 0; st.pauseAt = 0;
  return st;
}
export function pauseTrack(st, t) {
  if (st.status !== 'run') return st;
  st.status = 'pause'; st.pauseAt = Math.max(t, st.start);
  return st;
}
export function resumeTrack(st, t) {
  if (st.status !== 'pause') return st;
  st.paused += Math.max(0, t - st.pauseAt); st.pauseAt = 0; st.status = 'run';
  st.seg += 1; st.kal = null; st.ok = null;      // nouveau tronçon : rien ne le relie au précédent
  return st;
}
export function finishTrack(st, t) {
  if (st.status === 'run') pauseTrack(st, t);
  if (st.status === 'pause') { st.end = st.pauseAt; st.status = 'done'; }
  return st;
}

// Durée active (ms) : depuis le départ, pauses retirées
export function elapsedMs(st, now) {
  if (!st.start) return 0;
  const to = st.status === 'run' ? now : st.status === 'done' ? st.end : st.pauseAt;
  return Math.max(0, to - st.start - st.paused);
}

// Filtre de Kalman simple sur la position (bruit du mouvement q m/s, bruit de mesure = précision)
function kalman(k, fix, q) {
  const acc = Math.max(1, fix.acc || 1);
  if (!k) return { t: fix.t, lat: fix.lat, lng: fix.lng, v: acc * acc };
  const out = { ...k };
  const dt = fix.t - k.t;
  if (dt > 0) { out.v += (dt * q * q) / 1000; out.t = fix.t; }
  const g = out.v / (out.v + acc * acc);
  out.lat += g * (fix.lat - out.lat);
  out.lng += g * (fix.lng - out.lng);
  out.v *= 1 - g;
  return out;
}

// Un point GPS reçu : { t, lat, lng, acc, alt?, altAcc? }. Renvoie ce qu'on en a fait :
// 'idle' (pas en course), 'acc' (trop imprécis), 'old' (pas plus récent), 'jump' (saut), 'still' (pas bougé),
// 'first' (premier point du tronçon), 'ok' (ajouté au tracé), 'gap' (ajouté après un trou).
export function addFix(st, fix, opts = {}) {
  const o = { ...TRACK_DEFAULTS, ...opts };
  if (!fix || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lng) || !Number.isFinite(fix.t)) return 'bad';
  st.raw = { t: fix.t, lat: fix.lat, lng: fix.lng, acc: Number.isFinite(fix.acc) ? fix.acc : null };
  if (st.status !== 'run') return 'idle';
  if (!(fix.acc <= o.maxAcc)) return 'acc';
  if (fix.t < st.start) return 'old';
  const ok = st.ok;
  if (ok) {
    const dt = (fix.t - ok.t) / 1000;
    if (dt <= 0) return 'old';
    if (dist(ok, fix) / dt > o.maxSpeed) return 'jump';
  }
  st.ok = { t: fix.t, lat: fix.lat, lng: fix.lng };
  st.kal = kalman(st.kal, fix, o.q);
  const alt = Number.isFinite(fix.alt) && !(fix.altAcc > 30) ? Math.round(fix.alt * 10) / 10 : null;
  // mesures gardées telles quelles : le bilan les lisse sans retard (stats.js, smoothFixes)
  (st.fx = st.fx || []).push([fix.t, round6(fix.lat), round6(fix.lng), alt, Math.round(Math.max(1, fix.acc || 1)), st.seg]);
  const last = st.pts[st.pts.length - 1];
  const here = { lat: st.kal.lat, lng: st.kal.lng };
  if (!last || last[P.s] !== st.seg) {
    st.pts.push([fix.t, round6(here.lat), round6(here.lng), alt, st.dist, st.mov, st.seg]);
    return 'first';
  }
  const dt = fix.t - last[P.t];
  if (dt <= 0) return 'old';
  const dd = dist({ lat: last[P.lat], lng: last[P.lng] }, here);
  if (dd < o.minStep) return 'still';
  st.dist += dd;
  if (dd / (dt / 1000) >= o.moveSpeed) st.mov += dt;
  st.pts.push([fix.t, round6(here.lat), round6(here.lng), alt, round1(st.dist), st.mov, st.seg]);
  if (dt > o.gap) { st.gaps += 1; return 'gap'; }
  return 'ok';
}
const round6 = (x) => Math.round(x * 1e6) / 1e6;
const round1 = (x) => Math.round(x * 10) / 10;

// Ce que montre l'écran en direct
export function liveStats(st, now, { window = 30000, minDist = 15 } = {}) {
  const el = elapsedMs(st, now);
  const pts = st.pts, last = pts[pts.length - 1];
  let pace = null;
  if (st.status === 'run' && last && last[P.s] === st.seg && now - last[P.t] < 15000) {
    // allure du moment : sur les dernières secondes du tronçon en cours
    let i = pts.length - 1;
    while (i > 0 && pts[i - 1][P.s] === st.seg && last[P.t] - pts[i - 1][P.t] <= window) i--;
    const dd = last[P.d] - pts[i][P.d], dt = (last[P.t] - pts[i][P.t]) / 1000;
    if (dd >= minDist && dt > 0) pace = (dt / dd) * 1000;
  }
  const km = st.dist / 1000;
  return {
    status: st.status, elapsed: Math.round(el / 1000), moving: Math.round(st.mov / 1000), dist: st.dist,
    pace, avgPace: km >= 0.05 && st.mov > 0 ? st.mov / 1000 / km : null,
    acc: st.raw ? st.raw.acc : null, fixAge: st.raw ? now - st.raw.t : null,
    pos: st.raw ? { lat: st.raw.lat, lng: st.raw.lng } : null,
  };
}

// Qualité du signal pour l'écran : 'none' | 'weak' | 'ok' | 'good'
export function gpsLevel(acc, age) {
  if (acc == null || !(age < 20000)) return 'none';
  if (acc <= 12) return 'good';
  if (acc <= TRACK_DEFAULTS.maxAcc) return 'ok';
  return 'weak';
}

// Kilomètre franchi depuis la dernière annonce ? Renvoie le numéro du kilomètre, ou 0.
export function kmCrossed(st) {
  const k = Math.floor(st.dist / 1000);
  if (k > (st.km || 0)) { st.km = k; return k; }
  return 0;
}
