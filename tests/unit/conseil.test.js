// Lot 5 bis : ce que Ren propose de manger et ce qu'il remarque (src/nutrition/conseil.js), sans IA. Les valeurs
// viennent du moteur de Grind ; le frigo et la mémoire disent ce qu'il y a chez soi ; les goûts, le régime, le temps
// de cuisine et ce qui vient d'être dit sont respectés ; une tendance n'est montrée que si elle est documentée.
import { describe, it, expect } from 'vitest';
import * as C from '../../src/nutrition/conseil.js';
import * as M from '../../src/nutrition/memoire.js';
import * as A from '../../src/nutrition/assistant.js';
import * as N from '../../src/nutrition/journee.js';

const LIB = [
  { id: 'f1', n: 'Skyr nature', k: 95, p: 15, g: 6, l: 0.3, u: 'pot 150g' },
  { id: 'f2', n: 'Fromage blanc 0%', k: 47, p: 8, g: 4, l: 0.2, u: '100 g' },
  { id: 'f3', n: 'Œuf', k: 78, p: 6, g: 0.4, l: 5.3, u: '1 œuf' },
  { id: 'f4', n: 'Blanc de poulet', k: 165, p: 31, g: 0, l: 3.6, u: '100 g' },
  { id: 'f5', n: 'Thon au naturel', k: 116, p: 26, g: 0, l: 0.8, u: 'boîte 100g' },
  { id: 'f6', n: 'Riz cuit', k: 130, p: 2.7, g: 28, l: 0.3, u: '100 g' },
  { id: 'f7', n: 'Pâtes cuites', k: 158, p: 6, g: 29, l: 0.9, u: '100 g' },
  { id: 'f8', n: "Flocons d'avoine", k: 150, p: 5, g: 23, l: 2.8, u: '40 g' },
  { id: 'f12', n: 'Whey', k: 120, p: 24, g: 3, l: 1.5, u: 'dose 30g' },
  { id: 'b1', n: 'Brocoli', k: 34, p: 2.8, g: 7, l: 0.4, u: '100 g' },
  { id: 'm1', n: 'Champignons de Paris', k: 22, p: 3, g: 3, l: 0.3, u: '100 g' },
  { id: 'c1', n: 'Bowl poulet riz', k: 620, p: 45, g: 70, l: 9, u: '1 portion', fav: 1 },
  { id: 'r1', n: 'Pâtes au thon', k: 520, p: 38, g: 64, l: 9, u: '1 part', rec: 'rc1' },
  { id: 'r2', n: 'Poulet rôti du dimanche', k: 610, p: 52, g: 30, l: 28, u: '1 part', rec: 'rc2' },
];
const RECETTES = [
  { id: 'rc1', n: 'Pâtes au thon', parts: 2, min: 15, fid: 'r1', prep: 'Cuire les pâtes, ajouter le thon.',
    items: [{ n: 'Pâtes cuites', u: '100 g', k: 158, p: 6, g: 29, l: 0.9, q: 4 }, { n: 'Thon au naturel', u: 'boîte 100g', k: 116, p: 26, g: 0, l: 0.8, q: 2 }, { n: 'Huile d’olive', u: '1 c. à soupe', k: 119, p: 0, g: 0, l: 13.5, q: 1 }] },
  { id: 'rc2', n: 'Poulet rôti du dimanche', parts: 4, min: 90, fid: 'r2', prep: 'Au four 1 h 30.',
    items: [{ n: 'Blanc de poulet', u: '100 g', k: 165, p: 31, g: 0, l: 3.6, q: 6 }, { n: 'Pommes de terre', u: '100 g', k: 87, p: 2, g: 18, l: 0.1, q: 6 }] },
];
const DAY = '2026-10-21';
const NOW = new Date('2026-10-21T18:30:00+02:00').getTime();
const LOG = { [DAY]: [{ fid: 'f8', q: 1, s: { pdj: 1 } }, { fid: 'f12', q: 1, s: { pdj: 1 } }, { fid: 'c1', q: 1, s: { dej: 1 } }] };
const day = (log = LOG) => A.dayContext({ date: DAY, foodlog: log, foodlib: LIB, dayact: {}, calbase: 2350, protGoal: 155 });
const memoDe = (...phrases) => phrases.reduce((m, t) => M.appliquer(m, M.preparer(m, M.comprendre(t, { foodlib: LIB, recettes: RECETTES, now: NOW }), NOW), NOW), M.vide());
const propose = (memo, o = {}) => C.proposer({ day: day(), slot: 'din', memo, foodlib: LIB, foodlog: LOG, recettes: [], now: NOW, ...o });
const noms = (r) => r.options.map((o) => o.lignes.map((l) => l.n));

