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
    // lot 5 bis : une demande de repas, sans rien savoir de ce qu'il y a chez soi → la question, pas un repas inventé
    expect(R.answer('Propose-moi un dîner', ctx()).t).toBe('Pour te proposer un repas, dis-moi ce que tu as chez toi, par exemple « j’ai du riz, des œufs et du thon ».');
    expect(R.answer('Prépare-moi trois jours de repas', ctx()).t).toMatch(/^Je réponds sur ta journée/);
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

// ---- Lot 5 bis : la mémoire alimentaire dans la conversation ----
describe('Ren apprend à te connaître, sans IA', () => {
  const NOW = new Date('2026-10-21T18:30:00+02:00').getTime();
  const LIB2 = [...LIB,
    { id: 'f3', n: 'Œuf', k: 78, p: 6, g: 0.4, l: 5.3, u: '1 œuf' },
    { id: 'f5', n: 'Thon au naturel', k: 116, p: 26, g: 0, l: 0.8, u: 'boîte 100g' },
    { id: 'b1', n: 'Brocoli', k: 34, p: 2.8, g: 7, l: 0.4, u: '100 g' }];
  const session = () => {
    const box = { memo: R.MEM.vide() };
    const c = { day: () => ({ date: DAY, slot: 'din', foodlog: { [DAY]: [{ fid: 'f8', q: 1, s: { pdj: 1 } }, { fid: 'c1', q: 1, s: { dej: 1 } }] }, foodlib: LIB2, dayact: {}, calbase: 2350, protGoal: 155 }),
      use: () => ({}), memo: () => box.memo, setMemo: (m) => { box.memo = m; }, recettes: () => [], frigo: () => null, now: () => NOW };
    const conv = R.newConv();
    const say = (t) => R.answer(t, c, conv);
    const yes = (r) => { box.memo = R.MEM.appliquer(box.memo, r.mem, NOW); return box.memo; };
    return { box, say, yes, conv };
  };
  it('une préférence confirmée est retenue ; rien avant la confirmation', () => {
    const { box, say, yes } = session();
    const r = say('J’aime le poulet, le riz et les œufs. Je n’aime pas les champignons. Je cuisine rarement plus de 20 minutes.');
    expect(r.t).toBe('Je retiens ça ?');
    expect(r.mem.lignes).toEqual([['Tu aimes', 'Poulet, Riz, Œufs'], ['Tu n’aimes pas', 'Champignons'], ['En cuisine', '20 min au plus']]);
    expect(box.memo.faits).toEqual([]);
    yes(r);
    expect(box.memo.faits.map((f) => f.k)).toEqual(['aime', 'aime', 'aime', 'aimepas', 'temps']);
    expect(say('Qu’est-ce que tu sais de moi ?').t).toBe('Je sais que tu aimes : poulet, riz, œufs ; tu n’aimes pas : champignons ; tu cuisines 20 min au plus. Tout est dans « Ce que je sais » : tu peux corriger ou effacer.');
  });
  it('l’hypothèse, l’incertain, la correction, l’oubli', () => {
    const { box, say, yes } = session();
    expect(say('Si j’aimais le poisson, je mangerais du saumon').t).toBe('Je ne retiens rien : c’est une hypothèse. Dis-le-moi quand c’est vrai pour toi.');
    expect(say('Ma copine n’aime pas les champignons').t).toBe('Je ne retiens que ce qui te concerne, toi.');
    const q = say('Je n’aime pas trop les champignons');
    expect(q.t).toBe('Tu veux que je retienne ça ?');
    expect(q.mem.lignes).toEqual([['Tu n’aimes pas', 'Champignons']]);
    expect(q.mem.question).toBe(true);
    yes(q);
    const c = say('En fait j’aime les champignons');
    expect(c.t).toBe('D’accord, je corrige ?');
    expect(c.mem.lignes).toEqual([['Je corrige', 'Champignons : tu n’aimes pas → tu aimes']]);
    yes(c);
    expect(box.memo.faits).toEqual([expect.objectContaining({ k: 'aime', n: 'Champignons' })]);
    const o = say('Oublie les champignons');
    expect(o.t).toBe('J’oublie ça ?');
    yes(o);
    expect(box.memo.faits).toEqual([]);
  });
  it('« Qu’est-ce que je peux manger ce soir ? » : la question si les stocks sont inconnus, puis des repas qui s’adaptent', () => {
    const { box, say, yes, conv } = session();
    yes(say('J’aime le riz. Je n’aime pas le brocoli.'));
    expect(say('Qu’est-ce que je peux manger ce soir ?').t).toMatch(/^Pour te proposer un repas, dis-moi ce que tu as chez toi/);
    // la réponse : des repas tout de suite avec ce qui vient d'être dit, et la proposition de le retenir
    const r = say('J’ai du riz, des œufs, du thon et du brocoli chez moi.');
    expect(r.t).toMatch(/^D’accord, avec ça\. Pour ce soir, vise environ 950 kcal et 60 g de protéines\. Je note que tu as ça chez toi \?$/);
    expect(r.reco.options[0].lignes.map((l) => l.n)).toEqual(['Thon au naturel', 'Riz cuit']);
    expect(r.reco.options.flatMap((o) => o.lignes.map((l) => l.n))).not.toContain('Brocoli');     // pas aimé
    expect(r.reco.date).toBe(DAY);
    yes(r);
    expect(box.memo.dispo.map((d) => d.fid)).toEqual(['f6', 'f3', 'f5', 'b1']);
    // « je n'ai pas de thon » : on adapte, sans recommencer ; le thon était chez soi : épuisé ? (à confirmer)
    const s = say('Je n’ai pas de thon');
    expect(s.t).toMatch(/^D’accord, sans thon\. Pour ce soir/);
    expect(s.t).toMatch(/Je note que tu n’en as plus \?$/);
    expect(s.reco.options.flatMap((o) => o.lignes.map((l) => l.n))).not.toContain('Thon au naturel');
    expect(s.mem.fini).toEqual([{ n: 'Thon au naturel', fid: 'f5', id: 'f:f5' }]);
    expect(conv.exclus).toEqual(['Thon']);
    // « autre chose » quand il n'y a plus rien d'autre : il le dit
    expect(say('autre chose').t).toBe('Je n’ai pas d’autre idée avec ce que tu as. Dis-moi ce que tu as d’autre, ou demande-moi plus léger ou plus rapide.');
    // une autre question met fin à la demande de repas
    expect(say('Combien de protéines me reste-t-il ?').t).toBe('Il te reste 105 g de protéines : 50 g sur 155.');
    expect(conv.reco).toBeNull();
  });
  it('« plus rapide », deux fois : Ren propose de retenir les repas rapides', () => {
    const { say, yes, box } = session();
    yes(say('J’ai du riz et des œufs chez moi.'));
    expect(say('Propose-moi un dîner rapide').reco).toBeTruthy();
    const r = say('plus rapide');
    expect(r.t).toMatch(/Tu veux que je retienne que tu préfères les repas rapides \?$/);
    yes(r);
    expect(R.MEM.tempsMax(box.memo)).toBe(20);
    expect(say('encore plus rapide').mem).toBeUndefined();
  });
  it('aucun appel réseau, aucune IA : tout se calcule sur le téléphone', () => {
    const calls = [];
    const real = globalThis.fetch;
    globalThis.fetch = (...a) => { calls.push(a); return Promise.reject(new Error('interdit')); };
    try {
      const { say, yes } = session();
      yes(say('J’aime le poulet. J’ai du riz, des œufs et du thon chez moi.'));
      say('Qu’est-ce que je peux manger ce soir ?'); say('Je n’ai pas de thon'); say('Qu’as-tu remarqué ?'); say('Qu’est-ce que j’ai chez moi ?');
    } finally { globalThis.fetch = real; }
    expect(calls).toEqual([]);
  });
});
