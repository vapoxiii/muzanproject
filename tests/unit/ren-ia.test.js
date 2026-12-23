// Ren IA côté app (chantier 6, lot 6.1) : le contexte envoyé, l'historique, les outils exécutés sur les données de
// Grind, les cartes proposées et la boucle d'un message, face à un faux serveur. Aucun appel réel.
import { describe, it, expect } from 'vitest';
import * as M from '../../src/nutrition/memoire.js';
import { renContexte, renHistorique } from '../../src/nutrition/ren-contexte.js';
import { executer, proposerRepas, proposerMemoire } from '../../src/nutrition/ren-outils.js';
import { converser, TOURS } from '../../src/nutrition/ren-tour.js';
import { texteIa, raisonLocale } from '../../src/nutrition/parler.js';
import { indexer } from '../../src/nutrition/catalogue.js';
import { readFileSync } from 'node:fs';

// le catalogue Ciqual (lot catalogue) : l'échantillon d'essai des tests
const CAT = indexer(JSON.parse(readFileSync(new URL('../fixtures/ciqual-echantillon.json', import.meta.url), 'utf8')));

const LIB = [
  { id: 'f1', n: 'Skyr nature', k: 95, p: 15, g: 6, l: 0.3, u: 'pot 150g' },
  { id: 'f3', n: 'Œuf', k: 78, p: 6, g: 0.4, l: 5.3, u: '1 œuf' },
  { id: 'f4', n: 'Blanc de poulet', k: 165, p: 31, g: 0, l: 3.6, u: '100 g' },
  { id: 'f5', n: 'Thon au naturel', k: 116, p: 26, g: 0, l: 0.8, u: 'boîte 100g' },
  { id: 'f6', n: 'Riz cuit', k: 130, p: 2.7, g: 28, l: 0.3, u: '100 g' },
  { id: 'f8', n: "Flocons d'avoine", k: 150, p: 5, g: 23, l: 2.8, u: '40 g' },
  { id: 'b1', n: 'Brocoli', k: 34, p: 2.8, g: 7, l: 0.4, u: '100 g' },
  { id: 'd1', n: 'Dinde', k: 135, p: 29, g: 0, l: 1.5, u: '100 g' },
  { id: 'x9', n: 'Ancienne pâte', k: 100, p: 1, g: 1, l: 1, u: '100 g', old: 1 },
  { id: 'r1', n: 'Pâtes au thon', k: 520, p: 38, g: 64, l: 9, u: '1 part', rec: 'rc1' },
];
const RECETTES = [{ id: 'rc1', n: 'Pâtes au thon', parts: 2, min: 15, fid: 'r1',
  items: [{ n: 'Pâtes cuites', u: '100 g', k: 158, p: 6, g: 29, l: 0.9, q: 4 }, { n: 'Thon au naturel', u: 'boîte 100g', k: 116, p: 26, g: 0, l: 0.8, q: 2 }] }];
// 18 h 30 à l'heure du téléphone, quel que soit le fuseau de la machine qui lance les tests (UTC sur GitHub)
const DAY = '2026-10-21', NOW = new Date(2026, 9, 21, 18, 30).getTime();
const LOG = {
  [DAY]: [{ fid: 'f8', q: 1, s: { pdj: 1 } }, { fid: 'f4', q: 1.5, s: { dej: 1.5 } }],
  '2026-10-20': [{ fid: 'f4', q: 2, s: { din: 2 } }, { fid: 'f6', q: 2, s: { din: 2 } }],
  '2026-10-19': [{ fid: 'f4', q: 1, s: { dej: 1 } }],
};
function ctxDe({ memo = M.vide(), frigo = { pin: { b1: 1 } }, log = LOG } = {}) {
  return {
    day: () => ({ date: DAY, slot: 'din', foodlog: log, foodlib: LIB, dayact: {}, calbase: 2350, protGoal: 155 }),
    use: () => ({ f4: { n30: 3 }, f8: { n30: 1 } }), memo: () => memo, recettes: () => RECETTES, frigo: () => frigo, now: () => NOW,
  };
}
const memoDe = (...phrases) => phrases.reduce((m, t) => M.appliquer(m, M.preparer(m, M.comprendre(t, { foodlib: LIB, recettes: RECETTES, now: NOW }), NOW), NOW), M.vide());

