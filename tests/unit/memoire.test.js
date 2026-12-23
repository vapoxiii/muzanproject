// Lot 5 bis : la mémoire alimentaire de Ren (src/nutrition/memoire.js). Ce qui est dit et confirmé est retenu ;
// une hypothèse, une question, une phrase sur quelqu'un d'autre ne le sont jamais ; une phrase incertaine devient une
// question ; les corrections et les oublis passent par la même confirmation ; ce qui est chez soi vieillit.
import { describe, it, expect } from 'vitest';
import * as M from '../../src/nutrition/memoire.js';
import { merge3 } from '../../src/core/merge.js';
import { isSyncable } from '../../src/core/storage.js';

const LIB = [
  { id: 'f1', n: 'Skyr nature', k: 95, p: 15, g: 6, l: 0.3, u: 'pot 150g' },
  { id: 'f2', n: 'Fromage blanc 0%', k: 47, p: 8, g: 4, l: 0.2, u: '100 g' },
  { id: 'f3', n: 'Œuf', k: 78, p: 6, g: 0.4, l: 5.3, u: '1 œuf' },
  { id: 'f4', n: 'Blanc de poulet', k: 165, p: 31, g: 0, l: 3.6, u: '100 g' },
  { id: 'f5', n: 'Thon au naturel', k: 116, p: 26, g: 0, l: 0.8, u: 'boîte 100g' },
  { id: 'f6', n: 'Riz cuit', k: 130, p: 2.7, g: 28, l: 0.3, u: '100 g' },
  { id: 'f7', n: 'Pâtes cuites', k: 158, p: 6, g: 29, l: 0.9, u: '100 g' },
  { id: 'f20', n: 'Saumon', k: 208, p: 20, g: 0, l: 13, u: '100 g' },
  { id: 't1', n: 'Tofu ferme', k: 145, p: 15, g: 2, l: 8, u: '100 g' },
];
const NOW = new Date('2026-10-21T10:00:00+02:00').getTime();
const JOUR = 86_400_000;
const lire = (t, now = NOW) => M.comprendre(t, { foodlib: LIB, now });
const retenu = (t, m = M.vide(), now = NOW) => M.appliquer(m, M.preparer(m, lire(t, now), now), now);

describe('mémoriser une préférence confirmée', () => {
  it('l’exemple du brief : goûts, aliment détesté, temps de cuisine', () => {
    const u = lire('J’aime le poulet, le riz et les œufs. Je n’aime pas les champignons. Je cuisine rarement plus de 20 minutes.');
    expect(u.faits).toEqual([
      { k: 'aime', n: 'Poulet' }, { k: 'aime', n: 'Riz' }, { k: 'aime', n: 'Œufs' },
      { k: 'aimepas', n: 'Champignons' }, { k: 'temps', n: 'Temps de cuisine', min: 20 },
    ]);
    // rien n'est retenu avant la confirmation : preparer ne fait que montrer
    const p = M.preparer(M.vide(), u, NOW);
    expect(p.ajouts.map((a) => [a.k, a.n])).toEqual([['aime', 'Poulet'], ['aime', 'Riz'], ['aime', 'Œufs'], ['aimepas', 'Champignons'], ['temps', 'Temps de cuisine']]);
    expect(p.incertain).toBe(false);
    const m = M.appliquer(M.vide(), p, NOW);
    expect(m.faits).toHaveLength(5);
    expect(M.goutPour(m, 'Blanc de poulet')).toBe('aime');
    expect(M.goutPour(m, 'Œuf')).toBe('aime');
    expect(M.goutPour(m, 'Poêlée champignons')).toBe('aimepas');
    expect(M.goutPour(m, 'Saumon')).toBeNull();
    expect(M.tempsMax(m)).toBe(20);
    // déjà su : rien de nouveau à retenir
    const again = M.preparer(m, lire('J’aime le riz'), NOW);
    expect(again.vide).toBe(true);
    expect(again.deja.map((f) => f.n)).toEqual(['Riz']);
  });
  it('plats, régime, cuisine, équipement, habitudes, repas fréquents', () => {
    expect(lire('Mon plat préféré c’est les lasagnes').faits).toEqual([{ k: 'plat', n: 'Lasagnes' }]);
    expect(lire('j’adore les pâtes carbonara').faits).toEqual([{ k: 'plat', n: 'Pâtes carbonara', plat: true }]);
    expect(lire('je suis végétarienne').faits).toEqual([{ k: 'regime', n: 'vegetarien' }]);
    expect(lire('j’aime la cuisine italienne').faits).toEqual([{ k: 'cuisine', n: 'Cuisine italienne' }]);
    expect(lire('j’ai un micro-ondes et un four').faits).toEqual([{ k: 'equipement', n: 'Micro-ondes' }, { k: 'equipement', n: 'Four' }]);
    expect(lire('je n’ai pas de four').faits).toEqual([{ k: 'equipement', n: 'Four', non: 1 }]);
    expect(lire('je saute souvent le petit-déjeuner').faits).toEqual([{ k: 'habitude', n: 'Je saute souvent le petit-déjeuner', saute: 'pdj' }]);
    expect(lire('je prends souvent un skyr le matin').faits).toEqual([{ k: 'repas', n: 'Skyr nature', fid: 'f1', s: 'pdj' }]);
    expect(lire('je préfère les repas rapides').faits).toEqual([{ k: 'temps', n: 'Temps de cuisine', min: 20 }]);
    // « retiens que… » : une demande explicite, lue comme une affirmation
    expect(lire('retiens que j’aime le saumon')).toMatchObject({ demande: true, faits: [{ k: 'aime', n: 'Saumon' }] });
    // ce qui n'est pas un aliment n'est pas un goût
    expect(lire('j’aime courir').faits).toEqual([]);
    expect(lire('j’aime ma copine').faits).toEqual([]);
  });
  it('un plat n’est pas son ingrédient ; une famille couvre ses aliments', () => {
    expect(M.designe('Pâtes carbonara', 'Pâtes cuites')).toBe(false);
    expect(M.designe('Lasagnes', 'Lasagnes maison')).toBe(true);
    expect(M.designe('poisson', 'Saumon')).toBe(true);
    expect(M.designe('poisson', 'Pâtes au thon')).toBe(true);
    expect(M.designe('viande', 'Saumon')).toBe(false);
    expect(M.designe('champignons', 'Poêlée champignons')).toBe(true);
    // régime : ni viande ni poisson pour un végétarien ; le tofu reste
    const m = retenu('je suis végétarien');
    expect(M.goutPour(m, 'Blanc de poulet')).toBe('evite');
    expect(M.goutPour(m, 'Pâtes au thon')).toBe('evite');
    expect(M.goutPour(m, 'Tofu ferme')).toBeNull();
  });
  it('« allergique » : l’aliment est évité, la raison n’est pas gardée', () => {
    const m = retenu('je suis allergique aux arachides');
    expect(m.faits).toEqual([expect.objectContaining({ k: 'evite', n: 'Arachides' })]);
    expect(M.ecrire(m)).not.toMatch(/allerg/i);
    expect(M.goutPour(m, 'Beurre de cacahuète aux arachides')).toBe('evite');
  });
});

