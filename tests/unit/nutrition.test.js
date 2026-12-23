// La journée de la Nutrition (src/nutrition/journee.js) : un seul calcul pour l'accueil, la Nutrition,
// l'ajustement de la semaine et l'assistant. Totaux, objectif du jour, quantités, recherche, code-barres
// déjà connu, réponse de l'IA à revoir.
import { describe, it, expect } from 'vitest';
import * as N from '../../src/nutrition/journee.js';

const LIB = [
  { id: 'f1', n: 'Skyr nature', k: 95, p: 15, g: 6, l: 0.3, u: 'pot 150g' },
  { id: 'f3', n: 'Œuf', k: 78, p: 6, g: 0.4, l: 5.3, u: '1 œuf' },
  { id: 'f4', n: 'Blanc de poulet', k: 165, p: 31, g: 0, l: 3.6, u: '100 g' },
  { id: 'f6', n: 'Riz cuit', k: 130, p: 2.7, g: 28, l: 0.3, u: '100 g' },
  { id: 'f7', n: 'Pâtes cuites', k: 158, p: 6, g: 29, l: 0.9, u: '100 g' },
  { id: 'c1', n: 'Kebab maison', k: 650, p: 32, g: null, l: null, u: '1 portion' },
  { id: 'r1', n: 'Bolo maison', k: 610, p: 38, g: 70, l: 18, u: '1 part', rec: 'rc1' },
  { id: 'r0', n: 'Bolo maison', k: 580, p: 35, g: 70, l: 16, u: '1 part', rec: 'rc1', old: 1 },
  { id: 'tmp9', n: 'Mon assiette', k: 540, p: 30, g: 50, l: 20, u: '1 portion' },
  { id: 'c2', n: 'Pâte à tartiner · 40 g', k: 216, p: 2.5, g: 23, l: 12.4, u: '40 g', bc: '3017620422003', fav: 1 },
];
const byId = (id) => LIB.find((f) => f.id === id);

describe('ce qu’on a mangé', () => {
  it('additionne les repas, arrondit à la fin', () => {
    // 1,5 skyr (142,5 kcal) + 1 œuf (78) = 220,5 → 221 ; protéines 22,5 + 6 = 28,5 → 29
    expect(N.totals([{ fid: 'f1', q: 1.5 }, { fid: 'f3', q: 1 }], byId)).toEqual({ k: 221, p: 29, g: 9, l: 6, miss: 0 });
  });
  it('plusieurs repas, quantités précises en grammes', () => {
    const t = N.totals([{ fid: 'f4', q: 1.8 }, { fid: 'f6', q: 1.5 }, { fid: 'f1', q: 1 }], byId);
    expect(t).toEqual({ k: Math.round(165 * 1.8 + 130 * 1.5 + 95), p: Math.round(31 * 1.8 + 2.7 * 1.5 + 15), g: Math.round(42 + 6), l: Math.round(3.6 * 1.8 + 0.45 + 0.3), miss: 0 });
  });
  it('repas incomplet : sans glucides ni lipides, compté en calories et protéines, signalé', () => {
    expect(N.totals([{ fid: 'c1', q: 1 }, { fid: 'f6', q: 1 }], byId)).toEqual({ k: 780, p: 35, g: 28, l: 0, miss: 1 });
  });
  it('un aliment inconnu ne compte pas, une entrée vide non plus', () => {
    expect(N.totals([{ fid: 'nope', q: 3 }, null, { fid: 'f3', q: 0 }], byId)).toEqual({ k: 0, p: 0, g: 0, l: 0, miss: 0 });
    expect(N.totals(undefined, byId)).toEqual({ k: 0, p: 0, g: 0, l: 0, miss: 0 });
  });
  it('une ancienne version de recette garde ses calories dans les jours passés', () => {
    expect(N.totals([{ fid: 'r0', q: 1 }], byId).k).toBe(580);
  });
  it('chaque jour à part : un repas noté juste avant minuit reste dans son jour', () => {
    const log = { '2026-10-21': [{ fid: 'f4', q: 1 }], '2026-10-22': [{ fid: 'f3', q: 2 }] };
    expect(N.totals(log['2026-10-21'], byId).k).toBe(165);
    expect(N.totals(log['2026-10-22'], byId).k).toBe(156);
  });
});

