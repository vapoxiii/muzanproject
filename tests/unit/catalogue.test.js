// Le catalogue d'aliments (lot catalogue) : la table Ciqual rangée dans l'app (lecture, recherche, fiche) et la
// recherche de produits de marque d'Open Food Facts (lecture de la réponse, erreurs). La conversion du fichier
// officiel (scripts/ciqual.py) a ses propres contrôles, lancés ici ; la vraie table, quand elle est dans
// public/data, est vérifiée dans sa forme.
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import * as C from '../../src/nutrition/catalogue.js';

const ROOT = new URL('../../', import.meta.url).pathname;
const ECH = JSON.parse(readFileSync(ROOT + 'tests/fixtures/ciqual-echantillon.json', 'utf8'));
const cat = C.indexer(ECH);
const noms = (l) => l.map((a) => a.n);

describe('la table Ciqual dans l’app', () => {
  it('lit les aliments, leurs groupes et leurs valeurs ; laisse de côté les lignes incomplètes', () => {
    const c = C.indexer({ ...ECH, aliments: [...ECH.aliments, [1, '', 0, 10, 1, 1, 1], [2, 'Sans énergie', 0, null, 1, 1, 1], ['x'], null] });
    expect(c.aliments).toHaveLength(ECH.aliments.length);
    expect(c.version).toBe('essai');
    const riz = c.parCode.get('9100');
    expect(riz).toMatchObject({ code: '9100', n: 'Riz blanc, cuit', grp: 'pâtes, riz et céréales', k: 130, p: 2.7, g: 28.6, l: 0.3 });
    expect(c.parCode.get('99999').p).toBeNull();
  });
  it('les mots : sans accents ni majuscules, au singulier', () => {
    expect(C.mots('Pâtes ALIMENTAIRES, cuites')).toEqual(['pate', 'alimentaire', 'cuite']);
    expect(C.mots('Sushis et makis')).toEqual(['sushi', 'et', 'maki']);
    expect(C.mots('Œufs brouillés')).toEqual(['oeuf', 'brouille']);
    expect(C.mots('riz')).toEqual(['riz']);
  });
});

describe('chercher dans le catalogue', () => {
  it('chaque mot cherché commence un mot du nom, dans n’importe quel ordre ; pas d’accents ni de pluriel', () => {
    expect(noms(C.chercher(cat, 'riz cuit'))).toEqual(['Riz blanc, cuit', 'Riz complet, cuit', 'Riz blanc, cuit, au beurre']);
    expect(noms(C.chercher(cat, 'sushis'))).toEqual(['Sushi ou maki aux produits de la mer']);
    expect(noms(C.chercher(cat, 'cuit poulet'))).toEqual(['Poulet, filet, sans peau, cuit']);
    expect(noms(C.chercher(cat, 'pates'))).toEqual(['Pâtes alimentaires cuites']);
    expect(noms(C.chercher(cat, 'sau'))).toEqual(['Saumon, cuit au four', 'California roll au saumon']);
  });
  it('les noms qui commencent par la recherche d’abord, puis les mots entiers, puis les plus courts', () => {
    expect(noms(C.chercher(cat, 'pois'))).toEqual(['Pois chiche, cuit', 'Poisson pané, frit']);
    expect(noms(C.chercher(cat, 'riz')).slice(0, 2)).toEqual(['Riz blanc, cuit', 'Riz complet, cuit']);
  });
  it('les mots tels qu’on les tape d’abord : « pates » donne les pâtes avant le pâté', () => {
    const c = C.indexer({ groupes: ['x'], aliments: [[1, 'Pâté breton', 0, 363, 11, 3, 34], [2, 'Pâtes sèches, cuites', 0, 167, 6, 31, 1], [3, 'Pâte de fruits', 0, 336, 2, 77, 2]] });
    expect(noms(C.chercher(c, 'pates'))).toEqual(['Pâtes sèches, cuites', 'Pâté breton', 'Pâte de fruits']);
    expect(noms(C.chercher(c, 'pate'))[0]).toBe('Pâté breton');
  });
  it('rien sous deux lettres ni avec des mots vides ; les codes déjà dans Mes aliments sont écartés ; max', () => {
    expect(C.chercher(cat, 'r')).toEqual([]);
    expect(C.chercher(cat, 'de la')).toEqual([]);
    expect(C.chercher(cat, '')).toEqual([]);
    expect(noms(C.chercher(cat, 'riz', { exclure: new Set(['9100']) }))).not.toContain('Riz blanc, cuit');
    expect(C.chercher(cat, 'cuit', { max: 2 })).toHaveLength(2);
    expect(C.chercher(null, 'riz')).toEqual([]);
  });
  it('la fiche d’un aliment : celle du scanner, pour 100 g, avec sa source', () => {
    expect(C.produitCiqual(cat.parCode.get('9100'), cat)).toEqual({ ciq: '9100', code: null, name: 'Riz blanc, cuit', brand: '', k: 130, p: 2.7, noProt: false,
      g: 28.6, l: 0.3, serving: 0, from: 'ciqual', source: 'Anses, table Ciqual essai' });
    expect(C.produitCiqual(cat.parCode.get('99999'), cat)).toMatchObject({ p: 0, noProt: true });
  });
});

