// L'état du jour (chantier 2, lot 3) : une seule lecture du jour pour la phrase du coach, la carte du jour et
// la salle (logique pure). Programme d'origine : Haut A lundi, Bas A mardi, natation mercredi et samedi,
// Haut B jeudi, Bas B vendredi, Bras Express en option sans jour, repos le dimanche.
// Semaine du lundi 19 au dimanche 25 octobre 2026.
import { describe, it, expect } from 'vitest';
import * as TR from '../../src/training/index.js';

const D = (n) => `2026-10-${String(19 + n).padStart(2, '0')}`;       // 0 = lundi 19 … 6 = dimanche 25
const LUN = D(0), MAR = D(1), MER = D(2), JEU = D(3), VEN = D(4), SAM = D(5), DIM = D(6);
const snapOf = (patch = {}) => TR.snapshotOf(TR.normalizeProgram({ ...structuredClone(TR.DEFAULT_PROGRAM), ...patch }));
function week(patch) { return TR.blankWeek(snapOf(patch)); }
const tick = (st, id, n) => { st.training[id] = st.training[id].map((_, i) => i < n); return st; };
const all = (st, id) => tick(st, id, st.training[id].length);
// une série notée ce jour-là pour le premier exercice de la séance
const logged = (st, id, date) => { const s = st.prog.s.find((x) => x.id === id); st.log[s.ex[0].id] = { x: s.ex[0].x, d: date, s: [{ w: 20, r: 10 }] }; return st; };
const view = (st, date) => { const d = TR.dayState(st, date); return [d.kind, d.id, d.proposal.st, d.proposal.id]; };