describe('ce qu’il y a chez soi', () => {
  it('déclaré, rangé dans le frigo, dit dans la conversation ; épuisé ou dit absent : retiré', () => {
    const memo = memoDe('J’ai du riz et des œufs chez moi.', 'Je n’ai plus de thon');
    const st = C.stocks({ memo, foodlib: LIB, frigo: { pin: { f5: 1, f2: 1 } }, now: NOW, inclus: ['saumon', 'brocoli'], exclus: ['œufs'] });
    expect(st.foods.map((x) => [x.f.id, x.src])).toEqual([['f6', 'confirme'], ['f2', 'frigo'], ['b1', 'conversation']]);
    expect(st.libres).toEqual([{ n: 'saumon', statut: 'temporaire' }]);
    expect(st.connu).toBe(true);
    // rien de dit, rien de rangé : on ne sait pas
    expect(C.stocks({ memo: M.vide(), foodlib: LIB, frigo: null, now: NOW }).connu).toBe(false);
    // une déclaration trop ancienne : plus comptée ; rangé dans le frigo, il reste compté
    const old = memoDe('J’ai du poulet chez moi.');
    expect(C.stocks({ memo: old, foodlib: LIB, now: NOW + 9 * 864e5 }).foods).toEqual([]);
    expect(C.stocks({ memo: old, foodlib: LIB, frigo: { pin: { f4: 1 } }, now: NOW + 9 * 864e5 }).foods.map((x) => x.src)).toEqual(['frigo']);
  });
  it('le reste du repas : la part du créneau parmi les repas à venir', () => {
    const b = C.budget(day(), 'din', { cur: 'din' });
    expect(b).toEqual({ k: 950, p: 60, left: 1460, peu: false });
    expect(C.budget(day(), 'din', { cur: 'pdj' })).toMatchObject({ k: 950, p: 60 });       // le midi est déjà noté : il reste la collation
    const sansCreneau = { [DAY]: LOG[DAY].map(({ fid, q }) => ({ fid, q })) };
    expect(C.budget(day(sansCreneau), 'din', { cur: 'pdj' })).toMatchObject({ k: 584, p: 32 });    // le midi et la collation restent à venir
    expect(C.budget(day(), 'din', { cur: 'din', prot: true }).p).toBe(70);
    expect(C.budget(day(), 'din', { cur: 'din', leger: true }).k).toBe(713);
    expect(C.budget(day(), 'pdj', { demain: true })).toMatchObject({ k: 588, left: 2350 });
    const full = { [DAY]: [{ fid: 'c1', q: 3.6 }] };
    expect(C.budget(day(full), 'din', { cur: 'din' })).toMatchObject({ peu: true, k: 118 });
  });
});

