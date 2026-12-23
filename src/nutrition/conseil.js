// Ce que Ren propose de manger et ce qu'il remarque dans le journal (lot 5 bis), sans IA et sans interface.
// Les chiffres viennent du moteur de Grind (src/nutrition/journee.js, recettes.js) : seuls des aliments de Mes
// aliments et des recettes, avec leurs valeurs, entrent dans un repas proposé. Rien n'est inventé.
//
//   stocks      ce que la personne a chez elle : déclaré (memoire.js), rangé dans le frigo, dit dans la conversation
//   budget      ce qu'il reste pour ce repas : calories et protéines du jour, réparties sur les repas à venir
//   proposer    deux ou trois repas pour un créneau : recettes du livre, repas habituels, assiettes composées avec
//               ce qu'il y a chez soi ; goûts, régime, temps de cuisine et contraintes du moment respectés
//   tendances   ce qui se répète dans le journal, quand c'est assez documenté ; jamais de conclusion médicale,
//               jamais de reproche, rien sur le fait de manger peu

import * as N from './journee.js';
import { unitAmount, perPart, usage as recUsage } from './recettes.js';
import * as M from './memoire.js';

const r1 = (x) => Math.round(x * 10) / 10;
const JOUR = 86_400_000;
export const ORDRE = ['pdj', 'dej', 'col', 'din'];
const listed = (f) => N.isListed(f) && !f.old;

// ---- Chez soi ----
// foods : [{ f, src, at }] aliments de Mes aliments (src : confirme · estime · habituel · temporaire · frigo · conversation)
// libres : [{ n, statut }] déclarés mais absents de Mes aliments (sans valeurs : nommés, jamais comptés)
export function stocks({ memo, foodlib = [], frigo = null, now, inclus = [], exclus = [] }) {
  const lib = (foodlib || []).filter(listed);
  const out = new Map(), libres = [];
  const put = (f, src, at) => { if (f && !out.has(f.id)) out.set(f.id, { f, src, at: at || 0 }); };
  for (const x of M.chezSoi(memo, lib, now)) {
    if (!M.DISPONIBLE.has(x.statut)) continue;
    if (x.food) put(x.food, x.statut, x.d.at); else libres.push({ n: x.d.n, statut: x.statut });
  }
  // le frigo : ce que la personne y a rangé elle-même (pas ce qui y entre par fréquence), sauf épuisé
  const pin = frigo && frigo.pin ? Object.keys(frigo.pin) : [];
  for (const fid of pin) {
    const f = lib.find((x) => x.id === fid); if (!f) continue;
    const d = M.dispoDe(memo, f);
    if (d && M.statut(d, now) === 'epuise') continue;
    put(f, 'frigo', 0);
  }
  // dit dans la conversation : « j'ai aussi du saumon »
  for (const n of inclus || []) {
    const f = M.alimentPour(lib, n);
    if (f) put(f, 'conversation', now); else if (!libres.some((l) => M.designe(n, l.n))) libres.push({ n, statut: 'temporaire' });
  }
  // « je n'ai pas de poulet » : retiré pour cette conversation
  const sans = (name) => (exclus || []).some((n) => M.designe(n, name));
  const foods = [...out.values()].filter((x) => !sans(x.f.n));
  return { foods, libres: libres.filter((l) => !sans(l.n)), connu: out.size + libres.length > 0 };
}

