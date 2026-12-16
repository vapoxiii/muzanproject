// Données d'Apple Santé / Health Connect → données de l'app. Fonctions pures.
//
// Un entraînement de la montre (Apple Watch, ou toute app qui écrit dans Santé) devient :
//  - une course (partie Course) si c'est une course ou une marche, avec son tracé s'il y en a un ;
//  - sinon des calories du jour sur le sport correspondant du catalogue (ou la musculation).
// Les noms viennent du greffon capacitor-health : HealthKit (« running », « traditionalStrengthTraining »…)
// ou Health Connect (« RUNNING », « STRENGTH_TRAINING »…) ; on les compare en minuscules, sans « _ ».

import { fromRoute, splits, bestEfforts, runKcal, gainSeries, thin } from '../run/stats.js';
import { encodePath, encodeInts } from '../run/geo.js';
import { P } from '../run/track.js';

// type d'entraînement → id de sport du catalogue (src/training/sports.js) ; 'muscu' = la musculation
const TYPES = {
  running: 'course', runningtreadmill: 'tapis', wheelchairrunpace: 'course', trackandfield: 'athletisme',
  walking: 'marche', wheelchairwalkpace: 'marche', hiking: 'randonnee',
  cycling: 'velo-route', biking: 'velo-route', bikingstationary: 'velo-appart', handcycling: 'velo-route',
  swimming: 'natation', swimmingpool: 'natation', swimmingopenwater: 'eau-libre', waterfitness: 'aquagym', waterpolo: 'water-polo',
  traditionalstrengthtraining: 'muscu', functionalstrengthtraining: 'muscu', strengthtraining: 'muscu', weightlifting: 'muscu',
  coretraining: 'renfo', calisthenics: 'street-workout',
  highintensityintervaltraining: 'hiit', crosstraining: 'cross-training', mixedcardio: 'cross-training', mixedmetaboliccardiotraining: 'cross-training', bootcamp: 'boot-camp',
  elliptical: 'elliptique', rowing: 'rameur', rowingmachine: 'rameur', stairclimbing: 'stepper', stairs: 'stepper', stairclimbingmachine: 'stepper', steptraining: 'step', jumprope: 'corde-sauter',
  yoga: 'yoga', pilates: 'pilates', flexibility: 'stretching', cooldown: 'stretching', preparationandrecovery: 'mobilite', mindandbody: 'yoga', taichi: 'tai-chi', barre: 'barre-sol', stretching: 'stretching',
  boxing: 'boxe', kickboxing: 'kickboxing', martialarts: 'mma', wrestling: 'lutte', fencing: 'escrime',
  soccer: 'football', footballsoccer: 'football', americanfootball: 'foot-us', footballamerican: 'foot-us', basketball: 'basket', handball: 'handball', volleyball: 'volley', rugby: 'rugby', hockey: 'hockey-glace', icehockey: 'hockey-glace', baseball: 'baseball', softball: 'softball', cricket: 'cricket',
  tennis: 'tennis', badminton: 'badminton', squash: 'squash', tabletennis: 'tennis-table', pickleball: 'pickleball', racquetball: 'squash',
  climbing: 'escalade-salle', rockclimbing: 'escalade-salle', golf: 'golf', equestriansports: 'equitation',
  dance: 'danse-fitness', cardiodance: 'danse-fitness', danceinspiredtraining: 'danse-fitness', socialdance: 'danse-salon', dancing: 'danse-fitness',
  downhillskiing: 'ski-alpin', skiing: 'ski-alpin', snowboarding: 'snowboard', crosscountryskiing: 'ski-fond', skatingsports: 'roller', skating: 'roller', iceskating: 'patinage', rollerskating: 'roller',
  surfingsports: 'surf', surfing: 'surf', paddlesports: 'paddle', paddling: 'paddle', sailing: 'voile', gymnastics: 'gym-artistique',
};
// Ce qui va dans la partie Course (avec la distance et, s'il y en a un, le tracé)
const RUN_LIKE = new Set(['course', 'marche', 'randonnee', 'athletisme']);

export function workoutSport(type) {
  const k = String(type || '').toLowerCase().replace(/[^a-z]/g, '');
  return TYPES[k] || 'autre-montre';
}
export const OTHER_NAME = 'Entraînement (montre)';

const toMs = (v) => { const t = typeof v === 'number' ? v : Date.parse(v); return Number.isFinite(t) ? t : null; };
const num = (v) => (Number.isFinite(+v) ? +v : 0);

// Entraînement du greffon → forme de l'app (null si inutilisable)
export function normWorkout(w) {
  if (!w || typeof w !== 'object') return null;
  const start = toMs(w.startDate), end = toMs(w.endDate);
  if (start == null || end == null || end < start) return null;
  const hr = Array.isArray(w.heartRate) ? w.heartRate.map((h) => num(h && h.bpm)).filter((b) => b > 30 && b < 240) : [];
  const route = Array.isArray(w.route) ? w.route.map((r) => ({ lat: +r.lat, lng: +r.lng, t: toMs(r.timestamp), alt: Number.isFinite(+r.alt) ? +r.alt : null }))
    .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng) && r.t != null && Math.abs(r.lat) <= 90 && Math.abs(r.lng) <= 180) : [];
  route.sort((a, b) => a.t - b.t);
  const sp = workoutSport(w.workoutType);
  return {
    id: String(w.id || start).replace(/[^A-Za-z0-9-]/g, '').slice(0, 64) || String(start),
    type: String(w.workoutType || ''), sp, start, end,
    dur: Math.max(0, Math.round(num(w.duration) || (end - start) / 1000)),
    dist: Math.max(0, Math.round(num(w.distance))), kcal: Math.max(0, Math.round(num(w.calories))), steps: Math.max(0, Math.round(num(w.steps))),
    dev: String(w.sourceName || '').slice(0, 40), bundle: String(w.sourceBundleId || ''),
    hr: hr.length ? { avg: Math.round(hr.reduce((a, b) => a + b, 0) / hr.length), max: Math.max(...hr) } : null,
    route,
  };
}
export const isRunLike = (w) => RUN_LIKE.has(w.sp) && (w.dist >= 200 || w.route.length >= 2);

