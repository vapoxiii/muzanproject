// Le catalogue d'aliments de « Chercher » (lot catalogue) :
//   - la table Ciqual de l'Anses : quelque 3 000 aliments génériques, valeurs pour 100 g, rangée dans l'app
//     (public/data/ciqual.json, construit par scripts/ciqual.py depuis le fichier officiel) et lue à la première
//     recherche ; chercher n'envoie rien ;
//   - les produits de marque d'Open Food Facts, cherchés par nom à la demande, depuis le téléphone (la base du
//     scanner ; 10 recherches par minute au plus).
// Un aliment choisi rejoint Mes aliments, pour 100 g, avec sa source (ciq : le code Ciqual ; bc : le code-barres)
// pour ne jamais être ajouté deux fois. Ce module n'écrit rien : il lit, cherche et convertit.

import { fold } from './journee.js';

export const CIQUAL_URL = 'data/ciqual.json';
export const OFF_SEARCH = 'https://fr.openfoodfacts.org/cgi/search.pl';
export const MIN_LETTRES = 2;

// ---- La recherche : sans accents, mot à mot, au début des mots, au singulier ----
// « sushis » trouve « Sushi », « pou » trouve « Poulet », « riz cuit » trouve « Riz blanc, cuit ».
const VIDES = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'au', 'aux', 'a', 'et', 'en', 'un', 'une', 'pour', 'par', 'sur']);
const singulier = (w) => (w.length > 3 ? w.replace(/(s|x)$/, '') : w);
export function mots(texte) {
  return fold(texte).split(/[^a-z0-9]+/).filter(Boolean).map(singulier);
}
const motsCherches = (texte) => mots(texte).filter((w) => !VIDES.has(w));
// les mots tels quels (sans accents, sans les ramener au singulier) : « pates » préfère « Pâtes » à « Pâté »
const brut = (texte) => fold(texte).split(/[^a-z0-9]+/).filter((w) => w && !VIDES.has(w));

// ---- La table Ciqual, telle que l'app la range ----
// { source, version, licence, url, groupes: [noms], aliments: [[code, nom, groupe, kcal, p, g, l], …] } :
// chaque aliment devient { code, n, grp, k, p, g, l } (null quand la table ne donne pas la valeur), avec ses mots.
export function indexer(data) {
  const groupes = Array.isArray(data && data.groupes) ? data.groupes : [];
  const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const aliments = [];
  for (const r of Array.isArray(data && data.aliments) ? data.aliments : []) {
    if (!Array.isArray(r) || r.length < 7) continue;
    const [code, n, gi, k, p, g, l] = r;
    if (code == null || typeof n !== 'string' || !n.trim() || num(k) == null) continue;
    const a = { code: String(code), n: n.trim(), grp: groupes[gi] || '', k: num(k), p: num(p), g: num(g), l: num(l) };
    a.mots = mots(a.n);
    a.brut = brut(a.n);
    aliments.push(a);
  }
  return {
    source: String((data && data.source) || 'Anses, table de composition nutritionnelle des aliments Ciqual'),
    version: String((data && data.version) || ''),
    licence: String((data && data.licence) || ''),
    aliments,
    parCode: new Map(aliments.map((a) => [a.code, a])),
  };
}

// Les aliments du catalogue qui répondent à la recherche : chaque mot cherché commence un mot du nom. Les noms
// qui commencent par le premier mot cherché d'abord, puis ceux qui ont les mots tels qu'on les a tapés (« pates »
// : les pâtes avant le pâté), puis ceux où les mots sont entiers, puis les plus courts (« Riz blanc, cuit » avant
// « Riz blanc, cuit, au beurre »). exclure : les codes déjà dans Mes aliments.
export function chercher(cat, texte, { max = 12, exclure = null } = {}) {
  if (!cat || !Array.isArray(cat.aliments)) return [];
  const q = motsCherches(texte), qb = brut(texte);
  if (!q.length || q.join('').length < MIN_LETTRES) return [];
  const hits = [];
  for (const a of cat.aliments) {
    if (exclure && exclure.has(a.code)) continue;
    if (!q.every((w) => a.mots.some((m) => m.startsWith(w)))) continue;
    hits.push({
      a,
      debut: a.mots[0] && a.mots[0].startsWith(q[0]) ? 0 : 1,
      tels: -qb.filter((w) => (a.brut || []).includes(w)).length,
      entiers: -q.filter((w) => a.mots.includes(w)).length,
      taille: a.mots.length,
    });
  }
  hits.sort((x, y) => x.debut - y.debut || x.tels - y.tels || x.entiers - y.entiers || x.taille - y.taille || x.a.n.length - y.a.n.length
    || x.a.n.localeCompare(y.a.n, 'fr'));
  return hits.slice(0, max).map((h) => h.a);
}