describe('le contexte envoyé à Ren IA', () => {
  it('donne la journée, la mémoire, les stocks, les aliments et les recettes avec les valeurs de Grind', () => {
    const memo = memoDe('J’aime le poulet', 'Je suis végétarien', 'J’ai du riz chez moi');
    const t = renContexte(ctxDe({ memo }), { now: NOW });
    expect(t).toContain('Maintenant : mercredi 21 octobre 2026, 18:30 (2026-10-21) ; créneau en cours : dîner.');
    expect(t).toMatch(/Objectif du jour : 2350 kcal ; protéines \d+ g/);
    expect(t).toMatch(/Mangé : 398 kcal ; protéines 52 g/);
    expect(t).toContain('- petit-déjeuner : Flocons d\'avoine (40 g, 150 kcal, P 5 g)');
    expect(t).toContain('- déjeuner : Blanc de poulet (150 g, 248 kcal, P 46.5 g)');
    expect(t).toContain('- aime : Poulet');
    expect(t).toContain('- régime : Végétarien');
    expect(t).toMatch(/- Riz cuit \[f6\] : confirmé, dit aujourd’hui/);
    expect(t).toContain('- Brocoli [b1] : rangé dans le frigo de l’app');
    expect(t).toContain('f4 | Blanc de poulet | 100 g | 165 31 0 3.6 | 3 fois');
    expect(t).toContain('rc1 | Pâtes au thon | 2 part(s) | 15 min | 432 kcal, P 38 g par part | r1');
    expect(t).not.toContain('Ancienne pâte');
    expect(t).not.toMatch(/poids|mensuration|photo|@/i);
  });

  it('reste sous la taille permise en retirant des aliments, jamais la journée', () => {
    const big = Array.from({ length: 300 }, (_, i) => ({ id: 'z' + i, n: 'Aliment numéro ' + i + ' avec un nom assez long', k: 100, p: 5, g: 10, l: 3, u: '100 g' }));
    const ctx = { ...ctxDe(), day: () => ({ date: DAY, slot: 'din', foodlog: LOG, foodlib: [...LIB, ...big], dayact: {}, calbase: 2350, protGoal: 155 }) };
    const t = renContexte(ctx, { now: NOW, maxAliments: 300, maxChars: 4000 });
    expect(t.length).toBeLessThanOrEqual(4000);
    expect(t).toContain('Reste :');
    expect(t).toContain('Repas du jour :');
  });

  it('l’historique : 10 échanges au plus, les cartes en une ligne, sans l’accueil ni le consentement', () => {
    const msgs = [
      { who: 'ren', t: 'Rien de noté aujourd’hui.', accueil: true },
      { who: 'ren', t: 'Envie que je te réponde avec l’IA ?', consent: true },
      { who: 'me', t: 'Propose-moi un dîner' },
      { who: 'ren', t: 'Voilà.', ia: true, reco: { options: [{ titre: 'Dinde, riz et brocoli', tot: { k: 725 } }] } },
      { who: 'me', t: 'J’aime le poulet' },
      { who: 'ren', t: 'Je retiens ça ?', mem: { lignes: [['Tu aimes', 'poulet']] }, mstate: 'done' },
    ];
    expect(renHistorique(msgs)).toEqual([
      { role: 'user', texte: 'Propose-moi un dîner' },
      { role: 'assistant', texte: 'Voilà. [Repas proposés : Dinde, riz et brocoli (725 kcal)]' },
      { role: 'user', texte: 'J’aime le poulet' },
      { role: 'assistant', texte: 'Je retiens ça ? [À retenir : Tu aimes poulet, confirmé]' },
    ]);
    const long = Array.from({ length: 30 }, (_, i) => ({ who: i % 2 ? 'ren' : 'me', t: 'm' + i }));
    expect(renHistorique(long).length).toBe(20);
    expect(renHistorique(long)[0].texte).toBe('m10');
  });
});

