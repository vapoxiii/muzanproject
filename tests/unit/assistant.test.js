// L'assistant « Parler à Ren » (src/nutrition/assistant.js), sa partie sans IA : la journée calculée par Grind,
// les réponses locales, la commande « ajoute… » lue, l'action préparée et vérifiée, le contexte minimal.
import { describe, it, expect } from 'vitest';
import * as A from '../../src/nutrition/assistant.js';

const LIB = [
  { id: 'f3', n: 'Œuf', k: 78, p: 6, g: 0.4, l: 5.3, u: '1 œuf' },
  { id: 'f4', n: 'Blanc de poulet', k: 165, p: 31, g: 0, l: 3.6, u: '100 g' },
  { id: 'f6', n: 'Riz cuit', k: 130, p: 2.7, g: 28, l: 0.3, u: '100 g' },
  { id: 'f8', n: "Flocons d'avoine", k: 150, p: 5, g: 23, l: 2.8, u: '40 g' },
  { id: 'f12', n: 'Whey', k: 120, p: 24, g: 3, l: 1.5, u: 'dose 30g' },
  { id: 'f16', n: 'Lait 1/2 écrémé', k: 92, p: 7, g: 9.6, l: 3.2, u: '200 ml' },
  { id: 'c1', n: 'Bowl poulet riz', k: 620, p: 45, u: '1 portion' },
  { id: 'r0', n: 'Bolo maison', k: 580, p: 35, g: 70, l: 16, u: '1 part', rec: 'rc1', old: 1 },
  { id: 'tmp1', n: 'Mon assiette', k: 500, p: 30, g: 40, l: 20, u: '1 portion' },
];
const DAY = '2026-10-21';
const ctx = () => A.dayContext({ date: DAY, foodlib: LIB, calbase: 2350, protGoal: 155,
  foodlog: { [DAY]: [{ fid: 'f8', q: 1 }, { fid: 'f12', q: 1 }, { fid: 'c1', q: 1 }] }, dayact: { [DAY]: { m: true } } });

describe('la journée vue par l’assistant', () => {
  it('les chiffres de Grind : objectif, mangé, reste, macros, repas', () => {
    const c = ctx();
    expect(c).toMatchObject({ date: DAY, target: 2600, bonus: 250, eaten: 890, left: 1710, incomplete: 1 });
    expect(c.macros.p).toEqual({ eaten: 74, target: 155, left: 81 });
    expect(c.macros.l.target).toBe(87);
    expect(c.meals.map((m) => [m.n, m.qty, m.k])).toEqual([["Flocons d'avoine", '40\u00a0g', 150], ['Whey', '30\u00a0g', 120], ['Bowl poulet riz', '1 portion', 620]]);
  });
  it('un jour vide : rien n’est inventé', () => {
    const c = A.dayContext({ date: '2026-10-22', foodlib: LIB, foodlog: {}, dayact: {}, calbase: 2350, protGoal: 155 });
    expect(c).toMatchObject({ target: 2350, eaten: 0, left: 2350, meals: [], incomplete: 0 });
  });
});