describe('ne pas mémoriser ce qui n’est pas une préférence', () => {
  it('une hypothèse, un souhait, une question, quelqu’un d’autre', () => {
    for (const t of ['Si j’aimais le poisson, je mangerais du saumon', 'J’aimerais bien manger des sushis', 'Imagine que je n’aime pas le poulet']) {
      const u = lire(t);
      expect(u.hypothese, t).toBe(true);
      expect(u.faits, t).toEqual([]);
    }
    expect(lire('Est-ce que j’aime le poulet ?')).toMatchObject({ question: true, faits: [] });
    expect(lire('Ma copine n’aime pas les champignons')).toMatchObject({ tiers: true, faits: [] });
    expect(lire('Mon fils adore les pâtes')).toMatchObject({ tiers: true, faits: [] });
  });
  it('ce soir, aujourd’hui : vrai pour la conversation, pas au-delà', () => {
    expect(lire('Ce soir je n’ai pas envie de poulet')).toMatchObject({ pasEnvie: ['Poulet'], faits: [] });
    expect(lire('Aujourd’hui je n’aime pas le poisson')).toMatchObject({ pasEnvie: ['Poisson'], faits: [] });
    expect(lire('j’ai envie de pâtes')).toMatchObject({ envies: ['Pâtes'], faits: [] });
    expect(lire('j’ai la flemme de cuisiner ce soir')).toMatchObject({ rapide: true, faits: [] });
  });
  it('une phrase incertaine devient une question', () => {
    const u = lire('Je n’aime pas trop les champignons');
    expect(u.faits).toEqual([{ k: 'aimepas', n: 'Champignons', incertain: true }]);
    expect(M.preparer(M.vide(), u, NOW).incertain).toBe(true);
    expect(lire('En ce moment j’adore les clémentines').faits).toEqual([{ k: 'aime', n: 'Clémentines', incertain: true }]);
    expect(lire('je n’ai pas le temps de cuisiner').faits).toEqual([{ k: 'temps', n: 'Temps de cuisine', min: 15, incertain: true }]);
  });
});