describe('l’objectif du jour', () => {
  it('le forfait muscu, ou la dépense mesurée par la montre', () => {
    expect(N.dayBonus({ m: 1 })).toBe(250);
    expect(N.dayBonus({ m: 1, mk: 412.4 })).toBe(412);
    expect(N.dayBonus({ m: 1, mk: 9000 })).toBe(250);       // valeur aberrante : le forfait
    expect(N.dayBonus({ b: 1 })).toBe(100);
    expect(N.dayBonus(null)).toBe(0);
  });
  it('les sports du jour, arrondis ; les valeurs impossibles ignorées', () => {
    expect(N.dayBonus({ sp: { course: 380.6, velo: 0, x: -3, y: 8000 } })).toBe(381);
  });
  it('la natation ne compte qu’une fois (ancien forfait et sports du jour réunis par la synchro)', () => {
    expect(N.dayBonus({ n: 1 })).toBe(200);
    expect(N.dayBonus({ n: 1, sp: { natation: 310 } })).toBe(310);
    expect(N.dayBonus({ n: 1, sp: { course: 300 } })).toBe(500);
  });
  it('objectif et repères de macros', () => {
    expect(N.dayTarget(2400, { m: 1, sp: { course: 300 } })).toBe(2950);
    // protéines du profil, lipides 30 % (2400 × 0,3 / 9 = 80 g), glucides le reste ((2400 − 760 − 720) / 4 = 230 g)
    expect(N.macroTargets(2400, 190)).toEqual({ p: 190, l: 80, g: 230 });
    expect(N.macroTargets(1500, 400)).toEqual({ p: 400, l: 50, g: 0 });   // jamais négatif
  });
});

describe('quantités', () => {
  it('lisibles : grammes ou millilitres, sinon portions', () => {
    expect(N.qtyLabel('100 g', 1.8)).toBe('180\u00a0g');
    expect(N.qtyLabel('pot 150g', 1)).toBe('150\u00a0g');
    expect(N.qtyLabel('25 cl', 1)).toBe('250\u00a0ml');
    expect(N.qtyLabel('1 œuf', 1)).toBe('1 œuf');
    expect(N.qtyLabel('1 œuf', 2)).toBe('2 × 1 œuf');
    expect(N.qtyLabel('1 part', 0.5)).toBe('0,5 × 1 part');
    expect(N.qtyLabel('100 g', 1 / 3)).toBe('33,3\u00a0g');
  });
  it('tapées : en grammes pour une portion mesurable, en portions sinon', () => {
    expect(N.qtyFromInput('100 g', '180')).toBe(1.8);
    expect(N.qtyFromInput('pot 150g', '75')).toBe(0.5);
    expect(N.qtyFromInput('1 œuf', '1,5')).toBe(1.5);
    expect(N.qtyFromInput('100 g', ' 2 500 ')).toBe(25);
    for (const v of ['', 'abc', '0', '-3', '6000']) expect(N.qtyFromInput('100 g', v)).toBeNull();
    expect(N.qtyFromInput('1 œuf', '60')).toBeNull();
  });
  it('quantités toutes faites', () => {
    expect(N.qtyChips('pot 150g').map((c) => c.label)).toEqual(['75\u00a0g', '150\u00a0g', '225\u00a0g', '300\u00a0g']);
    expect(N.qtyChips('1 œuf').map((c) => c.label)).toEqual(['0,5 portions', '1 portion', '1,5 portions', '2 portions']);
  });
  it('ce qu’apporte une entrée', () => {
    expect(N.entryValues(byId('f4'), 1.8)).toEqual({ k: 297, p: 55.800000000000004, g: 0, l: 6.48 });
    expect(N.entryValues(byId('c1'), 2)).toMatchObject({ k: 1300, g: null, l: null });
  });
});

