// La journée de la Nutrition, sans interface : ce qu'on a mangé, l'objectif du jour, ce qui reste,
// les quantités, la recherche dans Mes aliments, le code-barres déjà connu, la réponse de l'IA à revoir.
// Importé par le code d'origine sous le nom NUT (voir vite.config.js) ; l'interface est dans
// src/legacy/04-aliments.js, 05-calories.js, 07-scanner.js, 09-ia-repas.js, 11-accueil.js.
// Un seul calcul : l'accueil, la Nutrition, l'ajustement de la semaine et l'assistant (src/nutrition/
// assistant.js) lisent tous la journée ici.
//
// Un aliment { id, n, k, p, g, l, u, fav?, bc?, rec?, old?, of? } : valeurs d'UNE portion u (« 100 g », « 1 œuf »),
// g et l à null quand on ne les connaît pas (« à compléter »). old : caché de Mes aliments, gardé pour les jours
// où il a été noté ; of : ancienne version de l'aliment of, gardée pour les jours passés (splitHistory).
// Le journal { 'AAAA-MM-JJ': [{ fid, q, s? }] } : q portions de l'aliment fid, s par créneau de repas (voir plus bas).
// L'activité d'un jour { m, mk, b, n, sp: { idSport: kcal }, spn, run, hk } (05-calories.js).

import { unitAmount, usedIn } from './recettes.js';

export const CAL_BONUS = { m: 250, n: 200, b: 100 };
export const MAX_GRAMS = 5000;            // une quantité au-delà n'a pas de sens pour un repas

const r1 = (x) => Math.round(x * 10) / 10;
const fin = (x) => (typeof x === 'number' && isFinite(x) ? x : null);
function numOf(x) {
  if (typeof x === 'number') return isFinite(x) ? x : null;
  if (typeof x === 'string' && x.trim() !== '') { const n = Number(x.trim().replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : null; }
  return null;
}
export { numOf as parseQty };

// 2,25 ; 150 ; 0,5 (deux décimales au plus, à la française)
export const frNum = (x) => (Math.round(x * 100) / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 });

export function hasMacros(f) { return !!f && f.g != null && f.l != null; }

// ---- Ce qu'on a mangé ----
// Somme exacte des entrées, arrondie à la fin (au kcal et au gramme). Une entrée dont l'aliment est inconnu
// ne compte pas ; miss : entrées sans glucides ni lipides (non comptés, « à compléter »).
export function totals(entries, byId) {
  let k = 0, p = 0, g = 0, l = 0, miss = 0;
  for (const e of entries || []) {
    const f = e && byId(e.fid);
    if (!f) continue;
    const q = Number(e.q) || 0;
    k += (Number(f.k) || 0) * q; p += (Number(f.p) || 0) * q;
    if (hasMacros(f)) { g += f.g * q; l += f.l * q; } else miss++;
  }
  return { k: Math.round(k), p: Math.round(p), g: Math.round(g), l: Math.round(l), miss };
}
// Ce qu'apporte une entrée (non arrondi)
export function entryValues(f, q) {
  const n = Number(q) || 0;
  return { k: (Number(f.k) || 0) * n, p: (Number(f.p) || 0) * n, g: f.g == null ? null : f.g * n, l: f.l == null ? null : f.l * n };
}

// ---- L'objectif du jour ----
const kcalOk = (v) => v > 0 && v < 5000;
// Les calories ajoutées par l'activité du jour. La natation de l'ancien format (n, forfait de 200) ne compte
// pas quand la natation est aussi dans sp (fusion de deux appareils) : la puce n'en montre qu'une.
export function dayBonus(a) {
  a = a || {};
  let t = 0;
  if (a.m) t += kcalOk(a.mk) ? Math.round(a.mk) : CAL_BONUS.m;
  const sp = a.sp && typeof a.sp === 'object' ? a.sp : null;
  if (a.n && !(sp && kcalOk(+sp.natation))) t += CAL_BONUS.n;
  if (a.b) t += CAL_BONUS.b;
  if (sp) for (const k in sp) { const v = +sp[k]; if (kcalOk(v)) t += Math.round(v); }
  return t;
}
export function dayTarget(calbase, act) { return calbase + dayBonus(act); }
// Repères de macros : protéines du profil, lipides 30 % des calories, glucides le reste
export function macroTargets(kcal, protGoal) {
  const p = protGoal, l = Math.round(kcal * 0.30 / 9), g = Math.max(0, Math.round((kcal - p * 4 - l * 9) / 4));
  return { p, g, l };
}