describe('le calendrier', () => {
  it('le jour de la semaine d’une date, lundi = 0, en heure locale', () => {
    expect([LUN, MAR, MER, JEU, VEN, SAM, DIM].map(TR.weekdayOf)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(TR.weekdayOf('2026-03-29')).toBe(6);    // dimanche du passage à l'heure d'été
    expect(TR.weekdayOf('2026-10-25')).toBe(6);    // dimanche du passage à l'heure d'hiver
    expect(TR.weekdayOf('2027-01-01')).toBe(4);
  });
  it('le jour d’une séance : la date de ses séries la plus récente, rien sans séries', () => {
    const st = week();
    expect(TR.sessionDate(st, st.prog.s[0])).toBe('');
    logged(st, 'hautA', LUN);
    const s = st.prog.s[0];
    st.log[s.ex[1].id] = { x: s.ex[1].x, d: MAR, s: [{ w: 10, r: 10 }] };
    expect(TR.sessionDate(st, s)).toBe(MAR);
  });
});

describe('muscu, sport, course, repos : prévu, recommandé, effectué', () => {
  it('muscu prévue : la séance du jour, à faire', () => {
    const d = TR.dayState(week(), JEU);
    expect(d.plan).toEqual({ t: 'm', id: 'hautB' });
    expect(d.planned).toBe('hautB');
    expect([d.kind, d.id, d.proposal]).toEqual(['muscu', 'hautB', { st: 'jour', id: 'hautB' }]);
    expect(d.sport).toBeNull();
    expect(d.doneToday).toEqual([]);
  });
  it('muscu commencée : toujours la séance du jour (elle n’est pas validée)', () => {
    expect(view(tick(week(), 'hautB', 3), JEU)).toEqual(['muscu', 'hautB', 'jour', 'hautB']);
  });
  it('muscu terminée aujourd’hui (80 % cochés, séries notées aujourd’hui) : faite, la suivante est Bas B', () => {
    const st = logged(tick(week(), 'hautB', 8), 'hautB', JEU);
    const d = TR.dayState(st, JEU);
    expect([d.kind, d.id, d.proposal.st]).toEqual(['fait', 'hautB', 'fait']);
    expect(d.doneToday).toEqual(['hautB']);
    expect(d.next).toBe('basB');
  });
  it('7 exercices sur 9 : pas validée (le seuil reste 80 %)', () => {
    expect(view(logged(tick(week(), 'hautB', 7), 'hautB', JEU), JEU)).toEqual(['muscu', 'hautB', 'jour', 'hautB']);
  });
  it('la séance prévue faite un autre jour, ou cochée sans séries : la suivante est recommandée, la prévue reste connue', () => {
    for (const st of [logged(all(week(), 'hautB'), 'hautB', MER), all(week(), 'hautB')]) {
      const d = TR.dayState(st, JEU);
      expect([d.kind, d.id, d.planned]).toEqual(['muscu', 'basB', 'hautB']);
      expect(d.proposal).toEqual({ st: 'deja', id: 'basB', planned: 'hautB' });
      expect(d.doneToday).toEqual([]);
    }
  });
  it('sport prévu, puis fait (coche de la semaine)', () => {
    const st = week();
    let d = TR.dayState(st, MER);
    expect(d.plan).toEqual({ t: 's', sp: 'natation', i: 0 });
    expect([d.kind, d.sport]).toEqual(['sport', { id: 'natation', i: 0, done: false }]);
    expect(d.proposal).toEqual({ st: 'repos', id: 'hautB' });            // si on s'entraîne quand même
    st.sport.natation[0] = true;
    d = TR.dayState(st, MER);
    expect([d.kind, d.sport.done]).toEqual(['sport', true]);
    // samedi, la deuxième séance de natation de la semaine : sa propre coche
    expect(TR.dayState(st, SAM).sport).toEqual({ id: 'natation', i: 1, done: false });
  });
  it('course prévue puis faite : un sport comme les autres (la coche que pose une course enregistrée)', () => {
    const st = week({ sports: [{ id: 'course', days: [2] }, { id: 'natation', days: [5] }] });
    expect(TR.dayState(st, MER).sport).toEqual({ id: 'course', i: 0, done: false });
    st.sport.course[0] = true;
    const d = TR.dayState(st, MER);
    expect([d.kind, d.sport]).toEqual(['sport', { id: 'course', i: 0, done: true }]);
  });
  it('repos : rien de prévu ; la suivante si on s’entraîne quand même (dimanche : la plus tardive ratée, Bas B)', () => {
    const d = TR.dayState(week(), DIM);
    expect([d.kind, d.plan, d.planned, d.sport]).toEqual(['repos', { t: 'r' }, null, null]);
    expect([d.proposal, d.next]).toEqual([{ st: 'repos', id: 'basB' }, 'basB']);
  });
});

describe('les cas limites', () => {
  it('absence de programme : vide pour tous', () => {
    const d = TR.dayState(week({ sessions: [], sports: [] }), MER);
    expect([d.kind, d.empty, d.proposal, d.next]).toEqual(['vide', true, { st: 'vide', id: null }, null]);
  });
  it('des sports sans séance de muscu : le jour (sport ou repos), pas « vide »', () => {
    const st = week({ sessions: [], sports: [{ id: 'natation', days: [2, 5] }] });
    expect([TR.dayState(st, MER).kind, TR.dayState(st, MER).empty, TR.dayState(st, MER).proposal.st]).toEqual(['sport', false, 'vide']);
    expect([TR.dayState(st, JEU).kind, TR.dayState(st, JEU).proposal.st]).toEqual(['repos', 'vide']);
    // un sport sans jour placé ne remplit pas la semaine : vide
    expect(TR.dayState(week({ sessions: [], sports: [{ id: 'natation', days: [] }] }), MER).kind).toBe('vide');
  });
  it('plusieurs activités le même jour : la natation faite et Haut B faite aujourd’hui → « fait », la natation reste connue', () => {
    const st = logged(all(week(), 'hautB'), 'hautB', MER);
    st.sport.natation[0] = true;
    const d = TR.dayState(st, MER);
    expect([d.kind, d.id, d.doneToday]).toEqual(['fait', 'hautB', ['hautB']]);
    expect(d.sport).toEqual({ id: 'natation', i: 0, done: true });
    // deux séances faites aujourd'hui : la première du programme
    logged(all(st, 'hautA'), 'hautA', MER);
    expect(TR.dayState(st, MER).doneToday).toEqual(['hautA', 'hautB']);
    expect(TR.dayState(st, MER).id).toBe('hautA');
  });
  it('changement de journée : la même semaine, lue mercredi puis jeudi', () => {
    const st = week();
    st.sport.natation[0] = true;
    expect(view(st, MER)).toEqual(['sport', null, 'repos', 'hautB']);
    expect(view(st, JEU)).toEqual(['muscu', 'hautB', 'jour', 'hautB']);
  });
  it('début et fin de semaine : lundi Haut A ; dimanche, semaine bouclée', () => {
    expect(view(week(), LUN)).toEqual(['muscu', 'hautA', 'jour', 'hautA']);
    const st = week();
    ['hautA', 'basA', 'hautB', 'basB'].forEach((id) => all(st, id));
    expect(view(st, DIM)).toEqual(['boucle', null, 'boucle', 'brasX']);
    // samedi, semaine bouclée et natation prévue : le sport du jour
    expect(view(st, SAM)).toEqual(['sport', null, 'boucle', 'brasX']);
    // vendredi : Bas B prévue, faite un autre jour, la semaine bouclée
    expect(view(st, VEN)).toEqual(['boucle', null, 'boucle', 'brasX']);
  });
  it('programme modifié en cours de semaine : le jour suit le nouveau programme, rien de fait ne se perd', () => {
    const old = week();
    tick(old, 'basA', 4);
    // Haut B passe au mercredi, la natation au jeudi, Bas A est retirée du programme
    const p = structuredClone(TR.DEFAULT_PROGRAM);
    p.sessions = p.sessions.filter((s) => s.id !== 'basA');
    p.sessions.find((s) => s.id === 'hautB').days = [2];
    p.sports = [{ id: 'natation', days: [3, 5] }];
    const st = TR.migrateWeek(TR.toStored(old), TR.snapshotOf(TR.normalizeProgram(p)));
    expect(st.prog.s.find((s) => s.id === 'basA').gone).toBe(true);       // commencée : elle reste, retirée
    expect(view(st, MER)).toEqual(['muscu', 'hautB', 'jour', 'hautB']);
    expect(TR.dayState(st, JEU).sport).toEqual({ id: 'natation', i: 0, done: false });
    expect(TR.dayState(st, MAR).plan).toEqual({ t: 'r' });               // le jour de Bas A, retirée : repos
  });
  it('une séance en option placée sur un jour : la séance prévue de ce jour-là (comme le programme l’écrit)', () => {
    const sessions = structuredClone(TR.DEFAULT_PROGRAM.sessions).map((s) => (s.id === 'brasX' ? { ...s, days: [6] } : s));
    expect(TR.scheduleText(TR.normalizeProgram({ ...structuredClone(TR.DEFAULT_PROGRAM), sessions }))).toContain('dimanche Bras Express');
    const st = week({ sessions });
    expect(view(st, DIM)).toEqual(['muscu', 'brasX', 'jour', 'brasX']);
    all(st, 'brasX');
    expect(view(st, DIM)).toEqual(['muscu', 'basB', 'deja', 'basB']);
  });
});

describe('une seule situation par jour, cohérente avec la proposition', () => {
  // toutes les combinaisons de coches d'une semaine type, pour chaque jour
  const states = [];
  for (const a of [0, 9]) for (const b of [0, 4, 7]) for (const h of [0, 3, 9]) for (const bb of [0, 6]) for (const sw of [false, true]) {
    const st = week();
    tick(st, 'hautA', a); tick(st, 'basA', b); tick(st, 'hautB', h); tick(st, 'basB', bb);
    st.sport.natation = [sw, false];
    if (h === 9) logged(st, 'hautB', JEU);
    states.push(st);
  }
  it('chaque jour de chaque semaine : la situation découle de la proposition, et l’inverse', () => {
    for (const st of states) for (let n = 0; n < 7; n++) {
      const d = TR.dayState(st, D(n));
      const ok = { fait: ['fait'], muscu: ['jour', 'deja'], boucle: ['boucle'], vide: ['vide'] };
      if (d.kind in ok) expect(ok[d.kind]).toContain(d.proposal.st);
      if (d.kind === 'sport') expect(d.sport).not.toBeNull();
      if (d.kind === 'repos') expect(['repos', 'bonus', 'vide']).toContain(d.proposal.st);
      if (d.kind === 'fait' || d.kind === 'muscu') expect(d.id).toBe(d.proposal.id);
      if (d.proposal.st === 'jour') expect(d.proposal.id).toBe(d.planned);
      if (d.proposal.st === 'fait') expect(d.doneToday[0]).toBe(d.proposal.id);
      // la séance recommandée n'est jamais une séance déjà validée, sauf « fait » (pour la revoir) ou le bonus
      const s = st.prog.s.find((x) => x.id === d.proposal.id);
      if (s && ['jour', 'deja', 'repos'].includes(d.proposal.st)) expect(TR.isValidated(st, s)).toBe(false);
    }
  });
});