// ---- Le rôle d'un aliment dans une assiette ----
const CAT_NO = new Set(['sauces', 'boissons', 'gourmandises', 'snacks', 'desserts', 'complements']);
export function role(f) {
  const k = +f.k || 0, p = +f.p || 0, g = f.g == null ? null : +f.g;
  if (!(k > 0)) return null;
  const cat = M.categorieDe(f.n);
  if (cat === 'fruits') return 'fruit';
  if (cat === 'legumes') return 'legume';
  if (cat === 'plats') return 'plat';
  if (cat && CAT_NO.has(cat)) return cat === 'complements' && p * 4 / k >= 0.5 ? 'shake' : 'autre';
  if (p * 4 / k >= 0.3 && p >= 5) return 'proteine';
  // glucides inconnus : la famille du frigo décide (riz, pâtes, pain, semoule)
  if (g != null ? g * 4 / k >= 0.55 : ['feculents', 'petit-dej', 'legumineuses'].includes(cat)) return 'feculent';
  return 'autre';
}
// Ce qui va à quel repas : le matin, laitages, œufs, flocons, pain ; midi et soir, viande, poisson, œufs, féculents
const LAIT_MAIN = new Set(['oeufs', 'blancs-oeufs', 'cottage-cheese', 'cottage-cheese-a', 'tofu']);
function vaAu(f, r, slot) {
  const cat = M.categorieDe(f.n), ids = M.idsDe(f.n);
  const has = (...l) => l.some((x) => ids.has(x));
  if (slot === 'pdj') {
    if (r === 'proteine') return cat === 'laitiers' || cat == null || has('jambon-blanc');
    if (r === 'feculent') return cat === 'petit-dej' || has('flocons-avoine', 'galettes-riz') || cat == null;
    return r === 'fruit' || r === 'shake';
  }
  if (slot === 'col') {
    if (r === 'proteine') return cat === 'laitiers' || cat === 'oleagineux' || cat == null;
    if (r === 'feculent') return cat === 'petit-dej' || has('flocons-avoine', 'galettes-riz');
    return r === 'fruit' || r === 'shake';
  }
  // déjeuner, dîner
  if (r === 'proteine') return cat === 'viandes' || cat === 'legumineuses' || cat == null || (cat === 'laitiers' && [...ids].some((x) => LAIT_MAIN.has(x)));
  if (r === 'feculent') return cat === 'feculents' || cat === 'legumineuses' || cat == null || has('pain-complet', 'baguette', 'pain-de-mie', 'tortillas', 'wraps');
  return r === 'legume' || r === 'plat';
}

// ---- Les quantités : bornées, arrondies comme on les sert ----
function bornes(f, r) {
  const a = unitAmount(f.u);
  if (a) {
    const dense = (+f.k || 0) * 100 / a.per;                 // kcal pour 100 g
    let lo, hi;
    if (dense > 450) { lo = 15; hi = 40; }                      // oléagineux, huile
    else if (dense > 250) { lo = 30; hi = 100; }                // flocons, pain, fromage
    else if (r === 'proteine') { lo = 80; hi = 250; }
    else if (r === 'feculent') { lo = 80; hi = 300; }
    else if (r === 'legume') { lo = 100; hi = 250; }
    else if (r === 'fruit') { lo = 100; hi = 200; }
    else { lo = 50; hi = 200; }
    if (a.per >= 100 && a.per <= 200 && /\b(?:pot|boite|boîte|sachet|barquette)\b/i.test(f.u)) { lo = a.per; hi = a.per * 2; }   // un pot, une boîte
    const step = a.per >= 100 ? 10 : 5;
    return { lo: lo / a.per, hi: hi / a.per, step: step / a.per, g: a.unit };
  }
  const u = N.fold(f.u);
  if (r === 'proteine') return { lo: 1, hi: /oeuf/.test(u) ? 4 : 2, step: 1 };
  if (r === 'feculent') return { lo: 1, hi: /tranche/.test(u) ? 4 : 2, step: 1 };
  if (r === 'plat') return { lo: 0.5, hi: 1.5, step: 0.5 };
  return { lo: 1, hi: 2, step: 1 };
}
function servir(q, b) {
  const n = Math.round(Math.min(b.hi, Math.max(b.lo, q)) / b.step) * b.step;
  return Math.round(Math.min(b.hi, Math.max(b.lo, n)) * 10000) / 10000;
}
const ligne = (f, q) => { const v = N.entryValues(f, q); return { fid: f.id, n: f.n, q, label: N.qtyLabel(f.u, q), k: Math.round(v.k), p: r1(v.p), g: v.g == null ? null : r1(v.g), l: v.l == null ? null : r1(v.l) }; };
function somme(lignes) {
  const t = { k: 0, p: 0, g: 0, l: 0, incomplet: false };
  for (const x of lignes) { t.k += x.k; t.p += x.p; if (x.g == null || x.l == null) t.incomplet = true; t.g += x.g || 0; t.l += x.l || 0; }
  return { k: Math.round(t.k), p: Math.round(t.p), g: Math.round(t.g), l: Math.round(t.l), incomplet: t.incomplet };
}