// ---- Quantités ----
// Ce qu'une entrée représente : { v: 180, unit: 'g' } pour une portion mesurable (« 100 g », « pot 150g »,
// « 25 cl »), sinon null (on compte en portions)
export function amountOf(u, q) {
  const a = unitAmount(u);
  return a ? { v: r1((Number(q) || 0) * a.per), unit: a.unit, per: a.per } : null;
}
// « 180 g », « 330 ml », « 1 œuf », « 2 × 1 œuf », « 0,5 × 1 part »
export function qtyLabel(u, q) {
  const a = amountOf(u, q), n = Number(q) || 0;
  if (a) return frNum(a.v) + '\u00a0' + a.unit;
  const unit = String(u || '1 portion');
  return n === 1 ? unit : frNum(n) + ' × ' + unit;
}
// Une quantité tapée (grammes ou millilitres d'une portion mesurable, sinon portions) → portions q.
// null si la saisie n'est pas un nombre positif raisonnable.
export function qtyFromInput(u, v) {
  const x = numOf(v);
  if (x == null || !(x > 0)) return null;
  const a = unitAmount(u);
  if (a) return x > MAX_GRAMS ? null : x / a.per;
  return x > 50 ? null : x;
}
// Des quantités toutes faites pour la fenêtre de quantité : demi-portion, portion, deux portions (en grammes
// pour une portion mesurable), sans doublon, dans l'ordre
export function qtyChips(u) {
  const a = unitAmount(u);
  const qs = [0.5, 1, 1.5, 2];
  const out = [];
  for (const q of qs) {
    const label = a ? frNum(r1(q * a.per)) + '\u00a0' + a.unit : (q === 1 ? '1 portion' : frNum(q) + ' portions');
    if (!out.some((c) => c.q === q)) out.push({ q, label });
  }
  return out;
}