describe('corriger et supprimer', () => {
  it('une correction remplace l’ancien goût, sur la même ligne', () => {
    const m = retenu('Je n’aime pas les champignons');
    const u = lire('En fait j’aime les champignons');
    expect(u.correction).toBe(true);
    const p = M.preparer(m, u, NOW);
    expect(p.ajouts).toEqual([]);
    expect(p.corrections).toEqual([{ id: 'g:a:champignons', n: 'Champignons', de: 'aimepas', vers: 'aime' }]);
    const m2 = M.appliquer(m, p, NOW + 1000);
    expect(m2.faits).toEqual([expect.objectContaining({ id: 'g:a:champignons', k: 'aime', maj: NOW + 1000 })]);
    // depuis l'écran « Ce que je sais »
    expect(M.corriger(m2, 'g:a:champignons', 'evite', NOW).faits[0].k).toBe('evite');
    expect(M.changerTemps(m2, 30, NOW).faits.find((f) => f.id === 't').min).toBe(30);
  });
  it('« oublie… » efface ce qui est désigné ; « oublie tout » est repéré ; l’objet d’origine ne change pas', () => {
    const m = retenu('J’aime le poulet et le riz. Je n’aime pas les champignons. J’ai du thon chez moi.');
    const p = M.preparer(m, lire('Oublie que je n’aime pas les champignons'), NOW);
    expect(p.oublis).toEqual([{ id: 'g:a:champignons', n: 'Champignons', k: 'aimepas' }]);
    const m2 = M.appliquer(m, p, NOW);
    expect(m2.faits.map((f) => f.n)).toEqual(['Poulet', 'Riz']);
    expect(m.faits).toHaveLength(3);
    expect(M.preparer(m2, lire('oublie le thon'), NOW).oublis).toEqual([{ id: 'f:f5', n: 'Thon au naturel', k: 'dispo' }]);
    expect(lire('Oublie tout').tout).toBe(true);
    expect(M.oublier(m2, ['g:a:poulet', 'f:f5'])).toMatchObject({ faits: [expect.objectContaining({ n: 'Riz' })], dispo: [] });
  });
});

describe('ce qui est chez soi', () => {
  it('déclarer un stock : aliments de Mes aliments, ou un nom sans valeurs', () => {
    const u = lire('J’ai du riz, des œufs, du thon, des champignons et du fromage blanc chez moi.');
    expect(u.dispo).toEqual([{ n: 'Riz cuit', fid: 'f6' }, { n: 'Œuf', fid: 'f3' }, { n: 'Thon au naturel', fid: 'f5' }, { n: 'Champignons' }, { n: 'Fromage blanc 0%', fid: 'f2' }]);
    const m = M.appliquer(M.vide(), M.preparer(M.vide(), u, NOW), NOW);
    expect(m.dispo.map((d) => d.id)).toEqual(['f:f6', 'f:f3', 'f:f5', 'n:a:champignons', 'f:f2']);
    expect(M.chezSoi(m, LIB, NOW).map((x) => [x.d.n, x.statut, x.food ? x.food.id : null])).toEqual([
      ['Riz cuit', 'confirme', 'f6'], ['Œuf', 'confirme', 'f3'], ['Thon au naturel', 'confirme', 'f5'], ['Champignons', 'confirme', null], ['Fromage blanc 0%', 'confirme', 'f2']]);
    // « j'ai toujours… » : chez soi d'habitude ; « ce soir j'ai… » : pour aujourd'hui
    expect(lire('j’ai toujours du riz et des pâtes').dispo).toEqual([{ n: 'Riz cuit', fid: 'f6', hab: 1 }, { n: 'Pâtes cuites', fid: 'f7', hab: 1 }]);
    expect(lire('Ce soir j’ai du saumon').dispo).toEqual([{ n: 'Saumon', fid: 'f20', jusqu: M.finDuJour(NOW) }]);
    expect(lire('dans mon frigo il y a des œufs et du skyr').dispo.map((d) => d.fid)).toEqual(['f3', 'f1']);
    expect(lire('J’ai chez moi riz, œufs, thon').dispo.map((d) => d.fid)).toEqual(['f6', 'f3', 'f5']);
    // pas un aliment : pas un stock
    expect(lire('j’ai des courses à faire').dispo).toEqual([]);
  });
  it('un stock vieillit : confirmé, puis sans doute encore là, puis à vérifier ; le frais plus vite que les conserves', () => {
    const m = retenu('J’ai du poulet, du thon et du riz chez moi.');
    const st = (days) => M.chezSoi(m, LIB, NOW + days * JOUR).map((x) => [x.d.n, x.statut]);
    expect(st(1)).toEqual([['Blanc de poulet', 'confirme'], ['Thon au naturel', 'confirme'], ['Riz cuit', 'confirme']]);
    expect(st(4)).toEqual([['Blanc de poulet', 'estime'], ['Thon au naturel', 'estime'], ['Riz cuit', 'estime']]);
    expect(st(8)).toEqual([['Blanc de poulet', 'expire'], ['Thon au naturel', 'estime'], ['Riz cuit', 'estime']]);
    // plusieurs semaines après : plus rien n'est compté chez soi
    expect(st(21).every(([, s]) => s === 'expire')).toBe(true);
    // pour aujourd'hui seulement
    const t = retenu('Ce soir j’ai du saumon');
    expect(M.statut(t.dispo[0], NOW + 3600e3)).toBe('temporaire');
    expect(M.statut(t.dispo[0], NOW + JOUR)).toBe('expire');
    // d'habitude : ne vieillit pas
    expect(M.statut(retenu('j’ai toujours du riz').dispo[0], NOW + 60 * JOUR)).toBe('habituel');
  });
  it('épuisé, puis de nouveau là ; un aliment du frigo jamais déclaré reçoit sa ligne', () => {
    let m = retenu('J’ai du riz et des œufs chez moi.');
    const p = M.preparer(m, lire('Je n’ai plus de riz'), NOW + 1000);
    expect(p.fini).toEqual([{ n: 'Riz cuit', fid: 'f6', id: 'f:f6' }]);
    m = M.appliquer(m, p, NOW + 1000);
    expect(M.statut(m.dispo[0], NOW + 2000)).toBe('epuise');
    expect(lire('plus d’œufs').fini).toEqual([{ n: 'Œuf', fid: 'f3' }]);
    expect(lire('j’ai fini le fromage blanc').fini).toEqual([{ n: 'Fromage blanc 0%', fid: 'f2' }]);
    // de nouveau là : la date du jour, l'épuisement oublié
    m = M.declarer(m, [{ n: 'Riz cuit', fid: 'f6' }], NOW + 5000);
    expect(m.dispo[0]).toEqual({ id: 'f:f6', n: 'Riz cuit', fid: 'f6', at: NOW + 5000 });
    // le frigo : « Épuisé » sur un aliment jamais déclaré
    const e = M.epuiser(M.vide(), [{ n: 'Skyr nature', fid: 'f1' }], NOW);
    expect(e.dispo).toEqual([{ id: 'f:f1', n: 'Skyr nature', fid: 'f1', at: 0, fin: NOW }]);
    expect(M.dispoDe(e, LIB[0])).toBe(e.dispo[0]);
  });
});

