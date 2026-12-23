// La mémoire alimentaire de Ren (lot 5 bis), sans interface : ce que la personne lui a appris de ses goûts et de
// ses habitudes, et ce qu'elle a chez elle. L'écran est dans src/nutrition/parler.js, les repas proposés dans
// src/nutrition/conseil.js ; le frigo (src/legacy/22-frigo.js) montre et modifie les mêmes disponibilités.
//
// Clé « memoire » (synchronisée ; listes fusionnées élément par élément, comme le reste) :
//   { v: 1, faits: [Fait], dispo: [Dispo], vu: { [clé]: { at, r } } }
//   Fait   { id, k, n, fid?, min?, non?, s?, saute?, at, maj }   ce qui a été dit, puis confirmé
//          k : aime · aimepas · evite · plat · regime · habitude · repas · cuisine · temps · equipement
//          id stable : un aliment n'a qu'une ligne de goût (« g:a:poulet »), corrigée sur place
//          min : minutes de cuisine au plus (temps) ; non : équipement absent ; s : créneau (habitude, repas) ;
//          saute : le créneau que la personne saute (habitude)
//   Dispo  { id, n, fid?, at, hab?, jusqu?, fin? }               un aliment chez soi, déclaré
//          id : « f:<aliment> » pour un aliment de Mes aliments, sinon « n:<nom> »
//          hab : chez soi d'habitude ; jusqu : pour aujourd'hui seulement ; fin : épuisé (date)
//   vu     tendances déjà proposées et la réponse : r = 'oui' (retenue) ou 'non' (ignorée)
//
// Règles :
//   - rien n'est retenu sans confirmation (une carte « À retenir ») ; une phrase incertaine devient une question ;
//   - une hypothèse (« si j'aimais… », « imagine… »), une question ou une phrase sur quelqu'un d'autre ne sont
//     jamais retenues ; « ce soir », « aujourd'hui » : vrai pour la conversation (ou la journée), pas au-delà ;
//   - une tendance observée dans le journal (conseil.js) reste une tendance tant qu'elle n'est pas confirmée ;
//   - aucune raison médicale n'est gardée : « je suis allergique aux arachides » devient « évite : arachides » ;
//   - un aliment déclaré il y a longtemps n'est plus compté chez soi (statut).

import { fold } from './journee.js';
import { findFood, originalOf } from './assistant.js';
import { reconnaitre, aliment, normalise, ALIMENTS } from './frigo/bibliotheque.js';

export const KEY = 'memoire';
export const MAX = 300;
const JOUR = 86_400_000;
const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

export function vide() { return { v: 1, faits: [], dispo: [], vu: {} }; }

// ---- Les noms : un « concept » par aliment, pour reconnaître le même aliment sous plusieurs noms ----
const KEEP_S = new Set(['ananas', 'radis', 'jus', 'gras', 'mais', 'pois', 'anis', 'cassis', 'couscous', 'brebis', 'tapas', 'nachos', 'frais']);
const sing = (w) => (w.length > 3 && /[sx]$/.test(w) && !KEEP_S.has(w) ? w.slice(0, -1) : w);
const STOP = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'au', 'aux', 'a', 'et', 'en', 'un', 'une', 'avec', 'pour', 'sur', 'mon', 'ma', 'mes', 'mes']);
export function mots(s) { return normalise(s).split(' ').filter((w) => w && !STOP.has(w)).map(sing); }

// Familles d'aliments qu'on nomme d'un mot (« je n'aime pas le poisson ») : les illustrations du frigo concernées
const CAT_IDS = (cat) => ALIMENTS.filter((a) => a.cat === cat).map((a) => a.id);
const VIANDES = ['boeuf-hache-cru', 'dinde', 'escalopes-crues', 'jambon-blanc', 'jambon-cru', 'lardons', 'nuggets', 'pate', 'poulet', 'poulet-cru', 'saucisses', 'saucisson', 'viande-hachee'];
const POISSONS = ['cabillaud', 'poisson-blanc-cru', 'sardines', 'saumon', 'saumon-cru', 'saumon-fume', 'surimi', 'thon'];
const MER = ['crevettes', 'crevettes-crues'];
const PORC = ['jambon-blanc', 'jambon-cru', 'lardons', 'saucisses', 'saucisson', 'pate'];
const FROMAGES = ['camembert', 'chevre', 'emmental', 'feta', 'fromage-frais', 'fromage-rape', 'mini-fromages', 'mozzarella', 'parmesan', 'cottage-cheese', 'cottage-cheese-a'];
const OEUFS = ['oeufs', 'blancs-oeufs'];
const LAITIERS = () => CAT_IDS('laitiers').filter((id) => !OEUFS.includes(id));
const GROUPES = {
  viande: () => VIANDES, poisson: () => POISSONS, 'fruit mer': () => MER, porc: () => PORC, fromage: () => FROMAGES,
  laitage: LAITIERS, 'produit laitier': LAITIERS, lactose: LAITIERS, legume: () => CAT_IDS('legumes'), fruit: () => CAT_IDS('fruits'),
  feculent: () => CAT_IDS('feculents'), 'fruit sec': () => CAT_IDS('oleagineux'), 'fruit a coque': () => ['amandes', 'melange-noix', 'noisettes', 'noix', 'noix-cajou', 'pistaches'],
  sucrerie: () => CAT_IDS('gourmandises'), dessert: () => CAT_IDS('desserts'), oeuf: () => OEUFS,
};
export const REGIMES = {
  vegetarien: { n: 'Végétarien', sans: () => [...VIANDES, ...POISSONS, ...MER] },
  pescetarien: { n: 'Pescétarien', sans: () => VIANDES },
  vegan: { n: 'Végétalien', sans: () => [...VIANDES, ...POISSONS, ...MER, ...LAITIERS(), ...OEUFS, 'miel'] },
  flexitarien: { n: 'Flexitarien', sans: () => [] },
};
const groupeDe = (n) => { const k = mots(n).join(' '); return GROUPES[k] ? k : null; };