// Course (fiche de la partie Course) faite d'un entraînement de la montre
export function workoutRun(w, { weight = null, name = '' } = {}) {
  const pts = w.route.length >= 2 ? fromRoute(w.route) : [];
  const hasPath = pts.length >= 2;
  const dist = w.dist || (hasPath ? Math.round(pts[pts.length - 1][P.d]) : 0);
  const mov = hasPath ? Math.round(pts[pts.length - 1][P.m] / 1000) || w.dur : w.dur;
  const gains = hasPath ? gainSeries(pts) : [];
  const gain = gains.length ? Math.round(gains[gains.length - 1]) : 0;
  const kept = hasPath ? thin(pts) : [];
  const segs = [];
  kept.forEach((p, i) => { if (i > 0 && p[P.s] !== kept[i - 1][P.s]) segs.push(i); });
  return {
    v: 1, id: 'hk-' + w.id, sp: w.sp, name: String(name || '').slice(0, 60), src: 'montre', dev: w.dev || 'Apple Watch',
    start: w.start, end: w.end, dist, el: w.dur, mov, gain,
    kcal: w.kcal > 0 ? Math.round(w.kcal / 10) * 10 : runKcal({ dist, mov, gain }, weight),
    splits: hasPath ? splits(pts, gains) : [], best: hasPath ? bestEfforts(pts) : {},
    path: hasPath ? encodePath(kept.map((p) => ({ lat: p[P.lat], lng: p[P.lng] }))) : '',
    ts: hasPath ? encodeInts(kept.map((p) => Math.round((p[P.t] - w.start) / 1000))) : '',
    alt: hasPath && kept.some((p) => p[P.alt] != null) ? encodeInts(kept.map((p) => Math.round(p[P.alt] ?? 0))) : '',
    seg: segs, hr: w.hr || undefined, steps: w.steps || undefined,
  };
}

// Calories du jour venues de la montre (hors courses, qui passent par la partie Course) :
// { 'AAAA-MM-JJ': { sp: { idSport: kcal }, m: kcal (musculation), names: { idSport: nom } } }
export function workoutDays(workouts, dayKey) {
  const out = {};
  for (const w of workouts) {
    if (isRunLike(w) || !(w.kcal > 0)) continue;
    const d = dayKey(w.start), o = (out[d] = out[d] || { sp: {}, m: 0, names: {} });
    if (w.sp === 'muscu') o.m += w.kcal;
    else { o.sp[w.sp] = (o.sp[w.sp] || 0) + w.kcal; if (w.sp === 'autre-montre') o.names[w.sp] = OTHER_NAME; }
  }
  return out;
}

// Applique les calories de la montre à l'activité d'un jour (a, modifiée et renvoyée). a.hk garde ce qui
// vient de la montre : à la synchro suivante on remplace ces valeurs-là, jamais celles saisies à la main.
export function applyWorkoutDay(a, day) {
  a = a || {};
  const prev = a.hk || {};
  a.sp = a.sp || {};
  for (const k in prev) {
    if (k === 'm') { if (a.mk) delete a.mk; if (prev.m === 'on') delete a.m; }
    else if (!(day && day.sp[k])) { delete a.sp[k]; if (a.spn) delete a.spn[k]; }
  }
  const hk = {};
  if (day) {
    for (const k in day.sp) { a.sp[k] = Math.round(day.sp[k] / 10) * 10; hk[k] = 1; if (day.names[k]) { a.spn = a.spn || {}; a.spn[k] = day.names[k]; } }
    if (day.m > 0) { hk.m = a.m && prev.m !== 'on' ? 'mk' : 'on'; a.m = true; a.mk = Math.round(day.m / 10) * 10; }
  }
  if (Object.keys(hk).length) a.hk = hk; else delete a.hk;
  if (!Object.keys(a.sp).length) delete a.sp;
  if (a.spn && !Object.keys(a.spn).length) delete a.spn;
  return a;
}

// Pas et énergie active par jour : réponses de queryAggregated → { 'AAAA-MM-JJ': { s, a } }
export function mergeDays(steps, active, dayKey) {
  const out = {};
  for (const x of steps || []) { const t = toMs(x.startDate); if (t == null) continue; const k = dayKey(t); (out[k] = out[k] || { s: 0, a: 0 }).s += Math.round(num(x.value)); }
  for (const x of active || []) { const t = toMs(x.startDate); if (t == null) continue; const k = dayKey(t); (out[k] = out[k] || { s: 0, a: 0 }).a += Math.round(num(x.value)); }
  return out;
}
