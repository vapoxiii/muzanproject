import { describe, it, expect } from 'vitest';
import {
  ALIMENTS, CATEGORIES, aliment, image, zones, reconnaitre, normalise, repere,
} from '../../src/nutrition/frigo/bibliotheque.js';
import { COMPARTIMENTS, ZONES, tousLesSlots, slot, slotsDeZone, capacite, cadrage, CALQUES, VUE, INTERIEUR } from '../../src/nutrition/frigo/plan.js';
import { boite, tient, tailleNaturelle } from '../../src/nutrition/frigo/placement.js';
import { usages } from '../../src/nutrition/frigo/usage.js';
import {
  etatVide, normaliser, candidats, ranger, ajouter, retirer, deplacer, illustrer, marquerVus, nettoyer, dedoublonner,
} from '../../src/nutrition/frigo/inventaire.js';
import { cadrer } from '../../src/nutrition/scene.js';

// les aliments de départ de Grind (04-aliments.js), tels quels
const SEED = [
  { id: 'f1', n: 'Skyr nature', k: 95, p: 15, g: 6, l: 0.3, u: 'pot 150g' },
  { id: 'f2', n: 'Fromage blanc 0%', k: 47, p: 8, g: 4, l: 0.2, u: '100 g' },
  { id: 'f3', n: 'Œuf', k: 78, p: 6, g: 0.4, l: 5.3, u: '1 œuf' },
  { id: 'f4', n: 'Blanc de poulet', k: 165, p: 31, g: 0, l: 3.6, u: '100 g' },
  { id: 'f5', n: 'Thon au naturel', k: 116, p: 26, g: 0, l: 0.8, u: 'boîte 100g' },
  { id: 'f6', n: 'Riz cuit', k: 130, p: 2.7, g: 28, l: 0.3, u: '100 g' },
  { id: 'f7', n: 'Pâtes cuites', k: 158, p: 6, g: 29, l: 0.9, u: '100 g' },
  { id: 'f8', n: "Flocons d'avoine", k: 150, p: 5, g: 23, l: 2.8, u: '40 g' },
  { id: 'f9', n: 'Banane', k: 105, p: 1.3, g: 24, l: 0.4, u: '1 moyenne' },
  { id: 'f10', n: 'Pomme', k: 95, p: 0.5, g: 21, l: 0.3, u: '1 moyenne' },
  { id: 'f11', n: 'Pain complet', k: 80, p: 4, g: 12, l: 1.1, u: '1 tranche' },
  { id: 'f12', n: 'Whey', k: 120, p: 24, g: 3, l: 1.5, u: 'dose 30g' },
  { id: 'f13', n: "Huile d'olive", k: 119, p: 0, g: 0, l: 13.5, u: '1 c. à soupe' },
  { id: 'f14', n: 'Amandes', k: 174, p: 6, g: 2.5, l: 15, u: '30 g' },
  { id: 'f15', n: 'Yaourt grec', k: 130, p: 13, g: 6, l: 6, u: '150 g' },
  { id: 'f16', n: 'Lait 1/2 écrémé', k: 92, p: 7, g: 9.6, l: 3.2, u: '200 ml' },
  { id: 'f17', n: 'Jambon blanc', k: 45, p: 7, g: 0.4, l: 1.6, u: '1 tranche' },
  { id: 'f18', n: 'Emmental', k: 120, p: 8, g: 0, l: 9, u: '30 g' },
  { id: 'f19', n: 'Steak haché 5%', k: 130, p: 21, g: 0, l: 5, u: '100 g' },
  { id: 'f20', n: 'Saumon', k: 208, p: 20, g: 0, l: 13, u: '100 g' },
  { id: 'f21', n: 'Lentilles cuites', k: 116, p: 9, g: 12, l: 0.4, u: '100 g' },
  { id: 'f22', n: 'Avocat', k: 160, p: 2, g: 2, l: 15, u: '1/2' },
  { id: 'f23', n: 'Pomme de terre cuite', k: 87, p: 2, g: 18, l: 0.1, u: '100 g' },
];
const NOW = new Date(2026, 11, 6, 12);
const day = (ago) => { const d = new Date(NOW); d.setDate(d.getDate() - ago); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const food = (id, n, extra = {}) => ({ id, n, k: 100, p: 10, g: 5, l: 2, u: '100 g', ...extra });
const run = (foods, log = {}, etat = etatVide()) => ranger(candidats(foods, usages(log, foods, NOW), etat).liste, etat);

describe('bibliothèque des aliments', () => {
  it('chaque fiche a son illustration, une catégorie connue et des compartiments qui existent', () => {
    const zonesPlan = new Set(COMPARTIMENTS.map((c) => c.zone));
    const ids = new Set();
    for (const a of ALIMENTS) {
      expect(ids.has(a.id), a.id).toBe(false); ids.add(a.id);
      const im = image(a.id);
      expect(im, a.id).toBeTruthy();
      expect(im.w > 0 && im.h > 0 && im.w <= 300 && im.h <= 300).toBe(true);
      expect(CATEGORIES.some((c) => c.id === a.cat), a.id).toBe(true);
      for (const z of zones(a)) expect(zonesPlan.has(z), `${a.id} → ${z}`).toBe(true);
      for (const v of a.var || []) expect(aliment(v), `${a.id} variante ${v}`).toBeTruthy();
      if (a.seed) expect(SEED.some((s) => s.id === a.seed), a.id).toBe(true);
    }
    expect(ALIMENTS.length).toBe(188);
    expect(new Set(ALIMENTS.map((a) => a.id)).size).toBe(ALIMENTS.length);
  });

  it('reconnaît les aliments de départ, et seulement quand une illustration leur correspond', () => {
    const attendu = {
      f1: 'skyr', f2: 'fromage-blanc', f3: 'oeufs', f4: 'poulet', f5: 'thon', f6: 'riz', f7: 'pates', f8: 'flocons-avoine',
      f9: 'bananes', f10: 'pommes', f11: 'pain-complet', f12: 'whey', f13: 'huile-olive', f14: 'amandes', f15: 'yaourt-grec',
      f16: 'lait-brique', f17: 'jambon-blanc', f18: 'emmental', f19: 'viande-hachee', f20: 'saumon', f21: 'lentilles', f22: 'avocat',
      f23: 'pommes-de-terre',
    };
    for (const s of SEED) expect(reconnaitre(s.n), s.n).toBe(attendu[s.id]);
  });

  it('prend le mot-clé le plus précis, accents et pluriels compris', () => {
    expect(normalise('Œufs  brouillés !')).toBe('oeufs brouilles');
    expect(reconnaitre('Compote de pomme')).toBe('compote');
    expect(reconnaitre('Jus d’orange pressé')).toBe('jus-orange');
    expect(reconnaitre('Galettes de riz')).toBe('galettes-riz');
    expect(reconnaitre('Patates douces rôties')).toBe('patates-douces');
    expect(reconnaitre('Pommes de terre')).toBe('pommes-de-terre');
    expect(reconnaitre('Beurre de cacahuète')).toBe('beurre-cacahuete');
    expect(reconnaitre('Beurre doux')).toBe('beurre');
    expect(reconnaitre("Lait d'amande")).toBe('boisson-amande');
    expect(reconnaitre('Tomates cerises')).toBe('tomates');
    expect(reconnaitre('Haricots verts')).toBe('haricots-verts');
    expect(reconnaitre('Gâteau au chocolat')).toBe('muffins');
    expect(reconnaitre('Skyr fraise')).toBe('skyr');
    expect(reconnaitre('Barre protéinée chocolat')).toBe('barre-proteinee');
    expect(reconnaitre('Riz au lait')).toBe('creme-dessert');
    expect(reconnaitre('Bowl poulet riz')).toBe('boite-repas');   // un plat : sa boîte, pas le poulet
    expect(reconnaitre('Salade de tomates')).toBe('salade-composee');
    expect(reconnaitre('')).toBe(null);
  });

  it('reconnaît les produits de marque sous leur image générique, sans confondre les mots proches', () => {
    // marques → produit générique (l'image n'a jamais de marque)
    expect(reconnaitre('Kinder Country')).toBe('barre-chocolat');
    expect(reconnaitre('Snickers')).toBe('barre-chocolat');
    expect(reconnaitre('Nutella')).toBe('chocolat-noisette');
    expect(reconnaitre('Prince goût chocolat')).toBe('biscuits-chocolat');
    expect(reconnaitre('Danette chocolat')).toBe('creme-dessert');
    expect(reconnaitre('La vache qui rit')).toBe('fromage-frais');
    expect(reconnaitre('Knacki')).toBe('saucisses');
    expect(reconnaitre('Perrier')).toBe('eau');
    expect(reconnaitre('Kronenbourg 1664')).toBe('biere');
    // mots proches
    expect(reconnaitre('Pâté')).toBe('pate');
    expect(reconnaitre('Pâtes')).toBe('pates');
    expect(reconnaitre('Pâte à tartiner')).toBe('chocolat-noisette');
    expect(reconnaitre('Rosé')).toBe('vin');
    expect(reconnaitre('Pamplemousse rose')).toBe('citrons');
    expect(reconnaitre('Aile de poulet')).toBe('poulet');
    expect(reconnaitre('Ail')).toBe('oignons');
    expect(reconnaitre('Raisins secs')).toBe('raisins-secs');
    expect(reconnaitre('Raisin')).toBe('raisin');
    expect(reconnaitre('Fromage de chèvre')).toBe('chevre');
    expect(reconnaitre("Blancs d'œufs")).toBe('blancs-oeufs');
    expect(reconnaitre('Pain au chocolat')).toBe('viennoiseries');
    expect(reconnaitre('Chocolat chaud')).toBe('cacao');
    expect(reconnaitre('Huile de poisson')).toBe('vitamines');
    expect(reconnaitre('Steak végétal')).toBe('tofu');
    // la salade verte est un produit ; la salade composée reste un plat
    expect(reconnaitre('Salade')).toBe('laitue');
    expect(reconnaitre('Salade iceberg')).toBe('laitue');
    expect(reconnaitre('Salade César')).toBe('salade-composee');
    expect(reconnaitre('Salade de fruits')).toBe('framboises'); // pas d'image exacte : une du même rayon
    // sodas redessinés sans imiter de marque
    expect(reconnaitre('Coca-Cola')).toBe('soda');
    expect(reconnaitre('Coca-Cola Zéro Sucres')).toBe('soda-zero');
    expect(reconnaitre('Milka')).toBe('chocolat-lait');
    // un produit du quotidien ne prend pas l'image d'un produit fitness
    expect(reconnaitre('Magnum')).toBe('glace-baton');
    expect(reconnaitre('Glace protéinée')).toBe('glace-proteinee');
    expect(reconnaitre('Mousse au chocolat')).toBe('creme-dessert');
    expect(reconnaitre('Mousse protéinée')).toBe('mousse-proteinee');
    expect(reconnaitre('Cookie')).toBe('biscuits-chocolat');
    // plats et mots voisins
    expect(reconnaitre('Pizza 4 fromages')).toBe('pizza');
    expect(reconnaitre('Pain burger')).toBe('pains-burger');
    expect(reconnaitre('Tarte au citron')).toBe('eclair');
    expect(reconnaitre('Tarte au thon')).toBe('quiche');
    expect(reconnaitre('Nouilles')).toBe('nouilles');
    expect(reconnaitre("Huile d'olive")).toBe('huile-olive');
    expect(reconnaitre('Emmental râpé')).toBe('fromage-rape');
    expect(reconnaitre('Yaourt aux fruits rouges')).toBe('yaourt-fruits');
    expect(reconnaitre('Yaourt nature')).toBe('yaourt-nature');
  });

  it('donne un repère nutritionnel venu des données de Grind, jamais inventé', () => {
    const skyr = repere(aliment('skyr'), SEED);
    expect(skyr.nom).toBe('Skyr nature');
    expect(skyr.cent).toEqual({ unit: 'g', k: 63, p: 10, g: 4, l: 0.2 });
    expect(repere(aliment('oeufs'), SEED).cent).toBe(null);      // « 1 œuf » : pas de poids, pas de valeur pour 100 g
    expect(repere(aliment('mozzarella'), SEED)).toBe(null);      // pas de donnée dans Grind
  });
});

describe('plan du frigo et placement', () => {
  it('34 emplacements, identifiants uniques, chaque zone en a', () => {
    const all = tousLesSlots();
    expect(capacite()).toBe(34);
    expect(new Set(all.map((s) => s.id)).size).toBe(34);
    for (const z of Object.keys(ZONES)) expect(slotsDeZone(z).length, z).toBeGreaterThan(0);
    expect(slotsDeZone('portes').length).toBe(12);
    // ordre de remplissage : du milieu vers les bords ; les portes de haut en bas
    expect(slotsDeZone('e2').map((s) => s.id)).toEqual(['2.2', '2.3', '2.1', '2.4']);
    expect(slotsDeZone('fruits').map((s) => s.id)).toEqual(['6.1.2', '6.1.1', '6.1.3']);
    expect(slotsDeZone('portes').map((s) => s.id).slice(0, 3)).toEqual(['G1a', 'G1b', 'G2a']);
  });

  it('les emplacements des étagères ne se touchent pas et restent dans l’intérieur', () => {
    for (const c of COMPARTIMENTS.filter((c) => /^e\d$/.test(c.id))) {
      const s = c.slots;
      for (let i = 1; i < s.length; i++) expect(s[i].x - s[i].w / 2).toBeGreaterThanOrEqual(s[i - 1].x + s[i - 1].w / 2);
      expect(s[0].x - s[0].w / 2).toBeGreaterThanOrEqual(INTERIEUR.x);
      expect(s[3].x + s[3].w / 2).toBeLessThanOrEqual(INTERIEUR.x + INTERIEUR.w);
    }
  });

  it('aucun produit ne déborde de son emplacement, où qu’on le pose', () => {
    for (const s of tousLesSlots()) {
      for (const a of ALIMENTS) {
        const b = boite(a.t, image(a.id), s);
        expect(tient(b, s), `${a.id} en ${s.id}`).toBe(true);
      }
    }
  });

  it('garde les proportions entre produits (avant plafonnement)', () => {
    const yaourt = tailleNaturelle(8, 100, 100), bouteille = tailleNaturelle(22, 50, 120);
    expect(bouteille.h / yaourt.h).toBeGreaterThan(1.7);
    expect(bouteille.h / yaourt.h).toBeLessThan(2.75);   // compressé pour rester lisible, pas inversé
  });

  it('chaque calque existe dans l’image des calques', () => {
    for (const c of COMPARTIMENTS) for (const k of c.calques) expect(CALQUES.c[k], k).toBeTruthy();
  });

  it('cadre le frigo : tout sur un écran large, l’intérieur entier sur un téléphone', () => {
    const large = cadrage(1024, 700);
    expect(large.scrollW).toBe(1024);
    expect(VUE.w * large.s).toBeLessThanOrEqual(1024);
    const tel = cadrage(390, 640);
    expect(tel.scrollW).toBeGreaterThan(390);
    expect(INTERIEUR.w * tel.s).toBeLessThanOrEqual(390);
    // l'intérieur, une fois centré, est entièrement à l'écran
    const gauche = INTERIEUR.x * tel.s + tel.ox - tel.centre, droite = (INTERIEUR.x + INTERIEUR.w) * tel.s + tel.ox - tel.centre;
    expect(gauche).toBeGreaterThanOrEqual(0);
    expect(droite).toBeLessThanOrEqual(390);
    const g = cadrer({ vue: { x: 0, y: 0, w: 1000, h: 1000 }, coeur: { x: 400, y: 0, w: 200, h: 1000 } }, 300, 800);
    expect(g.s).toBe(0.8);
    expect(g.centre).toBe((500 * 0.8) - 150);
  });
});

describe('usages', () => {
  it('compte sur 30 et 7 jours, ignore les jours à venir, suit les recettes', () => {
    const foods = [food('a', 'Skyr'), { id: 'r1', n: 'Bolo', rec: 'x', old: 1 }, { id: 'r2', n: 'Bolo', rec: 'x' }];
    const log = { [day(0)]: [{ fid: 'a', q: 1 }], [day(10)]: [{ fid: 'a', q: 2 }], [day(40)]: [{ fid: 'a', q: 5 }], [day(-1)]: [{ fid: 'a', q: 9 }],
      [day(3)]: [{ fid: 'r1', q: 1 }], 'pas-une-date': [{ fid: 'a', q: 3 }] };
    const u = usages(log, foods, NOW);
    expect(u.a).toEqual({ n30: 3, n7: 1, total: 8, jours: 0 });
    expect(u.r2.total).toBe(1);
    expect(u.r1).toBeUndefined();
  });
  it('un aliment modifié « à partir d’aujourd’hui » garde sa fréquence : son ancienne version compte pour lui', () => {
    const foods = [food('a', 'Skyr'), { id: 'c9', n: 'Skyr', k: 95, old: 1, of: 'a' }];
    const u = usages({ [day(0)]: [{ fid: 'a', q: 1 }], [day(2)]: [{ fid: 'c9', q: 2 }] }, foods, NOW);
    expect(u.a).toEqual({ n30: 3, n7: 3, total: 3, jours: 0 });
    expect(u.c9).toBeUndefined();
  });
});

describe('inventaire', () => {
  it('un frigo vide pour qui n’a ni favori ni repas noté', () => {
    const r = run(SEED);
    expect(r.places).toEqual([]);
  });

  it('un favori entre dans son compartiment ; un nom inconnu y entre avec une image approchante', () => {
    const shot = { id: 'x1', n: 'Shot du matin', k: 60, p: 0.5, g: 14, l: 0, u: '15 cl', fav: 1 };
    const foods = [...SEED.map((f) => (f.id === 'f4' ? { ...f, fav: 1 } : f)), shot];
    const c = candidats(foods, {}, etatVide());
    expect(c.sansImage).toEqual([]);
    expect(c.liste.map((x) => [x.fid, x.img, x.approx])).toEqual([['f4', 'poulet', false], ['x1', 'jus-orange', true]]);
    const r = ranger(c.liste, etatVide());
    expect(r.places.map((p) => [p.fid, p.img, slot(p.slot).zone])).toEqual([['f4', 'poulet', 'e3'], ['x1', 'jus-orange', 'portes']]);
  });

  it('un aliment retiré des favoris reste s’il sert souvent, sort sinon', () => {
    const log = { [day(1)]: [{ fid: 'f4', q: 2 }], [day(5)]: [{ fid: 'f4', q: 2 }] };
    expect(run(SEED, log).places.map((p) => p.fid)).toEqual(['f4']);              // fréquent, sans être favori
    const vieux = { [day(20)]: [{ fid: 'f6', q: 1 }] };
    expect(run(SEED, vieux).places).toEqual([]);                                  // une fois, il y a 20 jours
    expect(run(SEED, { [day(2)]: [{ fid: 'f6', q: 1 }] }).places.map((p) => p.fid)).toEqual(['f6']);   // récent
  });

  it('retiré à la main, il ne revient pas tout seul ; ajouté à la main, il est toujours là', () => {
    const foods = SEED.map((f) => (f.id === 'f20' ? { ...f, fav: 1 } : f));
    let e = retirer(etatVide(), 'f20');
    expect(run(foods, {}, e).places).toEqual([]);
    e = ajouter(e, 'f20');
    expect(run(foods, {}, e).places.map((p) => p.fid)).toEqual(['f20']);
    e = ajouter(etatVide(), 'f9');
    expect(run(SEED, {}, e).places.map((p) => [p.fid, slot(p.slot).zone])).toEqual([['f9', 'fruits']]);
  });

  it('jamais deux fois la même illustration : une variante prend le relais, puis une image voisine', () => {
    const foods = [food('a', 'Skyr nature', { fav: 1 }), food('b', 'Skyr vanille', { fav: 1 }), food('c', 'Skyr fraise', { fav: 1 })];
    const r = run(foods);
    expect(r.places.map((p) => p.img).sort()).toEqual(['skyr', 'skyr-pot', 'yaourt-grec']);
    expect(r.debord).toEqual([]);
    expect(r.places.find((p) => p.img === 'yaourt-grec').approx).toBe(true);
    expect(new Set(r.places.map((p) => p.slot)).size).toBe(r.places.length);
  });

  it('compartiment plein : repli vers l’étage prévu, puis priorité au plus important', () => {
    const laitiers = ['Skyr', 'Fromage blanc', 'Yaourt grec', 'Feta', 'Mozzarella', 'Parmesan']
      .map((n, i) => food('l' + i, n, { fav: 1 }));
    const r = run(laitiers);
    const zs = r.places.map((p) => slot(p.slot).zone);
    expect(zs.filter((z) => z === 'e2').length).toBe(4);
    expect(zs.filter((z) => z === 'e1').length).toBe(2);   // repli des laitiers : l'étagère du haut
    // tout est plein : un nouveau favori prend la place du moins prioritaire de son compartiment
    const plein = Array.from({ length: 14 }, (_, i) => food('y' + i, ['Skyr', 'Fromage blanc', 'Yaourt grec', 'Feta', 'Mozzarella', 'Parmesan', 'Emmental',
      'Cottage', 'Yaourt nature', 'Lait', 'Beurre', 'Houmous', 'Œufs', 'Pudding'][i]));
    const log = { [day(1)]: plein.map((f, i) => ({ fid: f.id, q: i < 12 ? 1 : 0 })) };
    const avant = run(plein, log);
    const e = { ...etatVide(), pos: avant.pos };
    const apres = run([...plein, food('vip', 'Mozzarella di bufala', { fav: 1 })], log, e);
    expect(apres.places.some((p) => p.fid === 'vip')).toBe(true);
  });

  it('les places restent stables quand un nouvel aliment arrive', () => {
    const foods = [food('a', 'Poulet', { fav: 1 }), food('b', 'Saumon', { fav: 1 }), food('c', 'Riz', { fav: 1 })];
    const r1 = run(foods);
    const e = { ...etatVide(), pos: r1.pos };
    const r2 = run([food('z', 'Crevettes', { fav: 1 }), ...foods], {}, e);
    for (const fid of ['a', 'b', 'c']) expect(r2.pos[fid]).toBe(r1.pos[fid]);
  });

  it('déplacer : place choisie à la main, gardée, échange si elle est prise', () => {
    const foods = [food('a', 'Poulet', { fav: 1 }), food('b', 'Saumon', { fav: 1 })];
    const r1 = run(foods);
    let e = { ...etatVide(), pos: r1.pos };
    e = deplacer(e, 'a', r1.pos.b, 'b');
    expect(e.pos.a).toBe(r1.pos.b);
    expect(e.pos.b).toBe(r1.pos.a);
    e = deplacer(e, 'a', 'G1a');          // hors de sa zone : accepté, c'est un choix
    const r2 = run(foods, {}, e);
    expect(r2.pos.a).toBe('G1a');
  });

  it('change d’illustration, retient les aliments déjà vus, oublie les disparus', () => {
    let e = illustrer(etatVide(), 'f4', 'poulet-cru');
    expect(run(SEED.map((f) => (f.id === 'f4' ? { ...f, fav: 1 } : f)), {}, e).places[0].img).toBe('poulet-cru');
    expect(illustrer(e, 'f4', 'inconnu')).toBe(e);
    e = marquerVus(e, ['f4', 'f9']);
    expect(Object.keys(e.vu)).toEqual(['f4', 'f9']);
    const n = nettoyer(e, [SEED[3]]);
    expect(Object.keys(n.vu)).toEqual(['f4']);
    expect(nettoyer(n, [SEED[3]])).toBe(n);
  });

  it('lit un état abîmé sans planter', () => {
    expect(normaliser('{pas du json')).toEqual(etatVide());
    const e = normaliser({ pos: { a: '9.9', b: '2.1' }, img: { a: 'zzz', b: 'skyr' }, pin: { c: 1, d: 0 }, hide: [] });
    expect(e.pos).toEqual({ b: '2.1' });
    expect(e.img).toEqual({ b: 'skyr' });
    expect(e.pin).toEqual({ c: 1 });
    expect(dedoublonner([]).ok).toEqual([]);
  });
});
