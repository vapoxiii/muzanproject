// « Parler à Ren » (src/nutrition/parler.js), première version sans IA : ce que répond Ren, avec les chiffres
// de la journée calculés par Grind ; l'historique reste sur le téléphone (jamais synchronisé).
import { describe, it, expect } from 'vitest';
import * as R from '../../src/nutrition/parler.js';
import { isSyncable } from '../../src/core/storage.js';

const LIB = [
  { id: 'f4', n: 'Blanc de poulet', k: 165, p: 31, g: 0, l: 3.6, u: '100 g' },
  { id: 'f6', n: 'Riz cuit', k: 130, p: 2.7, g: 28, l: 0.3, u: '100 g' },
  { id: 'f8', n: "Flocons d'avoine", k: 150, p: 5, g: 23, l: 2.8, u: '40 g' },
  { id: 'f12', n: 'Whey', k: 120, p: 24, g: 3, l: 1.5, u: 'dose 30g' },
  { id: 'c1', n: 'Bowl poulet riz', k: 620, p: 45, u: '1 portion' },
];
const DAY = '2026-10-21';
const ctx = (log = { [DAY]: [{ fid: 'f8', q: 1 }, { fid: 'f12', q: 1 }, { fid: 'c1', q: 1 }] }) => ({
  day: () => ({ date: DAY, foodlog: log, foodlib: LIB, dayact: { [DAY]: { m: true } }, calbase: 2350, protGoal: 155 }), use: () => ({}),
});

describe('ce que répond Ren, sans IA', () => {
  it('le mot d’accueil : la journée en une phrase', () => {
    expect(R.greeting(ctx())).toBe('890 kcal sur 2\u202f600 aujourd’hui, il t’en reste 1\u202f710. Demande-moi ce qu’il te reste ou un bilan, ou dis-moi ce que tu as mangé.');
    expect(R.greeting(ctx({}))).toMatch(/^Rien de noté aujourd’hui/);
  });
  it('ce qui reste, avec sa jauge ; le bilan court, les macros dans la carte', () => {
    const p = R.answer('Combien de protéines me reste\u2011t\u2011il\u00a0?', ctx());
    expect(p).toEqual({ t: 'Il te reste 81 g de protéines : 74 g sur 155.', card: { type: 'reste', k: 'p', eaten: 74, target: 155 } });
    const b = R.answer('Fais le bilan de ma journée', ctx());
    expect(b.t).toBe('Aujourd’hui : 890 kcal sur 2\u202f600, il en reste 1\u202f710. 3 aliments notés, dont 1 sans glucides ni lipides.');
    expect(b.card).toEqual({ type: 'bilan', eaten: 890, target: 2600, macros: { p: { eaten: 74, target: 155 }, g: { eaten: 26, target: 299 }, l: { eaten: 4, target: 87 } } });
  });
  it('« J’ai mangé… » : un ajout préparé, à confirmer ; l’inconnu à créer ou à décrire à l’IA', () => {
    const r = R.answer('J’ai mangé 200 g de poulet et une crème brûlée', ctx());
    expect(r.t).toBe('Je ne trouve pas « une crème brûlée » dans tes aliments. Je note le reste ?');
    expect(r.state).toBe('ask');
    expect(r.plan.lines.map((l) => [l.fid, l.label, l.k])).toEqual([['f4', '200\u00a0g', 330]]);
    expect(r.acts).toEqual({ names: ['Crème brûlée'], text: 'une crème brûlée' });
    const u = R.answer('Ajoute une pizza et 2 tacos', ctx());
    expect(u.plan).toBeUndefined();
    expect(u.t).toBe('Je ne trouve pas « une pizza » et « 2 tacos » dans tes aliments. Tu peux les décrire à l’IA.');
    expect(R.answer('Ajoute 9 kg de riz', ctx()).t).toBe('La quantité de Riz cuit me paraît impossible : vérifie-la et redis-moi.');
  });
  it('les valeurs d’un aliment ; ce qu’il ne sait pas faire, il le dit', () => {
    expect(R.answer('Combien de protéines dans 150 g de riz ?', ctx()).t).toBe('Riz cuit, 150\u00a0g : 195 kcal, 4,1 g de protéines, 42 g de glucides et 0,5 g de lipides.');
    expect(R.answer('Propose-moi un dîner', ctx()).t).toMatch(/^Pour l’instant, je réponds sur ta journée/);
    expect(R.answer('merci !', ctx()).t).toBe('Avec plaisir.');
    expect(R.answer('ok, ajoute 100 g de riz', ctx()).plan.lines[0]).toMatchObject({ fid: 'f6', k: 130 });   // « ok, » en tête ne change rien
  });
  it('les noms à créer, les jours de l’historique', () => {
    expect(R.nameOf('une crème brûlée')).toBe('Crème brûlée');
    expect(R.nameOf('200 g de quinoa')).toBe('Quinoa');
    expect(R.nameOf('2 tacos')).toBe('Tacos');
    const now = new Date('2026-10-21T20:00:00').getTime();
    expect(R.dayLabel(now - 3600e3, now)).toBe('Aujourd’hui');
    expect(R.dayLabel(new Date('2026-10-20T23:50:00').getTime(), now)).toBe('Hier');
    expect(R.dayLabel(new Date('2026-10-18T09:00:00').getTime(), now)).toBe('Dimanche 18 octobre');
  });
  it('l’historique reste sur le téléphone : la clé n’est pas synchronisée', () => {
    expect(isSyncable('ren:chat')).toBe(false);
    expect(isSyncable('foodlog')).toBe(true);
  });
});