describe('Mes aliments : recherche, ordre, retrait', () => {
  it('sans accents ni majuscules, œ = oe, mot à mot', () => {
    expect(N.matches('Œuf', 'oeuf')).toBe(true);
    expect(N.matches('Pâtes cuites', 'pates')).toBe(true);
    expect(N.matches('Blanc de poulet', 'poulet blanc')).toBe(true);
    expect(N.matches('Blanc de poulet', 'poulet rôti')).toBe(false);
    expect(N.matches('Riz cuit', '')).toBe(true);
    expect(N.matches('Sushi ou maki', 'sushis')).toBe(true);
    expect(N.matches('Gâteau au chocolat', 'gateaux')).toBe(true);
    expect(N.matches('Riz cuit', 'riz cuits')).toBe(true);
    expect(N.matches('Jus d’orange', 'jus')).toBe(true);
    expect(N.matches('Riz cuit', 'pates')).toBe(false);
  });
  it('sans recherche : favoris et habitudes d’abord, puis les recettes, puis le reste ; ni repas IA ponctuel ni ancienne version', () => {
    const use = { f4: { n30: 6, total: 20 }, f6: { n30: 1, total: 9 } };
    const ids = N.pickerList(LIB, '', use).map((f) => f.id);
    expect(ids.slice(0, 3)).toEqual(['f4', 'f6', 'c2']);
    expect(ids[3]).toBe('r1');
    expect(ids).not.toContain('tmp9');
    expect(ids).not.toContain('r0');
  });
  it('avec une recherche : les noms qui commencent par elle d’abord', () => {
    expect(N.pickerList(LIB, 'pat').map((f) => f.id)).toEqual(['f7', 'c2']);
    expect(N.pickerList(LIB, 'maison').map((f) => f.id)).toEqual(['c1', 'r1']);
  });
  it('retirer : caché s’il a été noté (les jours passés gardent leurs calories), supprimé sinon', () => {
    const log = { '2026-10-20': [{ fid: 'f4', q: 1 }] };
    expect(N.removalPlan('f4', log)).toBe('hide');
    expect(N.removalPlan('f7', log)).toBe('delete');
  });
  it('en décrivant, ce qui est déjà dans Mes aliments', () => {
    expect(N.suggestFromText(LIB, 'ma bolo maison avec du parmesan').map((f) => f.id)).toEqual(['r1']);
    expect(N.suggestFromText(LIB, 'kebab').map((f) => f.id)).toEqual(['c1']);
    expect(N.suggestFromText(LIB, 'bo')).toEqual([]);
  });
});

describe('les créneaux de repas', () => {
  it('le créneau de l’heure ; la nuit, une collation', () => {
    const at = (h, m = 0) => N.slotOfTime(new Date(2026, 9, 21, h, m));
    expect([at(7), at(10, 29), at(10, 30), at(14, 59), at(16), at(18), at(23, 30), at(0, 30), at(4, 59), at(5)])
      .toEqual(['pdj', 'pdj', 'dej', 'dej', 'col', 'din', 'din', 'col', 'col', 'pdj']);
  });
  it('une entrée et ses parts : les jours d’avant restent « sans créneau », rien n’est réécrit', () => {
    expect(N.entryParts({ fid: 'f4', q: 2 })).toEqual([{ s: null, q: 2 }]);
    expect(N.entryParts({ fid: 'f4', q: 3, s: { din: 1, pdj: 1.5 } })).toEqual([{ s: 'pdj', q: 1.5 }, { s: 'din', q: 1 }, { s: null, q: 0.5 }]);
    // un téléphone resté à l'ancienne version a baissé q sans toucher aux créneaux : ramenés à q
    expect(N.entryParts({ fid: 'f4', q: 1, s: { pdj: 1, din: 1 } })).toEqual([{ s: 'pdj', q: 0.5 }, { s: 'din', q: 0.5 }]);
    expect(N.entryParts({ fid: 'f4', q: 1, s: { brunch: 1 } })).toEqual([{ s: null, q: 1 }]);   // créneau inconnu ignoré
  });
  it('ajouter, changer, déplacer, retirer : une seule entrée par aliment et par jour', () => {
    let d = N.addToDay([{ fid: 'f4', q: 1 }], 'f4', 2, 'dej');
    expect(d).toEqual([{ fid: 'f4', q: 3, s: { dej: 2 } }]);
    d = N.addToDay(d, 'f4', 1, 'din');
    d = N.addToDay(d, 'f6', 1.5, 'din');
    expect(d).toEqual([{ fid: 'f4', q: 4, s: { dej: 2, din: 1 } }, { fid: 'f6', q: 1.5, s: { din: 1.5 } }]);
    d = N.setPart(d, 'f4', null, 1, 'pdj');                       // « sans créneau » rangé au petit-déjeuner
    expect(d[0]).toEqual({ fid: 'f4', q: 4, s: { dej: 2, din: 1, pdj: 1 } });
    d = N.setPart(d, 'f4', 'dej', 0.5);                           // la quantité du déjeuner
    expect(N.partOf(d[0], 'dej')).toBe(0.5);
    expect(d[0].q).toBe(2.5);
    d = N.setPart(N.setPart(N.setPart(d, 'f4', 'dej', 0), 'f4', 'din', 0), 'f4', 'pdj', 0);
    expect(d).toEqual([{ fid: 'f6', q: 1.5, s: { din: 1.5 } }]);
    expect(N.addToDay(d, 'f6', 0, 'din')).toEqual(d);
  });
  it('la journée par créneau : totaux par repas, « sans créneau » d’abord', () => {
    const by = (id) => LIB.find((f) => f.id === id);
    const g = N.dayBySlot([{ fid: 'f4', q: 3, s: { dej: 2 } }, { fid: 'f6', q: 1, s: { din: 1 } }], by);
    expect(g.map((x) => [x.s, x.n, x.k, x.rows.length])).toEqual([[null, 'Sans créneau', 165, 1], ['pdj', 'Petit-déjeuner', 0, 0], ['dej', 'Déjeuner', 330, 1], ['col', 'Collation', 0, 0], ['din', 'Dîner', 130, 1]]);
    // le total du jour ne change pas
    expect(N.totals([{ fid: 'f4', q: 3, s: { dej: 2 } }, { fid: 'f6', q: 1, s: { din: 1 } }], by).k).toBe(625);
  });
});