describe('proposer un repas', () => {
  it('sans rien savoir des stocks : la question, pas de repas inventé', () => {
    const r = propose(M.vide());
    expect(r.manque).toBe('stock');
    expect(r.options).toEqual([]);
  });
  it('avec le réfrigérateur et les goûts : des aliments de chez soi, des valeurs calculées par Grind', () => {
    const memo = memoDe('J’aime le poulet, le riz et les œufs. Je n’aime pas les champignons.', 'J’ai du riz, des œufs, des champignons et du brocoli chez moi.');
    const r = propose(memo, { frigo: { pin: { f4: 1 } } });
    expect(r.options.length).toBeGreaterThanOrEqual(2);
    expect(noms(r)[0]).toEqual(['Brocoli', 'Blanc de poulet', 'Riz cuit']);
    expect(r.options[0].pourquoi[0]).toBe('Avec ce que tu as : blanc de poulet, riz cuit, brocoli');
    expect(r.options[0].pourquoi[1]).toBe('Tu aimes : poulet, riz');
    // jamais ce que la personne n'aime pas
    expect(r.options.flatMap((o) => o.lignes.map((l) => l.fid))).not.toContain('m1');
    // chaque ligne : le calcul de Grind (journee.js), jamais une valeur devinée
    for (const o of r.options) {
      for (const l of o.lignes) { const f = LIB.find((x) => x.id === l.fid); expect(l.k).toBe(Math.round(N.entryValues(f, l.q).k)); }
      expect(o.tot.k).toBe(o.lignes.reduce((s, l) => s + l.k, 0));
    }
    // des portions qu'on sert vraiment : pas au-delà du repas, pas une miette
    expect(r.options[0].tot.k).toBeLessThanOrEqual(r.budget.k + 60);
    expect(r.options[0].tot.k).toBeGreaterThan(r.budget.k * 0.6);
  });
  it('« je n’ai pas de poulet » : la proposition s’adapte sans recommencer', () => {
    const memo = memoDe('J’ai du poulet, du thon, du riz et des œufs chez moi.');
    const avant = propose(memo);
    expect(noms(avant).flat().some((n) => /poulet/i.test(n))).toBe(true);
    const sans = propose(memo, { exclus: ['poulet'] });
    expect(noms(sans).flat().some((n) => /poulet/i.test(n))).toBe(false);
    expect(sans.options.length).toBeGreaterThan(0);
    // « autre chose » : ni les mêmes idées, ni les mêmes protéines
    const autre = propose(memo, { vus: avant.options.map((o) => o.key), mains: avant.mains });
    for (const o of autre.options) expect(avant.mains).not.toContain(o.lignes.find((l) => l.p >= 10)?.fid);
  });
  it('les recettes du livre : ingrédients chez soi, temps de préparation, rien de détesté', () => {
    const memo = memoDe('J’ai des pâtes et du thon chez moi.', 'Je cuisine rarement plus de 20 minutes');
    const r = propose(memo, { recettes: RECETTES });
    expect(r.options[0]).toMatchObject({ type: 'recette', titre: 'Pâtes au thon', min: 15 });
    expect(r.options[0].pourquoi).toContain('Prête en 15 min');
    // la recette au four, longue, n'est pas proposée quand on veut rapide
    const m2 = memoDe('J’ai du poulet et des pommes de terre chez moi.');
    expect(propose(m2, { recettes: RECETTES, rapide: true }).options.some((o) => o.titre === 'Poulet rôti du dimanche')).toBe(false);
    expect(propose(m2, { recettes: RECETTES }).options.some((o) => o.titre === 'Poulet rôti du dimanche')).toBe(true);
    // un ingrédient détesté écarte la recette
    expect(propose(memoDe('J’ai des pâtes et du thon chez moi.', 'Je n’aime pas le thon'), { recettes: RECETTES }).options.some((o) => o.type === 'recette')).toBe(false);
    // sans four
    expect(propose(memoDe('J’ai du poulet et des pommes de terre chez moi.', 'je n’ai pas de four'), { recettes: RECETTES }).options.some((o) => o.titre === 'Poulet rôti du dimanche')).toBe(false);
  });
  it('un régime, un aliment évité : jamais proposés', () => {
    const veg = memoDe('je suis végétarien', 'J’ai du poulet, du thon, des œufs et du riz chez moi.');
    const r = propose(veg);
    expect(noms(r).flat().some((n) => /poulet|thon/i.test(n))).toBe(false);
    expect(noms(r)[0]).toContain('Œuf');
    const av = memoDe('je suis allergique aux œufs', 'J’ai des œufs, du riz et du poulet chez moi.');
    expect(noms(propose(av)).flat()).not.toContain('Œuf');
  });
  it('le repas habituel, quand ses ingrédients sont là', () => {
    const memo = memoDe('J’ai du poulet et du riz chez moi.');
    const r = propose(memo);
    expect(r.options.some((o) => o.type === 'habituel' && o.titre === 'Bowl poulet riz')).toBe(true);
    // les ingrédients absents : pas de repas habituel
    expect(propose(memoDe('J’ai des œufs chez moi.')).options.some((o) => o.type === 'habituel')).toBe(false);
  });
});

