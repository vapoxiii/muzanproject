// Ren IA (chantier 6) : ce que l'app envoie au modèle avec chaque message.
//   renContexte(ctx)     la journée en lignes compactes (environ 1 500 jetons) : l'heure et le créneau, l'objectif,
//                        le mangé et le reste, les repas du jour, la mémoire confirmée, ce qui est observé, ce qu'il
//                        y a chez l'utilisateur, ses aliments habituels avec leurs valeurs, ses recettes
//   renHistorique(msgs)  les 10 derniers échanges en texte, une carte proposée résumée en une ligne
// Jamais : le poids, les mesures, les photos, la carrure, l'e-mail ni le prénom. Les chiffres viennent du moteur
// de Grind (assistant.js, journee.js, recettes.js), comme pour Ren sans IA.

import * as A from './assistant.js';
import * as M from './memoire.js';
import * as C from './conseil.js';
import { SLOTS, slotOfTime, entryValues, qtyLabel, isListed } from './journee.js';
import { perPart } from './recettes.js';

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const CRENEAU = { pdj: 'petit-déjeuner', dej: 'déjeuner', col: 'collation', din: 'dîner' };
// une valeur lisible et compacte : entier, ou une décimale avec un point
export const nb = (x) => (x == null || !Number.isFinite(Number(x)) ? '?' : String(Math.round(Number(x) * 10) / 10));
const kc = (x) => String(Math.round(Number(x) || 0));
const STATUT = { confirme: 'confirmé', estime: 'estimé', habituel: 'habituel', temporaire: 'pour aujourd’hui', expire: 'à vérifier, dit il y a longtemps', epuise: 'épuisé' };
const SORTE = { aime: 'aime', aimepas: 'n’aime pas', evite: 'évite', plat: 'plat préféré', regime: 'régime', habitude: 'habitude', repas: 'repas habituel',
  cuisine: 'cuisine', temps: 'temps de cuisine', equipement: 'équipement' };