describe('modifier un aliment déjà noté', () => {
  const LOG = { '2026-10-19': [{ fid: 'f4', q: 1 }], '2026-10-20': [{ fid: 'f4', q: 2 }, { fid: 'f6', q: 2 }], '2026-10-21': [{ fid: 'f4', q: 1 }], '2026-10-22': [{ fid: 'f4', q: 1 }] };
  it('seules les valeurs et la portion comptent, pas le nom', () => {
    const f = LIB.find((x) => x.id === 'f4');
    expect(N.valuesChanged(f, { ...f, n: 'Poulet' })).toBe(false);
    expect(N.valuesChanged(f, { ...f, k: 120 })).toBe(true);
    expect(N.valuesChanged(f, { ...f, u: '150 g' })).toBe(true);
    expect(N.valuesChanged({ ...f, g: undefined }, { ...f, g: null })).toBe(false);   // « à compléter » des deux côtés
  });
  it('les jours passés où il est noté (pas aujourd’hui, pas les jours à venir)', () => {
    expect(N.pastDays('f4', LOG, '2026-10-21')).toEqual(['2026-10-19', '2026-10-20']);
    expect(N.pastDays('f6', LOG, '2026-10-20')).toEqual([]);
    expect(N.pastDays('f4', {}, '2026-10-21')).toEqual([]);
  });
  it('« à partir d’aujourd’hui » : les jours passés gardent l’ancienne version, l’aliment garde son id', () => {
    const f = { ...LIB.find((x) => x.id === 'f4'), fav: 1, bc: '3000000000001' };
    const sp = N.splitHistory(f, LOG, '2026-10-21', 'c9');
    expect(sp.snap).toEqual({ id: 'c9', n: 'Blanc de poulet', k: 165, p: 31, g: 0, l: 3.6, u: '100 g', bc: '3000000000001', old: 1, of: 'f4' });
    expect(sp.days).toEqual({ '2026-10-19': [{ fid: 'c9', q: 1 }], '2026-10-20': [{ fid: 'c9', q: 2 }, { fid: 'f6', q: 2 }] });
    expect(LOG['2026-10-20'][0].fid).toBe('f4');                       // rien n'est modifié sur place
    // les jours passés, recalculés avec la copie : mêmes calories qu'avant
    const lib = [...LIB.map((x) => (x.id === 'f4' ? { ...x, k: 120 } : x)), sp.snap];
    const byId = (id) => lib.find((x) => x.id === id);
    expect(N.totals(sp.days['2026-10-20'], byId).k).toBe(590);         // 2 × 165 + 2 × 130
    expect(N.totals(LOG['2026-10-21'], byId).k).toBe(120);             // aujourd'hui : la nouvelle valeur
  });
  it('une ancienne version compte pour l’aliment actuel (habitudes, fréquence)', () => {
    const lib = [{ id: 'f4', n: 'Poulet', k: 120 }, { id: 'c9', n: 'Poulet', k: 165, old: 1, of: 'f4' }, { id: 'r1', rec: 'R', old: 1 }, { id: 'r2', rec: 'R' }, { id: 'c8', old: 1, of: 'gone' }];
    expect(N.currentId('f4', lib)).toBe('f4');
    expect(N.currentId('c9', lib)).toBe('f4');
    expect(N.currentId('r1', lib)).toBe('r2');
    expect(N.currentId('c8', lib)).toBe(null);
    expect(N.currentId('inconnu', lib)).toBe(null);
  });
});