// ---- Mes aliments : ce qu'on propose, la recherche ----
// Les repas de l'IA non gardés (tmp…) et les anciennes versions (old) restent pour l'historique, sans être
// proposés (comme dans le choix des ingrédients d'une recette)
export const isListed = (f) => !!f && !f.old && !String(f.id).startsWith('tmp');
// Sans accents, sans majuscules, œ = oe : « oeuf » trouve « Œuf », « pates » trouve « Pâtes »
export const fold = (s) => String(s ?? '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘ʼ`´]/g, "'");   // l’apostrophe du téléphone = '
// Tous les mots cherchés sont dans le nom, dans n'importe quel ordre (« poulet blanc » → « Blanc de poulet ») ;
// un mot au pluriel trouve aussi le singulier (« sushis » → « Sushi », « gâteaux » → « Gâteau »)
export function matches(name, query) {
  const words = fold(query).split(/[\s,;'’-]+/).filter(Boolean);
  if (!words.length) return true;
  const n = fold(name);
  return words.every((w) => n.includes(w) || (w.length > 3 && /[sx]$/.test(w) && n.includes(w.slice(0, -1))));
}
// La liste du sélecteur. Sans recherche : favoris et habitudes d'abord (les plus notés en 30 jours, puis en tout),
// puis les recettes, puis le reste dans l'ordre de Mes aliments. Avec une recherche : les noms qui commencent par
// la recherche d'abord. use : FRG.usages(foodlog, foodlib) ({ id: { n30, total } }).
export function pickerList(foodlib, query, use = {}, max = 40) {
  const list = (foodlib || []).filter(isListed);
  const q = fold(query).trim();
  if (q) {
    const hit = list.filter((f) => matches(f.n, q));
    const starts = hit.filter((f) => fold(f.n).startsWith(q));
    return [...starts, ...hit.filter((f) => !starts.includes(f))].slice(0, max);
  }
  const score = (f) => { const u = use[f.id]; return u ? (u.n30 || 0) * 1000 + (u.total || 0) : 0; };
  const habit = list.filter((f) => f.fav || score(f) > 0).sort((a, b) => score(b) - score(a) || (b.fav ? 1 : 0) - (a.fav ? 1 : 0));
  const rest = list.filter((f) => !habit.includes(f));
  return [...habit, ...rest.filter((f) => f.rec), ...rest.filter((f) => !f.rec)].slice(0, max);
}
// Ce qu'on décrit est peut-être déjà dans Mes aliments (une recette, un repas habituel) : les aliments dont tous les
// mots sont dans le texte (« j'ai mangé ma bolo maison » → « Bolo maison »), puis ceux dont le nom contient tout le
// texte (« bolo » en tapant). Les plus notés d'abord ; rien sous 3 lettres.
export function suggestFromText(foodlib, text, use = {}, max = 3) {
  const t = fold(text).trim();
  if (t.length < 3) return [];
  const list = (foodlib || []).filter(isListed);
  const score = (f) => { const u = use[f.id]; return u ? (u.n30 || 0) * 1000 + (u.total || 0) : 0; };
  const inText = list.filter((f) => fold(f.n).replace(/[^a-z0-9]/g, '').length >= 3 && matches(t, f.n));
  const inName = list.filter((f) => !inText.includes(f) && matches(f.n, t));
  const by = (a, b) => score(b) - score(a);
  return [...inText.sort(by), ...inName.sort(by)].slice(0, max);
}
// Retirer un aliment de Mes aliments : noté au moins un jour, il reste caché (old) pour que ces jours gardent
// leurs calories ; jamais noté, il part
export function removalPlan(fid, foodlog) { return usedIn(foodlog, fid) ? 'hide' : 'delete'; }

// ---- Les créneaux de repas ----
// Une entrée { fid, q, s? } : q portions en tout ; s, facultatif, ces portions par créneau ({ pdj: 1, din: 0.5 }).
// Ce qui n'est dans aucun créneau (les jours notés avant les créneaux, un téléphone resté à l'ancienne version)
// est « sans créneau » : rien n'est réécrit dans l'historique. Toujours une seule entrée par aliment et par jour
// (la synchronisation fusionne les entrées par aliment, et leurs créneaux clé par clé) ; les totaux, les
// habitudes et l'historique lisent q comme avant.
export const SLOTS = [{ id: 'pdj', n: 'Petit-déjeuner', c: 'Petit-déj', a: 'au petit-déjeuner' }, { id: 'dej', n: 'Déjeuner', c: 'Déjeuner', a: 'au déjeuner' },
  { id: 'col', n: 'Collation', c: 'Collation', a: 'en collation' }, { id: 'din', n: 'Dîner', c: 'Dîner', a: 'au dîner' }];
const SLOT_IDS = new Set(SLOTS.map((x) => x.id));
export const isSlot = (id) => SLOT_IDS.has(id);
export const slotName = (id) => (SLOTS.find((x) => x.id === id) || { n: 'Sans créneau' }).n;
// Le créneau d'une heure : de 5 h à 10 h 30 le petit-déjeuner, puis le déjeuner jusqu'à 15 h, la collation jusqu'à
// 18 h, le dîner jusqu'à minuit ; la nuit, une collation
export function slotOfTime(d = new Date()) {
  const m = d.getHours() * 60 + d.getMinutes();
  return m < 300 ? 'col' : m < 630 ? 'pdj' : m < 900 ? 'dej' : m < 1080 ? 'col' : 'din';
}
const q4 = (x) => Math.round(x * 10000) / 10000;
// Les parts d'une entrée, dans l'ordre du jour, « sans créneau » en dernier : [{ s: 'pdj', q }, { s: null, q }].
// Des créneaux qui dépassent q (un autre téléphone a baissé la quantité sans eux) sont ramenés à q.
export function entryParts(e) {
  if (!e || !(e.q > 0)) return [];
  const raw = e.s && typeof e.s === 'object' && !Array.isArray(e.s) ? e.s : {};
  const got = SLOTS.map((x) => ({ s: x.id, q: Number(raw[x.id]) })).filter((p) => p.q > 0);
  const sum = got.reduce((a, p) => a + p.q, 0), k = sum > e.q ? e.q / sum : 1;
  const parts = got.map((p) => ({ s: p.s, q: q4(p.q * k) }));
  const rest = q4(e.q - parts.reduce((a, p) => a + p.q, 0));
  if (rest > 0.0001) parts.push({ s: null, q: rest });
  return parts;
}
// L'entrée d'un aliment refaite à partir de ses parts ; null s'il n'en reste rien
function fromParts(fid, parts, base) {
  const q = q4(parts.reduce((a, p) => a + (p.q > 0 ? p.q : 0), 0));
  if (!(q > 0)) return null;
  const s = {};
  for (const p of parts) if (p.s && p.q > 0) s[p.s] = q4((s[p.s] || 0) + p.q);
  const e = { ...(base || {}), fid, q };
  if (Object.keys(s).length) e.s = s; else delete e.s;
  return e;
}
// q portions de plus de l'aliment fid dans le créneau slot (null : sans créneau). Rend un nouveau tableau.
export function addToDay(entries, fid, q, slot = null) {
  const arr = (entries || []).slice(), i = arr.findIndex((x) => x && x.fid === fid);
  const add = { s: SLOT_IDS.has(slot) ? slot : null, q: q4(q) };
  if (!(add.q > 0)) return arr;
  if (i < 0) arr.push(fromParts(fid, [add]));
  else arr[i] = fromParts(fid, [...entryParts(arr[i]), add], arr[i]);
  return arr;
}
// La part du créneau slot (null : sans créneau) mise à q portions (0 : retirée), et rangée dans le créneau to
export function setPart(entries, fid, slot, q, to = slot) {
  const arr = (entries || []).slice(), i = arr.findIndex((x) => x && x.fid === fid);
  if (i < 0) return arr;
  const parts = entryParts(arr[i]).filter((p) => p.s !== (slot || null));
  if (q > 0) parts.push({ s: SLOT_IDS.has(to) ? to : null, q: q4(q) });
  const e = fromParts(fid, parts, arr[i]);
  if (e) arr[i] = e; else arr.splice(i, 1);
  return arr;
}
export const partOf = (e, slot) => (entryParts(e).find((p) => p.s === (slot || null)) || { q: 0 }).q;
// La journée par créneau, « sans créneau » d'abord : [{ s, n, rows: [{ fid, q }], k, p, g, l, miss }]
export function dayBySlot(entries, byId) {
  const groups = [null, ...SLOTS.map((x) => x.id)].map((s) => ({ s, rows: [] }));
  for (const e of entries || []) for (const p of entryParts(e)) groups.find((g) => g.s === p.s).rows.push({ fid: e.fid, q: p.q });
  return groups.map((g) => ({ s: g.s, n: slotName(g.s), rows: g.rows, ...totals(g.rows, byId) }));
}

// ---- Modifier un aliment déjà noté ----
// Ce qui change le calcul d'une journée : les valeurs et la portion (q portions de u). Le nom, non.
export function valuesChanged(a, b) {
  const v = (x) => (x === undefined ? null : x);
  return ['k', 'p', 'g', 'l', 'u'].some((x) => v(a && a[x]) !== v(b && b[x]));
}
// Les jours d'avant today ('AAAA-MM-JJ') où l'aliment est noté, du plus ancien au plus récent
export function pastDays(fid, foodlog, today) {
  return Object.keys(foodlog || {}).filter((d) => d < today && Array.isArray(foodlog[d]) && foodlog[d].some((e) => e && e.fid === fid)).sort();
}
// « Seulement à partir d'aujourd'hui » : les jours d'avant today gardent l'ancienne version. Elle devient un
// aliment caché (old, of = l'aliment), vers lequel pointent leurs entrées ; l'aliment garde son id (favori,
// frigo, recettes, code-barres) et prend les nouvelles valeurs. Rend { snap, days: { jour: entrées } } :
// la copie à ajouter à Mes aliments et les jours à réécrire ; rien n'est modifié ici.
export function splitHistory(food, foodlog, today, newId) {
  const snap = { ...food, id: newId, old: 1, of: food.id };
  delete snap.fav;
  const days = {};
  for (const d of pastDays(food.id, foodlog, today)) days[d] = foodlog[d].map((e) => (e && e.fid === food.id ? { ...e, fid: newId } : e));
  return { snap, days };
}
// L'aliment qui compte à la place d'une ancienne version (habitudes, fréquence) : la version actuelle d'une
// recette (même rec), l'aliment d'une version gardée pour l'historique (of) ; null si plus rien ne la remplace.
export function currentId(id, foodlib) {
  const lib = Array.isArray(foodlib) ? foodlib : [];
  const f = lib.find((x) => x && x.id === id);
  if (!f) return null;
  if (!f.old) return id;
  if (f.of) { const g = lib.find((x) => x && x.id === f.of); return g && !g.old ? g.id : null; }
  const n = f.rec && lib.find((x) => x.rec === f.rec && !x.old);
  return n ? n.id : null;
}

// ---- Code-barres déjà connu ----
// Valeurs pour 100 g (ou 100 ml) d'un aliment à portion mesurable ; null sinon
export function per100(f) {
  const a = f && unitAmount(f.u);
  if (!a) return null;
  const m = 100 / a.per;
  return { k: (Number(f.k) || 0) * m, p: (Number(f.p) || 0) * m, g: f.g == null ? null : f.g * m, l: f.l == null ? null : f.l * m, unit: a.unit };
}
// L'aliment de Mes aliments qui porte ce code-barres : celui « pour 100 g » d'abord, sinon le plus récent.
// (les anciennes versions de l'app créaient un aliment par quantité : « Skyr · 150 g », « Skyr · 300 g »)
export function byBarcode(foodlib, code) {
  const c = String(code || '');
  if (!c) return null;
  const all = (foodlib || []).filter((f) => f && !f.old && String(f.bc || '') === c && unitAmount(f.u));
  if (!all.length) return null;
  const cent = all.find((f) => unitAmount(f.u).per === 100);
  if (cent) return cent;
  return all.slice().sort((a, b) => String(b.id).localeCompare(String(a.id)))[0];
}

// Un aliment du catalogue Ciqual déjà dans Mes aliments (son code Ciqual, ciq : src/nutrition/catalogue.js)
export function byCiqual(foodlib, code) {
  const c = String(code ?? '');
  if (!c) return null;
  return (foodlib || []).find((f) => f && !f.old && !f.rec && String(f.ciq ?? '') === c && unitAmount(f.u)) || null;
}
// Les codes Ciqual déjà dans Mes aliments : le catalogue ne les propose plus (ils sont dans la liste)
export function ciqualCodes(foodlib) {
  return new Set((foodlib || []).filter((f) => f && !f.old && f.ciq != null).map((f) => String(f.ciq)));
}

// ---- Un produit scanné en double ----
// Le même code-barres scanné sur deux téléphones hors connexion donne deux aliments « pour 100 g » (ou
// 100 ml), réunis par la synchronisation (de même pour un aliment du catalogue Ciqual choisi sur les deux, par
// son code). Ils se fondent en un : on garde celui qui a ses glucides et
// lipides, sinon le plus ancien (la même règle sur chaque téléphone, qui arrivent au même résultat).
// L'autre est caché (old, of = celui qu'on garde), jamais effacé : ses jours gardent leurs calories ; s'il a
// les mêmes valeurs, ses entrées passent sur celui qu'on garde (une seule ligne par jour). Favori gardé.
// Rend { foodlib, foodlog } (nouveaux objets) quand il y a eu une fusion, null sinon.
const PER100 = new Set(['100 g', '100 ml']);
const idAge = (id) => { const m = /^c(\d+)$/.exec(String(id)); return m ? Number(m[1]) : Infinity; };
const sameValues = (a, b) => ['k', 'p', 'g', 'l', 'u'].every((x) => (a[x] ?? null) === (b[x] ?? null));
export function mergeScanned(foodlib, foodlog) {
  const lib = Array.isArray(foodlib) ? foodlib : [];
  const groups = new Map();
  for (const f of lib) {
    const src = !f ? '' : f.bc ? 'bc:' + String(f.bc).trim() : f.ciq != null && String(f.ciq).trim() ? 'ciq:' + String(f.ciq).trim() : '';
    if (!src || !isListed(f) || f.rec || !PER100.has(String(f.u).trim())) continue;
    const k = src + '|' + String(f.u).trim();
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(f);
  }
  const hide = new Map(), move = new Map(), fav = new Set();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => (hasMacros(b) - hasMacros(a)) || (idAge(a.id) - idAge(b.id)) || String(a.id).localeCompare(String(b.id)));
    const keep = g[0];
    for (const d of g.slice(1)) {
      hide.set(d.id, keep.id);
      if (sameValues(d, keep)) move.set(d.id, keep.id);
      if (d.fav) fav.add(keep.id);
    }
  }
  if (!hide.size) return null;
  const outLib = lib.map((f) => {
    if (!f) return f;
    if (hide.has(f.id)) { const c = { ...f, old: 1, of: hide.get(f.id) }; delete c.fav; return c; }
    if (fav.has(f.id) && !f.fav) return { ...f, fav: 1 };
    return f;
  });
  const outLog = {};
  for (const [d, list] of Object.entries(foodlog || {})) {
    if (!Array.isArray(list) || !list.some((e) => e && move.has(e.fid))) { outLog[d] = list; continue; }
    let day = [];
    for (const e of list) {
      const fid = e && move.has(e.fid) ? move.get(e.fid) : e && e.fid;
      if (e && day.some((x) => x && x.fid === fid)) { for (const p of entryParts(e)) day = addToDay(day, fid, p.q, p.s); }   // créneaux gardés
      else day.push(e && fid !== e.fid ? { ...e, fid } : e);
    }
    outLog[d] = day;
  }
  return { foodlib: outLib, foodlog: outLog };
}

// ---- La réponse de l'IA à revoir (photo ou description) ----
// Deux formats :
//   { nom, aliments: [{ n, sur, donne?, q, options: [{ l, k, p, gluc, lip }], slider? }] }   (photo, description)
//   { nom, base_kcal, base_prot, base_gluc, base_lip, questions: [{ id, q, options, slider }] } (ancienne description)
// Rend { nom, base: { k, p, g, l, known }, items: [{ id, n, q, sur, donne, options, slider, def }] } ;
// def : l'option choisie d'office (celle du milieu, ou celle de la quantité donnée), null si aucun aliment.
export function aiReview(parsed, { max = 8 } = {}) {
  const P = parsed && typeof parsed === 'object' ? parsed : {};
  const nom = String(P.nom || '').trim();
  const opt = (o) => o && typeof o === 'object' && typeof o.l === 'string' && o.l.trim();
  if (Array.isArray(P.aliments)) {
    const items = P.aliments
      .filter((x) => x && typeof x.n === 'string' && x.n.trim() && Array.isArray(x.options) && x.options.filter(opt).length)
      .slice(0, max)
      .map((x, i) => {
        const options = x.options.filter(opt);
        const given = x.donne === true;
        let def = Math.floor((options.length - 1) / 2);
        if (given && Number.isInteger(x.choix) && x.choix >= 0 && x.choix < options.length) def = x.choix;
        return { id: 'a' + (i + 1), n: x.n.trim(), q: typeof x.q === 'string' && x.q.trim() ? x.q.trim() : 'Quelle quantité ?',
          sur: x.sur !== false, donne: given, options, slider: x.slider && typeof x.slider === 'object' ? x.slider : null, def };
      });
    return { nom, base: { k: 0, p: 0, g: 0, l: 0, known: false }, items };
  }
  const items = (Array.isArray(P.questions) ? P.questions : []).filter((x) => x && Array.isArray(x.options) && x.options.filter(opt).length)
    .slice(0, max).map((x, i) => {
      const options = x.options.filter(opt);
      return { id: typeof x.id === 'string' && x.id ? x.id : 'q' + (i + 1), n: '', q: typeof x.q === 'string' ? x.q : 'Quelle quantité ?',
        sur: true, donne: false, options, slider: x.slider && typeof x.slider === 'object' ? x.slider : null, def: Math.floor((options.length - 1) / 2) };
    });
  const b = (k) => fin(Number(P[k])) ?? 0;
  return { nom, base: { k: b('base_kcal'), p: b('base_prot'), g: b('base_gluc'), l: b('base_lip'), known: P.base_gluc != null || P.base_lip != null }, items };
}