describe('la table, lue une fois', () => {
  beforeEach(() => C._oublier());
  it('un seul téléchargement ; un échec se réessaie au prochain appel', async () => {
    let n = 0;
    const ok = async () => { n++; return { ok: true, json: async () => ECH }; };
    const [a, b] = await Promise.all([C.charger({ fetchImpl: ok }), C.charger({ fetchImpl: ok })]);
    expect(a).toBe(b);
    expect(n).toBe(1);
    C._oublier();
    let m = 0;
    const ko = async () => { m++; return { ok: false, status: 404 }; };
    await expect(C.charger({ fetchImpl: ko })).rejects.toThrow('catalogue indisponible');
    await expect(C.charger({ fetchImpl: ko })).rejects.toThrow();
    expect(m).toBe(2);
  });
});

describe('les produits de marque (Open Food Facts)', () => {
  const rep = { products: [
    { code: '3256229164833', product_name: 'Assortiment sushis saumon', product_name_fr: 'Sushis saumon, barquette 24 pièces', brands: 'U, Système U', serving_quantity: '489',
      nutriments: { 'energy-kcal_100g': 155, proteins_100g: '6.1', carbohydrates_100g: 26, fat_100g: 2.9 } },
    { code: '3270160727810', product_name: '12 sushis au saumon', brands: 'Picard', nutriments: { energy_100g: 836.8, proteins_100g: 6 } },
    { code: '3256229164833', product_name: 'Doublon', nutriments: { 'energy-kcal_100g': 1 } },
    { code: '123', product_name: 'Code trop court', nutriments: { 'energy-kcal_100g': 100 } },
    { code: '4056489139799', product_name: '', generic_name: '', nutriments: { 'energy-kcal_100g': 100 } },
    { code: '4056489139800', product_name: 'Sans calories', nutriments: {} },
  ] };
  it('garde les produits avec code-barres, nom et calories, sans doublon ; kcal depuis les kJ ; première marque', () => {
    const l = C.produitsOFF(rep);
    expect(l.map((x) => x.code)).toEqual(['3256229164833', '3270160727810']);
    expect(l[0]).toEqual({ code: '3256229164833', name: 'Sushis saumon, barquette 24 pièces', brand: 'U', k: 155, p: 6.1, noProt: false, g: 26, l: 2.9, serving: 489,
      from: 'off', source: 'Open Food Facts' });
    expect(l[1]).toMatchObject({ name: '12 sushis au saumon', brand: 'Picard', p: 6, g: null, l: null, serving: 0 });
    expect(l[1].k).toBeCloseTo(200, 5);
    expect(C.produitsOFF(null)).toEqual([]);
  });
  it('la lecture d’un produit du scanner : sans calories, k vaut null (saisie à la main)', () => {
    const p = C.produitOFF({ product_name: 'Granola', nutriments: { proteins_100g: 9 } }, '3017620425035');
    expect(p).toMatchObject({ code: '3017620425035', name: 'Granola', k: null, p: 9, noProt: false });
    expect(C.produitOFF({}, '1').noProt).toBe(true);
  });
  it('l’adresse : le nom cherché, la France, les plus scannés d’abord, les seuls champs utiles', () => {
    const u = new URL(C.urlRechercheOFF('  sushi saumon '));
    expect(u.origin + u.pathname).toBe('https://fr.openfoodfacts.org/cgi/search.pl');
    expect(u.searchParams.get('search_terms')).toBe('sushi saumon');
    expect(u.searchParams.get('json')).toBe('1');
    expect(u.searchParams.get('sort_by')).toBe('unique_scans_n');
    expect(u.searchParams.get('fields')).toBe('code,product_name,product_name_fr,generic_name,brands,nutriments,serving_quantity');
  });
  it('une recherche : produits, ou l’erreur dite (réseau, limite de 10 par minute, serveur)', async () => {
    const reply = (status, body) => async () => ({ ok: status === 200, status, json: async () => body });
    expect(await C.rechercherOFF('sushi', { fetchImpl: reply(200, rep) })).toMatchObject({ ok: true, produits: [{ code: '3256229164833' }, { code: '3270160727810' }] });
    expect(await C.rechercherOFF('sushi', { fetchImpl: reply(429, {}) })).toEqual({ ok: false, err: 'limite' });
    expect(await C.rechercherOFF('sushi', { fetchImpl: reply(503, {}) })).toEqual({ ok: false, err: 'serveur' });
    expect(await C.rechercherOFF('sushi', { fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new Error('html'); } }) })).toEqual({ ok: false, err: 'serveur' });
    expect(await C.rechercherOFF('sushi', { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } })).toEqual({ ok: false, err: 'reseau' });
    const lent = (u, o) => new Promise((res, rej) => { o.signal.addEventListener('abort', () => rej(new Error('abort'))); });
    expect(await C.rechercherOFF('sushi', { fetchImpl: lent, timeoutMs: 20 })).toEqual({ ok: false, err: 'reseau' });
  });
});