describe('ce que Ren remarque', () => {
  const days = (n, f) => Object.fromEntries(Array.from({ length: n }, (_, i) => { const d = new Date(NOW); d.setDate(d.getDate() - 1 - i); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return [k, f(i)]; }));
  const T = (log, memo = M.vide()) => C.tendances({ foodlog: log, foodlib: LIB, dayact: {}, calbase: 2350, protGoal: 155, memo, now: NOW });
  it('pas assez de jours notés : rien', () => {
    expect(T(days(4, () => [{ fid: 'f4', q: 1 }]))).toEqual([]);
  });
  it('une habitude observée n’est pas une préférence : elle se propose, ne se retient pas seule', () => {
    const log = days(7, (i) => [{ fid: 'f4', q: 4, s: { din: 4 } }, { fid: 'f6', q: 2, s: { din: 2 } }, ...(i % 4 ? [] : [{ fid: 'f1', q: 1, s: { pdj: 1 } }])]);
    const t = T(log);
    const rep = t.find((x) => x.type === 'repetition');
    expect(rep).toMatchObject({ cle: 'rep:f4', texte: 'Tu notes souvent blanc de poulet : 7 jours sur 7.', action: { fait: { k: 'aime', n: 'Blanc de poulet' } } });
    expect(t.find((x) => x.type === 'pdj')).toMatchObject({ texte: 'Tu notes rarement un petit-déjeuner (2 jours sur 7).', action: { fait: { k: 'habitude', saute: 'pdj' } } });
    // rien n'est écrit dans la mémoire par l'observation ; refusée, elle ne revient pas tout de suite
    const memo = M.repondre(M.vide(), 'rep:f4', 'non', NOW);
    expect(memo.faits).toEqual([]);
    expect(T(log, memo).some((x) => x.cle === 'rep:f4')).toBe(false);
  });
  it('protéines souvent sous l’objectif, le soir en particulier ; objectif de calories dépassé ; ce qui change', () => {
    const low = days(8, () => [{ fid: 'f6', q: 3, s: { dej: 3 } }, { fid: 'f2', q: 1, s: { din: 1 } }]);
    const t = T(low);
    expect(t.map((x) => x.type)).toEqual(['soir', 'proteines', 'pdj']);
    expect(t[0]).toMatchObject({ texte: 'Le soir, tes repas apportent souvent moins de 20 g de protéines (8 fois sur 8).', action: { reco: { slot: 'din', prot: true } } });
    const over = days(6, () => [{ fid: 'c1', q: 5 }]);
    expect(T(over).find((x) => x.type === 'depasse')).toMatchObject({ texte: 'Tes journées dépassent souvent ton objectif de calories (6 jours sur 6).' });
    // manger peu n'est jamais commenté
    const peu = days(8, () => [{ fid: 'f3', q: 1, s: { pdj: 1 } }]);
    expect(T(peu).some((x) => /peu|faim|moins de calories|sous ton objectif de calories/.test(x.texte))).toBe(false);
    // une habitude qui évolue
    const evol = { ...days(6, () => [{ fid: 'f6', q: 1 }]), ...Object.fromEntries(Object.entries(days(28, () => [{ fid: 'f7', q: 2 }])).slice(14)) };
    expect(T(evol).find((x) => x.type === 'evolution')).toMatchObject({ texte: 'Tu notes moins de pâtes cuites qu’avant.' });
  });
});
