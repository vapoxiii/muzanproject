// « Parler à Ren » : l'assistant de la Nutrition. Deux façons de répondre, toujours distinguées à l'écran :
//   Ren IA (chantier 6) : avec un compte connecté et le consentement donné, chaque message part au modèle par la
//     fonction serveur « ren » (src/nutrition/ren-tour.js) ; le modèle lit la journée par des outils exécutés ici
//     et propose des repas ou ce qu'il faut retenir sur des cartes, que l'utilisateur confirme ou non.
//   Sans IA (lot 5, lot 5 bis) : Ren répond avec ce que Grind sait déjà — ce qu'il reste (calories, protéines,
//     glucides, lipides), le bilan du jour, l'activité comptée, les valeurs d'un aliment de Mes aliments ; il note ce
//     qu'on lui dit avoir mangé une fois l'ajout confirmé ; il retient, après confirmation, les goûts, les habitudes
//     et ce qu'il y a chez soi (src/nutrition/memoire.js), et propose des repas avec (src/nutrition/conseil.js).
//     C'est aussi le secours de Ren IA (hors ligne, quota atteint, panne) : chaque réponse porte alors « Réponse
//     locale, sans IA ».
// Les chiffres viennent toujours de Grind (src/nutrition/assistant.js), jamais du modèle.
// L'historique (20 messages) reste sur le téléphone, sans synchronisation ; la mémoire suit le compte.
//
// ctx, fourni par l'app (src/legacy/31-parler.js) :
//   coach()          → { id, name } : Ren ou Aya
//   face()           → petite image du coach ('' sinon)
//   day()            → { date, slot, foodlog, foodlib, dayact, calbase, protGoal } : la journée d'aujourd'hui
//   use()            → fréquence des aliments (FRG.usages), pour choisir le bon aliment
//   add(plan)        → enregistre l'ajout confirmé et redessine la Nutrition
//   analyse(text)    → ouvre « Décrire un repas » avec ce texte
//   create(name)     → ouvre la création d'un aliment avec ce nom
//   load(), save(l)  → l'historique
//   memo(), setMemo(m) → la mémoire alimentaire (clé « memoire »)
//   recettes()       → le livre de recettes ; frigo() → l'état du frigo (FRG.normaliser)
//   ia               → Ren IA (facultatif) : etat() local|compte|consent|off|ok, activer(), desactiver(),
//                      appel(body) (src/core/ren-ia.js), quota() { used, limit } ou null, connecter()
//   now()            → l'heure (facultatif ; les tests la fixent)

import * as A from './assistant.js';
import * as M from './memoire.js';
import * as C from './conseil.js';
import { SLOTS, fold, slotOfTime, isListed } from './journee.js';
import { esc, el, ICON, openLayer, REDUCED } from '../training/ui/dom.js';
import { openMemoire } from './memoire-vue.js';
import { converser } from './ren-tour.js';
import { renHistorique } from './ren-contexte.js';

export { applyPlan } from './assistant.js';
export * as MEM from './memoire.js';
export * as CONSEIL from './conseil.js';
export const KEEP = 20;

const nf = (x) => Math.round(x).toLocaleString('fr-FR');
// espaces insécables : avant ? ! : ;, après « et avant », entre un nombre et son unité
const fr = (t) => String(t).replace(/ ([?:!;»])/g, '\u00a0$1').replace(/« /g, '«\u00a0').replace(/(\d) (g|kcal|ml|min)\b/g, '$1\u00a0$2');
const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const low = (n) => M.nomBas(n);

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const dayKey = (d) => d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate();
export function dayLabel(at, now) {
  const d = new Date(at), n = new Date(now), y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (dayKey(d) === dayKey(n)) return 'Aujourd’hui';
  if (dayKey(d) === dayKey(y)) return 'Hier';
  return cap(DAYS[d.getDay()]) + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
}

export const SUGGESTIONS = [
  { t: 'Qu’est-ce que je peux manger ce soir\u00a0?' },
  { t: 'Combien de calories me reste\u2011t\u2011il\u00a0?' },
  { t: 'Combien de protéines me reste\u2011t\u2011il\u00a0?' },
  { t: 'Fais le bilan de ma journée' },
  { t: 'J’ai mangé…', fill: 'J’ai mangé ' },
  { t: 'J’ai chez moi…', fill: 'J’ai chez moi ' },
  { t: 'Comment se répartissent mes repas\u00a0?' },
  { t: 'Qu’as-tu remarqué\u00a0?' },
];
// l'invitation à Ren IA, au-dessus de la carte de consentement
const INVITE_IA = 'Envie que je te réponde avec l’IA ? Je comprendrai tes demandes librement, je raisonnerai sur ta journée et je te proposerai des repas avec tes aliments.';
const CAN = 'Je réponds sur ta journée : ce qu’il te reste, le bilan, la part de chaque repas, l’activité comptée, les valeurs d’un aliment de ta liste. Je note ce que tu me dis avoir mangé. Dis-moi aussi ce que tu aimes et ce que tu as chez toi : je le retiens si tu me le confirmes, et je te propose des repas avec.';

