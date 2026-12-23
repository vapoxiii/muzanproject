// Ren IA (chantier 6) : les outils que le modèle peut demander, exécutés par l'app sur ses propres données.
// Le modèle ne lit rien d'autre et n'écrit jamais :
//   lecture       journee, historique, chercher_aliment, chercher_recette, frigo, calculer : un résultat en JSON
//   proposition   proposer_repas → une idée de repas vérifiée par planAdd, avec les totaux de Grind, à noter
//                 d'un geste ; proposer_memoire → ce qu'il faut retenir, préparé par la mémoire du lot 5 bis
//                 (M.preparer) et montré sur la même carte, à confirmer
// Le catalogue Ciqual (lot catalogue, src/nutrition/catalogue.js) : chercher_aliment y regarde après Mes aliments ;
// ses aliments (identifiants ciqual:…) se calculent et se proposent comme les autres, pour 100 g, et ne rejoignent
// Mes aliments que si l'utilisateur note le repas (ctx.alimentCatalogue, au moment de « Noter »).
// Chaque outil rend aussi ce que le modèle apprend du résultat (sortie), pour la suite de sa réponse.

import * as A from './assistant.js';
import * as M from './memoire.js';
import { SLOTS, isListed, pickerList, entryValues, qtyLabel, fold, byCiqual, ciqualCodes } from './journee.js';
import { chercher as chercherCatalogue } from './catalogue.js';
import { perPart, searchRecipes, sortRecipes } from './recettes.js';
import { nb } from './ren-contexte.js';