// (les noms reviennent sans cesse d'un calcul à l'autre : on garde les reconnaissances déjà faites)
const memo1 = (fn) => { const cache = new Map(); return (x, o) => { const k = String(x) + (o && o.plat ? '\u0001' : ''); if (!cache.has(k)) { if (cache.size > 4000) cache.clear(); cache.set(k, fn(x, o)); } return cache.get(k); }; };
// Les illustrations reconnues dans un nom : le nom entier et chacun de ses mots (« Pâtes au thon » → pâtes, thon)
export const idsDe = memo1(idsDe0);
function idsDe0(name) {
  const out = new Set();
  const all = reconnaitre(name);
  if (all) out.add(all);
  for (const w of normalise(name).split(' ')) if (w.length >= 3) { const id = reconnaitre(w); if (id) out.add(id); }
  return out;
}
// Un plat (« pâtes carbonara », « lasagnes maison ») : plusieurs mots dont un mot de plat, ou le nom d'une recette
const PLATS = new Set('pizza burger kebab taco sushi ramen curry chili lasagne gratin soupe salade quiche omelette crepe wrap sandwich croque bowl poke tajine risotto paella hachi blanquette bolognaise bolo carbonara wok couscous gnocchi ravioli burrito fajita falafel raclette fondue pot feu parmentier tartiflette'.split(' '));
export const estPlat = (n, recettes) => (recettes || []).some((r) => r && mots(r.n).join(' ') === mots(n).join(' ')) || (mots(n).length >= 2 && mots(n).some((w) => PLATS.has(w)));
// Le concept d'un nom : l'aliment illustré du frigo (sous son nom affiché : « poulet » cru ou cuit), sinon ses mots ;
// un plat garde ses mots (« pâtes carbonara » n'est pas « pâtes »)
export const concept = memo1(concept0);
function concept0(name, { plat = false } = {}) {
  const g = groupeDe(name);
  if (g) return 'g:' + g;
  const id = plat || estPlat(name) ? null : reconnaitre(name);
  if (id) { const a = aliment(id); return 'a:' + normalise(a ? a.n : id); }
  return 'm:' + mots(name).join(' ');
}
// Le nom (d'un fait, d'une disponibilité) désigne-t-il cet aliment ? Même concept, famille, ou tous ses mots dedans.
export function designe(n, foodName) {
  if (!n || !foodName) return false;
  const g = groupeDe(n);
  if (g) { const ids = new Set(GROUPES[g]()); for (const id of idsDe(foodName)) if (ids.has(id)) return true; }
  const c = concept(n);
  if (c.startsWith('a:')) {
    if (c === concept(foodName)) return true;
    for (const id of idsDe(foodName)) { const a = aliment(id); if (a && 'a:' + normalise(a.n) === c) return true; }
  }
  const want = mots(n), have = new Set(mots(foodName));
  return want.length > 0 && want.every((w) => have.has(w));
}
// L'aliment de Mes aliments qu'un nom désigne, pour un stock ou un repas fréquent : le même aliment (« thon » →
// « Thon au naturel », pas « Pâtes au thon »), un aliment simple plutôt qu'un plat, une recette ou un repas gardé
export function alimentPour(foodlib, name) {
  const c = concept(name);
  let best = null, top = -Infinity;
  for (const f of foodlib || []) {
    if (!f || !f.id || f.old || String(f.id).startsWith('tmp') || !designe(name, f.n)) continue;
    let s = 0;
    if (c.startsWith('a:') && concept(f.n) === c) s += 100;
    if (idsDe(f.n).size <= 1) s += 20;
    if (f.rec) s -= 50;
    if (/^1 portion$/i.test(String(f.u || '')) && (+f.k || 0) >= 250) s -= 30;
    s -= String(f.n).length / 100;
    if (s > top) { top = s; best = f; }
  }
  return best || (findFood(foodlib, name) && !findFood(foodlib, name).rec ? findFood(foodlib, name) : null);
}
const FRAIS = new Set(['viandes', 'plats', 'fruits', 'legumes', 'laitiers', 'desserts']);
const LONGUE = /\b(?:boite|conserve|en boite|au naturel|surgele|surgelee|surgeles|congele|congelee|seche|sechee|secs|lyophilise|uht|sous vide)\b/;
export function famille(name) {
  if (LONGUE.test(normalise(name))) return 'sec';
  const id = reconnaitre(name), a = id && aliment(id);
  return !a ? 'autre' : FRAIS.has(a.cat) ? 'frais' : 'sec';
}
export function categorieDe(name) { const id = reconnaitre(name), a = id && aliment(id); return a ? a.cat : null; }

// ---- Lire et écrire la clé ----
const isStr = (x, max = 120) => typeof x === 'string' && x.trim() !== '' && x.length <= max;
const isNum = (x) => typeof x === 'number' && isFinite(x);
export const SORTES = ['aime', 'aimepas', 'evite', 'plat', 'regime', 'habitude', 'repas', 'cuisine', 'temps', 'equipement'];
const GOUT = new Set(['aime', 'aimepas', 'evite', 'plat']);
function cleanFait(f) {
  if (!f || typeof f !== 'object' || !isStr(f.id, 160) || !SORTES.includes(f.k)) return null;
  if (f.k !== 'temps' && !isStr(f.n, 120)) return null;
  const o = { id: f.id, k: f.k, n: f.k === 'temps' ? String(f.n || 'Temps de cuisine') : f.n.trim(), at: isNum(f.at) ? f.at : 0, maj: isNum(f.maj) ? f.maj : (isNum(f.at) ? f.at : 0) };
  if (isStr(f.fid, 80)) o.fid = f.fid;
  if (f.k === 'temps') { if (!(isNum(f.min) && f.min > 0 && f.min <= 600)) return null; o.min = Math.round(f.min); }
  if (f.non) o.non = 1;
  if (isStr(f.s, 8)) o.s = f.s;
  if (isStr(f.saute, 8)) o.saute = f.saute;
  return o;
}
function cleanDispo(d) {
  if (!d || typeof d !== 'object' || !isStr(d.id, 160) || !isStr(d.n, 120)) return null;
  const o = { id: d.id, n: d.n.trim(), at: isNum(d.at) ? d.at : 0 };
  if (isStr(d.fid, 80)) o.fid = d.fid;
  if (d.hab) o.hab = 1;
  if (isNum(d.jusqu)) o.jusqu = d.jusqu;
  if (isNum(d.fin)) o.fin = d.fin;
  return o;
}
// La mémoire relue (texte JSON ou objet) : ce qui est mal formé est ignoré, un même id n'est gardé qu'une fois
// (le plus récent), au plus MAX éléments par liste
export function lire(raw) {
  let o = raw;
  if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch (e) { o = null; } }
  const m = vide();
  if (!o || typeof o !== 'object') return m;
  const uniq = (list, clean, date) => {
    const by = new Map();
    for (const x of Array.isArray(list) ? list : []) {
      const c = clean(x); if (!c) continue;
      const prev = by.get(c.id);
      if (!prev || date(c) >= date(prev)) by.set(c.id, c);
    }
    return [...by.values()].slice(-MAX);
  };
  m.faits = uniq(o.faits, cleanFait, (f) => f.maj || f.at || 0);
  m.dispo = uniq(o.dispo, cleanDispo, (d) => Math.max(d.at || 0, d.fin || 0));
  if (o.vu && typeof o.vu === 'object' && !Array.isArray(o.vu)) {
    for (const [k, v] of Object.entries(o.vu)) if (isStr(k, 160) && v && (v.r === 'oui' || v.r === 'non')) m.vu[k] = { at: isNum(v.at) ? v.at : 0, r: v.r };
  }
  return m;
}
export function ecrire(m) { return JSON.stringify({ v: 1, faits: m.faits, dispo: m.dispo, vu: m.vu }); }
const copie = (m) => ({ v: 1, faits: m.faits.slice(), dispo: m.dispo.slice(), vu: { ...m.vu } });