describe('les outils de lecture, sur les données de Grind', () => {
  const run = (nom, args, ctx = ctxDe()) => JSON.parse(executer(nom, args, ctx, { now: NOW }));

  it('journee et historique', () => {
    const hier = run('journee', { date: '2026-10-20' });
    expect(hier.mange.kcal).toBe(590);
    expect(hier.repas.map((r) => [r.creneau, r.nom, r.quantite.replace(/\u00a0/g, ' ')])).toEqual([['dîner', 'Blanc de poulet', '200 g'], ['dîner', 'Riz cuit', '200 g']]);
    expect(run('journee', { date: '21/10/2026' }).erreur).toMatch(/AAAA-MM-JJ/);
    expect(run('journee', { date: '2025-01-01' }).erreur).toMatch(/hors de portée/);
    const h = run('historique', { jours: 3 });
    expect(h.jours.map((j) => [j.date, j.kcal])).toEqual([['2026-10-18', 0], ['2026-10-19', 165], ['2026-10-20', 590]]);
    expect(h.frequents[0]).toEqual({ id: 'f4', nom: 'Blanc de poulet', jours: 2 });
    expect(run('historique', { jours: 99 }).jours.length).toBe(14);
  });

  it('chercher un aliment ou une recette', () => {
    const a = run('chercher_aliment', { texte: 'poulet' });
    expect(a.aliments).toEqual([{ id: 'f4', nom: 'Blanc de poulet', unite: '100 g', par_unite: { kcal: 165, proteines: 31, glucides: 0, lipides: 3.6 } }]);
    expect(run('chercher_aliment', { texte: 'saumon' })).toMatchObject({ aliments: [], note: expect.stringContaining('Mes aliments') });
    expect(run('chercher_aliment', { texte: 'pâte' }).aliments.map((x) => x.id)).toEqual(['r1']);
    const r = run('chercher_recette', { texte: 'thon' });
    expect(r.recettes[0]).toMatchObject({ id: 'rc1', nom: 'Pâtes au thon', parts: 2, minutes: 15, id_a_noter: 'r1', ingredients: ['Pâtes cuites', 'Thon au naturel'] });
    expect(run('chercher_recette', { texte: null }).recettes.length).toBe(1);
  });

  it('le frigo dit le statut, jamais de quantité ; calculer prend les valeurs de Grind', () => {
    const memo = memoDe('J’ai du riz chez moi', 'Je n’ai plus de thon');
    const f = run('frigo', {}, ctxDe({ memo }));
    expect(f.aliments).toEqual(expect.arrayContaining([
      expect.objectContaining({ nom: 'Riz cuit', id: 'f6', statut: 'Chez toi' }),
      expect.objectContaining({ nom: 'Brocoli', id: 'b1', statut: 'rangé dans le frigo de l’app' }),
    ]));
    expect(f.note).toMatch(/Aucune quantité/);
    const c = run('calculer', { aliments: [{ id: 'd1', quantite: 2 }, { id: 'f6', quantite: 1.5 }, { id: 'zz', quantite: 1 }, { id: 'f4', quantite: 999 }] });
    expect(c.total).toEqual({ kcal: 465, proteines: 62.1, glucides: 42, lipides: 3.5 });
    expect(c.erreurs).toEqual([{ id: 'zz', raison: 'aliment absent de Mes aliments' }, { id: 'f4', raison: 'quantité impossible pour Blanc de poulet' }]);
    expect(run('inconnu', {}).erreur).toBe('outil inconnu');
  });
});