describe('enregistrement, synchronisation', () => {
  it('la clé est synchronisée ; une valeur abîmée est relue sans erreur', () => {
    expect(M.KEY).toBe('memoire');
    expect(isSyncable('memoire')).toBe(true);
    expect(isSyncable('ren:chat')).toBe(false);
    expect(M.lire('pas du json')).toEqual(M.vide());
    expect(M.lire({ faits: [null, { id: 'x', k: 'inconnu', n: 'a' }, { id: 'g:a:riz', k: 'aime', n: 'Riz', at: 1 }, { id: 'g:a:riz', k: 'aimepas', n: 'Riz', at: 2, maj: 5 }],
      dispo: [{ id: 'f:f6', n: 'Riz', at: 'hier' }, { n: 'sans id' }], vu: { a: { r: 'peut-être' }, b: { at: 3, r: 'non' } } }))
      .toEqual({ v: 1, faits: [{ id: 'g:a:riz', k: 'aimepas', n: 'Riz', at: 2, maj: 5 }], dispo: [{ id: 'f:f6', n: 'Riz', at: 0 }], vu: { b: { at: 3, r: 'non' } } });
  });
  it('deux téléphones : ajouts des deux côtés gardés, une suppression propagée, une correction fusionnée', () => {
    const base = retenu('J’aime le poulet. Je n’aime pas les champignons. J’ai du riz chez moi.');
    const a = M.appliquer(base, M.preparer(base, lire('J’aime le saumon'), NOW + 10), NOW + 10);                       // téléphone A
    let b = M.oublier(base, ['g:a:champignons']);                                                                        // téléphone B
    b = M.appliquer(b, M.preparer(b, lire('J’ai des œufs chez moi'), NOW + 20), NOW + 20);
    const merged = M.lire(merge3(M.ecrire(base), M.ecrire(a), M.ecrire(b)));
    expect(merged.faits.map((f) => f.n).sort()).toEqual(['Poulet', 'Saumon']);
    expect(merged.dispo.map((d) => d.n).sort()).toEqual(['Riz cuit', 'Œuf']);
    // un même aliment déclaré sur les deux téléphones : une seule ligne (id stable)
    const a2 = M.declarer(base, [{ n: 'Thon au naturel', fid: 'f5' }], NOW + 30), b2 = M.declarer(base, [{ n: 'Thon au naturel', fid: 'f5' }], NOW + 40);
    expect(M.lire(merge3(M.ecrire(base), M.ecrire(a2), M.ecrire(b2))).dispo.filter((d) => d.fid === 'f5')).toHaveLength(1);
  });
});