// ---- Ce qu'il reste pour ce repas ----
const W = { pdj: 0.25, dej: 0.35, col: 0.1, din: 0.3 };
const MAXK = { pdj: 700, dej: 950, col: 350, din: 950 }, MINK = { pdj: 250, dej: 400, col: 120, din: 400 };
const MINP = { pdj: 20, dej: 30, col: 12, din: 30 }, MAXP = { pdj: 45, dej: 60, col: 30, din: 60 };
// day : dayContext (assistant.js) ; cur : le créneau de l'heure ; demain : la journée entière est à venir
export function budget(day, slot, { cur = slot, demain = false, prot = false, leger = false } = {}) {
  const eaten = new Set((day.slots || []).filter((x) => x.s && x.k > 0).map((x) => x.s));
  const from = demain ? 0 : ORDRE.indexOf(cur);
  const rest = ORDRE.filter((s, i) => s === slot || (i > from && (demain || !eaten.has(s))));
  const w = W[slot] / rest.reduce((a, s) => a + W[s], 0);
  const left = demain ? day.target : day.left, pLeft = demain ? day.macros.p.target : day.macros.p.left;
  let k = Math.min(MAXK[slot], Math.max(MINK[slot], left * w));
  if (leger) k *= 0.75;
  const peu = !demain && left < MINK[slot];
  if (peu) k = Math.max(0, left);
  let p = Math.min(MAXP[slot], Math.max(MINP[slot], pLeft * w));
  if (prot) p = Math.min(MAXP[slot] + 10, Math.max(p * 1.3, slot === 'col' ? 20 : 35));
  return { k: Math.round(k), p: Math.round(p), left: Math.round(left), peu };
}