// ---- Ce que répond Ren : un message { t, card?, plan?, acts?, mem?, reco?, trends?, open? }, sans IA ----
// « une crème brûlée » → « Crème brûlée » : le nom d'un aliment à créer, sans sa quantité
export function nameOf(part) {
  return cap(String(part || '').trim().replace(/^(\d+(?:[.,]\d+)?|un|une|deux|trois|quatre|cinq|demi|demie)\s*(kg|g|gr|grammes?|ml|cl|l)?\s+(?:de |d'|d’|des |du )?/i, '').trim());
}
const listFr = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' et ' + a[a.length - 1]);
const notFound = (names) => `Je ne trouve pas ${listFr(names.map((n) => '« ' + n + ' »'))} dans tes aliments.`;
// les cartes gardées dans l'historique : le strict nécessaire pour les redessiner
function slim(card) {
  if (!card) return null;
  if (card.type === 'reste') return { type: 'reste', k: card.k, eaten: card.eaten, target: card.target };
  if (card.type === 'slots') return { type: 'slots', eaten: card.eaten, slots: card.slots.map((x) => ({ s: x.s, n: x.n, k: x.k })) };
  if (card.type === 'bilan') {
    const m = (k) => ({ eaten: card.macros[k].eaten, target: card.macros[k].target });
    return { type: 'bilan', eaten: card.eaten, target: card.target, macros: { p: m('p'), g: m('g'), l: m('l') } };
  }
  return null;
}

// ---- La conversation : ce qui vaut pour cette ouverture de l'écran seulement ----
// reco : la dernière demande de repas (créneau, contraintes, idées déjà montrées) ; exclus, inclus, envies : ce qui a
// été dit (« je n'ai pas de poulet », « j'ai aussi du saumon », « j'ai envie de pâtes »)
export function newConv() { return { reco: null, exclus: [], inclus: [], envies: [], rapide: 0 }; }
const addTo = (list, names) => { for (const n of names || []) if (n && !list.some((x) => M.designe(x, n) && M.designe(n, x))) list.push(n); };

const RECO_RE = /\b(?:qu'est-ce que je (?:peux|pourrais|vais|dois|devrais) (?:manger|cuisiner|preparer|me faire)|qu'est-ce que je mange|que (?:puis-je|pourrais-je|dois-je|devrais-je) (?:manger|cuisiner|preparer)|que manger|quoi manger|je mange quoi|on mange quoi|je fais quoi a manger|propose|proposes|une idee (?:de |d'|pour )|des idees (?:de |d'|pour )|idees? (?:de |d')?(?:repas|diner|dejeuner|petit[ -]dej\w*|collation|gouter|recette)|j'ai faim|que cuisiner|quoi cuisiner|tu me conseilles quoi|conseille-moi|suggere-moi|une suggestion)\b/;
const AUTRE_RE = /^(?:(?:et |ok |bon )?(?:autre chose|une autre|une autre idee|d'autres|d'autres idees|autre idee|encore une(?: idee)?|encore(?= ?$)|pas ca|bof|pas terrible|rien d'autre|change|autre|non|une autre proposition|quoi d'autre)\b)/;
const PROT_RE = /\b(?:proteine|proteines|proteinee|proteines|proteine|riche en prot\w*|plus de prot\w*|prot)\b/;
const LEGER_RE = /\b(?:leger|legere|legers|plus leger|light|peu calorique|moins calorique|pas trop calorique|moins de calories)\b/;
const RAPIDE_RE = /\b(?:rapide|rapidement|plus rapide|vite|vite fait|simple|pas le temps|flemme|sans cuisson|en 5 min|en 10 min|en 15 min)\b/;
const TREND_RE = /\b(?:qu'as-tu remarque|tu as remarque|qu'est-ce que tu remarques|ce que tu remarques|tes remarques|remarque quelque chose|mes tendances|des tendances|tendance|tu vois quoi dans mon journal|des conseils)\b/;
const MEMQ_RE = /\b(?:qu'est-ce que tu sais de moi|que sais-tu de moi|ce que tu sais de moi|tu sais quoi (?:de|sur) moi|qu'as-tu retenu|qu'est-ce que tu as retenu|ce que tu as retenu|ta memoire|tu te souviens de quoi|tu me connais)\b/;
const GOUTQ_RE = /\b(?:est-ce que j'aime|j'aime quoi|qu'est-ce que j'aime|ce que j'aime|mes gouts|qu'est-ce que je n'aime pas)\b/;
const STOCKQ_RE = /\b(?:qu'est-ce que j'ai (?:chez moi|a la maison|dans mon (?:frigo|placard))|ce que j'ai chez moi|qu'est-ce qu'il y a dans mon (?:frigo|placard)|mes stocks|qu'est-ce qu'il me reste chez moi)\b/;

// Le créneau demandé : dit (« ce soir », « demain midi »), sinon celui de l'heure ; un créneau déjà passé, c'est demain
export function recoSlot(f, now) {
  const cur = slotOfTime(new Date(now));
  let slot = /\bpetit[ -]?dej\w*|\bmatin\b/.test(f) ? 'pdj' : /\b(?:ce soir|diner|soir)\b/.test(f) ? 'din' : /\b(?:midi|dejeuner)\b/.test(f) ? 'dej'
    : /\b(?:collation|gouter|en-cas|encas|snack|grignoter)\b/.test(f) ? 'col' : null;
  let demain = /\bdemain\b/.test(f);
  if (!slot) slot = cur;
  if (!demain && slot !== 'col' && C.ORDRE.indexOf(slot) < C.ORDRE.indexOf(cur)) demain = true;
  return { slot, demain, cur };
}
const POUR = { pdj: 'Pour ce matin', dej: 'Pour ce midi', col: 'Pour ta collation', din: 'Pour ce soir' };
const POUR_D = { pdj: 'Pour demain matin', dej: 'Pour demain midi', col: 'Pour ta collation de demain', din: 'Pour demain soir' };
const AU = (slot, demain) => (SLOTS.find((x) => x.id === slot) || { a: '' }).a + (demain ? ' de demain' : '');
const nextDate = (d) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

// Les repas proposés pour la demande en cours (conv.reco), avec ce qui a été dit dans la conversation
function recoMessage(ctx, conv, lead = '') {
  const day = ctx.day(), now = ctx.now ? ctx.now() : Date.now(), memo = ctx.memo ? ctx.memo() : M.vide();
  const r = conv.reco, dc = A.dayContext(day);
  const res = C.proposer({ day: dc, slot: r.slot, cur: r.cur, demain: r.demain, memo, foodlib: day.foodlib, foodlog: day.foodlog,
    recettes: ctx.recettes ? ctx.recettes() : [], frigo: ctx.frigo ? ctx.frigo() : null, now, use: ctx.use ? ctx.use() : {},
    prot: r.prot, leger: r.leger, rapide: r.rapide, inclus: conv.inclus, exclus: conv.exclus, envies: conv.envies, vus: r.vus, mains: r.mains || [] });
  const pour = (r.demain ? POUR_D : POUR)[r.slot];
  r.shown = res.options.map((o) => o.key);
  r.shownMains = res.mains || [];
  const head = lead ? lead + ' ' : '';
  if (res.manque === 'stock') {
    const use = ctx.use ? ctx.use() : {};
    const often = (day.foodlib || []).filter((f) => isListed(f) && !f.rec && (use[f.id] || {}).n30 >= 2).sort((a, b) => (use[b.id].n30 - use[a.id].n30)).slice(0, 3).map((f) => low(f.n));
    return { t: head + 'Pour te proposer un repas, dis-moi ce que tu as chez toi, par exemple « j’ai du riz, des œufs et du thon ».' + (often.length ? ` Tu notes souvent : ${listFr(often)}. Tu en as ?` : '') };
  }
  if (!res.options.length) {
    if (lead === 'Autre idée.') return { t: 'Je n’ai pas d’autre idée avec ce que tu as. Dis-moi ce que tu as d’autre, ou demande-moi plus léger ou plus rapide.' };
    if (res.manque === 'proteine') return { t: head + 'Avec ce que tu as, il manque une source de protéines pour un repas complet (œufs, thon, poulet, skyr…). Dis-moi ce que tu as d’autre.' };
    return { t: head + (r.vus.length ? 'Je n’ai pas d’autre idée avec ce que tu as. Dis-moi ce que tu as d’autre, ou demande-moi plus léger ou plus rapide.' : 'Avec ce que tu as, je ne trouve pas de repas qui convienne. Dis-moi ce que tu as d’autre.') };
  }
  const B = res.budget;
  let t = B.peu ? `${pour}, il te reste ${nf(Math.max(0, B.left))} kcal : je te propose léger.` : `${pour}, vise environ ${nf(B.k)} kcal et ${nf(B.p)} g de protéines.`;
  const used = new Set(res.options.flatMap((o) => o.lignes.map((l) => l.n)));
  const free = res.libres.filter((l) => ![...used].some((n) => M.designe(l.n, n))).slice(0, 2).map((l) => low(l.n));
  if (free.length) t += ` Je ne compte pas ${listFr(free)} : ${free.length > 1 ? 'ils ne sont' : 'il n’est'} pas dans tes aliments.`;
  return { t: head + t, reco: { slot: r.slot, demain: r.demain, date: r.demain ? nextDate(day.date) : day.date, options: res.options, done: {} } };
}

// « Qu'est-ce que tu sais de moi ? » : la mémoire en quelques phrases
function resume(memo, foodlib, now) {
  const part = (k) => M.faitsDe(memo, k).map((f) => low(f.n));
  const out = [];
  const aime = [...part('aime'), ...part('plat')], pas = part('aimepas'), evite = part('evite');
  if (aime.length) out.push(`tu aimes : ${aime.slice(0, 6).join(', ')}`);
  if (pas.length) out.push(`tu n’aimes pas : ${pas.slice(0, 4).join(', ')}`);
  if (evite.length) out.push(`tu évites : ${evite.slice(0, 4).join(', ')}`);
  const reg = M.regimeDe(memo); if (reg && M.REGIMES[reg]) out.push(`tu es ${M.REGIMES[reg].n.toLowerCase()}`);
  const tm = M.tempsMax(memo); if (tm) out.push(`tu cuisines ${tm} min au plus`);
  const chez = M.chezSoi(memo, foodlib, now).filter((x) => M.DISPONIBLE.has(x.statut)).map((x) => low(x.d.n));
  if (chez.length) out.push(`tu as chez toi : ${chez.slice(0, 6).join(', ')}`);
  return out;
}
function memAnswer(f, memo, day, now) {
  if (MEMQ_RE.test(f)) {
    const r = resume(memo, day.foodlib, now);
    const n = memo.faits.length + memo.dispo.length;
    if (!n) return { t: 'Je ne sais encore rien de tes goûts. Dis-moi ce que tu aimes, ce que tu n’aimes pas, ce que tu as chez toi : je le retiendrai si tu me le confirmes.' };
    return { t: (r.length ? 'Je sais que ' + r.join(' ; ') + '.' : 'Je garde quelques informations sur toi.') + ' Tout est dans « Ce que je sais » : tu peux corriger ou effacer.', open: 'mem' };
  }
  if (GOUTQ_RE.test(f)) {
    const r = resume(memo, day.foodlib, now).filter((x) => /^tu (?:aimes|n’aimes|évites|es)/.test(x));
    return r.length ? { t: 'Tu m’as dit que ' + r.join(' ; ') + '.', open: 'mem' } : { t: 'Tu ne m’as encore rien dit de tes goûts. Dis-moi ce que tu aimes ou pas : je le retiendrai si tu me le confirmes.' };
  }
  if (STOCKQ_RE.test(f)) {
    const list = M.chezSoi(memo, day.foodlib, now).filter((x) => x.statut !== 'epuise');
    if (!list.length) return { t: 'Tu ne m’as pas encore dit ce que tu as chez toi. Dis-le-moi, par exemple « j’ai du riz, des œufs et du thon ».' };
    const by = (s) => list.filter((x) => x.statut === s).map((x) => low(x.d.n));
    const parts = [];
    if (by('confirme').length || by('temporaire').length) parts.push('chez toi : ' + [...by('confirme'), ...by('temporaire')].join(', '));
    if (by('habituel').length) parts.push('d’habitude : ' + by('habituel').join(', '));
    if (by('estime').length) parts.push('sans doute encore là : ' + by('estime').join(', '));
    if (by('expire').length) parts.push('à vérifier, dit il y a longtemps : ' + by('expire').join(', '));
    return { t: cap(parts.join(' ; ')) + '.', open: 'mem' };
  }
  return null;
}

// ---- La mémoire : ce qu'il y a à retenir, montré avant confirmation ----
function memTitre(p, u) {
  if (p.oublis.length && !p.ajouts.length && !p.dispo.length && !p.fini.length && !p.corrections.length) return { titre: 'À oublier', t: 'J’oublie ça ?' };
  if (p.incertain) {
    const one = p.ajouts.length === 1 && !p.dispo.length && !p.fini.length && !p.corrections.length ? p.ajouts[0] : null;
    if (one && one.k === 'temps') return { titre: 'À retenir ?', t: one.min <= 20 ? 'Tu veux que je retienne que tu préfères les repas rapides ?' : `Tu veux que je retienne que tu cuisines ${one.min} min au plus ?`, question: true };
    return { titre: 'À retenir ?', t: 'Tu veux que je retienne ça ?', question: true };
  }
  if (p.corrections.length && !p.ajouts.length && !p.dispo.length) return { titre: 'À corriger', t: u.correction ? 'D’accord, je corrige ?' : 'Je corrige ce que je savais ?' };
  if (p.fini.length && !p.ajouts.length && !p.dispo.length) return { titre: 'À noter', t: 'Je note que tu n’en as plus ?' };
  if (p.dispo.length && !p.ajouts.length) return { titre: 'À noter', t: 'Je note que tu as ça chez toi ?' };
  return { titre: 'À retenir', t: 'Je retiens ça ?' };
}
function lignesMem(p) {
  const out = [];
  const group = (k) => p.ajouts.filter((a) => a.k === k);
  for (const k of ['aime', 'plat', 'aimepas', 'evite']) { const g = group(k); if (g.length) out.push([M.LIBELLE[k], g.map((a) => a.n).join(', ')]); }
  for (const k of ['regime', 'temps', 'cuisine', 'equipement', 'repas', 'habitude']) for (const a of group(k)) out.push([M.LIBELLE[k], M.texteFait(a)]);
  for (const c of p.corrections) out.push(['Je corrige', `${c.n} : ${M.LIBELLE[c.de].toLowerCase()} → ${M.LIBELLE[c.vers].toLowerCase()}`]);
  const hab = p.dispo.filter((d) => d.hab), tmp = p.dispo.filter((d) => !d.hab && d.jusqu), now = p.dispo.filter((d) => !d.hab && !d.jusqu);
  if (now.length) out.push(['Chez toi', now.map((d) => d.n).join(', ')]);
  if (hab.length) out.push(['Chez toi d’habitude', hab.map((d) => d.n).join(', ')]);
  if (tmp.length) out.push(['Pour aujourd’hui', tmp.map((d) => d.n).join(', ')]);
  if (p.fini.length) out.push(['Épuisé', p.fini.map((d) => d.n).join(', ')]);
  for (const o of p.oublis) out.push(['J’oublie', o.k === 'dispo' ? `${o.n} (chez toi)` : o.k === 'temps' ? 'Ton temps de cuisine' : `${o.n} (${M.LIBELLE[o.k].toLowerCase()})`]);
  return out;
}
function memMessage(memo, u, now) {
  const p = M.preparer(memo, u, now);
  if (p.vide) {
    if (p.deja.length) return { t: 'Je le sais déjà : ' + p.deja.map((f) => `${M.LIBELLE[f.k].toLowerCase()} ${f.k === 'temps' ? M.texteFait(f) : low(f.n)}`).join(', ') + '.' };
    return null;
  }
  const tt = memTitre(p, u);
  const forget = !!(p.oublis.length && !p.ajouts.length && !p.dispo.length && !p.fini.length && !p.corrections.length);
  return { t: tt.t, mem: { ...p, titre: tt.titre, question: !!tt.question, forget, lignes: lignesMem(p) }, mstate: 'ask', keep: false };
}

export function answer(text, ctx, conv = newConv()) {
  const t = String(text || '').trim();
  const day = ctx.day(), use = ctx.use ? ctx.use() : {};
  const now = ctx.now ? ctx.now() : Date.now();
  const memo = ctx.memo ? ctx.memo() : M.vide();
  const f = fold(t).replace(/[.!]+$/, '').trim();
  const add = A.parseAdd(t, day.foodlib, use);
  if (add) {
    const unknown = add.unknown.map((u) => A.originalOf(t, u));
    const acts = unknown.length ? { names: unknown.map(nameOf).filter(Boolean), text: unknown.join(', ') } : null;
    if (!add.items.length) {
      if (!acts) return { t: 'Dis-moi ce que tu as mangé et combien, par exemple « 200 g de poulet et 150 g de riz ».' };
      return { t: notFound(unknown) + (acts.names.length === 1 ? ' Tu peux le créer, ou le décrire à l’IA.' : ' Tu peux les décrire à l’IA.'), acts };
    }
    // le créneau dit (« à mon déjeuner »), sinon celui de l'heure
    const plan = A.planAdd({ date: day.date, items: add.items, slot: A.slotIdOf(add.slot) || day.slot || null }, day.foodlib);
    if (!plan.ok) {
      const bad = plan.errors.filter((e) => e.startsWith('quantite:')).map((e) => (day.foodlib.find((x) => x.id === e.slice(9)) || {}).n).filter(Boolean);
      return { t: bad.length ? `La quantité de ${listFr(bad)} me paraît impossible : vérifie-la et redis-moi.` : 'Je n’arrive pas à préparer cet ajout : redis-le-moi autrement.' };
    }
    return { t: (acts ? notFound(unknown) + ' Je note le reste ?' : 'Je note ça pour aujourd’hui ?'), plan, state: 'ask', acts };
  }
  // ce que Ren sait (goûts, chez soi), ce qu'il remarque
  const mq = memAnswer(f, memo, day, now);
  if (mq) return mq;
  if (TREND_RE.test(f)) {
    const tr = C.tendances({ foodlog: day.foodlog, foodlib: day.foodlib, dayact: day.dayact, calbase: day.calbase, protGoal: day.protGoal, memo, now });
    if (!tr.length) return { t: 'Rien de marquant pour l’instant. Je regarde tes deux dernières semaines : il me faut au moins 5 jours notés, et des choses qui se répètent.' };
    return { t: 'Voici ce que je remarque dans ton journal. Ce sont des observations, pas des règles : rien n’est retenu sans ton accord.', trends: tr.map((x) => ({ ...x, state: 'ask' })) };
  }
  // une demande de repas, ce qu'on dit de soi, et la suite d'une demande en cours
  const recettes = ctx.recettes ? ctx.recettes() : [];
  const u = M.comprendre(t, { foodlib: day.foodlib, recettes, now });
  const wantsReco = RECO_RE.test(f) && !u.oubli.length && !u.tout;
  const sansM = [...f.matchAll(/\bsans (?:le |la |les |l'|de |d'|du |des )?([a-z' -]{3,40}?)(?=$|,|\bet\b|\bni\b|\?)/g)].map((m) => m[1].trim()).filter((n) => !/^(?:cuisson|cuisiner|trop|rien|probleme|souci)\b/.test(n));
  const avecM = [...f.matchAll(/\bavec (?:du |de la |des |de l'|d'|un |une |le |la |les |l'|mon |ma |mes )([a-z' -]{3,40}?)(?=$|,|\bet\b|\?)/g)].map((m) => m[1].trim()).filter((n) => !/^(?:ce que|ca|quoi|mes aliments|les aliments|ce qu)/.test(n));
  addTo(conv.exclus, [...u.absents, ...u.pasEnvie, ...sansM, ...u.faits.filter((x) => (x.k === 'aimepas' || x.k === 'evite')).map((x) => x.n)]);
  addTo(conv.envies, [...u.envies, ...avecM]);
  addTo(conv.inclus, u.dispo.map((d) => d.n));
  if (u.rapide || RAPIDE_RE.test(f)) conv.rapide++;
  // retirer de « exclus » ce qu'on vient de déclarer
  conv.exclus = conv.exclus.filter((n) => !u.dispo.some((d) => M.designe(n, d.n)));

  if (u.tout) {
    const ids = [...memo.faits.map((x) => ({ id: x.id, n: x.n, k: x.k })), ...memo.dispo.map((d) => ({ id: d.id, n: d.n, k: 'dispo' }))];
    if (!ids.length) return { t: 'Il n’y a rien à oublier : je ne sais encore rien de toi.' };
    return { t: 'J’oublie tout ce que je sais de toi ? Tes goûts, tes habitudes et ce que tu as chez toi seront effacés.', mem: { ajouts: [], corrections: [], deja: [], dispo: [], fini: [], oublis: ids, incertain: false, vide: false, titre: 'Tout oublier', tout: true, forget: true, lignes: [['J’oublie', `${ids.length} information${ids.length > 1 ? 's' : ''}`]] }, mstate: 'ask', keep: false };
  }
  // « je n'ai pas de poulet » alors qu'il était compté chez soi : épuisé ? (à confirmer)
  const chez = M.chezSoi(memo, day.foodlib, now).filter((x) => M.DISPONIBLE.has(x.statut));
  const plusLa = u.absents.map((n) => chez.find((x) => M.designe(n, x.d.n) || (x.food && M.designe(n, x.food.n)))).filter(Boolean);
  const uMem = plusLa.length ? { ...u, fini: [...u.fini, ...plusLa.map((x) => ({ n: x.d.n, ...(x.d.fid ? { fid: x.d.fid } : {}) }))] } : u;
  // « plus rapide » demandé plusieurs fois, sans temps de cuisine retenu : on propose de le retenir
  const proposeRapide = conv.rapide >= 2 && !conv.rapideDemande && !M.tempsMax(memo) && !uMem.faits.some((x) => x.k === 'temps');
  if (proposeRapide) conv.rapideDemande = true;
  const uMem2 = proposeRapide ? { ...uMem, faits: [...uMem.faits, { k: 'temps', n: 'Temps de cuisine', min: 20, incertain: true }] } : uMem;
  const mem = memMessage(memo, uMem2, now);

  // la demande de repas : nouvelle, ou la suite de celle en cours
  let lead = '';
  if (wantsReco) {
    const rs = recoSlot(f, now);
    conv.reco = { ...rs, prot: PROT_RE.test(f), leger: LEGER_RE.test(f), rapide: RAPIDE_RE.test(f) || u.rapide, vus: [], mains: [] };
  } else if (conv.reco) {
    const r = conv.reco;
    let follow = false;
    if (AUTRE_RE.test(f)) { r.vus = [...r.vus, ...(r.shown || [])]; r.mains = [...(r.mains || []), ...(r.shownMains || [])]; follow = true; lead = 'Autre idée.'; }
    if (RAPIDE_RE.test(f) || u.rapide) { r.rapide = true; r.vus = []; r.mains = []; follow = true; lead = lead || 'Plus rapide.'; }
    if (LEGER_RE.test(f)) { r.leger = true; r.vus = []; r.mains = []; follow = true; lead = lead || 'Plus léger.'; }
    if (PROT_RE.test(f) && /\b(?:plus|riche|davantage|beaucoup)\b/.test(f)) { r.prot = true; r.vus = []; r.mains = []; follow = true; lead = lead || 'Avec plus de protéines.'; }
    if (/\b(?:ce soir|diner|soir|midi|dejeuner|petit[ -]?dej\w*|matin|collation|gouter|demain)\b/.test(f) && f.split(' ').length <= 8) { Object.assign(r, recoSlot(f, now)); r.vus = []; r.mains = []; follow = true; }
    const without = [...u.absents, ...u.pasEnvie, ...sansM, ...u.faits.filter((x) => x.k === 'aimepas' || x.k === 'evite').map((x) => x.n)];
    if (without.length) { follow = true; r.vus = []; r.mains = []; lead = `D’accord, sans ${listFr(without.map(low))}.`; }
    if (u.envies.length || avecM.length || u.dispo.length) { follow = true; r.vus = []; r.mains = []; lead = lead || 'D’accord, avec ça.'; }
    if (!follow) conv.reco = null;
  }
  if (conv.reco && (wantsReco || lead)) {
    const rm = recoMessage(ctx, conv, lead);
    if (mem) return { ...rm, t: rm.t + ' ' + mem.t, mem: mem.mem, mstate: 'ask', keep: false };
    return rm;
  }
  if (mem) return mem;
  if (u.hypothese) return { t: 'Je ne retiens rien : c’est une hypothèse. Dis-le-moi quand c’est vrai pour toi.' };
  if (u.tiers) return { t: 'Je ne retiens que ce qui te concerne, toi.' };
  if (u.absents.length || u.pasEnvie.length) return { t: `D’accord, je ne compte pas sur ${listFr([...u.absents, ...u.pasEnvie].map(low))} pour mes idées de repas.` };
  if (u.envies.length) return { t: `Noté pour cette fois. Demande-moi « qu’est-ce que je peux manger ? » : je partirai de ${listFr(u.envies.map(low))}.` };

  const v = A.foodAnswer(t, day.foodlib, use);
  if (v) return { t: v.text };
  const c = A.dayContext(day), a = A.localAnswer(t, c);
  if (a && a.intent === 'bilan') {
    // la carte montre les macros : le texte dit le reste et les repas
    const head = c.left >= 0 ? `${nf(c.eaten)} kcal sur ${nf(c.target)}, il en reste ${nf(c.left)}.` : `${nf(c.eaten)} kcal sur ${nf(c.target)}, ${nf(-c.left)} au-dessus de ton objectif.`;
    const n = c.meals.length, meals = n ? ` ${n} aliment${n > 1 ? 's' : ''} noté${n > 1 ? 's' : ''}${c.incomplete ? `, dont ${c.incomplete} sans glucides ni lipides` : ''}.` : ' Rien de noté pour l’instant.';
    return { t: 'Aujourd’hui : ' + head + meals, card: slim(a.card) };
  }
  if (a) return { t: a.text, card: slim(a.card) };
  const lw = t.toLowerCase();
  if (/^(merci|super|parfait|top|ok|d'accord|d’accord|cool|génial)\b/.test(lw)) return { t: 'Avec plaisir.' };
  if (/^(salut|bonjour|bonsoir|coucou|hello|hey|yo)\b/.test(lw)) return { t: 'Salut ! ' + CAN };
  return { t: CAN };
}
// Le premier mot de Ren, à l'ouverture : la journée en une phrase
export function greeting(ctx) {
  const c = A.dayContext(ctx.day());
  if (!c.meals.length) return 'Rien de noté aujourd’hui. Dis-moi ce que tu as mangé, par exemple « 200 g de poulet et 150 g de riz », ou demande-moi ce qu’il te reste.';
  const head = c.left >= 0 ? `${nf(c.eaten)} kcal sur ${nf(c.target)} aujourd’hui, il t’en reste ${nf(c.left)}.` : `${nf(c.eaten)} kcal sur ${nf(c.target)} aujourd’hui, ${nf(-c.left)} au-dessus.`;
  return head + ' Demande-moi ce qu’il te reste ou un bilan, ou dis-moi ce que tu as mangé.';
}
// Le nombre d'informations que Ren garde : ce qui est dit et confirmé, et ce qui est compté chez soi
export function memCount(memo, now) { return memo.faits.length + memo.dispo.filter((d) => M.statut(d, now) !== 'expire').length; }

// ---- Dessins ----
const LABEL = { kcal: 'Calories', p: 'Protéines', g: 'Glucides', l: 'Lipides' };
const UNIT = { kcal: 'kcal', p: 'g', g: 'g', l: 'g' };
function gauge(k, eaten, target) {
  const pct = target > 0 ? Math.max(0, Math.min(100, (eaten / target) * 100)) : 0;
  const over = k === 'kcal' && eaten > target;
  return `<div class="rn-g${over ? ' over' : ''}"><span class="rn-gk">${LABEL[k]}</span><span class="rn-gv num"><b>${nf(eaten)}</b> / ${nf(target)}\u00a0${UNIT[k]}</span><span class="rn-bar" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></span></div>`;
}
function cardHtml(c) {
  if (!c) return '';
  if (c.type === 'reste') return `<div class="rn-card">${gauge(c.k, c.eaten, c.target)}</div>`;
  if (c.type === 'bilan') return `<div class="rn-card">${gauge('kcal', c.eaten, c.target)}${['p', 'g', 'l'].map((k) => gauge(k, c.macros[k].eaten, c.macros[k].target)).join('')}</div>`;
  // par repas : la part de chaque créneau dans ce qui a été mangé
  if (c.type === 'slots') return `<div class="rn-card">${c.slots.map((x) => { const pc = c.eaten > 0 ? Math.round((x.k / c.eaten) * 100) : 0;
    return `<div class="rn-g"><span class="rn-gk">${esc(x.n)}</span><span class="rn-gv num"><b>${nf(x.k)}</b>\u00a0kcal · ${pc}\u00a0%</span><span class="rn-bar" aria-hidden="true"><i style="width:${pc}%"></i></span></div>`; }).join('')}</div>`;
  return '';
}
function planHtml(m, i) {
  const p = m.plan, full = p.lines.every((l) => l.g != null && l.l != null), tot = p.totals;
  const rows = p.lines.map((l) => `<li><span class="rn-pn">${esc(l.n)}</span><span class="rn-pq num">${esc(l.label)}</span><span class="rn-pk num">${nf(l.k)}\u00a0kcal</span></li>`).join('');
  const foot = m.state === 'ask'
    ? `<div class="rn-btns"><button type="button" class="tr-btn ghost" data-rc="no" data-i="${i}">Annuler</button><button type="button" class="tr-btn" data-rc="ok" data-i="${i}">Ajouter</button></div>`
    : `<p class="rn-pst${m.state === 'done' ? ' done' : ''}">${m.state === 'done' ? 'Ajouté ' + ((SLOTS.find((x) => x.id === m.plan.slot) || { a: 'à aujourd’hui' }).a) : 'Rien d’ajouté'}</p>`;
  const when = (SLOTS.find((x) => x.id === p.slot) || { a: 'aujourd’hui' }).a;
  return `<div class="rn-card rn-plan"><p class="rn-pt">À noter ${when}</p><ul class="rn-pl">${rows}</ul>
    <p class="rn-ptot num"><b>${nf(tot.k)}\u00a0kcal</b> · P\u00a0${nf(tot.p)}${full ? ` · G\u00a0${nf(tot.g)} · L\u00a0${nf(tot.l)}` : ''}</p>${foot}</div>`;
}
function actsHtml(a, i) {
  const create = a.names.length === 1 ? `<button type="button" class="tr-btn ghost" data-rc="create" data-i="${i}">Créer «\u00a0${esc(a.names[0])}\u00a0»</button>` : '';
  return `<div class="rn-btns rn-acts">${create}<button type="button" class="tr-btn ghost" data-rc="ai" data-i="${i}">Le décrire à l’IA</button></div>`;
}
// ce qu'il y a à retenir, à corriger ou à oublier : à confirmer
function memHtml(m, i) {
  const p = m.mem;
  const rows = (p.lignes || []).map(([k, v]) => `<li><span class="rn-mk">${esc(k)}</span><span class="rn-mv">${esc(fr(v))}</span></li>`).join('');
  const forget = !!(p.tout || p.forget);
  const has = (k) => Array.isArray(p[k]) && p[k].length > 0;
  const okL = p.tout ? 'Tout oublier' : forget ? 'Oublier' : p.question ? 'Oui, retiens-le' : has('corrections') && !has('ajouts') ? 'Corriger' : has('fini') && !has('ajouts') && !has('dispo') ? 'C’est épuisé' : 'Retenir';
  const foot = m.mstate === 'ask' && !m.fige
    ? `<div class="rn-btns"><button type="button" class="tr-btn ghost" data-rc="mno" data-i="${i}">${p.question ? 'Non' : 'Non merci'}</button><button type="button" class="tr-btn${p.tout ? ' danger' : ''}" data-rc="mok" data-i="${i}">${okL}</button></div>`
    : `<p class="rn-pst${m.mstate === 'done' ? ' done' : ''}">${m.mstate === 'done' ? (forget ? 'Oublié' : 'Retenu') : 'Rien de retenu'}</p>`;
  return `<div class="rn-card rn-mem"><p class="rn-pt">${esc(p.titre || 'À retenir')}</p><ul class="rn-ml">${rows}</ul>${foot}</div>`;
}
// les repas proposés : chacun se note d'un geste dans le bon créneau
function recoHtml(m, i) {
  const r = m.reco;
  return r.options.map((o, j) => {
    // une idée de Ren IA porte son propre créneau (et son jour) ; les idées sans IA, celui de la demande
    const au = AU(o.slot || r.slot, o.demain != null ? o.demain : r.demain);
    const full = !o.tot.incomplet;
    const rows = o.lignes.map((l) => `<li><span class="rn-pn">${esc(l.n)}</span><span class="rn-pq num">${esc(l.label)}</span><span class="rn-pk num">${nf(l.k)}\u00a0kcal</span></li>`).join('');
    const why = (o.pourquoi || []).length ? `<p class="rn-why">${o.pourquoi.map((x) => esc(fr(x))).join(' · ')}</p>` : '';
    const kind = o.type === 'ia' ? 'Valeurs calculées par Grind' : o.type === 'recette' ? 'Recette' : o.type === 'habituel' ? 'Ton repas habituel' : 'Avec ce que tu as';
    const done = r.done && r.done[j];
    const foot = done ? `<p class="rn-pst done">Noté ${esc(au)}</p>` : m.fige ? '' : `<div class="rn-btns"><button type="button" class="tr-btn ghost" data-rc="rnote" data-i="${i}" data-o="${j}">Noter ${esc(au)}</button></div>`;
    return `<div class="rn-card rn-reco"><p class="rn-pt">Idée ${j + 1} · ${kind}</p><p class="rn-rt">${esc(o.titre)}</p><ul class="rn-pl">${rows}</ul>
      <p class="rn-ptot num"><b>${nf(o.tot.k)}\u00a0kcal</b> · P\u00a0${nf(o.tot.p)}${full ? ` · G\u00a0${nf(o.tot.g)} · L\u00a0${nf(o.tot.l)}` : ''}${o.min ? ` · ${o.min}\u00a0min` : ''}</p>${why}${foot}</div>`;
  }).join('');
}
// ce que Ren remarque : une observation, et ce qu'on peut en faire (le retenir, des repas) ou l'ignorer
function trendsHtml(m, i) {
  return m.trends.map((x, j) => {
    const acts = x.state === 'seen' || (m.fige && x.state === 'ask') ? '' : x.state !== 'ask' ? `<p class="rn-pst${x.state === 'done' ? ' done' : ''}">${x.state === 'done' ? (x.action && x.action.fait ? 'Retenu' : 'C’est parti') : 'Ignoré'}</p>`
      : x.action && x.action.fait ? `<div class="rn-btns"><button type="button" class="tr-btn ghost" data-rc="tno" data-i="${i}" data-o="${j}">Non</button><button type="button" class="tr-btn" data-rc="tok" data-i="${i}" data-o="${j}">Oui, retiens-le</button></div>`
        : x.action && x.action.reco ? `<div class="rn-btns"><button type="button" class="tr-btn ghost" data-rc="tno" data-i="${i}" data-o="${j}">Ignorer</button><button type="button" class="tr-btn" data-rc="treco" data-i="${i}" data-o="${j}">Me proposer un repas</button></div>` : '';
    return `<div class="rn-card rn-tend"><p class="rn-pt">Observé dans ton journal</p><p class="rn-tt">${esc(fr(x.texte))}</p>${x.propose ? `<p class="rn-why">${esc(fr(x.propose))}</p>` : ''}${acts}</div>`;
  }).join('');
}
// Le texte de Ren IA : des paragraphes, des retours à la ligne, le gras du modèle ; tout le reste est échappé
export function texteIa(t) {
  return '<div class="rch-t">' + String(t || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    .map((p) => `<p>${esc(fr(p)).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')}</p>`).join('') + '</div>';
}
// Pourquoi Ren répond sans IA alors que Ren IA est activé : une ligne sous la réponse
export function raisonLocale(err, quota) {
  if (err === 'quota') return quota && quota.limit ? `tes ${quota.limit} messages IA du jour sont utilisés` : 'tes messages IA du jour sont utilisés';
  if (err === 'rate') return 'trop de messages en une minute';
  if (err === 'tokens') return 'limite du jour atteinte';
  if (err === 'offline') return 'pas de réseau';
  if (err === 'timeout') return 'l’IA a mis trop de temps';
  if (err === 'session' || err === 'compte') return 'reconnecte-toi pour retrouver l’IA';
  return 'l’IA est indisponible pour le moment';
}
// La carte de consentement de Ren IA : ce qui part chez OpenAI, ce qui n'y part jamais
function consentHtml(m, i, coach) {
  const foot = m.cstate === 'ask' && !m.fige
    ? `<div class="rn-btns"><button type="button" class="tr-btn ghost" data-rc="iano" data-i="${i}">Rester sans IA</button><button type="button" class="tr-btn" data-rc="iaok" data-i="${i}">Activer ${esc(coach)} IA</button></div>`
    : `<p class="rn-pst${m.cstate === 'done' ? ' done' : ''}">${m.cstate === 'done' ? 'Activé' : 'Sans IA'}</p>`;
  return `<div class="rn-card rn-ia"><p class="rn-pt">${esc(coach)} IA</p>
    <p class="rn-tt">${esc(fr(`Je peux te répondre avec une IA : un modèle d’OpenAI, aux États-Unis. Pour cela, tes messages et un résumé de ta journée (objectifs, repas, préférences, ce que tu as chez toi) lui sont envoyés.`))}</p>
    <p class="rn-why">${esc(fr('Jamais ton poids, tes mesures, tes photos ni ton e-mail. OpenAI peut garder ces échanges jusqu’à 30 jours pour lutter contre les abus ; ils ne servent pas à entraîner ses modèles. Rien n’est noté sans ton accord.'))}</p>${foot}</div>`;
}
const CHAT_IC = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 18.5 3.5 21l4-1.4A9 9 0 1 0 5 18.5z"/></svg>';
const SEND_IC = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>';
const MEM_IC = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 4.5h10.5a2 2 0 0 1 2 2V20H8a2 2 0 0 1-2-2V4.5z"/><path d="M6 18a2 2 0 0 1 2-2h10.5"/><path d="M10 8.5h5M10 11.5h3.5"/></svg>';
export { CHAT_IC, MEM_IC };

// ---- L'écran ----
export function openChat(ctx) {
  const now = () => (ctx.now ? ctx.now() : Date.now());
  const coach = (ctx.coach && ctx.coach()) || { id: 'ren', name: 'Ren' };
  const face = (ctx.face && ctx.face()) || '';
  const conv = newConv();
  // l'historique gardé, puis les messages de cette ouverture dans l'ordre (keep : à garder ; le mot
  // d'accueil et ce qui attend une confirmation ne le sont pas). Les cartes gardées ne se rejouent pas (fige).
  const hist = (ctx.load ? ctx.load() : []).filter((m) => m && (m.who === 'me' || m.who === 'ren') && typeof m.t === 'string').slice(-KEEP)
    .map((m) => ({ ...m, fige: true }));
  const sess = [];
  const all = () => hist.concat(sess);
  const memo = () => (ctx.memo ? ctx.memo() : M.vide());
  // Ren IA : l'état se relit à chaque fois (connexion, consentement) ; busy pendant une réponse de l'IA
  const ia = ctx.ia || null;
  const etat = () => { try { return ia ? ia.etat() : 'local'; } catch (e) { return 'local'; } };
  let busy = false;
  const node = el(`<div class="pe rch">
    <div class="pe-top"><button type="button" class="pe-back" data-rc="close">${ICON.back}<span>Nutrition</span></button>
      <span class="rch-who">${face ? `<img src="${esc(face)}" alt="">` : ''}<b>${esc(coach.name)}</b></span>
      <button type="button" class="rch-sp rch-mem" data-rc="mem">${MEM_IC}<span class="rch-mem-t">Ce que je sais</span><b class="rch-n num" hidden></b></button></div>
    <div class="rch-list" role="log" aria-live="polite" aria-label="Conversation avec ${esc(coach.name)}"></div>
    <div class="rch-foot">
      <div class="rch-sug" role="group" aria-label="Suggestions">${SUGGESTIONS.map((x, i) => `<button type="button" class="rch-chip" data-s="${i}">${esc(x.t)}</button>`).join('')}</div>
      <form class="rch-in" autocomplete="off"><label class="rch-lbl" for="rchIn">Ton message à ${esc(coach.name)}</label>
        <input id="rchIn" type="text" enterkeyhint="send" autocomplete="off" autocapitalize="sentences" maxlength="1000" placeholder="Demande à ${esc(coach.name)}…">
        <button type="submit" class="rch-send" aria-label="Envoyer" disabled>${SEND_IC}</button></form>
      <p class="rch-note"></p>
    </div></div>`);
  const list = node.querySelector('.rch-list'), form = node.querySelector('form'), input = node.querySelector('input'), send = node.querySelector('.rch-send');
  const badge = node.querySelector('.rch-n');
  const drawBadge = () => { const n = memCount(memo(), now()); badge.hidden = !n; badge.textContent = n; };
  drawBadge();
  // en bas : qui répond (Ren IA ou sans IA), les messages IA du jour, et de quoi changer
  const note = node.querySelector('.rch-note');
  function drawNote() {
    const e = etat(), n = esc(coach.name);
    if (e === 'ok') {
      const q = ia.quota ? ia.quota() : null, left = q && q.limit ? Math.max(0, q.limit - q.used) : null;
      note.innerHTML = `${n} IA : un modèle d’OpenAI répond avec ta journée.${left != null ? ` ${left}\u00a0message${left > 1 ? 's' : ''} IA restant${left > 1 ? 's' : ''} aujourd’hui.` : ''} <button type="button" class="rch-mode" data-rc="iaoff">Répondre sans IA</button>`;
    } else if (e === 'consent' || e === 'off') note.innerHTML = `Sans IA : ${n} répond avec ta journée et ce que tu lui as appris. <button type="button" class="rch-mode" data-rc="iaon">Activer ${n} IA</button>`;
    else if (e === 'compte') note.innerHTML = `Sans IA : ${n} répond avec ta journée et ce que tu lui as appris. <button type="button" class="rch-mode" data-rc="iacompte">Se connecter pour ${n} IA</button>`;
    else note.textContent = `Sans IA : ${coach.name} répond avec ta journée et ce que tu lui as appris.`;
  }
  drawNote();
  // le clavier du téléphone : l'écran se cale sur la partie visible, la saisie reste au-dessus du clavier
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  const fit = () => {
    const back = node.parentElement; if (!back || !vv) return;
    back.style.top = vv.offsetTop + 'px'; back.style.bottom = 'auto'; back.style.height = vv.height + 'px';
    list.scrollTop = list.scrollHeight;
  };
  let close = null;
  close = openLayer(node, { sheet: false, label: 'Parler à ' + coach.name, guard: () => close(),
    onClose: () => { if (vv) { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); } } });
  if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); }

  // l'historique sur le téléphone : les 20 derniers messages, réduits à ce qu'on en montre
  function keep() {
    const out = all().filter((m) => m.keep !== false).slice(-KEEP).map((m) => {
      const o = { who: m.who, t: m.t, at: m.at };
      if (m.ia) o.ia = 1;
      if (m.local) o.local = m.local;
      if (m.card) o.card = m.card;
      if (m.acts) o.acts = m.acts;
      if (m.plan) { o.plan = { slot: m.plan.slot || null, lines: m.plan.lines.map((l) => ({ n: l.n, label: l.label, k: l.k, g: l.g, l: l.l })), totals: m.plan.totals }; o.state = m.state; }
      if (m.mem) { o.mem = { titre: m.mem.titre, lignes: m.mem.lignes, question: !!m.mem.question, tout: !!m.mem.tout, forget: !!m.mem.forget }; o.mstate = m.mstate; }
      if (m.reco) o.reco = { slot: m.reco.slot, demain: m.reco.demain, done: m.reco.done, options: m.reco.options.map((x) => ({ titre: x.titre, type: x.type, lignes: x.lignes.map((l) => ({ n: l.n, label: l.label, k: l.k })), tot: x.tot, pourquoi: x.pourquoi, min: x.min,
        ...(x.slot ? { slot: x.slot, demain: !!x.demain } : {}) })) };
      if (m.trends) o.trends = m.trends.map((x) => ({ texte: x.texte, propose: x.propose, state: x.state === 'ask' ? 'seen' : x.state, action: x.action ? (x.action.fait ? { fait: 1 } : { reco: 1 }) : null }));
      return o;
    });
    if (ctx.save) ctx.save(out);
  }
  function msgHtml(m, i) {
    if (m.who === 'me') return `<div class="rch-m me" data-mi="${i}"><p>${esc(fr(m.t))}</p></div>`;
    const open = m.open === 'mem' && !m.fige ? `<div class="rn-btns"><button type="button" class="tr-btn ghost" data-rc="mem" data-i="${i}">Voir ce que je sais</button></div>` : '';
    // Ren IA écrit en paragraphes ; une réponse sans IA, quand l'IA est activée, le dit sous la bulle
    const body = m.ia ? texteIa(m.t) : `<p>${esc(fr(m.t))}</p>`;
    const local = m.local ? `<p class="rn-local">Réponse locale, sans IA · ${esc(m.local)}</p>` : '';
    return `<div class="rch-m ren${m.ia ? ' ia' : ''}" data-mi="${i}">${face ? `<img class="rch-f" src="${esc(face)}" alt="">` : `<span class="rch-f" aria-hidden="true">${esc(coach.name.charAt(0))}</span>`}
      <div class="rch-b">${body}${local}${m.consent ? consentHtml(m, i, coach.name) : ''}${cardHtml(m.card)}${m.plan ? planHtml(m, i) : ''}${m.acts ? actsHtml(m.acts, i) : ''}${m.reco ? recoHtml(m, i) : ''}${m.trends ? trendsHtml(m, i) : ''}${m.mem ? memHtml(m, i) : ''}${open}</div></div>`;
  }
  // dessiner les messages à partir de from (les précédents ne bougent pas : un lecteur d'écran n'annonce
  // que les nouveaux) ; un jour nouveau a son intertitre
  function drawFrom(from, smooth) {
    const msgs = all(), t = now();
    let html = '', last = from > 0 ? dayLabel(msgs[from - 1].at || t, t) : null;
    for (let i = from; i < msgs.length; i++) {
      const lb = dayLabel(msgs[i].at || t, t);
      if (lb !== last) { html += `<p class="rch-day">${lb}</p>`; last = lb; }
      html += msgHtml(msgs[i], i);
    }
    list.insertAdjacentHTML('beforeend', html);
    requestAnimationFrame(() => { try { list.scrollTo({ top: list.scrollHeight, behavior: smooth && !REDUCED ? 'smooth' : 'auto' }); } catch (e) { list.scrollTop = list.scrollHeight; } });
  }
  function redraw(i) {
    const n = list.querySelector(`[data-mi="${i}"]`);
    if (n) n.outerHTML = msgHtml(all()[i], i);
  }
  function push(m) { sess.push(m); keep(); }
  function reply(r) {
    const m = { who: 'ren', t: r.t, at: now() };
    for (const k of ['card', 'acts', 'reco', 'trends', 'open', 'ia', 'local']) if (r[k]) m[k] = r[k];
    if (r.plan) { m.plan = r.plan; m.state = r.state; m.keep = false; }
    if (r.mem) { m.mem = r.mem; m.mstate = r.mstate || 'ask'; m.keep = false; }
    push(m);
  }
  // Ren IA écrit : trois points dans la conversation, la saisie attend
  function setBusy(on) {
    busy = on;
    input.disabled = on; send.disabled = on || !input.value.trim();
    const old = list.querySelector('.rch-typing'); if (old) old.remove();
    if (on) {
      list.insertAdjacentHTML('beforeend', `<div class="rch-m ren rch-typing" role="status" aria-label="${esc(coach.name)} écrit…"><span class="rch-f" aria-hidden="true">${esc(coach.name.charAt(0))}</span><div class="rch-b"><span class="rch-dots" aria-hidden="true"><i></i><i></i><i></i></span></div></div>`);
      list.scrollTop = list.scrollHeight;
    }
  }
  // la carte de consentement, une fois par ouverture
  let consentShown = false;
  function showConsent() {
    if (consentShown && sess.some((m) => m.consent && m.cstate === 'ask')) return;
    consentShown = true;
    const from = all().length;
    push({ who: 'ren', t: INVITE_IA, consent: true, cstate: 'ask', at: now(), keep: false });
    drawFrom(from, true);
  }
  // la réponse de Ren IA : son texte, ses idées de repas (à noter), ce qu'il propose de retenir (à confirmer)
  function replyIa(r) {
    const m = { who: 'ren', t: r.texte, ia: true, at: now() };
    if (r.repas.length) {
      const o0 = r.repas[0];
      m.reco = { slot: o0.slot, demain: o0.demain, date: o0.date, options: r.repas, done: {} };
    }
    if (r.memU) {
      const mm = memMessage(memo(), r.memU, now());
      if (mm && mm.mem) { m.mem = mm.mem; m.mstate = 'ask'; m.keep = false; if (!m.t) m.t = mm.t; }
      else if (mm && !m.t) m.t = mm.t;
    }
    if (!m.t) m.t = m.reco ? 'Voilà ce que je te propose.' : 'D’accord.';
    push(m);
  }
  async function ask(text) {
    const e = etat();
    const t = String(text || '').trim().slice(0, e === 'ok' ? 1000 : 300);
    if (!t || busy) return;
    const from = all().length;
    push({ who: 'me', t, at: now() });
    if (e !== 'ok') {
      reply(answer(t, ctx, conv));
      drawFrom(from, true);
      return;
    }
    drawFrom(from, true);
    const historique = renHistorique(all().slice(0, -1));
    setBusy(true);
    let r;
    try { r = await converser(t, ctx, { historique, appel: ia.appel, now: now(), coach: coach.name }); } catch (x) { r = { ok: false, err: 'busy' }; }
    setBusy(false);
    const from2 = all().length;
    if (r.ok) replyIa(r);
    else {
      // le secours : Ren sans IA répond, et le dit
      const loc = answer(t, ctx, conv);
      reply({ ...loc, local: raisonLocale(r.err, r.quota || (ia.quota && ia.quota())) });
      if (r.err === 'consent') { ia.desactiver(); showConsent(); }
    }
    drawFrom(from2, true);
    drawNote();
    try { input.focus({ preventScroll: true }); } catch (x) { /* rien */ }
  }
  // le consentement : activé, ou Ren reste sans IA
  function settleConsent(i, ok) {
    const m = all()[i];
    if (!m || !m.consent || m.cstate !== 'ask') return;
    m.cstate = ok ? 'done' : 'no';
    if (ok) ia.activer(); else ia.desactiver();
    redraw(i);
    const from = all().length;
    push({ who: 'ren', t: ok ? 'C’est activé : je te réponds maintenant avec l’IA. Tu peux revenir sans IA en bas de l’écran.' : 'D’accord, je reste sans IA. Tu peux m’activer en bas de l’écran.', at: now(), keep: false });
    drawFrom(from, true);
    drawNote();
  }
  // un ajout tranché : il rejoint l'historique, suivi du mot de Ren
  function settle(i, ok) {
    const m = all()[i];
    if (!m || !m.plan || m.state !== 'ask') return;
    m.state = ok ? 'done' : 'no'; m.keep = true;
    if (ok) ctx.add(m.plan);
    redraw(i);
    const from = all().length;
    if (ok) {
      const c = A.dayContext(ctx.day());
      push({ who: 'ren', t: `C’est noté : ${nf(m.plan.totals.k)} kcal de plus. ` + (c.left >= 0 ? `Il te reste ${nf(c.left)} kcal.` : `Tu es ${nf(-c.left)} kcal au-dessus de ton objectif.`), at: now() });
    } else push({ who: 'ren', t: 'D’accord, je n’ajoute rien.', at: now() });
    drawFrom(from, true);
  }
  // ce qu'il y avait à retenir : confirmé (enregistré dans la mémoire), ou non
  function settleMem(i, ok) {
    const m = all()[i];
    if (!m || !m.mem || m.mstate !== 'ask') return;
    m.mstate = ok ? 'done' : 'no'; m.keep = true;
    const p = m.mem, forget = !!(p.tout || p.forget);
    if (ok && ctx.setMemo) ctx.setMemo(M.appliquer(memo(), p, now()));
    redraw(i);
    drawBadge();
    const from = all().length;
    const t = !ok ? 'D’accord, je ne retiens rien.' : p.tout ? 'C’est fait : je ne sais plus rien de toi.' : forget ? 'C’est oublié.'
      : p.fini.length && !p.ajouts.length && !p.dispo.length ? `C’est noté : plus de ${listFr(p.fini.map((d) => low(d.n)))}.`
        : 'C’est retenu. Je m’en sers pour te proposer des repas ; tout est dans « Ce que je sais ».';
    push({ who: 'ren', t, at: now() });
    drawFrom(from, true);
  }
  // un repas proposé, noté dans son créneau (aujourd'hui ou demain)
  function noteReco(i, j) {
    const m = all()[i];
    if (!m || !m.reco || m.fige || (m.reco.done && m.reco.done[j])) return;
    const o = m.reco.options[j]; if (!o) return;
    // un aliment du catalogue Ciqual proposé par Ren IA rejoint Mes aliments maintenant, à la confirmation
    // (le même que depuis la recherche ; déjà là, il est repris)
    if (o.lignes.some((l) => l.cat) && !ctx.alimentCatalogue) return;
    const items = o.lignes.map((l) => ({ fid: l.cat ? ctx.alimentCatalogue(l.cat) : l.fid, q: l.q }));
    const day = ctx.day();
    const slot = o.slot || m.reco.slot, demain = o.demain != null ? o.demain : m.reco.demain;
    const plan = A.planAdd({ date: o.date || m.reco.date || day.date, items, slot }, day.foodlib);
    if (!plan.ok) return;
    ctx.add(plan);
    m.reco.done = { ...(m.reco.done || {}), [j]: true };
    redraw(i);
    keep();
    const from = all().length;
    const c = A.dayContext(ctx.day());
    const left = demain ? '' : ' ' + (c.left >= 0 ? `Il te reste ${nf(c.left)} kcal.` : `Tu es ${nf(-c.left)} kcal au-dessus de ton objectif.`);
    push({ who: 'ren', t: `C’est noté ${AU(slot, demain)} : ${nf(plan.totals.k)} kcal.${left}`, at: now() });
    drawFrom(from, true);
  }
  function settleTrend(i, j, act) {
    const m = all()[i];
    if (!m || !m.trends || m.fige) return;
    const x = m.trends[j]; if (!x || x.state !== 'ask') return;
    const t0 = now();
    let mm = memo();
    if (act === 'tok' && x.action && x.action.fait) mm = M.retenir(mm, [x.action.fait], t0);
    mm = M.repondre(mm, x.cle, act === 'tno' ? 'non' : 'oui', t0);
    if (ctx.setMemo) ctx.setMemo(mm);
    x.state = act === 'tno' ? 'no' : 'done';
    redraw(i); drawBadge(); keep();
    const from = all().length;
    if (act === 'treco') {
      const rs = { slot: x.action.reco.slot || recoSlot('', t0).slot, demain: false, cur: slotOfTime(new Date(t0)) };
      if (C.ORDRE.indexOf(rs.slot) < C.ORDRE.indexOf(rs.cur)) rs.demain = true;
      conv.reco = { ...rs, prot: !!x.action.reco.prot, leger: !!x.action.reco.leger, rapide: false, vus: [], mains: [] };
      reply(recoMessage(ctx, conv));
    } else push({ who: 'ren', t: act === 'tok' ? 'C’est retenu.' : 'D’accord, je n’en tiens pas compte.', at: now() });
    drawFrom(from, true);
  }

  node.addEventListener('click', (e) => {
    const b = e.target.closest('[data-rc], [data-s]');
    if (!b) return;
    if (b.dataset.s != null) {
      const sg = SUGGESTIONS[+b.dataset.s];
      if (sg.fill) { input.value = sg.fill; send.disabled = false; try { input.focus(); input.setSelectionRange(sg.fill.length, sg.fill.length); } catch (x) { /* rien */ } return; }
      ask(sg.t); return;
    }
    const act = b.dataset.rc, i = +b.dataset.i, m = all()[i];
    if (act === 'close') { close(); return; }
    if (act === 'mem') { openMemoire(ctx, { coach, onChange: drawBadge }); return; }
    if (act === 'iaon') { showConsent(); return; }
    if (act === 'iaoff') { ia.desactiver(); drawNote(); const from = all().length; push({ who: 'ren', t: 'D’accord : je te réponds sans IA à partir de maintenant.', at: now(), keep: false }); drawFrom(from, true); return; }
    if (act === 'iacompte') { close(); ia.connecter(); return; }
    if (!m) return;
    if (act === 'iaok' || act === 'iano') { settleConsent(i, act === 'iaok'); return; }
    if (act === 'ok' || act === 'no') { settle(i, act === 'ok'); return; }
    if (act === 'mok' || act === 'mno') { settleMem(i, act === 'mok'); return; }
    if (act === 'rnote') { noteReco(i, +b.dataset.o); return; }
    if (act === 'tok' || act === 'tno' || act === 'treco') { settleTrend(i, +b.dataset.o, act); return; }
    if (act === 'create' && m.acts) { close(); ctx.create(m.acts.names[0]); return; }
    if (act === 'ai' && m.acts) { close(); ctx.analyse(m.acts.text); }
  });
  input.addEventListener('input', () => { send.disabled = busy || !input.value.trim(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); if (busy) return; const v = input.value; input.value = ''; send.disabled = true; ask(v); });

  // à l'ouverture : la journée en une phrase (non gardée : elle change d'une ouverture à l'autre), puis, la première
  // fois avec un compte, la proposition de Ren IA
  sess.push({ who: 'ren', t: greeting(ctx), at: now(), keep: false, accueil: true });
  if (etat() === 'consent') { consentShown = true; sess.push({ who: 'ren', t: INVITE_IA, consent: true, cstate: 'ask', at: now(), keep: false }); }
  drawFrom(0, false);
  return close;
}
