// L'assistant nutritionnel « Parler à Ren » : ce qui ne demande jamais l'IA (lot 5). L'écran est dans
// src/nutrition/parler.js (première version, sans IA, architecture validée).
//
//   dayContext   la journée telle que Grind la calcule (objectif, mangé, reste, macros, repas, activité) ;
//                c'est la seule source des chiffres de l'assistant, même quand l'IA rédige la réponse
//   localAnswer  les questions dont la réponse est déjà sur le téléphone (ce qui reste en kcal ou en
//                protéines, le bilan du jour, l'activité comptée) : aucun appel, aucune analyse du quota
//   foodAnswer   « combien de protéines dans 200 g de poulet ? » : les valeurs d'un aliment de Mes aliments
//   parseAdd     « Ajoute 200 g de poulet et 150 g de riz » → des aliments de Mes aliments et leurs quantités
//   originalOf   les mots tapés d'un aliment non trouvé, avec leurs accents
//   planAdd      une action préparée et vérifiée, à montrer avant confirmation (rien n'est écrit ici)
//   applyPlan    le journal après confirmation (un nouvel objet ; l'app l'enregistre comme d'habitude)
//   aiContext    ce qui partirait à l'IA quand elle est nécessaire : le strict utile du jour, jamais le
//                poids, les mesures ni les photos
//
// Une donnée absente reste absente : l'assistant dit « je ne sais pas » plutôt que d'inventer.

import * as N from './journee.js';
import { unitAmount } from './recettes.js';

const r1 = (x) => Math.round(x * 10) / 10;
const nf = (x) => Math.round(x).toLocaleString('fr-FR');
const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ---- La journée ----
export function dayContext({ date, foodlog = {}, foodlib = [], dayact = {}, calbase, protGoal }) {
  const lib = new Map((foodlib || []).filter(Boolean).map((f) => [f.id, f]));
  const byId = (id) => lib.get(id);
  const entries = (foodlog && foodlog[date]) || [];
  const t = N.totals(entries, byId);
  const act = (dayact && dayact[date]) || {};
  const target = N.dayTarget(calbase, act);
  const mt = N.macroTargets(target, protGoal);
  const meals = entries.map((e) => {
    const f = e && byId(e.fid); if (!f) return null;
    const v = N.entryValues(f, e.q);
    return { fid: f.id, n: f.n, qty: N.qtyLabel(f.u, e.q), k: Math.round(v.k), p: r1(v.p), g: v.g == null ? null : r1(v.g), l: v.l == null ? null : r1(v.l) };
  }).filter(Boolean);
  const mac = (eaten, tgt) => ({ eaten, target: tgt, left: tgt - eaten });
  // par créneau de repas (« sans créneau » : ce qui a été noté avant les créneaux)
  const slots = N.dayBySlot(entries, byId).filter((g) => g.s || g.rows.length).map((g) => ({ s: g.s, n: g.n, k: g.k, p: g.p }));
  return { date, target, bonus: N.dayBonus(act), eaten: t.k, left: target - t.k,
    macros: { p: mac(t.p, mt.p), g: mac(t.g, mt.g), l: mac(t.l, mt.l) }, incomplete: t.miss, meals, slots };
}