// ---- Proposer ----
const SANS_COMPTER = /\b(?:sel|poivre|epice|epices|herbe|herbes|ail|huile|vinaigre|eau|bouillon|moutarde|sauce|ketchup|mayonnaise|vinaigrette|citron|persil|basilic|coriandre|curry|paprika|cumin|thym|laurier|levure|sucre)\b/;
function choixDe(memo, food, said) {
  const g = M.goutPour(memo, food.n);
  return { exclu: g === 'aimepas' || g === 'evite', aime: g === 'aime', envie: (said || []).some((n) => M.designe(n, food.n)) };
}
// o : { day (dayContext), slot, cur, demain, memo, foodlib, foodlog, recettes, frigo, now, use, prot, leger, rapide,
//       inclus, exclus, envies, vus, max }
export function proposer(o) {
  const { day, memo = M.vide(), foodlib = [], recettes = [], now = Date.now(), use = {}, vus = [], mains: dejaMains = [], max = 3 } = o;
  const slot = o.slot || N.slotOfTime(new Date(now));
  const B = budget(day, slot, { cur: o.cur || N.slotOfTime(new Date(now)), demain: !!o.demain, prot: !!o.prot, leger: !!o.leger });
  const st = stocks({ memo, foodlib, frigo: o.frigo, now, inclus: [...(o.inclus || []), ...(o.envies || [])], exclus: o.exclus || [] });
  const res = { slot, demain: !!o.demain, budget: B, options: [], libres: st.libres, connu: st.connu, manque: null, stock: st.foods.map((x) => ({ fid: x.f.id, n: x.f.n, src: x.src, at: x.at })) };
  if (!st.connu) { res.manque = 'stock'; return res; }
  const limite = o.rapide ? Math.min(M.tempsMax(memo) || 20, 20) : M.tempsMax(memo);
  const sansFour = memo.faits.some((f) => f.k === 'equipement' && f.non && /four/.test(N.fold(f.n)) && !/micro/.test(N.fold(f.n)));
  const today = new Set(((o.foodlog || {})[day.date] || []).map((e) => N.currentId(e.fid, foodlib)));
  const exclus = o.exclus || [];
  const banni = (name) => exclus.some((n) => M.designe(n, name)) || ['aimepas', 'evite'].includes(M.goutPour(memo, name));
  const fid2src = new Map(st.foods.map((x) => [x.f.id, x.src]));
  const cands = [];
  const noter = (opt) => {
    const t = opt.tot;
    const fitK = B.k > 0 ? Math.abs(t.k - B.k) / B.k : 1;
    const fitP = B.p > 0 ? Math.max(0, B.p - t.p) / B.p : 0;
    let s = 1 - fitK - 1.2 * fitP + (opt.bonus || 0);
    if (!res.demain && t.k > B.left + 60) s -= 0.6;          // au-delà de ce qu'il reste aujourd'hui
    opt.score = r1(s * 100) / 100;
    delete opt.bonus;
    cands.push(opt);
  };

  // 1. les recettes du livre : ingrédients chez soi, goûts, temps de préparation
  const ruse = recUsage(o.foodlog || {}, foodlib);
  for (const r of recettes || []) {
    const pf = r && r.fid && foodlib.find((f) => f.id === r.fid && listed(f));
    if (!pf || !Array.isArray(r.items) || !r.items.length) continue;
    const items = r.items.filter((it) => !SANS_COMPTER.test(N.fold(it.n)));
    if (items.some((it) => banni(it.n)) || banni(r.n)) continue;
    if (sansFour && /\bfour\b/.test(N.fold(r.prep || ''))) continue;
    const have = items.filter((it) => st.foods.some((x) => M.designe(it.n, x.f.n) || M.designe(x.f.n, it.n)) || st.libres.some((l) => M.designe(l.n, it.n) || M.designe(it.n, l.n)));
    const ratio = items.length ? have.length / items.length : 0;
    if (ratio < 0.6) continue;
    const min = Number.isFinite(+r.min) && +r.min > 0 ? Math.round(+r.min) : null;
    if (limite && min && min > limite + 5 && o.rapide) continue;
    const pp = perPart(r);
    const per = { k: pp.k, p: pp.p };
    let q = per.k > 0 ? B.k / per.k : 1;
    q = Math.min(2, Math.max(0.5, Math.round(q * 2) / 2));
    const lg = ligne(pf, q);
    lg.n = r.n;
    let bonus = 0.15 + 0.25 * ratio + Math.min(0.15, ((ruse[r.id] || {}).n || 0) * 0.03);
    if (items.some((it) => M.goutPour(memo, it.n) === 'aime') || M.goutPour(memo, r.n) === 'aime') bonus += 0.2;
    if (memo.faits.some((f) => f.k === 'plat' && M.designe(f.n, r.n))) bonus += 0.25;
    if (limite) bonus += min == null ? -0.12 : min <= limite ? 0.1 : -0.45;
    if ((o.envies || []).some((n) => M.designe(n, r.n) || items.some((it) => M.designe(n, it.n)))) bonus += 0.3;
    const sans = items.filter((it) => !have.includes(it)).map((it) => it.n);
    noter({ key: 'r:' + r.id, type: 'recette', titre: r.n, lignes: [lg], tot: somme([lg]), min, sans, bonus, pourquoi: [],
      main: [...M.idsDe(items.map((it) => it.n).join(' '))][0] || r.id, _have: have.map((it) => it.n) });
  }

  // 2. les repas habituels (un plat gardé dans Mes aliments) dont les ingrédients sont chez soi
  const repasFaits = M.faitsDe(memo, 'repas');
  for (const f of foodlib.filter(listed)) {
    if (f.rec || !/^1 portion$/i.test(String(f.u || '')) || !((+f.k || 0) >= 250)) continue;
    const habituel = f.fav || repasFaits.some((x) => x.fid === f.id || M.designe(x.n, f.n)) || ((use[f.id] || {}).n30 || 0) >= 3;
    if (!habituel || banni(f.n)) continue;
    const parts = M.mots(f.n).filter((w) => [...M.idsDe(w)].length);
    if (!parts.length) continue;
    const have = parts.filter((w) => st.foods.some((x) => M.designe(w, x.f.n)) || st.libres.some((l) => M.designe(w, l.n)));
    if (have.length / parts.length < 0.6) continue;
    const q = Math.min(1.5, Math.max(0.5, Math.round((B.k / f.k) * 2) / 2));
    const lg = ligne(f, q);
    let bonus = 0.12 + (f.fav ? 0.08 : 0) + (repasFaits.some((x) => x.fid === f.id) ? 0.15 : 0);
    if (parts.some((w) => M.goutPour(memo, w) === 'aime')) bonus += 0.2;
    if (today.has(f.id)) bonus -= 0.3;
    if ((o.envies || []).some((n) => M.designe(n, f.n))) bonus += 0.3;
    if (limite) bonus -= 0.05;          // temps inconnu
    noter({ key: 'h:' + f.id, type: 'habituel', titre: f.n, lignes: [lg], tot: somme([lg]), sans: [], bonus, pourquoi: [], main: [...M.idsDe(f.n)][0] || f.id, _have: have });
  }

  // 3. les assiettes : une protéine, un féculent, un légume ou un fruit, avec ce qu'il y a chez soi
  const pool = st.foods.map((x) => ({ ...x, r: role(x.f), c: choixDe(memo, x.f, o.envies) })).filter((x) => x.r && !x.c.exclu && vaAu(x.f, x.r, slot));
  const byScore = (a, b) => (b.c.envie - a.c.envie) || (b.c.aime - a.c.aime) || (rank(a) - rank(b)) || ((use[b.f.id] || {}).n30 || 0) - ((use[a.f.id] || {}).n30 || 0);
  const RANG = { conversation: 0, temporaire: 0, confirme: 1, frigo: 2, habituel: 2, estime: 3 };
  const rank = (x) => RANG[x.src] ?? 4;
  const prots = pool.filter((x) => x.r === 'proteine' || (x.r === 'shake' && slot !== 'dej' && slot !== 'din')).sort(byScore).slice(0, 4);
  const carbs = pool.filter((x) => x.r === 'feculent').sort(byScore).slice(0, 3);
  const sides = pool.filter((x) => x.r === (slot === 'dej' || slot === 'din' ? 'legume' : 'fruit')).sort(byScore).slice(0, 2);
  const combos = [];
  for (const P of prots) for (const C of [null, ...carbs]) for (const S of [null, ...sides.slice(0, 1)]) combos.push([P, C, S]);
  if (!prots.length) for (const C of carbs) for (const S of [null, ...sides.slice(0, 1)]) combos.push([null, C, S]);
  for (const [P, C, S] of combos) {
    const lignes = [];
    let k = 0, p = 0;
    const add = (x, q) => { const lg = ligne(x.f, q); lignes.push(lg); k += lg.k; p += lg.p; };
    if (S) { const b = bornes(S.f, S.r); add(S, servir(b.lo + (b.hi - b.lo) / 3, b)); }
    if (P) { const b = bornes(P.f, P.r), pp = +P.f.p || 0; add(P, servir(pp > 0 ? Math.max(0, B.p - p - (C ? 6 : 0)) / pp : b.lo, b)); }
    if (C) {
      const b = bornes(C.f, C.r), kc = +C.f.k || 0, room = B.k - k;
      if (room < kc * b.lo * 0.6) continue;               // plus de place pour un féculent : l'assiette sans lui existe déjà
      add(C, servir(kc > 0 ? room / kc : b.lo, b));
    }
    if (!lignes.length) continue;
    const parts = [P, C, S].filter(Boolean);
    let bonus = 0;
    bonus += Math.min(0.5, parts.filter((x) => x.c.aime).length * 0.25);
    bonus += parts.filter((x) => x.c.envie).length * 0.3;
    bonus += parts.every((x) => ['confirme', 'temporaire', 'conversation'].includes(x.src)) ? 0.12 : parts.some((x) => x.src === 'estime') ? -0.1 : 0.05;
    if (P && today.has(P.f.id)) bonus -= 0.15;
    if (!P && slot !== 'col') bonus -= 0.3;
    if (P && !C && (slot === 'dej' || slot === 'din') && B.k >= 500) bonus -= 0.15;
    if (limite && limite <= 20 && parts.some((x) => /\bcru\b/.test(N.fold(x.f.n)))) bonus -= 0.1;
    const titre = lignes.slice().sort((a, b) => b.p - a.p).map((x, i) => (i ? M.nomBas(x.n) : x.n));
    noter({ key: 'a:' + parts.map((x) => x.f.id).join('+'), type: 'assiette', titre: titre.length > 1 ? titre.slice(0, -1).join(', ') + ' et ' + titre[titre.length - 1] : titre[0],
      lignes, tot: somme(lignes), sans: [], bonus, pourquoi: [], main: P ? P.f.id : C.f.id, _have: parts.map((x) => x.f.n), _src: parts.map((x) => x.src) });
  }

  // les meilleures, variées (pas deux fois la même protéine), sans celles déjà montrées
  cands.sort((a, b) => b.score - a.score);
  // « autre chose » : ni les mêmes idées, ni la même protéine qu'avant
  const seen = new Set(vus), mains = new Set(), avant = new Set(dejaMains);
  for (const c of cands) {
    if (res.options.length >= max) break;
    if (seen.has(c.key) || mains.has(c.main) || avant.has(c.main)) continue;
    if (c.score < -0.6) continue;
    mains.add(c.main);
    res.options.push(c);
  }
  for (const c of res.options) c.pourquoi = raisons(c, { memo, B, now, st, fid2src, limite });
  res.mains = res.options.map((c) => c.main);
  for (const c of res.options) { delete c._have; delete c._src; delete c.main; }
  if (!res.options.length) res.manque = pool.some((x) => x.r === 'proteine') || cands.length ? 'rien' : 'proteine';
  return res;
}