// ---- Les faits ----
export function idFait(f) {
  if (GOUT.has(f.k)) return 'g:' + concept(f.n, { plat: f.k === 'plat' || !!f.plat });
  if (f.k === 'temps') return 't';
  if (f.k === 'regime') return 'r:' + f.n;
  if (f.k === 'repas') return 'q:' + (f.fid || concept(f.n));
  if (f.k === 'habitude') return 'h:' + mots(f.n).join(' ').slice(0, 80);
  if (f.k === 'cuisine') return 'c:' + mots(f.n).join(' ');
  return 'e:' + mots(f.n).join(' ');
}
// Ajoute ou met à jour des faits confirmés (un nouvel objet ; l'ancien n'est pas modifié)
export function retenir(m, ajouts, now) {
  const out = copie(m);
  for (const a of ajouts || []) {
    if (!a || !SORTES.includes(a.k)) continue;
    const id = a.id || idFait(a);
    const i = out.faits.findIndex((f) => f.id === id);
    const base = i >= 0 ? out.faits[i] : { id, at: now };
    const f = cleanFait({ ...base, k: a.k, n: a.n ?? base.n, fid: a.fid ?? base.fid, min: a.min ?? base.min, non: a.non, s: a.s ?? base.s, saute: a.saute ?? base.saute, maj: now });
    if (!f) continue;
    if (!a.non) delete f.non;
    if (i >= 0) out.faits[i] = f; else out.faits.push(f);
  }
  out.faits = out.faits.slice(-MAX);
  return out;
}
export function oublier(m, ids) {
  const set = new Set(ids || []);
  const out = copie(m);
  out.faits = out.faits.filter((f) => !set.has(f.id));
  out.dispo = out.dispo.filter((d) => !set.has(d.id));
  return out;
}
// Un goût corrigé : « j'aime » ↔ « je n'aime pas » ↔ « j'évite »
export function corriger(m, id, k, now) {
  const out = copie(m);
  const i = out.faits.findIndex((f) => f.id === id);
  if (i < 0 || !GOUT.has(k)) return m;
  out.faits[i] = { ...out.faits[i], k, maj: now };
  return out;
}
export function changerTemps(m, min, now) { return retenir(m, [{ k: 'temps', n: 'Temps de cuisine', min }], now); }
export const fait = (m, id) => m.faits.find((f) => f.id === id) || null;
export const faitsDe = (m, ...k) => m.faits.filter((f) => k.includes(f.k));
export function tempsMax(m) { const t = fait(m, 't'); return t ? t.min : null; }
export function regimeDe(m) { const r = m.faits.find((f) => f.k === 'regime'); return r ? r.n : null; }

// Le goût connu pour un aliment : 'aime', 'aimepas', 'evite' (régime compris) ou null
export function goutPour(m, foodName) {
  let out = null;
  for (const f of m.faits) {
    if (!GOUT.has(f.k) || !designe(f.n, foodName)) continue;
    if (f.k === 'evite') return 'evite';
    if (f.k === 'aimepas') out = 'aimepas';
    else if (!out) out = 'aime';
  }
  const r = regimeDe(m);
  if (r && REGIMES[r]) { const sans = new Set(REGIMES[r].sans()); for (const id of idsDe(foodName)) if (sans.has(id)) return 'evite'; }
  return out;
}

// ---- Chez soi ----
// Combien de temps un aliment déclaré compte chez soi : confirmé, puis sans doute encore là, puis à vérifier
export const DUREES = { frais: { conf: 2, est: 5 }, sec: { conf: 3, est: 14 }, autre: { conf: 2, est: 7 } };
export const DISPONIBLE = new Set(['confirme', 'estime', 'habituel', 'temporaire']);
export function statut(d, now) {
  if (!d) return 'expire';
  if (isNum(d.fin) && d.fin >= (d.at || 0)) return 'epuise';
  if (isNum(d.jusqu)) return now <= d.jusqu ? 'temporaire' : 'expire';
  if (d.hab) return 'habituel';
  const age = (now - (d.at || 0)) / JOUR, w = DUREES[famille(d.n)];
  return age <= w.conf ? 'confirme' : age <= w.est ? 'estime' : 'expire';
}
export function finDuJour(now) { const d = new Date(now); d.setHours(23, 59, 59, 999); return d.getTime(); }
export const idDispo = (x) => (x.fid ? 'f:' + x.fid : 'n:' + concept(x.n));
// Des aliments déclarés chez soi : la date du jour, l'épuisement oublié
export function declarer(m, items, now) {
  const out = copie(m);
  for (const it of items || []) {
    if (!it || !isStr(it.n)) continue;
    const id = it.id || idDispo(it);
    const i = out.dispo.findIndex((d) => d.id === id);
    const prev = i >= 0 ? out.dispo[i] : null;
    const d = { id, n: prev ? prev.n : it.n, at: now };
    if (it.fid || (prev && prev.fid)) d.fid = it.fid || prev.fid;
    if (it.hab || (prev && prev.hab)) d.hab = 1;
    // « ce soir j'ai du saumon » : pour aujourd'hui, sauf s'il était déjà compté chez soi
    if (it.jusqu && !(prev && DISPONIBLE.has(statut(prev, now)) && !isNum(prev.jusqu)) && !d.hab) d.jusqu = it.jusqu;
    if (i >= 0) out.dispo[i] = d; else out.dispo.push(d);
  }
  out.dispo = out.dispo.slice(-MAX);
  return out;
}
// Épuisés : la date est gardée (un aliment du frigo jamais déclaré reçoit sa ligne)
export function epuiser(m, items, now) {
  const out = copie(m);
  for (const it of items || []) {
    if (!it) continue;
    const id = it.id || idDispo(it);
    const i = out.dispo.findIndex((d) => d.id === id);
    if (i >= 0) out.dispo[i] = { ...out.dispo[i], fin: now };
    else if (isStr(it.n)) out.dispo.push({ id, n: it.n, ...(it.fid ? { fid: it.fid } : {}), at: 0, fin: now });
  }
  return out;
}
// La ligne de disponibilité d'un aliment de Mes aliments : par son id, sinon par son nom (déclaré avant d'exister)
export function dispoDe(m, food) {
  if (!food) return null;
  return m.dispo.find((d) => d.fid === food.id) || m.dispo.find((d) => !d.fid && designe(d.n, food.n) && designe(food.n, d.n)) || null;
}
// Tout ce qui est chez soi selon la mémoire : [{ d, statut, food? }] (rattaché à Mes aliments quand c'est possible)
export function chezSoi(m, foodlib, now) {
  const lib = (foodlib || []).filter((f) => f && !f.old && !String(f.id).startsWith('tmp'));
  return m.dispo.map((d) => {
    const food = d.fid ? lib.find((f) => f.id === d.fid) || null : lib.find((f) => designe(d.n, f.n) && designe(f.n, d.n)) || null;
    return { d, statut: statut(d, now), food };
  });
}