describe('les propositions : des cartes vérifiées, rien d’écrit', () => {
  it('un repas proposé a ses totaux de Grind, son créneau et son jour', () => {
    const p = proposerRepas({ titre: 'dinde, riz et brocoli', creneau: 'din', jour: 'aujourdhui', aliments: [{ id: 'd1', quantite: 1.5 }, { id: 'f6', quantite: 1.5 }, { id: 'b1', quantite: 1 }], remarque: 'Riche en protéines' }, ctxDe());
    expect(p.option).toMatchObject({ titre: 'Dinde, riz et brocoli', type: 'ia', slot: 'din', date: DAY, demain: false, pourquoi: ['Riche en protéines'],
      tot: { k: 432, p: 50.4, incomplet: false } });
    expect(p.option.lignes.map((l) => [l.fid, l.q, l.label.replace(/\u00a0/g, ' ')])).toEqual([['d1', 1.5, '150 g'], ['f6', 1.5, '150 g'], ['b1', 1, '100 g']]);
    expect(p.sortie).toMatchObject({ affiche: true, total: { kcal: 432 } });
    const d = proposerRepas({ titre: 'Skyr', creneau: 'pdj', jour: 'demain', aliments: [{ id: 'f1', quantite: 1 }], remarque: null }, ctxDe());
    expect([d.option.date, d.option.demain]).toEqual(['2026-10-22', true]);
    const bad = proposerRepas({ titre: 'Saumon', creneau: 'din', jour: 'aujourdhui', aliments: [{ id: 'saumon', quantite: 1 }], remarque: null }, ctxDe());
    expect(bad.option).toBe(null);
    expect(bad.sortie).toEqual({ affiche: false, erreurs: [{ id: 'saumon', raison: 'aliment absent de Mes aliments' }] });
    expect(proposerRepas({ titre: 'x', creneau: 'brunch', jour: 'aujourdhui', aliments: [{ id: 'f1', quantite: 1 }] }, ctxDe()).option).toBe(null);
  });

  it('ce qu’il faut retenir passe par la mémoire du lot 5 bis', () => {
    const p = proposerMemoire({ preferences: [
      { type: 'aime', texte: 'viande blanche', aliment_id: null, minutes: null, creneau: null, absent: false },
      { type: 'regime', texte: 'Je suis pescétarienne', aliment_id: null, minutes: null, creneau: null, absent: false },
      { type: 'temps', texte: 'rapide', aliment_id: null, minutes: 20, creneau: null, absent: false },
      { type: 'equipement', texte: 'four', aliment_id: null, minutes: null, creneau: null, absent: true },
      { type: 'habitude', texte: 'je saute le petit-déjeuner', aliment_id: null, minutes: null, creneau: 'pdj', absent: true },
    ], chez_moi: [{ texte: 'riz', aliment_id: 'f6', habituel: true, aujourdhui: false }], epuise: [{ texte: 'thon', aliment_id: 'f5' }], oublier: [] }, ctxDe(), { now: NOW });
    expect(p.u.faits).toEqual([
      { k: 'aime', n: 'viande blanche' }, { k: 'regime', n: 'pescetarien' }, { k: 'temps', n: 'Temps de cuisine', min: 20 },
      { k: 'equipement', n: 'Four', non: 1 }, { k: 'habitude', n: 'je saute le petit-déjeuner', saute: 'pdj' },
    ]);
    expect(p.u.dispo).toEqual([{ n: 'Riz cuit', fid: 'f6', hab: 1 }]);
    expect(p.u.fini).toEqual([{ n: 'Thon au naturel', fid: 'f5' }]);
    expect(p.sortie.affiche).toBe(true);
    // déjà su : rien à confirmer
    const memo = memoDe('J’aime le poulet');
    const deja = proposerMemoire({ preferences: [{ type: 'aime', texte: 'poulet', aliment_id: null, minutes: null, creneau: null, absent: false }], chez_moi: [], epuise: [], oublier: [] }, ctxDe({ memo }), { now: NOW });
    expect(deja.u).toBe(null);
    expect(deja.sortie).toMatchObject({ affiche: false, deja: ['Poulet'] });
  });
});