describe('la conversion du fichier officiel (scripts/ciqual.py)', () => {
  let python = true;
  try { execFileSync('python3', ['--version']); } catch (e) { python = false; }
  it.skipIf(!python)('ses contrôles passent', () => {
    expect(execFileSync('python3', [ROOT + 'scripts/ciqual.py', '--self-test'], { encoding: 'utf8' })).toContain('contrôles OK');
  });
});

describe('la table livrée dans l’app (public/data/ciqual.json)', () => {
  const path = ROOT + 'public/data/ciqual.json';
  it.skipIf(!existsSync(path))('a la forme attendue, sa source, des valeurs plausibles et des codes uniques', () => {
    const data = JSON.parse(readFileSync(path, 'utf8'));
    expect(data.source).toMatch(/Anses/);
    expect(data.licence).toMatch(/Licence Ouverte/);
    expect(data.version).toMatch(/^20\d\d$/);
    const c = C.indexer(data);
    expect(c.aliments.length).toBe(data.aliments.length);
    expect(c.aliments.length).toBeGreaterThan(2500);
    expect(new Set(c.aliments.map((a) => a.code)).size).toBe(c.aliments.length);
    for (const a of c.aliments) {
      expect(a.k).toBeGreaterThanOrEqual(0); expect(a.k).toBeLessThanOrEqual(950);
      for (const x of [a.p, a.g, a.l]) if (x != null) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(100); }
    }
    expect(c.aliments.some((a) => /infantile/i.test(a.grp))).toBe(false);
    expect(C.chercher(c, 'riz cuit').length).toBeGreaterThan(0);
  });
});