describe('répondre sans IA quand la réponse est sur le téléphone', () => {
  it('« Combien de protéines me reste-t-il aujourd’hui ? »', () => {
    expect(A.localAnswer('Combien de protéines me reste-t-il aujourd’hui ?', ctx())).toMatchObject({ intent: 'reste_p', text: 'Il te reste 81 g de protéines : 74 g sur 155.' });
  });
  it('les calories, les glucides, les lipides', () => {
    expect(A.localAnswer('Il me reste combien de calories ?', ctx()).text).toBe('Il te reste 1\u202f710 kcal : 890 sur 2\u202f600.');
    expect(A.localAnswer('combien de glucides encore', ctx()).intent).toBe('reste_g');
    expect(A.localAnswer('Et les lipides, il en reste ?', ctx()).intent).toBe('reste_l');
  });
  it('« Analyse ma journée alimentaire » : le bilan local, et de quoi aller plus loin', () => {
    const r = A.localAnswer('Analyse ma journée alimentaire', ctx());
    expect(r.intent).toBe('bilan');
    expect(r.more).toBe(true);
    expect(r.text).toContain('890 kcal sur 2\u202f600, il en reste 1\u202f710.');
    expect(r.text).toContain('3 aliments notés, dont 1 sans glucides ni lipides.');
  });
  it('l’activité comptée', () => {
    expect(A.localAnswer('Quelle activité est prise en compte ?', ctx()).text).toBe('Ton activité ajoute 250 kcal à ton objectif aujourd’hui.');
  });
  it('les valeurs d’un aliment de Mes aliments : « combien de protéines dans 200 g de poulet ? »', () => {
    expect(A.foodAnswer('Combien de protéines dans 200 g de poulet ?', LIB).text).toBe('Blanc de poulet, 200\u00a0g : 330 kcal, 62 g de protéines, 0 g de glucides et 7,2 g de lipides.');
    expect(A.foodAnswer('Et dans mon bowl ?', LIB).text).toBe('Bowl poulet riz, 1 portion : 620 kcal, 45 g de protéines (glucides et lipides à compléter).');
    expect(A.foodAnswer('Combien de calories dans 2 oeufs', LIB).text).toMatch(/^Œuf, 2 × 1 œuf : 156 kcal/);
    expect(A.foodAnswer('Combien de calories me reste-t-il pour le dîner ?', LIB)).toBeNull();   // pas un aliment
    expect(A.foodAnswer('Combien de protéines dans 100 g de quinoa ?', LIB)).toBeNull();          // pas dans Mes aliments
    expect(A.foodAnswer('Combien de protéines me reste-t-il ?', LIB)).toBeNull();
  });
  it('par repas : un créneau, la répartition du jour', () => {
    const c = A.dayContext({ date: DAY, foodlib: LIB, calbase: 2350, protGoal: 155, dayact: {},
      foodlog: { [DAY]: [{ fid: 'f8', q: 1, s: { pdj: 1 } }, { fid: 'f12', q: 2, s: { pdj: 1, col: 1 } }, { fid: 'c1', q: 1, s: { din: 1 } }] } });
    expect(c.slots.map((x) => [x.s, x.k])).toEqual([['pdj', 270], ['dej', 0], ['col', 120], ['din', 620]]);
    expect(A.localAnswer('Combien de calories au dîner ?', c).text).toBe('Au dîner : 620 kcal et 45 g de protéines, 61 % de ce que tu as mangé aujourd’hui.');
    expect(A.localAnswer('Combien j’ai mangé au petit-déjeuner ?', c).intent).toBe('creneau');
    expect(A.localAnswer('Combien de calories au déjeuner ?', c).text).toBe('Rien de noté au déjeuner aujourd’hui.');
    expect(A.localAnswer('Comment se répartissent mes repas ?', c).text).toBe('Aujourd’hui : petit-déjeuner 270 kcal, déjeuner 0 kcal, collation 120 kcal, dîner 620 kcal.');
    expect(A.localAnswer('Combien de calories me reste-t-il pour le dîner ?', c).intent).toBe('reste_kcal');
    // noté avant les créneaux : « sans créneau »
    expect(A.localAnswer('Comment se répartissent mes repas ?', ctx()).text).toBe('Aujourd’hui : petit-déjeuner 0 kcal, déjeuner 0 kcal, collation 0 kcal, dîner 0 kcal, sans créneau 890 kcal.');
  });
  it('ce qui demande l’IA n’a pas de réponse locale', () => {
    for (const q of ['Propose-moi un dîner adapté à mes objectifs.', 'Que puis-je cuisiner avec les aliments de mon réfrigérateur ?',
      'Prépare-moi trois jours de repas.', 'Pourquoi est-ce que je dépasse souvent mes calories le soir ?', '']) expect(A.localAnswer(q, ctx())).toBeNull();
  });
});