describe('un message à Ren IA, face à un faux serveur', () => {
  const ok = (o) => ({ ok: true, texte: '', appels: [], suite: [], tour: 'T1', quota: null, stop: null, ...o });
  function serveur(...reps) {
    const bodies = [];
    return { bodies, appel: async (b) => { bodies.push(JSON.parse(JSON.stringify(b))); return reps.length > 1 ? reps.shift() : reps[0]; } };
  }

  it('une réponse en texte : le contexte, l’historique et le coach partent avec le message', async () => {
    const s = serveur(ok({ texte: 'Pour ce soir, vise un dîner léger.' }));
    const r = await converser('Que manger ce soir ?', ctxDe(), { historique: [{ role: 'user', texte: 'Salut' }], appel: s.appel, now: NOW, coach: 'Aya' });
    expect(r).toEqual({ ok: true, texte: 'Pour ce soir, vise un dîner léger.', repas: [], memU: null });
    expect(s.bodies[0]).toMatchObject({ message: 'Que manger ce soir ?', historique: [{ role: 'user', texte: 'Salut' }], coach: 'Aya' });
    expect(s.bodies[0].contexte).toContain('créneau en cours : dîner');
    expect(s.bodies[0].tour).toBeUndefined();
  });

  it('un outil de lecture : exécuté ici, son résultat repart dans le même tour', async () => {
    const appel1 = ok({ appels: [{ id: 'c1', nom: 'chercher_aliment', args: { texte: 'dinde' } }], suite: [{ type: 'function_call', call_id: 'c1', name: 'chercher_aliment', arguments: '{"texte":"dinde"}' }] });
    const s = serveur(appel1, ok({ texte: 'La dinde de ta liste fera l’affaire.' }));
    const r = await converser('Un dîner avec de la dinde ?', ctxDe(), { appel: s.appel, now: NOW });
    expect(r.texte).toBe('La dinde de ta liste fera l’affaire.');
    expect(s.bodies.length).toBe(2);
    expect(s.bodies[1].tour).toBe('T1');
    expect(s.bodies[1].etapes[0]).toEqual(appel1.suite[0]);
    expect(s.bodies[1].etapes[1].type).toBe('function_call_output');
    expect(JSON.parse(s.bodies[1].etapes[1].output).aliments[0].id).toBe('d1');
  });

  it('des cartes avec du texte s’arrêtent là ; des cartes sans un mot reçoivent un commentaire', async () => {
    const carte = { id: 'c2', nom: 'proposer_repas', args: { titre: 'Dinde et riz', creneau: 'din', jour: 'aujourdhui', aliments: [{ id: 'd1', quantite: 1.5 }, { id: 'f6', quantite: 1.5 }], remarque: null } };
    const s1 = serveur(ok({ texte: 'Voilà une idée.', appels: [carte], suite: [{ type: 'function_call', call_id: 'c2', name: 'proposer_repas', arguments: '{}' }] }));
    const r1 = await converser('Un dîner ?', ctxDe(), { appel: s1.appel, now: NOW });
    expect(s1.bodies.length).toBe(1);
    expect(r1.repas.map((o) => o.titre)).toEqual(['Dinde et riz']);
    const s2 = serveur(ok({ appels: [carte], suite: [{ type: 'function_call', call_id: 'c2', name: 'proposer_repas', arguments: '{}' }] }), ok({ texte: 'Ça fait 398 kcal, tu restes dans ton objectif.' }));
    const r2 = await converser('Un dîner ?', ctxDe(), { appel: s2.appel, now: NOW });
    expect(s2.bodies.length).toBe(2);
    expect(JSON.parse(s2.bodies[1].etapes[1].output)).toMatchObject({ affiche: true, total: { kcal: 398 } });
    expect(r2).toMatchObject({ ok: true, texte: 'Ça fait 398 kcal, tu restes dans ton objectif.' });
    expect(r2.repas.length).toBe(1);
  });

  it('les erreurs reviennent à l’écran, qui répond alors sans IA ; jamais plus de 3 allers-retours', async () => {
    expect(await converser('x', ctxDe(), { appel: async () => ({ ok: false, err: 'quota', quota: { used: 10, limit: 10 } }), now: NOW })).toEqual({ ok: false, err: 'quota', quota: { used: 10, limit: 10 } });
    expect(await converser('x', ctxDe(), { appel: async () => ok({ stop: 'trunc' }), now: NOW })).toEqual({ ok: false, err: 'trunc' });
    const boucle = ok({ appels: [{ id: 'c', nom: 'frigo', args: {} }], suite: [{ type: 'function_call', call_id: 'c', name: 'frigo', arguments: '{}' }] });
    const s = serveur(boucle);
    const r = await converser('x', ctxDe(), { appel: s.appel, now: NOW });
    expect(s.bodies.length).toBe(TOURS + 1);
    expect(r).toEqual({ ok: false, err: 'vide' });
  });

  it('le texte de l’IA est échappé ; la raison d’une réponse locale est dite', () => {
    expect(texteIa('Salut **Sabri** !\n\n<script>alert(1)</script>\nLigne 2')).toBe('<div class="rch-t"><p>Salut <b>Sabri</b>\u00a0!</p><p>&lt;script&gt;alert(1)&lt;/script&gt;<br>Ligne 2</p></div>');
    expect(raisonLocale('quota', { used: 10, limit: 10 })).toBe('tes 10 messages IA du jour sont utilisés');
    expect(raisonLocale('offline')).toBe('pas de réseau');
    expect(raisonLocale('busy')).toBe('l’IA est indisponible pour le moment');
  });
});