// La source d'un aliment Ciqual, à montrer avec lui
export const sourceCiqual = (cat) => 'Anses, table Ciqual' + (cat && cat.version ? ' ' + cat.version : '');

// La fiche d'un aliment du catalogue, dans la forme des produits du scanner (src/legacy/07-scanner.js) :
// valeurs pour 100 g, sans portion connue
export function produitCiqual(a, cat) {
  return {
    ciq: a.code, code: null, name: a.n, brand: '', k: a.k, p: a.p == null ? 0 : a.p, noProt: a.p == null, g: a.g, l: a.l,
    serving: 0, from: 'ciqual', source: sourceCiqual(cat),
  };
}

// ---- Open Food Facts ----
// Un produit d'Open Food Facts dans la forme du scanner : nom, marque, valeurs pour 100 g (glucides et lipides
// absents : null, « à compléter »), portion de l'étiquette. k vaut null quand la base n'a pas les calories.
const offNum = (n, k) => { const v = n && n[k]; const x = typeof v === 'string' ? parseFloat(v) : v; return typeof x === 'number' && Number.isFinite(x) ? x : null; };
export function produitOFF(p, code) {
  const n = (p && p.nutriments) || {};
  let k = offNum(n, 'energy-kcal_100g');
  if (k == null) { const kj = offNum(n, 'energy_100g'); if (kj != null) k = kj / 4.184; }
  const prot = offNum(n, 'proteins_100g');
  return {
    code: String(code || (p && p.code) || ''),
    name: String((p && (p.product_name_fr || p.product_name || p.generic_name)) || '').trim(),
    brand: String((p && p.brands) || '').split(',')[0].trim(),
    k, p: prot == null ? 0 : prot, noProt: prot == null, g: offNum(n, 'carbohydrates_100g'), l: offNum(n, 'fat_100g'),
    serving: parseFloat(p && p.serving_quantity) || 0,
  };
}
// La réponse d'une recherche : les produits qui ont un code-barres, un nom et leurs calories, sans doublon
export function produitsOFF(json, max = 20) {
  const out = [], vus = new Set();
  for (const p of Array.isArray(json && json.products) ? json.products : []) {
    const x = produitOFF(p);
    if (!/^\d{6,14}$/.test(x.code) || !x.name || x.k == null || x.k < 0 || x.k > 950 || vus.has(x.code)) continue;
    vus.add(x.code);
    out.push({ ...x, from: 'off', source: 'Open Food Facts' });
    if (out.length >= max) break;
  }
  return out;
}
export function urlRechercheOFF(texte, taille = 24) {
  const q = new URLSearchParams({
    search_terms: String(texte || '').trim().slice(0, 80), search_simple: '1', action: 'process', json: '1',
    page_size: String(taille), sort_by: 'unique_scans_n',
    fields: 'code,product_name,product_name_fr,generic_name,brands,nutriments,serving_quantity',
  });
  return OFF_SEARCH + '?' + q.toString();
}
// Une recherche par nom : { ok, produits } ou { ok: false, err } — reseau (pas de réponse), limite (trop de
// recherches d'affilée), serveur (autre réponse).
export async function rechercherOFF(texte, { fetchImpl = (u, o) => fetch(u, o), timeoutMs = 15000 } = {}) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const t = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const r = await fetchImpl(urlRechercheOFF(texte), { signal: ctl ? ctl.signal : undefined, headers: { Accept: 'application/json' } });
    if (r.status === 429) return { ok: false, err: 'limite' };
    if (!r.ok) return { ok: false, err: 'serveur' };
    let json = null;
    try { json = await r.json(); } catch (e) { return { ok: false, err: 'serveur' }; }
    return { ok: true, produits: produitsOFF(json) };
  } catch (e) {
    return { ok: false, err: 'reseau' };
  } finally {
    if (t) clearTimeout(t);
  }
}

// ---- Le chargement de la table, une fois ----
let charge = null;
export function charger({ fetchImpl = (u) => fetch(u), url = CIQUAL_URL } = {}) {
  if (!charge) {
    charge = Promise.resolve().then(() => fetchImpl(url)).then((r) => {
      if (!r || !r.ok) throw new Error('catalogue indisponible');
      return r.json();
    }).then(indexer).catch((e) => { charge = null; throw e; });
  }
  return charge;
}
export function _oublier() { charge = null; }   // pour les tests