// les données de l'utilisateur gardent leurs mots, sans retour à la ligne qui casserait les listes
const net = (s, max = 80) => String(s ?? '').replace(/[\r\n|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function renContexte(ctx, { now = ctx.now ? ctx.now() : Date.now(), maxAliments = 40, maxRecettes = 15, maxChars = 11000 } = {}) {
  const day = ctx.day(), d = new Date(now);
  const memo = ctx.memo ? ctx.memo() : M.vide();
  const use = (ctx.use && ctx.use()) || {};
  const foodlib = (day.foodlib || []).filter(isListed);
  const c = A.dayContext(day);
  const head = [];
  const hh = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  head.push(`Maintenant : ${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()}, ${hh} (${day.date}) ; créneau en cours : ${CRENEAU[slotOfTime(d)]}.`);
  const m = c.macros;
  head.push(`Objectif du jour : ${kc(c.target)} kcal${c.bonus ? ` (dont activité +${kc(c.bonus)})` : ''} ; protéines ${nb(m.p.target)} g, glucides ${nb(m.g.target)} g, lipides ${nb(m.l.target)} g.`);
  head.push(`Mangé : ${kc(c.eaten)} kcal ; protéines ${nb(m.p.eaten)} g, glucides ${nb(m.g.eaten)} g, lipides ${nb(m.l.eaten)} g${c.incomplete ? ` (${c.incomplete} aliment(s) sans glucides ni lipides connus)` : ''}.`);
  head.push(`Reste : ${kc(c.left)} kcal ; protéines ${nb(m.p.left)} g, glucides ${nb(m.g.left)} g, lipides ${nb(m.l.left)} g.`);

  // les repas du jour, par créneau
  head.push('Repas du jour :');
  const lib = new Map(foodlib.map((f) => [f.id, f]));
  const parSlot = new Map();
  for (const e of (day.foodlog && day.foodlog[day.date]) || []) {
    const f = lib.get(e && e.fid) || (day.foodlib || []).find((x) => x && x.id === (e && e.fid));
    if (!f) continue;
    const parts = e.s && typeof e.s === 'object' ? Object.entries(e.s).filter(([, q]) => q > 0) : [[null, e.q]];
    for (const [s, q] of parts) {
      const v = entryValues(f, q);
      const k = s && CRENEAU[s] ? s : 'sans';
      if (!parSlot.has(k)) parSlot.set(k, []);
      parSlot.get(k).push(`${net(f.n)} (${qtyLabel(f.u, q)}, ${kc(v.k)} kcal, P ${nb(v.p)} g)`);
    }
  }
  if (!parSlot.size) head.push('- rien de noté');
  for (const s of [...SLOTS.map((x) => x.id), 'sans']) if (parSlot.has(s)) head.push(`- ${s === 'sans' ? 'sans créneau' : CRENEAU[s]} : ${parSlot.get(s).join(' ; ')}`);

  // ce que Ren sait (confirmé) et ce qu'il observe (non confirmé)
  const faits = memo.faits || [];
  if (faits.length) {
    head.push('Mémoire confirmée par l’utilisateur :');
    for (const k of M.SORTES) {
      const g = faits.filter((f) => f.k === k);
      if (g.length) head.push(`- ${SORTE[k]} : ${g.map((f) => net(M.texteFait(f), 60)).join(', ')}`);
    }
  } else head.push('Mémoire confirmée : rien pour l’instant.');
  let obs = [];
  try { obs = C.tendances({ foodlog: day.foodlog, foodlib: day.foodlib, dayact: day.dayact, calbase: day.calbase, protGoal: day.protGoal, memo, now }); } catch (e) { obs = []; }
  if (obs.length) { head.push('Observé dans le journal (pas confirmé) :'); for (const o of obs.slice(0, 3)) head.push('- ' + net(o.texte, 160)); }

  // chez l'utilisateur : le statut, jamais de quantité
  const chez = M.chezSoi(memo, foodlib, now);
  const pins = ctx.frigo ? Object.keys((ctx.frigo() || {}).pin || {}) : [];
  const lignesChez = chez.map((x) => {
    const st = STATUT[x.statut] || x.statut, dit = ['confirme', 'estime'].includes(x.statut) && x.d.at ? ', ' + M.dateDit(x.d.at, now) : '';
    return `- ${net(x.d.n)}${x.food ? ` [${x.food.id}]` : ''} : ${st}${dit}`;
  });
  for (const fid of pins) {
    const f = lib.get(fid);
    if (f && !chez.some((x) => x.food && x.food.id === fid)) lignesChez.push(`- ${net(f.n)} [${f.id}] : rangé dans le frigo de l’app`);
  }
  head.push(lignesChez.length ? 'Chez l’utilisateur (statut seulement, aucune quantité connue) :' : 'Chez l’utilisateur : rien de dit.');
  head.push(...lignesChez.slice(0, 30));

  // les aliments de Mes aliments les plus utiles : ceux du jour, ceux de chez soi, puis les plus notés
  const score = (f) => (((use[f.id] || {}).n30 || 0) * 10) + (f.fav ? 25 : 0) + (chez.some((x) => x.food && x.food.id === f.id) ? 60 : 0) + (pins.includes(f.id) ? 40 : 0)
    + (((day.foodlog && day.foodlog[day.date]) || []).some((e) => e && e.fid === f.id) ? 80 : 0);
  const choisis = foodlib.slice().sort((a, b) => score(b) - score(a) || String(a.n).localeCompare(String(b.n), 'fr')).slice(0, maxAliments);
  const lignesAl = choisis.map((f) => {
    const v = entryValues(f, 1), n30 = (use[f.id] || {}).n30 || 0;
    return `${f.id} | ${net(f.n)} | ${net(f.u || '1 portion', 24)} | ${kc(v.k)} ${nb(v.p)} ${v.g == null ? '?' : nb(v.g)} ${v.l == null ? '?' : nb(v.l)} | ${n30 ? Math.round(n30) + ' fois' : '-'}`;
  });
  const recs = (ctx.recettes ? ctx.recettes() : []) || [];
  const lignesRec = recs.filter((r) => r && r.id).slice(0, maxRecettes).map((r) => {
    const pp = perPart(r), f = foodlib.find((x) => x.rec === r.id);
    return `${r.id} | ${net(r.n)} | ${r.parts || 1} part(s) | ${r.min ? r.min + ' min' : '?'} | ${kc(pp.k)} kcal, P ${nb(pp.p)} g par part | ${f ? f.id : 'pas encore dans Mes aliments'}`;
  });
  const fin = (al, rc) => [...head,
    `Mes aliments (${foodlib.length} en tout ; id | nom | unité | kcal protéines glucides lipides par unité | notés sur 30 jours) :`, ...(al.length ? al : ['- aucun']),
    ...(rc.length ? ['Recettes (id | nom | parts | temps | par part | id de l’aliment à noter) :', ...rc] : ['Recettes : aucune.'])].join('\n');
  // au-delà de la taille permise : moins d'aliments et de recettes, jamais moins de journée
  let al = lignesAl, rc = lignesRec, out = fin(al, rc);
  while (out.length > maxChars && (al.length > 10 || rc.length)) {
    if (rc.length > 5 || al.length <= 10) rc = rc.slice(0, -1); else al = al.slice(0, -1);
    out = fin(al, rc);
  }
  // les espaces insécables des étiquettes de quantité (« 150 g ») deviennent des espaces simples
  return out.replace(/\u00a0/g, ' ').slice(0, maxChars);
}

// ---- L'historique envoyé ----
// Les messages de l'écran → [{ role: 'user' | 'assistant', texte }], les 10 derniers échanges. Une carte proposée
// tient en une ligne ; le mot d'accueil et la carte de consentement ne partent pas.
function resumeCarte(m) {
  const out = [];
  if (m.reco && Array.isArray(m.reco.options)) out.push('[Repas proposés : ' + m.reco.options.map((o) => `${net(o.titre, 60)} (${kc(o.tot && o.tot.k)} kcal)`).join(' ; ') + ']');
  if (m.plan && Array.isArray(m.plan.lines)) out.push('[Ajout proposé : ' + m.plan.lines.map((l) => `${net(l.n, 40)} ${l.label}`).join(', ') + (m.state === 'done' ? ', noté' : m.state === 'no' ? ', refusé' : '') + ']');
  if (m.mem && Array.isArray(m.mem.lignes)) out.push('[À retenir : ' + m.mem.lignes.map(([k, v]) => `${k} ${v}`).join(' ; ') + (m.mstate === 'done' ? ', confirmé' : m.mstate === 'no' ? ', refusé' : '') + ']');
  return out.join(' ');
}
export function renHistorique(msgs, { echanges = 10, maxItem = 2000 } = {}) {
  const out = [];
  for (const m of msgs || []) {
    if (!m || m.accueil || m.consent || typeof m.t !== 'string') continue;
    const texte = (m.t + (m.who === 'ren' ? ' ' + resumeCarte(m) : '')).trim().slice(0, maxItem);
    if (!texte) continue;
    out.push({ role: m.who === 'me' ? 'user' : 'assistant', texte });
  }
  return out.slice(-echanges * 2);
}