describe('le catalogue Ciqual pour Ren IA (lot catalogue)', () => {
  const avecCat = (o = {}) => ({ ...ctxDe(), catalogue: () => CAT, ...o });
  it('chercher_aliment : Mes aliments d’abord, puis le catalogue (ciqual:…, pour 100 g), sans ce qui est déjà dans la liste', () => {
    const r = JSON.parse(executer('chercher_aliment', { texte: 'riz' }, avecCat(), { now: NOW }));
    expect(r.aliments[0]).toEqual({ id: 'f6', nom: 'Riz cuit', unite: '100 g', par_unite: { kcal: 130, proteines: 2.7, glucides: 28, lipides: 0.3 } });
    expect(r.aliments.slice(1).map((a) => a.id)).toEqual(['ciqual:9100', 'ciqual:9230', 'ciqual:9101']);
    expect(r.aliments[1]).toEqual({ id: 'ciqual:9100', nom: 'Riz blanc, cuit', unite: '100 g', par_unite: { kcal: 130, proteines: 2.7, glucides: 28.6, lipides: 0.3 }, catalogue: true });
    expect(r.note).toMatch(/catalogue/);
    const lib = [...LIB, { id: 'c7', n: 'Riz blanc, cuit', k: 130, p: 2.7, g: 28.6, l: 0.3, u: '100 g', ciq: '9100' }];
    const ctx2 = avecCat({ day: () => ({ ...ctxDe().day(), foodlib: lib }) });
    const r2 = JSON.parse(executer('chercher_aliment', { texte: 'riz' }, ctx2, { now: NOW }));
    expect(r2.aliments.map((a) => a.id)).toEqual(['f6', 'c7', 'ciqual:9230', 'ciqual:9101']);
  });
  it('introuvable partout : aucune valeur ; sans catalogue lu, Mes aliments seulement', () => {
    expect(JSON.parse(executer('chercher_aliment', { texte: 'kombucha' }, avecCat(), { now: NOW })).note).toMatch(/ne donne aucune valeur/);
    const sans = JSON.parse(executer('chercher_aliment', { texte: 'sushi' }, ctxDe(), { now: NOW }));
    expect(sans.aliments).toEqual([]);
    expect(sans.note).toMatch(/catalogue n’a pas pu être lu/);
  });
  it('calculer : un aliment du catalogue compte pour 100 g ; inconnu du catalogue, il est signalé', () => {
    const r = JSON.parse(executer('calculer', { aliments: [{ id: 'ciqual:25601', quantite: 2.5 }, { id: 'f4', quantite: 1 }, { id: 'ciqual:1', quantite: 1 }] }, avecCat(), { now: NOW }));
    expect(r.lignes[0]).toEqual({ id: 'ciqual:25601', nom: 'Sushi ou maki aux produits de la mer', quantite: '250\u00a0g', kcal: 375, proteines: 15, glucides: 67.5, lipides: 5 });
    expect(r.total.kcal).toBe(375 + 165);
    expect(r.erreurs).toEqual([{ id: 'ciqual:1', raison: 'aliment absent du catalogue' }]);
  });
  it('proposer_repas : la ligne du catalogue garde son aliment, ajouté à Mes aliments seulement à « Noter »', () => {
    const args = { titre: 'sushis et brocoli', creneau: 'din', jour: 'aujourdhui', aliments: [{ id: 'ciqual:25601', quantite: 2 }, { id: 'b1', quantite: 1 }], remarque: null };
    const { option, sortie } = proposerRepas(args, avecCat());
    expect(option.lignes[0]).toMatchObject({ fid: 'ciqual:25601', n: 'Sushi ou maki aux produits de la mer', q: 2, k: 300,
      cat: { code: '25601', n: 'Sushi ou maki aux produits de la mer', k: 150, p: 6, g: 27, l: 2 } });
    expect(option.lignes[1].cat).toBeUndefined();
    expect(option.tot.k).toBe(300 + 34);
    expect(sortie.ajoutes_a_mes_aliments_si_note).toEqual(['Sushi ou maki aux produits de la mer']);
    // déjà dans Mes aliments (même code Ciqual) : c'est celui de la liste, rien à ajouter
    const lib = [...LIB, { id: 'c8', n: 'Sushis', k: 150, p: 6, g: 27, l: 2, u: '100 g', ciq: '25601' }];
    const p2 = proposerRepas(args, avecCat({ day: () => ({ ...ctxDe().day(), foodlib: lib }) }));
    expect(p2.option.lignes[0]).toMatchObject({ fid: 'c8', n: 'Sushis' });
    expect(p2.option.lignes[0].cat).toBeUndefined();
    expect(p2.sortie.ajoutes_a_mes_aliments_si_note).toBeUndefined();
  });
  it('le catalogue est lu avant les outils qui s’en servent, une fois par aller-retour', async () => {
    let lu = 0;
    const ctx = avecCat({ chargerCatalogue: async () => { lu++; return CAT; } });
    const appel1 = { ok: true, texte: '', tour: 'T1', quota: null, stop: null, appels: [{ id: 'c1', nom: 'chercher_aliment', args: { texte: 'sushi' } }],
      suite: [{ type: 'function_call', call_id: 'c1', name: 'chercher_aliment', arguments: '{"texte":"sushi"}' }] };
    const bodies = [];
    const reps = [appel1, { ok: true, texte: 'Les sushis du catalogue : 150 kcal pour 100 g.', appels: [], suite: [], tour: 'T1', quota: null, stop: null }];
    const r = await converser('Des sushis ce soir ?', ctx, { appel: async (b) => { bodies.push(b); return reps.shift(); }, now: NOW });
    expect(r.texte).toMatch(/sushis/);
    expect(lu).toBe(1);
    expect(JSON.parse(bodies[1].etapes[1].output).aliments[0].id).toBe('ciqual:25601');
  });
});
