// L'ensemble des courses enregistrées : records, totaux de la semaine, courses d'un jour.
// Fonctions pures ; les fiches viennent du stockage (clés course:<id>).

import { EFFORTS } from './stats.js';

export const RUN_KEY = 'course:';

// Fiche valide ? (lue depuis le stockage, donc venue d'ailleurs)
export function validRun(r) {
  return !!(r && typeof r === 'object' && typeof r.id === 'string' && Number.isFinite(r.start) && r.dist >= 0 && r.dist < 1e6);
}

export function sortRuns(runs) { return [...runs].sort((a, b) => b.start - a.start); }

// Records : pour chaque distance de référence, le meilleur temps (et sa course) ; la plus longue course
export function records(runs) {
  const out = {};
  for (const ef of EFFORTS) {
    let best = null;
    for (const r of runs) {
      const t = r.best && r.best[ef.k];
      if (t > 0 && (!best || t < best.t)) best = { t, id: r.id, start: r.start };
    }
    if (best) out[ef.k] = best;
  }
  let far = null;
  for (const r of runs) if (r.dist > 0 && (!far || r.dist > far.d)) far = { d: r.dist, id: r.id, start: r.start };
  if (far) out.longest = far;
  return out;
}

// Records battus par une course (comparée aux autres)
export function newRecords(run, others) {
  const prev = records(others.filter((r) => r.id !== run.id)), out = [];
  for (const ef of EFFORTS) {
    const t = run.best && run.best[ef.k];
    if (t > 0 && (!prev[ef.k] || t < prev[ef.k].t)) out.push(ef.k);
  }
  if (others.length && run.dist > 0 && (!prev.longest || run.dist > prev.longest.d)) out.push('longest');
  return out;
}

// Lundi 0 h de la semaine d'une date (heure locale)
export function mondayMs(t) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

// Totaux d'une semaine : { n, dist, mov }
export function weekTotals(runs, t) {
  const from = mondayMs(t), to = from + 7 * 86400000;
  let n = 0, d = 0, m = 0;
  for (const r of runs) if (r.start >= from && r.start < to) { n++; d += r.dist; m += r.mov || 0; }
  return { n, dist: d, mov: m };
}

// Distance des `count` dernières semaines (la plus ancienne d'abord), pour le petit graphique
export function weeksDist(runs, t, count = 8) {
  const out = [];
  const cur = mondayMs(t);
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(cur); d.setDate(d.getDate() - 7 * i);
    out.push({ from: d.getTime(), dist: weekTotals(runs, d.getTime()).dist });
  }
  return out;
}

// « 2026-12-16 » (jour local) d'un instant
export function dayKey(t) {
  const d = new Date(t);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// Calories des courses d'un jour, par sport : { course: 410, marche: 120 }
export function dayKcal(runs, day) {
  const out = {};
  for (const r of runs) if (dayKey(r.start) === day && r.kcal > 0) out[r.sp] = (out[r.sp] || 0) + r.kcal;
  return out;
}