describe('« Ajoute 200 g de poulet et 150 g de riz à mon déjeuner »', () => {
  it('des aliments de Mes aliments et leurs quantités, le repas reconnu', () => {
    const r = A.parseAdd('Ajoute 200 g de poulet et 150 g de riz à mon déjeuner.', LIB);
    expect(r.slot).toBe('déjeuner');
    expect(r.unknown).toEqual([]);
    expect(r.items.map((x) => [x.fid, x.q])).toEqual([['f4', 2], ['f6', 1.5]]);
  });
  it('des portions, des millilitres, des mots', () => {
    const r = A.parseAdd("j'ai mangé 2 oeufs, 300 ml de lait et une dose de whey", LIB);
    expect(r.items.map((x) => [x.fid, x.q])).toEqual([['f3', 2], ['f16', 1.5], ['f12', 1]]);
  });
  it('ce qui n’est pas dans Mes aliments n’est pas inventé', () => {
    const r = A.parseAdd('Ajoute 100 g de quinoa et 80 g de flocons d’avoine', LIB);
    expect(r.unknown).toEqual(['100 g de quinoa']);
    expect(r.items).toEqual([expect.objectContaining({ fid: 'f8', q: 2 })]);
    expect(A.parseAdd('Ajoute 2 assiettes', LIB).items).toEqual([]);      // les repas IA ponctuels ne sont pas proposés
  });
  it('ce n’est pas une commande d’ajout', () => {
    expect(A.parseAdd('Combien de protéines me reste-t-il ?', LIB)).toBeNull();
  });
  it('« j’ai pris », « je viens de boire », « ok, ajoute… »', () => {
    expect(A.parseAdd('J’ai pris 2 doses de whey', LIB).items.map((x) => [x.fid, x.q])).toEqual([['f12', 2]]);
    expect(A.parseAdd('Je viens de boire 300 ml de lait', LIB).items.map((x) => [x.fid, x.q])).toEqual([['f16', 1.5]]);
    expect(A.parseAdd('Ok, alors ajoute 100 g de riz', LIB).items.map((x) => [x.fid, x.q])).toEqual([['f6', 1]]);
    expect(A.parseAdd('ok', LIB)).toBeNull();
  });
  it('l’apostrophe du téléphone (’) vaut l’apostrophe droite', () => {
    expect(A.parseAdd('J’ai mangé 150 g de riz', LIB).items.map((x) => [x.fid, x.q])).toEqual([['f6', 1.5]]);
    expect(A.localAnswer('Aujourd’hui, fais-moi un résumé', ctx()).intent).toBe('bilan');
  });
  it('un aliment non trouvé, avec les mots tapés', () => {
    const txt = 'J’ai mangé une crème brûlée et 150 g de riz';
    const r = A.parseAdd(txt, LIB);
    expect(r.unknown).toEqual(['une creme brulee']);
    expect(A.originalOf(txt, r.unknown[0])).toBe('une crème brûlée');
    expect(A.originalOf('Deux Œufs brouillés', 'deux oeufs brouilles')).toBe('Deux Œufs brouillés');
    expect(A.originalOf('rien à voir', 'quinoa')).toBe('quinoa');
  });
});

describe('l’action préparée : vérifiée, montrée, confirmée', () => {
  it('les valeurs de Grind, rien n’est écrit tant qu’on ne confirme pas', () => {
    const log = { [DAY]: [{ fid: 'f4', q: 1 }] };
    const plan = A.planAdd({ date: DAY, items: [{ fid: 'f4', q: 2 }, { fid: 'f6', q: 1.5 }] }, LIB);
    expect(plan).toMatchObject({ ok: true, errors: [], totals: { k: 525, p: 66.1 } });
    expect(plan.lines.map((l) => [l.n, l.label, l.k])).toEqual([['Blanc de poulet', '200\u00a0g', 330], ['Riz cuit', '150\u00a0g', 195]]);
    expect(log[DAY]).toEqual([{ fid: 'f4', q: 1 }]);
    const after = A.applyPlan(log, plan);
    expect(after[DAY]).toEqual([{ fid: 'f4', q: 3 }, { fid: 'f6', q: 1.5 }]);   // pas de doublon
    expect(log[DAY]).toEqual([{ fid: 'f4', q: 1 }]);                             // l'original n'a pas bougé
  });
  it('refuse l’inconnu, l’ancien, l’impossible', () => {
    expect(A.planAdd({ date: DAY, items: [{ fid: 'nope', q: 1 }] }, LIB).errors).toEqual(['aliment:nope']);
    expect(A.planAdd({ date: DAY, items: [{ fid: 'r0', q: 1 }] }, LIB).ok).toBe(false);
    expect(A.planAdd({ date: DAY, items: [{ fid: 'f4', q: 80 }] }, LIB).errors).toEqual(['quantite:f4']);
    expect(A.planAdd({ date: 'demain', items: [{ fid: 'f4', q: 1 }] }, LIB).errors).toEqual(['date']);
    expect(A.planAdd({ date: DAY, items: [] }, LIB).errors).toEqual(['vide']);
    const bad = A.planAdd({ date: DAY, items: [{ fid: 'nope', q: 1 }] }, LIB);
    expect(A.applyPlan({}, bad)).toEqual({});
  });
});

describe('ce qui partirait à l’IA', () => {
  it('le strict utile du jour : ni poids, ni mesures, ni nom', () => {
    const c = A.aiContext(ctx(), { habits: [LIB[1], LIB[2]] });
    expect(c).toEqual({ jour: DAY, objectif_kcal: 2600, mange_kcal: 890, reste_kcal: 1710,
      proteines: { mange: 74, objectif: 155 }, glucides: { mange: 26, objectif: 299 }, lipides: { mange: 4, objectif: 87 },
      repas: ["Flocons d'avoine (40\u00a0g)", 'Whey (30\u00a0g)', 'Bowl poulet riz (1 portion)'], incomplets: 1, habitudes: ['Blanc de poulet', 'Riz cuit'] });
    expect(JSON.stringify(c)).not.toMatch(/poids|weight|taille|mesure/);
    expect(JSON.stringify(c).length).toBeLessThan(600);
  });
});