// Pourquoi ce repas : ce qui vient de chez soi, ce qu'on aime, ce qu'il apporte, le temps ; ce qui est à vérifier
function raisons(c, { memo, B, now, st, limite }) {
  const out = [];
  const lower = (n) => M.nomBas(n);
  const have = c._have || [];
  if (have.length) {
    const src = new Set((c._src || []));
    out.push((src.size === 1 && src.has('frigo') ? 'D’après ton frigo : ' : 'Avec ce que tu as : ') + have.slice(0, 3).map(lower).join(', '));
  }
  // ce que la personne a dit aimer, avec ses mots
  const aimes = M.faitsDe(memo, 'aime', 'plat').filter((f) => have.some((n) => M.designe(f.n, n)) || M.designe(f.n, c.titre)).map((f) => lower(f.n));
  if (aimes.length) out.push('Tu aimes : ' + [...new Set(aimes)].slice(0, 3).join(', '));
  if (c.tot.p >= B.p * 0.9) out.push(`${c.tot.p} g de protéines`);
  if (c.min) out.push(limite && c.min <= limite ? `Prête en ${c.min} min` : `${c.min} min de préparation`);
  else if (c.type === 'assiette' && limite) out.push('À assembler, sans recette');
  if (c.sans && c.sans.length) out.push('Il te manque peut-être : ' + c.sans.slice(0, 2).map(lower).join(', '));
  const est = st.foods.find((x) => x.src === 'estime' && c.lignes.some((l) => l.fid === x.f.id));
  if (est) out.push(`Vérifie qu’il te reste ${lower(est.f.n)} (${M.dateDit(est.at, now)})`);
  return out.slice(0, 3);
}