describe('code-barres déjà connu', () => {
  it('valeurs pour 100 g d’après la portion', () => {
    expect(N.per100(byId('c2'))).toEqual({ k: 540, p: 6.25, g: 57.5, l: 31, unit: 'g' });
    expect(N.per100(byId('f3'))).toBeNull();
  });
  it('l’aliment « pour 100 g » d’abord, sinon le plus récent', () => {
    expect(N.byBarcode(LIB, '3017620422003').id).toBe('c2');
    const lib2 = [...LIB, { id: 'c9', n: 'Pâte à tartiner', k: 539, p: 6.3, g: 57.5, l: 30.9, u: '100 g', bc: '3017620422003' }];
    expect(N.byBarcode(lib2, '3017620422003').id).toBe('c9');
    expect(N.byBarcode(LIB, '000')).toBeNull();
  });
});

describe('un produit scanné en double (deux téléphones hors connexion)', () => {
  const A = { id: 'c1765000000001', n: 'Skyr', k: 59, p: 10, g: 3.6, l: 0.2, u: '100 g', bc: '3033490004743' };
  const B = { id: 'c1765000000002', n: 'Skyr nature', k: 59, p: 10, g: 3.6, l: 0.2, u: '100 g', bc: '3033490004743', fav: 1 };
  const LOG = { '2026-10-20': [{ fid: A.id, q: 1.5 }, { fid: B.id, q: 1 }], '2026-10-21': [{ fid: B.id, q: 2 }, { fid: 'f4', q: 1 }] };
  it('mêmes valeurs : un seul aliment, ses entrées réunies, le favori gardé, l’autre caché', () => {
    const r = N.mergeScanned([...LIB, A, B], LOG);
    expect(r.foodlib.find((f) => f.id === A.id)).toMatchObject({ fav: 1 });
    expect(r.foodlib.find((f) => f.id === B.id)).toMatchObject({ old: 1, of: A.id });
    expect(r.foodlib.find((f) => f.id === B.id).fav).toBeUndefined();
    expect(r.foodlog).toEqual({ '2026-10-20': [{ fid: A.id, q: 2.5 }], '2026-10-21': [{ fid: A.id, q: 2 }, { fid: 'f4', q: 1 }] });
    expect(LOG['2026-10-20']).toHaveLength(2);                                // rien n'est modifié sur place
    expect(N.mergeScanned(r.foodlib, r.foodlog)).toBeNull();                 // une seule fois
  });
  it('valeurs différentes : celui qui a ses macros est gardé, l’autre caché avec ses jours intacts', () => {
    const manual = { id: 'c1764000000000', n: 'Skyr (saisi)', k: 60, p: 10, u: '100 g', bc: '3033490004743' };
    const r = N.mergeScanned([...LIB, manual, B], LOG);
    expect(r.foodlib.find((f) => f.id === manual.id)).toMatchObject({ old: 1, of: B.id });
    expect(r.foodlog).toEqual(LOG);
  });
  it('rien à fusionner : codes différents, ancienne portion (« · 150 g »), ancienne version, recette', () => {
    expect(N.mergeScanned([...LIB, A, { ...B, bc: '3000000000001' }], LOG)).toBeNull();
    expect(N.mergeScanned([...LIB, A, { ...B, id: 'c9', u: '150 g' }], LOG)).toBeNull();
    expect(N.mergeScanned([...LIB, A, { ...B, old: 1 }], LOG)).toBeNull();
    expect(N.mergeScanned(LIB, LOG)).toBeNull();
  });
  it('un aliment du catalogue Ciqual choisi sur les deux : réuni par son code Ciqual, jamais avec un code-barres', () => {
    const X = { id: 'c1766000000001', n: 'Riz blanc, cuit', k: 130, p: 2.7, g: 28.6, l: 0.3, u: '100 g', ciq: '9100' };
    const Y = { ...X, id: 'c1766000000002', fav: 1 };
    const log = { '2026-10-21': [{ fid: X.id, q: 1 }, { fid: Y.id, q: 1.5 }] };
    const r = N.mergeScanned([...LIB, X, Y], log);
    expect(r.foodlib.find((f) => f.id === Y.id)).toMatchObject({ old: 1, of: X.id });
    expect(r.foodlog).toEqual({ '2026-10-21': [{ fid: X.id, q: 2.5 }] });
    expect(N.mergeScanned([...LIB, X, { ...Y, ciq: '9101' }], log)).toBeNull();
    expect(N.mergeScanned([...LIB, { ...X, bc: '9100' }, { ...Y, bc: undefined }], log)).toBeNull();
  });
});

