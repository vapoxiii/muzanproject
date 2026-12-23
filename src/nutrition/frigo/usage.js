// Favoris, fréquence et dernière utilisation des aliments, tirés du journal des repas (foodlog).
//
// foodlog : { 'AAAA-MM-JJ': [{ fid, q }] } (04-aliments.js) ; un aliment est favori quand il porte
// fav (04-aliments.js, 07-scanner.js, 09-ia-repas.js, et l'étoile du frigo).
// Une ancienne version d'une recette, ou d'un aliment modifié « à partir d'aujourd'hui », compte pour sa
// version actuelle, comme dans « Mes habitudes » (currentId, src/nutrition/journee.js).

import { currentId } from '../journee.js';

const DAY = 86_400_000;
function dayNumber(d) { return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); }
function keyDayNumber(k) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(k);
  return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY) : null;
}

export function estFavori(f) { return !!(f && f.fav); }

// { [fid]: { n30, n7, total, jours } } : portions notées sur 30 jours, sur 7 jours, en tout ; jours
// depuis la dernière fois (0 = aujourd'hui). Les jours à venir (semaine préparée) ne comptent pas.
export function usages(foodlog, foodlib, now = new Date()) {
  const lib = Array.isArray(foodlib) ? foodlib : [];
  const seen = new Map();
  const current = (id) => { if (!seen.has(id)) seen.set(id, currentId(id, lib)); return seen.get(id); };
  const today = dayNumber(now), out = {};
  for (const [k, list] of Object.entries(foodlog || {})) {
    const dn = keyDayNumber(k);
    if (dn == null || dn > today || !Array.isArray(list)) continue;
    const ago = today - dn;
    for (const e of list) {
      const id = e && current(e.fid);
      if (!id) continue;
      const q = Math.max(0, Number(e.q) || 0);
      if (!q) continue;
      const u = out[id] || (out[id] = { n30: 0, n7: 0, total: 0, jours: Infinity });
      u.total += q;
      if (ago < 30) u.n30 += q;
      if (ago < 7) u.n7 += q;
      if (ago < u.jours) u.jours = ago;
    }
  }
  return out;
}