// ---- Ce qui se répète dans le journal ----
// Sur les 14 derniers jours notés (aujourd'hui exclu), seulement à partir de 5 jours notés. Rend au plus 3
// remarques { cle, type, texte, action? } : action.reco (des repas à proposer) ou action.fait (à retenir si
// la personne le confirme). Les remarques déjà tranchées (memo.vu) ne reviennent pas.
const JOURS = (now, n, from = 1) => Array.from({ length: n }, (_, i) => { const d = new Date(now); d.setDate(d.getDate() - from - i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
export function tendances({ foodlog = {}, foodlib = [], dayact = {}, calbase, protGoal, memo = M.vide(), now = Date.now() }) {
  const lib = new Map((foodlib || []).filter(Boolean).map((f) => [f.id, f]));
  const byId = (id) => lib.get(id);
  const days = JOURS(now, 14).filter((d) => Array.isArray(foodlog[d]) && foodlog[d].length);
  const out = [];
  if (days.length < 5) return out;
  const tot = (d) => N.totals(foodlog[d], byId);
  // protéines sous l'objectif
  const low = days.filter((d) => tot(d).p < protGoal * 0.85).length;
  if (protGoal > 0 && low / days.length >= 0.7) out.push({ cle: 'proteines', type: 'proteines', prio: 3,
    texte: `Sur tes ${days.length} derniers jours notés, tes protéines sont restées sous ton objectif ${low} fois.`, propose: 'Je peux te proposer des repas plus riches en protéines.', action: { reco: { prot: true } } });
  // le soir, peu de protéines (il faut les créneaux)
  const slotted = days.filter((d) => foodlog[d].some((e) => e && e.s));
  const din = slotted.map((d) => N.dayBySlot(foodlog[d], byId).find((g) => g.s === 'din')).filter((g) => g && g.rows.length);
  const lowDin = din.filter((g) => g.p < 20).length;
  if (din.length >= 4 && lowDin / din.length >= 0.6) out.push({ cle: 'soir', type: 'soir', prio: 4,
    texte: `Le soir, tes repas apportent souvent moins de 20 g de protéines (${lowDin} fois sur ${din.length}).`, propose: 'Je peux te proposer des dîners plus protéinés.', action: { reco: { slot: 'din', prot: true } } });
  // un repas rarement noté : le petit-déjeuner
  const noPdj = slotted.filter((d) => !N.dayBySlot(foodlog[d], byId).find((g) => g.s === 'pdj' && g.rows.length)).length;
  const sait = memo.faits.some((f) => f.k === 'habitude' && f.saute === 'pdj');
  if (!sait && slotted.length >= 5 && noPdj / slotted.length >= 0.7) out.push({ cle: 'pdj', type: 'pdj', prio: 2,
    texte: `Tu notes rarement un petit-déjeuner (${slotted.length - noPdj} jour${slotted.length - noPdj > 1 ? 's' : ''} sur ${slotted.length}).`, propose: 'Si c’est ton rythme, je peux le retenir.',
    action: { fait: { k: 'habitude', n: 'Je ne prends pas de petit-déjeuner', saute: 'pdj' } } });
  // le même aliment presque tous les jours
  const count = new Map();
  for (const d of days) for (const id of new Set(foodlog[d].map((e) => e && N.currentId(e.fid, foodlib)).filter(Boolean))) count.set(id, (count.get(id) || 0) + 1);
  const rep = [...count.entries()].filter(([id, n]) => n >= 5 && n / days.length >= 0.6 && lib.get(id) && N.isListed(lib.get(id))).sort((a, b) => b[1] - a[1])[0];
  if (rep) {
    const f = lib.get(rep[0]), g = M.goutPour(memo, f.n);
    const known = memo.faits.some((x) => x.k === 'repas' && (x.fid === f.id || M.designe(x.n, f.n)));
    if (!known && g !== 'aimepas' && g !== 'evite') out.push({ cle: 'rep:' + f.id, type: 'repetition', prio: 1,
      texte: `Tu notes souvent ${M.nomBas(f.n)} : ${rep[1]} jours sur ${days.length}.`,
      propose: g === 'aime' ? 'Je peux le retenir parmi tes repas habituels.' : `Tu veux que je retienne que tu aimes ${M.nomBas(f.n)} ?`,
      action: { fait: g === 'aime' ? { k: 'repas', n: f.n, fid: f.id } : { k: 'aime', n: f.n } } });
  }
  // l'objectif de calories souvent dépassé (rien sur le fait de manger peu)
  if (calbase > 0) {
    const over = days.filter((d) => tot(d).k > N.dayTarget(calbase, (dayact || {})[d]) * 1.1).length;
    if (over / days.length >= 0.6) out.push({ cle: 'depasse', type: 'depasse', prio: 2,
      texte: `Tes journées dépassent souvent ton objectif de calories (${over} jours sur ${days.length}).`, propose: 'Si tu veux, je te propose des dîners plus légers.', action: { reco: { slot: 'din', leger: true } } });
  }
  // ce qui change : un aliment fréquent avant, plus noté depuis deux semaines
  const before = JOURS(now, 28, 15).filter((d) => Array.isArray(foodlog[d]) && foodlog[d].length);
  if (before.length >= 6) {
    const old = new Map();
    for (const d of before) for (const id of new Set(foodlog[d].map((e) => e && N.currentId(e.fid, foodlib)).filter(Boolean))) old.set(id, (old.get(id) || 0) + 1);
    const gone = [...old.entries()].filter(([id, n]) => n >= 4 && n / before.length >= 0.4 && !count.has(id) && lib.get(id) && N.isListed(lib.get(id))).sort((a, b) => b[1] - a[1])[0];
    if (gone) out.push({ cle: 'evo:' + gone[0], type: 'evolution', prio: 0, texte: `Tu notes moins ${/^[aeiouyhâéèêîôœ]/i.test(lib.get(gone[0]).n) ? 'd’' : 'de '}${M.nomBas(lib.get(gone[0]).n)} qu’avant.`, propose: '' });
  }
  return out.filter((t) => !(memo.vu || {})[t.cle]).sort((a, b) => b.prio - a.prio).slice(0, 3).map(({ prio, ...t }) => t);
}
export { JOUR };