// ---- Comprendre une phrase ----
// Les mots qui font d'un nom un aliment (en plus de Mes aliments, des recettes et des illustrations du frigo)
const ALIM = new Set(('aliment viande poisson fruit legume feculent laitage lactose gluten porc boeuf veau agneau canard lapin abat foie ' +
  'moule huitre calamar poulpe crabe homard merlu colin dorade maquereau hareng anchoi crevette fruit mer ' +
  'fromage lait yaourt creme beurre oeuf pain riz pate patate frite pizza burger kebab taco sushi ramen curry chili lasagne gratin ' +
  'soupe salade quiche omelette crepe gaufre chocolat bonbon gateau biscuit glace cafe the soda alcool vin biere sucre sel epice ' +
  'piment coriandre persil basilic menthe gingembre ail oignon echalote olive chou brocoli epinard carotte courgette aubergine ' +
  'poivron tomate concombre betterave endive celeri radis navet fenouil asperge artichaut champignon haricot lentille pois chiche ' +
  'quinoa boulgour couscous semoule polenta sarrasin epeautre avoine cereale muesli granola tofu tempeh seitan noix noisette amande ' +
  'cacahuete arachide pistache cajou sesame soja houmous avocat banane pomme poire orange citron fraise framboise myrtille cerise ' +
  'raisin peche abricot mangue ananas kiwi melon pasteque datte figue prune compote miel confiture nutella sauce mayonnaise ketchup ' +
  'moutarde vinaigrette pesto jambon saucisse saucisson lardon dinde poulet steak hache escalope cordon nugget thon saumon sardine ' +
  'cabillaud surimi whey proteine skyr cottage mozzarella emmental parmesan feta chevre camembert raclette fondue wrap sandwich ' +
  'croque bowl poke tajine risotto paella hachi blanquette bolognaise bolo carbonara wok nouille vermicelle gnocchi ravioli tortilla ' +
  'burrito fajita nacho falafel').split(' '));
const EQUIP = [['micro onde', 'Micro-ondes'], ['four', 'Four'], ['airfryer', 'Airfryer'], ['air fryer', 'Airfryer'], ['friteuse', 'Friteuse'],
  ['poele', 'Poêle'], ['plancha', 'Plancha'], ['robot', 'Robot de cuisine'], ['thermomix', 'Thermomix'], ['cookeo', 'Cookeo'],
  ['cuiseur riz', 'Cuiseur à riz'], ['cuiseur vapeur', 'Cuiseur vapeur'], ['blender', 'Blender'], ['mixeur', 'Mixeur'], ['plaque', 'Plaques'],
  ['barbecue', 'Barbecue'], ['cocotte', 'Cocotte'], ['autocuiseur', 'Autocuiseur'], ['grill', 'Grill'], ['wok', 'Wok']];