describe('un aliment du catalogue Ciqual dans Mes aliments', () => {
  const lib = [...LIB, { id: 'c5', n: 'Riz blanc, cuit', k: 130, p: 2.7, g: 28.6, l: 0.3, u: '100 g', ciq: '9100' },
    { id: 'c6', n: 'Saumon', k: 205, p: 24, g: 0, l: 12, u: '100 g', ciq: '26036', old: 1 }];
  it('retrouvé par son code Ciqual (pas une ancienne version) ; ses codes écartés du catalogue', () => {
    expect(N.byCiqual(lib, '9100').id).toBe('c5');
    expect(N.byCiqual(lib, 9100).id).toBe('c5');
    expect(N.byCiqual(lib, '26036')).toBeNull();
    expect(N.byCiqual(lib, '')).toBeNull();
    expect([...N.ciqualCodes(lib)]).toEqual(['9100']);
  });
});

describe('la réponse de l’IA à revoir', () => {
  it('une description lue aliment par aliment : quantités données ou estimées', () => {
    const rv = N.aiReview({ nom: 'Riz poulet', aliments: [
      { n: 'Riz blanc cuit', donne: true, q: 'Quelle quantité de riz ?', options: [{ l: '120 g', k: 156 }, { l: '150 g', k: 195 }, { l: '180 g', k: 234 }] },
      { n: 'Huile d’olive', donne: false, q: 'Quelle matière grasse ?', options: [{ l: 'Aucune', k: 0 }, { l: '1 c. à café', k: 45 }, { l: '1 c. à soupe', k: 119 }] },
      { n: '', options: [{ l: '1', k: 1 }] }, { n: 'Sans option', options: [] },
    ] });
    expect(rv.nom).toBe('Riz poulet');
    expect(rv.items.map((x) => [x.id, x.n, x.donne, x.def])).toEqual([['a1', 'Riz blanc cuit', true, 1], ['a2', 'Huile d’olive', false, 1]]);
    expect(rv.base).toEqual({ k: 0, p: 0, g: 0, l: 0, known: false });
  });
  it('l’ancien format (base + questions) reste lu', () => {
    const rv = N.aiReview({ nom: 'Pâtes bolognaise', base_kcal: 420, base_prot: 18, base_gluc: 12, base_lip: 24,
      questions: [{ id: 'q1', q: 'Quelle portion de pâtes ?', options: [{ l: '80 g' }, { l: '120 g' }, { l: '160 g' }] }] });
    expect(rv.base).toEqual({ k: 420, p: 18, g: 12, l: 24, known: true });
    expect(rv.items).toHaveLength(1);
    expect(rv.items[0]).toMatchObject({ id: 'q1', n: '', def: 1 });
  });
  it('une réponse vide ou cassée ne donne rien', () => {
    expect(N.aiReview(null).items).toEqual([]);
    expect(N.aiReview({ aliments: 'x' }).items).toEqual([]);
  });
});