// ---- Les réponses déjà sur le téléphone ----
// Rend { intent, text, card } ou null (il faut l'IA : proposer un dîner, préparer trois jours, expliquer
// une habitude…). card : de quoi dessiner une carte (reste, bilan) sans rien recalculer.
const has = (t, re) => re.test(t);
export function localAnswer(question, ctx) {
  const t = N.fold(question);
  if (!t.trim() || !ctx) return null;
  const asksLeft = has(t, /\b(reste|restant|restent|manque|encore|combien|plus)\b/);
  const remains = has(t, /\b(reste|restant|restent|manque|encore)\b/);
  // par repas : « combien de calories au dîner ? », « comment se répartissent mes repas ? »
  const slots = ctx.slots || [];
  const pct = (k) => (ctx.eaten > 0 ? Math.round((k / ctx.eaten) * 100) : 0);
  if (!remains && slots.length && has(t, /\b(repartition|repartis|repartissent|repartir|par repas|chaque repas)\b/)) {
    const named = slots.filter((x) => x.s);
    const text = ctx.eaten > 0 ? 'Aujourd’hui : ' + named.map((x) => `${x.n.toLowerCase()} ${nf(x.k)} kcal`).join(', ') + (slots.some((x) => !x.s) ? `, sans créneau ${nf(slots.find((x) => !x.s).k)} kcal` : '') + '.' : 'Rien de noté pour l’instant.';
    return { intent: 'repartition', text, card: { type: 'slots', eaten: ctx.eaten, slots } };
  }
  const SLOT_RE = [['pdj', /\b(petit[ -]?dej(euner)?|matin)\b/], ['dej', /\b(dejeuner|midi)\b/], ['col', /\b(collation|gouter|en-cas)\b/], ['din', /\b(diner|soir)\b/]];
  const which = SLOT_RE.find(([, re]) => re.test(t));
  // (« pourquoi je dépasse souvent le soir ? » porte sur plusieurs jours : ce n'est pas une réponse du jour)
  if (!remains && which && !has(t, /\b(pourquoi|souvent|toujours|habitude)\b/) && has(t, /\b(calorie|calories|kcal|mange|proteine|proteines|combien)\b/)) {
    const x = slots.find((g) => g.s === which[0]) || { n: N.slotName(which[0]), k: 0, p: 0 };
    const where = N.SLOTS.find((g) => g.id === which[0]).a;
    const text = x.k > 0 ? `${cap(where)} : ${nf(x.k)} kcal et ${nf(x.p)} g de protéines, ${pct(x.k)} % de ce que tu as mangé aujourd’hui.` : `Rien de noté ${where} aujourd’hui.`;
    return { intent: 'creneau', text, card: x.k > 0 ? { type: 'slots', eaten: ctx.eaten, slots } : null };
  }
  const macro = (k, name) => {
    const m = ctx.macros[k];
    if (m.left > 0) return { intent: 'reste_' + k, text: `Il te reste ${nf(m.left)} g de ${name} : ${nf(m.eaten)} g sur ${nf(m.target)}.`, card: { type: 'reste', k, ...m } };
    return { intent: 'reste_' + k, text: `Objectif de ${name} atteint : ${nf(m.eaten)} g sur ${nf(m.target)}.`, card: { type: 'reste', k, ...m } };
  };
  if (has(t, /proteine/) && asksLeft) return macro('p', 'protéines');
  if (has(t, /glucide/) && asksLeft) return macro('g', 'glucides');
  if (has(t, /lipide|graisse/) && asksLeft) return macro('l', 'lipides');
  if (has(t, /(bilan|resume|analyse|point)\b.*\b(jour|journee|aujourd)/) || has(t, /\b(ma journee|aujourd'?hui)\b.*\b(bilan|resume)\b/)) {
    const m = ctx.macros, n = ctx.meals.length;
    const head = ctx.left >= 0 ? `${nf(ctx.eaten)} kcal sur ${nf(ctx.target)}, il en reste ${nf(ctx.left)}.` : `${nf(ctx.eaten)} kcal sur ${nf(ctx.target)}, ${nf(-ctx.left)} au-dessus.`;
    const macs = `Protéines ${nf(m.p.eaten)} / ${nf(m.p.target)} g, glucides ${nf(m.g.eaten)} / ${nf(m.g.target)} g, lipides ${nf(m.l.eaten)} / ${nf(m.l.target)} g.`;
    const meals = n ? `${n} aliment${n > 1 ? 's' : ''} noté${n > 1 ? 's' : ''}${ctx.incomplete ? `, dont ${ctx.incomplete} sans glucides ni lipides` : ''}.` : 'Rien de noté pour l’instant.';
    return { intent: 'bilan', text: `Aujourd’hui : ${head} ${macs} ${meals}`, card: { type: 'bilan', ...ctx }, more: true };
  }
  if (has(t, /\b(calorie|calories|kcal)\b/) && (asksLeft || has(t, /\bmanger\b/))) {
    const text = ctx.left >= 0 ? `Il te reste ${nf(ctx.left)} kcal : ${nf(ctx.eaten)} sur ${nf(ctx.target)}.` : `Objectif dépassé de ${nf(-ctx.left)} kcal : ${nf(ctx.eaten)} sur ${nf(ctx.target)}.`;
    return { intent: 'reste_kcal', text, card: { type: 'reste', k: 'kcal', eaten: ctx.eaten, target: ctx.target, left: ctx.left } };
  }
  if (has(t, /\b(activite|sport|entrainement|seance|bonus|depense)\b/) && has(t, /\b(compte|comptee|pris|prise|ajoute|objectif|bonus)\b/)) {
    return { intent: 'activite', text: ctx.bonus ? `Ton activité ajoute ${nf(ctx.bonus)} kcal à ton objectif aujourd’hui.` : 'Aucune activité n’est comptée aujourd’hui : ton objectif est ta base au repos.', card: null };
  }
  return null;
}

// ---- « Ajoute 200 g de poulet et 150 g de riz à mon déjeuner » ----
const WORDS = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, demi: 0.5, 'demie': 0.5 };
const SLOTS = { 'petit dejeuner': 'petit-déjeuner', 'petit-dejeuner': 'petit-déjeuner', dejeuner: 'déjeuner', diner: 'dîner', gouter: 'goûter', collation: 'collation', midi: 'déjeuner', soir: 'dîner' };
// Le meilleur aliment de la liste pour un nom tapé : tous les mots tapés dans son nom, sinon tous ses mots
// dans le texte ; le plus noté, puis le nom le plus court (le plus simple)
function bestFood(foodlib, name, use, unit) {
  // une quantité en grammes (ou ml) ne va qu'à un aliment dont la portion se mesure pareil
  const list = (foodlib || []).filter((f) => N.isListed(f) && (!unit || (unitAmount(f.u) || {}).unit === unit));
  const score = (f) => { const u = use && use[f.id]; return u ? (u.n30 || 0) * 1000 + (u.total || 0) : 0; };
  const pick = (arr) => arr.sort((a, b) => score(b) - score(a) || String(a.n).length - String(b.n).length)[0] || null;
  return pick(list.filter((f) => N.matches(f.n, name))) || pick(list.filter((f) => N.fold(f.n).length >= 3 && N.matches(name, f.n)));
}
export { bestFood as findFood };

// « Combien de protéines dans 200 g de poulet ? », « … dans mon bowl ? » : les valeurs d'un aliment de
// Mes aliments, calculées par Grind. null si la question ne porte pas sur un aliment connu.
const g1 = (x) => (Math.round(x * 10) / 10).toLocaleString('fr-FR');
export function foodAnswer(question, foodlib, use = {}) {
  const t = N.fold(question).replace(/[?.!]+$/, '').trim();
  const m = t.match(/\b(?:dans|pour|en)\s+(?:(\d+(?:[.,]\d+)?|un|une|deux|trois|quatre|cinq|demi|demie)\s*(kg|g|gr|grammes?|ml|cl|l)?\s+(?:de |d'|des |du )?|(?:mon |ma |mes |le |la |les |l'))(.+)$/);
  if (!m) return null;
  let n = m[1] ? (WORDS[m[1]] ?? parseFloat(m[1].replace(',', '.'))) : 1;
  let unit = m[2] ? m[2].toLowerCase() : null;
  if (unit === 'kg') { n *= 1000; unit = 'g'; } else if (unit && unit.startsWith('g')) unit = 'g';
  else if (unit === 'cl') { n *= 10; unit = 'ml'; } else if (unit === 'l') { n *= 1000; unit = 'ml'; }
  const f = bestFood(foodlib, m[3].replace(/^(?:de |d'|des |du |la |le |l')/, '').trim(), use, unit);
  if (!f || !(n > 0)) return null;
  const a = unitAmount(f.u);
  if (unit && (!a || a.unit !== unit)) return null;
  const q = unit ? n / a.per : n, v = N.entryValues(f, q);
  const macs = v.g != null && v.l != null ? `${g1(v.p)} g de protéines, ${g1(v.g)} g de glucides et ${g1(v.l)} g de lipides` : `${g1(v.p)} g de protéines (glucides et lipides à compléter)`;
  return { intent: 'valeurs', text: `${f.n}, ${N.qtyLabel(f.u, q)} : ${nf(v.k)} kcal, ${macs}.`, card: null, fid: f.id };
}

export function parseAdd(text, foodlib, use = {}) {
  let t = N.fold(text).replace(/[.!?]+$/, '').trim();
  // (« ok, », « alors » en tête ne changent rien ; « j'ai pris », « je viens de boire » valent « j'ai mangé »)
  t = t.replace(/^(?:(?:ok|oui|bon|alors|et|stp|d'accord|s'il te plait)[\s,!.]+)+/, '');
  const m0 = t.match(/^(?:peux-tu |tu peux )?(ajoute|ajouter|note|noter|mets|mettre|enregistre|enregistrer|j'?ai (?:mange|pris|bu)|je viens de (?:manger|prendre|boire))\s+(.*)$/);
  if (!m0) return null;
  t = m0[2];
  let slot = null;
  const ms = t.match(/\s+(?:a|au|pour|dans)\s+(?:mon |ma |le |la )?(petit[ -]dejeuner|dejeuner|diner|gouter|collation|midi|soir)\b.*$/);
  if (ms) { slot = SLOTS[ms[1]] || null; t = t.slice(0, ms.index); }
  const parts = t.split(/\s*(?:,|\bet\b|\bpuis\b|\+)\s*/).map((x) => x.trim()).filter(Boolean);
  const items = [], unknown = [];
  for (const part of parts) {
    const m = part.match(/^(\d+(?:[.,]\d+)?|un|une|deux|trois|quatre|cinq|demi|demie)\s*(kg|g|gr|grammes?|ml|cl|l)?\s*(?:de |d'|des |du )?(.+)$/);
    if (!m) { unknown.push(part); continue; }
    let n = WORDS[m[1]] ?? parseFloat(m[1].replace(',', '.'));
    let unit = m[2] ? m[2].toLowerCase() : null;
    if (unit === 'kg') { n *= 1000; unit = 'g'; } else if (unit && unit.startsWith('g')) unit = 'g';
    else if (unit === 'cl') { n *= 10; unit = 'ml'; } else if (unit === 'l') { n *= 1000; unit = 'ml'; }
    const name = m[3].replace(/^(?:de |d'|des |du |la |le |l')/, '').trim();
    const f = bestFood(foodlib, name, use, unit);
    if (!f) { unknown.push(part); continue; }
    const a = unitAmount(f.u);
    let q;
    if (unit) { if (!a || a.unit !== unit) { unknown.push(part); continue; } q = n / a.per; }
    else q = n;                                    // « 2 œufs », « un yaourt » : des portions
    items.push({ said: part, fid: f.id, n: f.n, q: Math.round(q * 10000) / 10000 });
  }
  return { items, unknown, slot };
}

// Le morceau du texte tapé qui correspond à une partie repliée (fold : sans accents ni majuscules), pour
// reprendre les mots de la personne : « crème brûlée », pas « creme brulee ». La partie elle-même sinon.
export function originalOf(text, part) {
  const s = String(text || ''), want = String(part || '');
  if (!want) return '';
  for (let i = 0; i < s.length; i++) {
    let j = i, acc = '';
    while (j < s.length && acc.length < want.length) acc = N.fold(s.slice(i, ++j));
    if (acc === want) return s.slice(i, j).trim();
  }
  return want;
}

// ---- Une action préparée : vérifiée, montrée, puis confirmée ----
// Rien n'est écrit ici. Seulement des aliments de Mes aliments (pas les anciennes versions ni les repas IA
// ponctuels), des quantités plausibles, un jour au bon format. Les valeurs viennent de Grind, jamais de l'IA.
// « au déjeuner » lu par parseAdd → le créneau de repas (src/nutrition/journee.js)
const SLOT_OF = { 'petit-déjeuner': 'pdj', 'déjeuner': 'dej', 'goûter': 'col', 'collation': 'col', 'dîner': 'din' };
export const slotIdOf = (label) => SLOT_OF[label] || (N.isSlot(label) ? label : null);
export function planAdd({ date, items, slot = null } = {}, foodlib = []) {
  const errors = [];
  if (!DATE_RE.test(String(date || ''))) errors.push('date');
  const lib = new Map((foodlib || []).filter(Boolean).map((f) => [f.id, f]));
  const lines = [];
  for (const it of items || []) {
    const f = it && lib.get(it.fid);
    if (!f || !N.isListed(f)) { errors.push('aliment:' + (it && it.fid)); continue; }
    const q = Number(it.q);
    const a = unitAmount(f.u);
    if (!(q > 0) || (a ? q * a.per > N.MAX_GRAMS : q > 50)) { errors.push('quantite:' + f.id); continue; }
    const v = N.entryValues(f, q);
    lines.push({ fid: f.id, n: f.n, q, label: N.qtyLabel(f.u, q), k: Math.round(v.k), p: r1(v.p), g: v.g == null ? null : r1(v.g), l: v.l == null ? null : r1(v.l) });
  }
  if (!lines.length && !errors.length) errors.push('vide');
  const sum = (k) => lines.reduce((s, x) => s + (x[k] || 0), 0);
  return { ok: !errors.length && lines.length > 0, date, slot: slotIdOf(slot), lines, totals: { k: sum('k'), p: r1(sum('p')), g: r1(sum('g')), l: r1(sum('l')) }, errors };
}
// Le journal après confirmation : les quantités s'ajoutent à celles du jour, dans le créneau du plan (un aliment
// déjà noté n'est pas dupliqué). L'objet donné n'est pas modifié.
export function applyPlan(foodlog, plan) {
  if (!plan || !plan.ok) return foodlog;
  const out = { ...(foodlog || {}) };
  let day = out[plan.date] || [];
  for (const l of plan.lines) day = N.addToDay(day, l.fid, l.q, plan.slot || null);
  out[plan.date] = day;
  return out;
}

// ---- Ce qui partirait à l'IA ----
// Le strict utile pour proposer un repas ou commenter la journée : objectif, mangé, reste, macros, repas du
// jour (nom et quantité), quelques aliments habituels. Ni poids, ni mesures, ni photos, ni nom de la personne.
export function aiContext(ctx, { habits = [], maxMeals = 12, maxHabits = 12 } = {}) {
  const m = ctx.macros;
  return {
    jour: ctx.date,
    objectif_kcal: ctx.target, mange_kcal: ctx.eaten, reste_kcal: ctx.left,
    proteines: { mange: m.p.eaten, objectif: m.p.target }, glucides: { mange: m.g.eaten, objectif: m.g.target }, lipides: { mange: m.l.eaten, objectif: m.l.target },
    repas: ctx.meals.slice(0, maxMeals).map((x) => `${x.n} (${x.qty})`),
    incomplets: ctx.incomplete,
    habitudes: habits.slice(0, maxHabits).map((f) => f.n),
  };
}