const SLOT_WORDS = [['pdj', /\b(?:le matin|au petit[ -]?dej(?:euner)?|le petit[ -]?dej(?:euner)?|au reveil|chaque matin|tous les matins)\b/],
  ['dej', /\b(?:le midi|au dejeuner|a midi|chaque midi|tous les midis)\b/], ['col', /\b(?:au gouter|en collation|l'apres-midi|en encas|en en-cas)\b/],
  ['din', /\b(?:le soir|au diner|chaque soir|tous les soirs)\b/]];
const slotIn = (t) => { const x = SLOT_WORDS.find(([, re]) => re.test(t)); return x ? x[0] : null; };

const ART = /^(?:(?:(?:les|le|la|du|de la|des|de|un|une|mon|ma|mes|ton|ta|tes|son|sa|ses|ces|cet|cette|ce|quelques|plein de|beaucoup de|un peu de|pas mal de|trop de|deux|trois|quatre|cinq|\d+)\s+)|l'|d'|de l')+/;
const TAIL = /\s+(?:chez moi|a la maison|a la maison|dans (?:mon|ma|le|la|mes) (?:frigo|placard|congel\w*|cuisine|refrigerateur)\w*|au frigo|au congel\w*|en ce moment|ces temps-ci|ces jours-ci|surtout|aussi|beaucoup|vraiment|enormement|par-dessus tout|plus que tout|non plus|du tout|en general|d'habitude|tous les jours|depuis .*|pour (?:ce soir|ce midi|aujourd'hui|demain)|ce soir|ce midi|aujourd'hui|demain|le matin|le midi|le soir|au petit[ -]?dej\w*|au dejeuner|au diner|au gouter|en collation|si possible|quand meme|en vrai)\b.*$/;
function nettoyer(s) {
  let t = String(s || '').trim().replace(/[!?.,;:]+$/, '').trim();
  t = t.replace(TAIL, '').trim();
  t = t.replace(ART, '').trim();
  t = t.replace(/^(?:bien|beaucoup|trop|vraiment|surtout|aussi|plutot|particulierement|tellement|encore)\s+/, '').trim();
  t = t.replace(ART, '').trim();
  return t.length >= 2 && t.length <= 60 ? t : '';
}
const coupe = (tail) => tail.split(/\s*(?:,|\bet\b|\bou\b|\bni\b|\+|\bainsi que\b|&)\s*/).map(nettoyer).filter(Boolean);

// Un nom tapé désigne-t-il un aliment ? Mes aliments, une recette, une illustration du frigo, une famille, un mot connu
function reconnu(n, { foodlib, recettes }) {
  if (groupeDe(n) || reconnaitre(n)) return true;
  if (findFood(foodlib, n)) return true;
  if ((recettes || []).some((r) => r && fold(r.n).includes(fold(n)))) return true;
  return mots(n).some((w) => ALIM.has(w));
}

const HYPO = /\b(?:si j|si je|si tu|s'il|si on|imagin\w*|suppos\w*|admettons|hypothetique\w*|par exemple|au cas ou|disons que|et si)\b/;
const CONDI = /\b(?:j'aimerais|j'adorerais|je mangerais|je prendrais|je pourrais|je voudrais|j'aurais|ce serait|serait|je detesterais)\b/;
const DOUTE = /\b(?:je crois|je pense|peut-etre|peut etre|pas trop|pas vraiment|pas tellement|pas forcement|bof|ca depend|parfois|des fois|un peu|plus ou moins|moyen|moyennement|pas sur|pas sure)\b/;
const COURT = /\b(?:ce soir|ce midi|ce matin|aujourd'hui|tout a l'heure|la tout de suite|pour ce soir|cette nuit)\b/;     // une journée au plus
const PASSAGER = /\b(?:en ce moment|cette semaine|ces temps-ci|ces jours-ci|pour l'instant|ce week-end|ce weekend)\b/;  // durable ? à demander
const PROCHES = 'copain|copine|pote|potes|ami|amie|amis|amies|fils|fille|filles|enfant|enfants|femme|mari|conjoint|conjointe|compagnon|compagne|frere|freres|soeur|soeurs|pere|mere|parents|coloc|colocs|chef|collegue|collegues|famille|fiance|fiancee|copains|copines|chien|chat|bebe|voisin|voisine|patron|coach';
const TIERS = new RegExp(`^(?:(?:mon|ma|mes|son|sa|ses|notre|nos|leur|leurs|ton|ta|tes) (?:${PROCHES})\\b|(?:il|elle|ils|elles|les gens|tout le monde|personne)\\b)`);
const QUESTION = /^(?:est-ce|est ce|qu'est|que |quel|quelle|quels|quelles|combien|comment|pourquoi|ou |quand |tu |as-tu|sais-tu|peux-tu|dois-je|je peux|je devrais)\b/;

// Les phrases du message, une à une (et les propositions d'une phrase : « j'aime le poulet, mais je n'aime pas… »),
// sans les mots de liaison du début
function phrases(text) {
  const out = [];
  const re = /[^.!?;\n]+[.!?;]?/g;
  let m;
  while ((m = re.exec(String(text || '')))) {
    const raw = m[0].trim();
    if (!raw) continue;
    const q = /\?\s*$/.test(raw);
    const parts = fold(raw).trim().split(/\s*,\s*(?=(?:et |mais |par contre |puis )?(?:je |j'|il me |moi ))|\s+(?:et|mais|par contre|puis)\s+(?=(?:je |j'))/);
    for (let f of parts) {
      f = f.replace(/^(?:(?:ok|oui|bon|alors|et|mais|par contre|sinon|aussi|puis|ah|oh|eh|bah|ben|donc|enfin|du coup|d'accord|ensuite|moi)[\s,!.]+)+/, '').trim();
      if (f) out.push({ raw, f, q });
    }
  }
  return out;
}

// Rend ce que dit le message, sans rien retenir :
//   { faits: [{ k, n, fid?, min?, non?, s?, saute?, incertain? }], dispo: [{ n, fid?, hab?, jusqu? }], fini: [{ n, fid? }],
//     absents: [n], envies: [n], pasEnvie: [n], oubli: [n], tout: bool (oublie tout), hypothese, question, tiers,
//     correction, rapide (« la flemme », « pas le temps » sans durée), demande (« retiens que… ») }
export function comprendre(text, { foodlib = [], recettes = [], now = Date.now() } = {}) {
  const u = { faits: [], dispo: [], fini: [], absents: [], envies: [], pasEnvie: [], oubli: [], tout: false,
    hypothese: false, question: false, tiers: false, correction: false, rapide: false, demande: false };
  const opts = { foodlib, recettes };
  const orig = (part) => cap(originalOf(text, part).replace(/[.!?;,]+$/, '').trim()) || cap(part);
  const food = (n) => alimentPour(foodlib, n);
  const listOf = (tail) => coupe(tail).filter((n) => reconnu(n, opts));
  // les goûts se reconnaissent ensuite par leur nom (designe) : pas besoin de l'aliment de Mes aliments
  const addFaits = (k, tail, extra = {}) => {
    for (const n of listOf(tail)) {
      const plat = estPlat(n, recettes);
      u.faits.push({ k: k === 'aime' && plat ? 'plat' : k, n: orig(n), ...(plat ? { plat: true } : {}), ...extra });
    }
  };
  for (const ph of phrases(text)) {
    let s = ph.f;
    if (!s) continue;
    // « retiens que… », « note que… » : une demande explicite, le reste se lit comme une affirmation
    const ask = s.match(/^(?:(?:tu peux |peux-tu |stp |s'il te plait )?(?:retiens|retenir|note|noter|souviens-toi|rappelle-toi|n'oublie pas|garde en memoire|memorise)\s+(?:bien\s+)?(?:que|qu')\s*)(.*)$/);
    if (ask) { s = ask[1].replace(/^il\s+/, ''); u.demande = true; ph.q = false; }
    // oublier
    const forget = s.match(/^(?:tu peux |peux-tu )?(?:oublie|efface|supprime|retire|enleve)(?:r)?\s+(?:de ta memoire\s+)?(?:que\s+|qu')?(.*)$/);
    if (forget) {
      const rest = forget[1].replace(/\s+de ta memoire\b.*$/, '').trim();
      if (/^(?:tout|toute ta memoire|tout ce que tu sais|ce que tu sais de moi|tout ce que tu as retenu)\b/.test(rest)) { u.tout = true; continue; }
      const st = rest.replace(/^(?:je n'aime pas|j'aime pas|j'aime|j'adore|je deteste|j'evite|je ne mange pas|j'ai|je suis)\s+/, '');
      for (const n of coupe(st)) u.oubli.push(orig(n));
      continue;
    }
    if (ph.q || QUESTION.test(s)) { u.question = true; continue; }
    if (TIERS.test(s) && !/\b(?:je|j'|moi)\b/.test(s)) { u.tiers = true; continue; }
    const hypo = HYPO.test(s) || CONDI.test(s);
    if (/\b(?:en fait|finalement|desormais|plus maintenant|j'ai change d'avis|au final|maintenant)\b/.test(s)) u.correction = true;
    const court = COURT.test(s), passager = PASSAGER.test(s);
    const doute = DOUTE.test(s) || passager;        // « en ce moment » : durable ? on demande
    const before = u.faits.length + u.dispo.length + u.fini.length;

    // ---- les envies du moment : pour la conversation seulement ----
    let m = s.match(/\b(?:je n'ai pas|j'ai pas|j'ai plus|je n'ai plus) (?:trop |vraiment |tres )?envie (?:de |d'|du |des )(.*)$/);
    if (m) { for (const n of listOf(m[1])) u.pasEnvie.push(orig(n)); continue; }
    m = s.match(/\bj'ai (?:bien |trop |tres |vraiment )?envie (?:de |d'|du |des |d'un |d'une )(.*)$/);
    if (m) { for (const n of listOf(m[1])) u.envies.push(orig(n)); continue; }
    if (hypo) { if (/\b(?:aime|adore|deteste|mange|envie|chez moi|frigo|placard|cuisin)/.test(s)) u.hypothese = true; continue; }

    // ---- régime ----
    m = s.match(/\bje suis (?:devenu |devenue )?(vegetarien|vegetarienne|vegan|vegane|vegetalien|vegetalienne|pescetarien|pescetarienne|flexitarien|flexitarienne)/);
    if (m) {
      const r = /^vegetarien/.test(m[1]) ? 'vegetarien' : /^(?:vegan|vegetalien)/.test(m[1]) ? 'vegan' : /^pescetarien/.test(m[1]) ? 'pescetarien' : 'flexitarien';
      u.faits.push({ k: 'regime', n: r, ...(doute ? { incertain: true } : {}) });
      continue;
    }
    // ---- n'aime pas, évite (avant « aime » : « j'aime pas » contient « j'aime ») ----
    m = s.match(/\b(?:je n'aime pas|j'aime pas|je n'aime plus|j'aime plus|je deteste|je hais|j'ai horreur (?:de|du|des|d')|je ne kiffe pas|j'aime vraiment pas|j'aime pas trop|je n'aime pas trop|je n'aime pas du tout|j'aime pas du tout)\s*(?:trop |vraiment |beaucoup |du tout |tellement |tres )?(.*)$/);
    if (m && !/\bj'aime (?:bien|beaucoup|surtout)\b/.test(s.slice(0, m.index + 1))) {
      if (court && !u.demande) { for (const n of listOf(m[1])) u.pasEnvie.push(orig(n)); continue; }
      addFaits('aimepas', m[1], doute ? { incertain: true } : {});
      continue;
    }
    m = s.match(/\b(?:j'evite|je ne mange (?:pas|jamais|plus|aucun|aucune)|je mange (?:pas|jamais|plus)|je suis allergique|je ne supporte pas|je supporte pas|je ne bois (?:pas|jamais|plus)|je ne peux pas manger|je ne digere pas|je digere mal|je suis intolerant\w*)\s*(?:de |d'|du |des |la |le |les |a |au |aux |l'|a la |a l')?(.*)$/);
    if (m) {
      if (court && !u.demande) { for (const n of listOf(m[1])) u.pasEnvie.push(orig(n)); continue; }
      addFaits('evite', m[1], doute ? { incertain: true } : {});
      continue;
    }
    // ---- plats préférés ----
    m = s.match(/\b(?:mon|mes) plats? (?:prefere|preferes|favori|favoris)\s*(?:c'est|ce sont|est|sont|:)?\s*(.*)$/);
    if (m) { for (const n of coupe(m[1])) u.faits.push({ k: 'plat', n: orig(n), ...(doute ? { incertain: true } : {}) }); continue; }
    // ---- temps de cuisine ----
    const dur = s.match(/(\d{1,3})\s*(?:min\b|minutes?\b|mn\b)/) || s.match(/\b(\d)\s*h(?:eures?)?\b/);
    if (dur && /\b(?:cuisin\w*|prepar\w*|cuisson|temps|passe|derriere les fourneaux|aux fourneaux)\b/.test(s)) {
      const min = /h/.test(dur[0]) && !/min/.test(dur[0]) ? +dur[1] * 60 : +dur[1];
      if (min > 0 && min <= 600) { u.faits.push({ k: 'temps', n: 'Temps de cuisine', min, ...(doute ? { incertain: true } : {}) }); continue; }
    }
    if (/\b(?:je n'ai pas le temps|j'ai pas le temps|pas le temps de cuisiner|la flemme|j'ai la flemme|pas envie de cuisiner|je cuisine (?:tres )?(?:peu|rarement|pas)|je ne cuisine (?:pas|jamais|presque pas|quasiment pas))\b/.test(s)) {
      if (court) { u.rapide = true; continue; }
      u.faits.push({ k: 'temps', n: 'Temps de cuisine', min: 15, incertain: true });
      continue;
    }
    if (/\b(?:repas|plats?|recettes?) (?:rapides?|vite faits?|simples? et rapides?)\b/.test(s) && /\b(?:prefere|aime|adore|privilegie|veux|voudrais|plutot)\b/.test(s)) {
      u.faits.push({ k: 'temps', n: 'Temps de cuisine', min: 20, ...(doute ? { incertain: true } : {}) });
      continue;
    }
    // ---- équipement ----
    m = s.match(/\b(?:je n'ai pas|j'ai pas|je n'ai plus|j'ai plus)\s+(?:de |d')(.*)$/);
    const eqNo = m && EQUIP.find(([w]) => mots(m[1]).join(' ').startsWith(w));
    if (eqNo) { u.faits.push({ k: 'equipement', n: eqNo[1], non: 1 }); continue; }
    m = s.match(/\bj'ai (?:un |une |des |mon |ma )(.*)$/);
    const eqYes = m && EQUIP.filter(([w]) => mots(m[1]).join(' ').includes(w)).map(([, n]) => n);
    if (eqYes && eqYes.length && !listOf(m[1]).some((n) => !EQUIP.some(([w]) => mots(n).join(' ').includes(w)))) {
      for (const n of [...new Set(eqYes)]) u.faits.push({ k: 'equipement', n });
      continue;
    }
    // ---- les habitudes (avant « aime » et « j'ai » : « je prends souvent un skyr le matin ») ----
    if (/\b(?:je saute|je zappe|je ne prends (?:pas|jamais) de petit[ -]?dej|je ne mange (?:pas|jamais|rien) le matin|je ne dejeune pas|je ne petit[ -]?dejeune pas)\b/.test(s)) {
      const sl = slotIn(s) || (/(?:petit[ -]?dej|matin)/.test(s) ? 'pdj' : /(?:midi|dejeuner)/.test(s) ? 'dej' : /(?:soir|diner)/.test(s) ? 'din' : null);
      u.faits.push({ k: 'habitude', n: orig(ph.f), ...(sl ? { saute: sl } : {}), ...(doute || court ? { incertain: true } : {}) });
      continue;
    }
    m = s.match(/\b(?:d'habitude|en general|generalement|souvent|tous les (?:jours|matins|soirs|midis)|chaque (?:jour|matin|soir|midi)|toujours|presque toujours|regulierement)\b/);
    const hv = s.match(/\bje (?:mange|prends|bois|grignote|cuisine|dine|dejeune|fais)\s+(?:souvent |toujours |regulierement |presque toujours |tous les jours |d'habitude )?(.*)$/);
    if (m && hv && !/\bj'ai\b/.test(s.slice(0, hv.index))) {
      const sl = slotIn(s);
      const names = listOf(hv[1]);
      if (names.length === 1) {
        const f = food(names[0]);
        u.faits.push({ k: 'repas', n: f ? f.n : orig(names[0]), ...(f ? { fid: f.id } : {}), ...(sl ? { s: sl } : {}), ...(doute ? { incertain: true } : {}) });
      } else u.faits.push({ k: 'habitude', n: orig(ph.f), ...(sl ? { s: sl } : {}), ...(doute ? { incertain: true } : {}) });
      continue;
    }
    // ---- préférences culinaires ----
    m = s.match(/\bj'(?:aime|adore|prefere)(?: bien| beaucoup| surtout)? (?:la )?cuisine (\w+(?: \w+)?)/);
    if (m) { u.faits.push({ k: 'cuisine', n: 'Cuisine ' + orig(m[1]).toLowerCase(), ...(doute ? { incertain: true } : {}) }); continue; }
    m = s.match(/\bj'(?:aime|adore|prefere)(?: bien| beaucoup| surtout)? (?:manger |les plats |les repas |la nourriture )?(epice|epicee|epices|pimente|piquant|leger|legers|copieux|chaud|chauds|froid|froids|sucre|sale|simple|simples|fait maison|maison|healthy|equilibre|equilibres)s?\b/);
    if (m && !/\b(?:rapide)/.test(s)) { u.faits.push({ k: 'cuisine', n: cap(orig(m[1]).toLowerCase()), ...(doute ? { incertain: true } : {}) }); continue; }
    if (/\bj'(?:aime|adore) cuisiner\b/.test(s)) { u.faits.push({ k: 'cuisine', n: 'Aime cuisiner', ...(doute ? { incertain: true } : {}) }); continue; }
    // ---- aime ----
    m = s.match(/\b(?:j'aime|j'adore|je kiffe|je raffole (?:de|du|des|d')|je suis fan (?:de|du|des|d')|j'apprecie|je prefere)\s+(?:bien |beaucoup |bcp |trop |vraiment |aussi |surtout |tellement |enormement |par-dessus tout )*(?:manger |boire )?(.*)$/);
    if (m) {
      let tail = m[1];
      const but = tail.match(/^(.*?)\s*,?\s*mais (?:pas|plus|jamais)\s+(?:du tout )?(.*)$/);
      if (but) tail = but[1];
      if (court && !u.demande) { for (const n of listOf(tail)) u.envies.push(orig(n)); continue; }
      const pref = tail.split(/\s+(?:a|au|aux|plutot que)\s+/)[0];
      addFaits('aime', /\bprefere\b/.test(s.slice(m.index, m.index + 14)) ? pref : tail, doute ? { incertain: true } : {});
      if (but) addFaits('aimepas', but[2], doute ? { incertain: true } : {});
      continue;
    }
    // ---- épuisé : « je n'ai plus de riz », « plus d'œufs », « j'ai fini le fromage blanc » ----
    m = s.match(/^(?:je n'ai plus|j'ai plus|il n'y a plus|y a plus|il y a plus|plus)\s+(?:de |d'|du |des )\s*(.*)$/) || s.match(/\b(?:je n'ai plus|j'ai plus|il n'y a plus|y a plus|il me reste plus|il ne me reste plus)\s+(?:de |d'|du |des |d'|rien )?(.*)$/);
    if (m) { for (const n of listOf(m[1])) { const f = food(n); u.fini.push({ n: f ? f.n : orig(n), ...(f ? { fid: f.id } : {}) }); } if (u.fini.length) continue; }
    m = s.match(/\bj'ai (?:fini|termine|vide)\s+(?:le |la |les |l'|mon |ma |mes |tout le |toute la |tous les |toutes les )(.*)$/) || s.match(/^(?:le |la |les |l'|mon |ma |mes )?(.*?)\s+(?:est|sont|c'est) (?:fini|finie|finis|finies|epuise|epuisee|epuises|epuisees|termine|terminee)s?\b/);
    if (m) { for (const n of listOf(m[1])) { const f = food(n); u.fini.push({ n: f ? f.n : orig(n), ...(f ? { fid: f.id } : {}) }); } if (u.fini.length) continue; }
    // ---- absent : « je n'ai pas de poulet » (pour la conversation) ----
    m = s.match(/\b(?:je n'ai pas|j'ai pas|y a pas|il n'y a pas)\s+(?:de |d')(.*)$/);
    if (m) { for (const n of listOf(m[1])) u.absents.push(orig(n)); if (u.absents.length) continue; }
    // ---- chez soi : « j'ai du riz, des œufs… chez moi », « j'ai toujours du riz », « il me reste du thon » ----
    m = s.match(/\bj'ai (?:toujours|tout le temps|en general|souvent|en permanence|d'habitude|systematiquement)\s+(?:du |de la |des |de l'|d'|un |une )(.*)$/);
    if (m) {
      for (const n of listOf(m[1])) { const f = food(n); u.dispo.push({ n: f ? f.n : orig(n), ...(f ? { fid: f.id } : {}), hab: 1 }); }
      if (u.dispo.length) continue;
    }
    m = s.match(/\b(?:j'ai|j'ai encore|j'ai aussi|il me reste|il me reste encore|j'ai achete|j'ai rachete|j'ai recupere|je viens d'acheter|on m'a donne|dans (?:mon|le|ma) (?:frigo|placard|congel\w*|refrigerateur|cuisine),? (?:il y a|j'ai|y a))\s+(?:aussi |encore )?(?:du |de la |des |de l'|d'|un |une |deux |trois |quelques |plein de |beaucoup de |un peu de |pas mal de |\d+ )(.*)$/)
      || s.match(/\b(?:j'ai|il y a)\s+(?:aussi |encore )?(?:chez moi|a la maison|dans (?:mon|le|ma) (?:frigo|placard|congel\w*|refrigerateur|cuisine))\s*:?\s*(.*)$/);
    if (m) {
      let tail = m[1];
      const but = tail.match(/^(.*?)\s*,?\s*mais (?:plus|pas)\s+(?:de |d'|du |des )?(.*)$/);
      if (but) tail = but[1];
      const jusqu = court ? finDuJour(now) : null;
      for (const n of listOf(tail)) { const f = food(n); u.dispo.push({ n: f ? f.n : orig(n), ...(f ? { fid: f.id } : {}), ...(jusqu ? { jusqu } : {}) }); }
      if (but) for (const n of listOf(but[2])) { const f = food(n); if (/mais plus/.test(tail + ' ' + s.slice(s.indexOf('mais')))) u.fini.push({ n: f ? f.n : orig(n), ...(f ? { fid: f.id } : {}) }); else u.absents.push(orig(n)); }
      if (u.faits.length + u.dispo.length + u.fini.length > before) continue;
    }
  }
  // un même nom une seule fois par liste
  const dedupe = (list, key) => { const seen = new Set(); return list.filter((x) => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; }); };
  u.faits = dedupe(u.faits, (f) => f.k + '|' + idFait(f));
  u.dispo = dedupe(u.dispo, (d) => idDispo(d));
  u.fini = dedupe(u.fini, (d) => idDispo(d));
  return u;
}

// ---- Ce qu'il y aurait à retenir : comparé à la mémoire, à montrer avant confirmation ----
// { ajouts, corrections: [{ id, n, de, vers }], deja: [faits déjà connus], dispo, fini, oublis: [{ id, n, k }],
//   incertain, vide }
export function preparer(m, u, now) {
  const ajouts = [], corrections = [], deja = [];
  for (const f of u.faits || []) {
    const id = idFait(f), prev = fait(m, id);
    const clean = { ...f }; delete clean.incertain;
    if (prev && prev.k === f.k && (f.k !== 'temps' || prev.min === f.min) && !!prev.non === !!f.non) { deja.push(prev); continue; }
    if (prev && GOUT.has(prev.k) && GOUT.has(f.k) && prev.k !== f.k) { corrections.push({ id, n: prev.n, de: prev.k, vers: f.k }); continue; }
    ajouts.push({ ...clean, id });
  }
  const dispo = (u.dispo || []).map((d) => ({ ...d, id: idDispo(d) }));
  // épuisé : ce que la mémoire connaît (par aliment ou par nom), sinon une nouvelle ligne
  const fini = (u.fini || []).map((x) => {
    const known = m.dispo.find((d) => (x.fid && d.fid === x.fid) || designe(x.n, d.n));
    return { ...x, id: known ? known.id : idDispo(x) };
  });
  const oublis = [];
  for (const n of u.oubli || []) {
    for (const f of m.faits) if (f.k !== 'temps' && designe(n, f.n) && !oublis.some((o) => o.id === f.id)) oublis.push({ id: f.id, n: f.n, k: f.k });
    for (const d of m.dispo) if (designe(n, d.n) && !oublis.some((o) => o.id === d.id)) oublis.push({ id: d.id, n: d.n, k: 'dispo' });
    if (/\b(?:temps|cuisine|minutes?)\b/.test(fold(n)) && fait(m, 't')) oublis.push({ id: 't', n: 'Temps de cuisine', k: 'temps' });
  }
  const incertain = (u.faits || []).some((f) => f.incertain);
  return { ajouts, corrections, deja, dispo, fini, oublis, incertain, vide: !ajouts.length && !corrections.length && !dispo.length && !fini.length && !oublis.length };
}
// La mémoire après confirmation (un nouvel objet)
export function appliquer(m, plan, now) {
  if (!plan) return m;
  let out = m;
  if (plan.oublis && plan.oublis.length) out = oublier(out, plan.oublis.map((o) => o.id));
  if (plan.ajouts && plan.ajouts.length) out = retenir(out, plan.ajouts, now);
  for (const c of plan.corrections || []) out = corriger(out, c.id, c.vers, now);
  if (plan.dispo && plan.dispo.length) out = declarer(out, plan.dispo, now);
  if (plan.fini && plan.fini.length) out = epuiser(out, plan.fini, now);
  return out;
}
// Une tendance proposée : la réponse est gardée pour ne pas redemander
export function repondre(m, cle, r, now) { const out = copie(m); out.vu[cle] = { at: now, r: r === 'oui' ? 'oui' : 'non' }; return out; }

// ---- Les mots pour le dire ----
export const LIBELLE = { aime: 'Tu aimes', aimepas: 'Tu n’aimes pas', evite: 'Tu évites', plat: 'Plats préférés', regime: 'Régime',
  habitude: 'Habitude', repas: 'Souvent', cuisine: 'En cuisine', temps: 'En cuisine', equipement: 'Équipement' };
export const STATUT = { confirme: 'Chez toi', estime: 'Sans doute encore là', habituel: 'Chez toi d’habitude', temporaire: 'Pour aujourd’hui',
  expire: 'À vérifier', epuise: 'Épuisé' };
const SLOT_A = { pdj: 'le matin', dej: 'le midi', col: 'en collation', din: 'le soir' };
export function texteFait(f) {
  if (f.k === 'temps') return `${f.min} min au plus`;
  if (f.k === 'regime') return REGIMES[f.n] ? REGIMES[f.n].n : cap(f.n);
  if (f.k === 'equipement') return f.non ? `Pas de ${f.n.toLowerCase()}` : f.n;
  if (f.k === 'habitude') return '« ' + cap(f.n) + ' »';
  if (f.k === 'repas') return f.n + (f.s ? ' ' + SLOT_A[f.s] : '');
  return f.n;
}
// « Riz cuit » → « riz cuit » dans une phrase ; un sigle ou une marque (« ISO 100 », « McDo ») garde ses capitales
// L'étiquette d'un aliment chez soi : son statut, et quand il a été dit (sauf d'habitude, pour aujourd'hui, épuisé)
export function etiquette(d, st, now) {
  return STATUT[st] + (['habituel', 'temporaire', 'epuise'].includes(st) || !d.at ? '' : ' · ' + dateDit(d.at, now));
}
export const nomBas = (n) => { const s = String(n || ''); return /^[A-ZÀ-ÝŒÆ][a-zà-ÿœæ]/.test(s) && !/[A-ZÀ-ÝŒÆ]/.test(s.slice(1)) ? s.charAt(0).toLowerCase() + s.slice(1) : s; };
export function dateDit(at, now) {
  if (!at) return '';
  const days = Math.floor((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / JOUR);
  return days <= 0 ? 'dit aujourd’hui' : days === 1 ? 'dit hier' : days < 14 ? `dit il y a ${days} jours` : days < 60 ? `dit il y a ${Math.round(days / 7)} semaines` : 'dit il y a longtemps';
}