export const LECTURE = new Set(['journee', 'historique', 'chercher_aliment', 'chercher_recette', 'frigo', 'calculer']);
export const PROPOSITION = new Set(['proposer_repas', 'proposer_memoire']);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SLOT_IDS = SLOTS.map((s) => s.id);
const CRENEAU = { pdj: 'petit-déjeuner', dej: 'déjeuner', col: 'collation', din: 'dîner' };
const JOUR = 86400000;
const kc = (x) => Math.round(Number(x) || 0);
const net = (s, max = 80) => String(s ?? '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const str = JSON.stringify;
function decale(date, n) {
  const x = new Date(date + 'T12:00:00'); x.setDate(x.getDate() + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
const ecart = (a, b) => Math.round((Date.parse(a + 'T12:00:00') - Date.parse(b + 'T12:00:00')) / JOUR);
const valeurs = (v) => ({ kcal: kc(v.k), proteines: Number(nb(v.p)), glucides: v.g == null ? null : Number(nb(v.g)), lipides: v.l == null ? null : Number(nb(v.l)) });
const listed = (day) => (day.foodlib || []).filter(isListed);

// ---- Le catalogue Ciqual ----
export const CIQ = 'ciqual:';
const catalogue = (ctx) => (ctx && ctx.catalogue ? ctx.catalogue() : null) || null;
const virtuel = (a) => ({ id: CIQ + a.code, n: a.n, u: '100 g', k: a.k, p: a.p == null ? 0 : a.p, g: a.g, l: a.l, ciq: a.code });
// Les aliments demandés, avec ceux du catalogue (ciqual:…) le temps du calcul ; un aliment du catalogue déjà dans
// Mes aliments (même code Ciqual) compte pour celui de Mes aliments.
function avecCatalogue(day, items, ctx) {
  const lib = day.foodlib || [], cat = catalogue(ctx), extra = new Map();
  const out = items.map((it) => {
    const id = String((it && it.fid) || '');
    if (!id.startsWith(CIQ)) return it;
    const code = id.slice(CIQ.length), mine = byCiqual(lib, code);
    if (mine) return { ...it, fid: mine.id };
    const a = cat && cat.parCode && cat.parCode.get(code);
    if (a) extra.set(id, virtuel(a));
    return it;
  });
  return { items: out, lib: extra.size ? [...lib, ...extra.values()] : lib, extra };
}

// Les repas d'un jour, par créneau, avec les valeurs de Grind
function repasDe(day, date) {
  const lib = new Map((day.foodlib || []).filter(Boolean).map((f) => [f.id, f]));
  const out = [];
  for (const e of (day.foodlog && day.foodlog[date]) || []) {
    const f = lib.get(e && e.fid); if (!f) continue;
    const parts = e.s && typeof e.s === 'object' ? Object.entries(e.s).filter(([, q]) => q > 0) : [[null, e.q]];
    for (const [s, q] of parts) {
      const v = entryValues(f, q);
      out.push({ creneau: CRENEAU[s] || 'sans créneau', id: f.id, nom: f.n, quantite: qtyLabel(f.u, q), kcal: kc(v.k), proteines: Number(nb(v.p)) });
    }
  }
  return out;
}
function jour(day, date) {
  const c = A.dayContext({ ...day, date }), m = c.macros;
  return {
    date, objectif: { kcal: kc(c.target), proteines: Number(nb(m.p.target)), glucides: Number(nb(m.g.target)), lipides: Number(nb(m.l.target)) },
    mange: { kcal: kc(c.eaten), proteines: Number(nb(m.p.eaten)), glucides: Number(nb(m.g.eaten)), lipides: Number(nb(m.l.eaten)) },
    reste: { kcal: kc(c.left), proteines: Number(nb(m.p.left)), glucides: Number(nb(m.g.left)), lipides: Number(nb(m.l.left)) },
    repas: repasDe(day, date),
  };
}

// ---- Les outils de lecture : un résultat en JSON, borné ----
export function executer(nom, args, ctx, { now = Date.now() } = {}) {
  const a = args && typeof args === 'object' ? args : {};
  const day = ctx.day();
  try {
    if (nom === 'journee') {
      if (!DATE_RE.test(String(a.date || ''))) return str({ erreur: 'date au format AAAA-MM-JJ attendue' });
      const d = ecart(a.date, day.date);
      if (d < -60 || d > 7) return str({ erreur: 'jour hors de portée : des 60 derniers jours à la semaine qui vient' });
      return str(jour(day, a.date));
    }
    if (nom === 'historique') {
      const n = Math.max(1, Math.min(14, Math.round(Number(a.jours) || 7)));
      const jours = [], vus = new Map();
      for (let i = n; i >= 1; i--) {
        const date = decale(day.date, -i), j = jour(day, date);
        jours.push({ date, kcal: j.mange.kcal, objectif_kcal: j.objectif.kcal, proteines: j.mange.proteines, objectif_proteines: j.objectif.proteines, aliments: j.repas.length });
        for (const r of j.repas) { const v = vus.get(r.id) || { id: r.id, nom: r.nom, jours: new Set() }; v.jours.add(date); vus.set(r.id, v); }
      }
      const frequents = [...vus.values()].map((v) => ({ id: v.id, nom: v.nom, jours: v.jours.size })).sort((x, y) => y.jours - x.jours).slice(0, 10);
      return str({ jours, frequents, note: 'Un jour à 0 kcal est un jour sans rien de noté.' });
    }
    if (nom === 'chercher_aliment') {
      const t = net(a.texte, 60), cat = catalogue(ctx);
      const found = t ? pickerList(listed(day), t, (ctx.use && ctx.use()) || {}, 8) : [];
      const autres = t && cat ? chercherCatalogue(cat, t, { max: 6, exclure: ciqualCodes(day.foodlib) }) : [];
      const aliments = [
        ...found.map((f) => ({ id: f.id, nom: f.n, unite: f.u || '1 portion', par_unite: valeurs(entryValues(f, 1)) })),
        ...autres.map((x) => ({ id: CIQ + x.code, nom: x.n, unite: '100 g', par_unite: valeurs(virtuel(x)), catalogue: true })),
      ];
      if (!aliments.length) {
        return str({ aliments: [], note: cat ? 'Introuvable dans Mes aliments et dans le catalogue Ciqual : ne donne aucune valeur ; propose de le créer dans Mes aliments.'
          : 'Aucun aliment de ce nom dans Mes aliments (le catalogue n’a pas pu être lu) : ne donne aucune valeur.' });
      }
      return str({ aliments, ...(autres.length ? { note: 'catalogue : aliment générique de la table Ciqual de l’Anses, pas encore dans Mes aliments ; il s’y ajoute si l’utilisateur note le repas.' } : {}) });
    }
    if (nom === 'chercher_recette') {
      const recs = ((ctx.recettes ? ctx.recettes() : []) || []).filter((r) => r && r.id);
      const t = a.texte == null ? '' : net(a.texte, 60);
      const list = (t ? searchRecipes(recs, t) : sortRecipes(recs.slice())).slice(0, 6);
      const lib = listed(day);
      return str({ recettes: list.map((r) => {
        const f = lib.find((x) => x.rec === r.id);
        return { id: r.id, nom: r.n, parts: r.parts || 1, minutes: r.min || null, par_part: valeurs(perPart(r)),
          ingredients: (r.items || []).map((it) => it && it.n).filter(Boolean).slice(0, 12), id_a_noter: f ? f.id : null };
      }), ...(list.length ? {} : { note: 'Aucune recette trouvée.' }) });
    }
    if (nom === 'frigo') {
      const memo = ctx.memo ? ctx.memo() : M.vide();
      const lib = listed(day);
      const chez = M.chezSoi(memo, lib, now).map((x) => ({ nom: x.d.n, id: x.food ? x.food.id : null, statut: M.STATUT[x.statut] || x.statut,
        dit: ['confirme', 'estime', 'expire'].includes(x.statut) && x.d.at ? M.dateDit(x.d.at, now) : null }));
      const pins = ctx.frigo ? Object.keys((ctx.frigo() || {}).pin || {}) : [];
      for (const fid of pins) {
        const f = lib.find((x) => x.id === fid);
        if (f && !chez.some((x) => x.id === fid)) chez.push({ nom: f.n, id: f.id, statut: 'rangé dans le frigo de l’app', dit: null });
      }
      return str({ aliments: chez.slice(0, 40), note: 'Aucune quantité n’est connue ; un statut estimé ou à vérifier est incertain.' });
    }
    if (nom === 'calculer') {
      const items = Array.isArray(a.aliments) ? a.aliments.slice(0, 20).map((x) => ({ fid: x && x.id, q: x && x.quantite })) : [];
      if (!items.length) return str({ erreur: 'aucun aliment' });
      const x = avecCatalogue(day, items, ctx);
      const p = A.planAdd({ date: day.date, items: x.items }, x.lib);
      return str({
        lignes: p.lines.map((l) => ({ id: l.fid, nom: l.n, quantite: l.label, kcal: l.k, proteines: l.p, glucides: l.g, lipides: l.l })),
        total: { kcal: p.totals.k, proteines: p.totals.p, glucides: p.totals.g, lipides: p.totals.l },
        erreurs: erreursDe(p, day, x.lib),
      });
    }
  } catch (e) {
    return str({ erreur: 'outil indisponible' });
  }
  return str({ erreur: 'outil inconnu' });
}
function erreursDe(p, day, lib = day.foodlib) {
  return p.errors.filter((e) => e !== 'vide').map((e) => {
    const i = e.indexOf(':'), k = i < 0 ? e : e.slice(0, i), id = i < 0 ? '' : e.slice(i + 1);
    const f = (lib || []).find((x) => x && x.id === id);
    const absent = String(id).startsWith(CIQ) ? 'aliment absent du catalogue' : 'aliment absent de Mes aliments';
    return { id: id || null, raison: k === 'aliment' ? absent : k === 'quantite' ? `quantité impossible pour ${f ? f.n : id}` : 'demande invalide' };
  });
}

// ---- Un repas proposé : une idée vérifiée, à noter d'un geste ----
// Rend { option, sortie } : option a la forme des idées de Ren sans IA (src/nutrition/conseil.js), avec son
// créneau et son jour ; null si le repas ne tient pas (aliment absent, quantité impossible).
export function proposerRepas(args, ctx) {
  const a = args && typeof args === 'object' ? args : {};
  const day = ctx.day();
  const slot = SLOT_IDS.includes(a.creneau) ? a.creneau : null;
  const demain = a.jour === 'demain';
  const date = demain ? decale(day.date, 1) : day.date;
  const items = Array.isArray(a.aliments) ? a.aliments.slice(0, 12).map((x) => ({ fid: x && x.id, q: x && x.quantite })) : [];
  if (!slot || !items.length) return { option: null, sortie: { affiche: false, erreurs: [{ raison: 'créneau et aliments attendus' }] } };
  const x = avecCatalogue(day, items, ctx);
  const p = A.planAdd({ date, items: x.items, slot }, x.lib);
  if (!p.ok) return { option: null, sortie: { affiche: false, erreurs: erreursDe(p, day, x.lib) } };
  // une ligne du catalogue garde son aliment : il rejoint Mes aliments au moment de « Noter »
  const lignes = p.lines.map((l) => { const v = x.extra.get(l.fid); return v ? { ...l, cat: { code: v.ciq, n: v.n, k: v.k, p: v.p, g: v.g, l: v.l } } : l; });
  const nouveaux = lignes.filter((l) => l.cat).map((l) => l.n);
  const option = {
    titre: cap(net(a.titre, 70)) || 'Repas proposé', type: 'ia', lignes,
    tot: { ...p.totals, incomplet: p.lines.some((l) => l.g == null || l.l == null) },
    pourquoi: a.remarque ? [cap(net(a.remarque, 140))] : [], slot, date, demain,
  };
  return { option, sortie: { affiche: true, total: { kcal: p.totals.k, proteines: p.totals.p, glucides: p.totals.g, lipides: p.totals.l },
    lignes: p.lines.map((l) => `${l.n} ${l.label}`), ...(nouveaux.length ? { ajoutes_a_mes_aliments_si_note: nouveaux } : {}) } };
}

// ---- Ce qu'il faut retenir : dans la forme de la mémoire du lot 5 bis ----
// Rend { u, sortie } : u (comme M.comprendre) part sur la carte de confirmation ; null si tout est déjà su.
function regimeDe(t) {
  const f = fold(t);
  if (/\bvegan|vegetalien/.test(f)) return 'vegan';
  if (/\bpesc[eao]/.test(f)) return 'pescetarien';
  if (/\bflexi/.test(f)) return 'flexitarien';
  if (/\bvegetarien/.test(f)) return 'vegetarien';
  return null;
}
export function proposerMemoire(args, ctx, { now = Date.now() } = {}) {
  const a = args && typeof args === 'object' ? args : {};
  const lib = listed(ctx.day());
  const food = (id) => (typeof id === 'string' && id ? lib.find((f) => f.id === id) || null : null);
  const slotOk = (s) => SLOT_IDS.includes(s);
  const u = { faits: [], dispo: [], fini: [], oubli: [] };
  for (const p of Array.isArray(a.preferences) ? a.preferences.slice(0, 12) : []) {
    if (!p || !M.SORTES.includes(p.type)) continue;
    const t = net(p.texte, 100), f = food(p.aliment_id);
    if (p.type === 'temps') { const min = Math.round(Number(p.minutes)); if (min > 0 && min <= 600) u.faits.push({ k: 'temps', n: 'Temps de cuisine', min }); continue; }
    if (!t) continue;
    if (['aime', 'aimepas', 'evite', 'plat'].includes(p.type)) u.faits.push({ k: p.type, n: t });
    else if (p.type === 'regime') { const r = regimeDe(t); if (r) u.faits.push({ k: 'regime', n: r }); }
    else if (p.type === 'equipement') u.faits.push({ k: 'equipement', n: cap(t), ...(p.absent ? { non: 1 } : {}) });
    else if (p.type === 'habitude') u.faits.push({ k: 'habitude', n: t, ...(slotOk(p.creneau) ? (p.absent ? { saute: p.creneau } : { s: p.creneau }) : {}) });
    else if (p.type === 'repas') u.faits.push({ k: 'repas', n: f ? f.n : t, ...(f ? { fid: f.id } : {}), ...(slotOk(p.creneau) ? { s: p.creneau } : {}) });
    else if (p.type === 'cuisine') u.faits.push({ k: 'cuisine', n: cap(t) });
  }
  for (const c of Array.isArray(a.chez_moi) ? a.chez_moi.slice(0, 20) : []) {
    const t = net(c && c.texte, 80), f = food(c && c.aliment_id); if (!t && !f) continue;
    u.dispo.push({ n: f ? f.n : t, ...(f ? { fid: f.id } : {}), ...(c.habituel ? { hab: 1 } : {}), ...(c.aujourdhui && !c.habituel ? { jusqu: M.finDuJour(now) } : {}) });
  }
  for (const c of Array.isArray(a.epuise) ? a.epuise.slice(0, 20) : []) {
    const t = net(c && c.texte, 80), f = food(c && c.aliment_id); if (!t && !f) continue;
    u.fini.push({ n: f ? f.n : t, ...(f ? { fid: f.id } : {}) });
  }
  for (const o of Array.isArray(a.oublier) ? a.oublier.slice(0, 10) : []) { const t = net(o, 80); if (t) u.oubli.push(t); }
  const memo = ctx.memo ? ctx.memo() : M.vide();
  const p = M.preparer(memo, u, now);
  if (p.vide) return { u: null, sortie: { affiche: false, deja: p.deja.map((f) => M.texteFait(f)), note: p.deja.length ? 'Déjà retenu.' : 'Rien à retenir.' } };
  return { u, sortie: { affiche: true, note: 'Carte de confirmation montrée : rien n’est retenu avant que l’utilisateur confirme.' } };
}
