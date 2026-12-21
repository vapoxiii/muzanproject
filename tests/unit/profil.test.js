// Fiche « Mon profil » (chantier 2, lot 2) : textes des valeurs, plages, règles d'âge, objectifs proposés
// (logique pure, sans navigateur). Les questions et le calcul viennent de l'onboarding : on en recopie ici
// un extrait, avec l'année fixée, pour des chiffres stables.
import { describe, it, expect } from 'vitest';
import { ADULT, GROUPS, FIELDS, questionOf, shortLabel, optionsOf, perteAllowed, numberSpec, dayText, valueText,
  summaryText, shortSummary, birthYearEffects, fieldError, targetChanges, recalcChanges } from '../../src/profil/fiche.js';

const Y = 2026;
const OQ = [
  { id: 'sex', type: 'choice', q: 'Pour les calculs, tu es…', opts: [['male', 'Un homme'], ['female', 'Une femme']] },
  { id: 'birthYear', type: 'ruler', min: 1950, max: Y - 10, inc: 1, def: 1998 },
  { id: 'height', type: 'ruler', min: 140, max: 210, inc: 1, def: 175 },
  { id: 'weight', type: 'ruler', min: 40, max: 160, inc: 0.5, def: 75 },
  { id: 'job', type: 'choice', opts: [['assis', 'Assis', 'Bureau, ordinateur'], ['debout', 'Debout', 'Commerce, enseignement, soins'], ['physique', 'Physique', 'Chantier, manutention']] },
  { id: 'sportDays', type: 'num', opts: [0, 1, 2, 3, 4, 5, 6, 7] },
  { id: 'goal', type: 'choice', opts: [['perte', 'Perte de gras', 'Déficit modéré'], ['recompo', 'Recomposition', 'Moins de gras, autant de muscle'], ['prise', 'Prise de muscle', 'Léger surplus'], ['forme', 'Forme', 'Maintien']] },
  { id: 'experience', type: 'choice', opts: [['debutant', 'Débutant'], ['intermediaire', 'Intermédiaire'], ['avance', 'Avancé']] },
  { id: 'sessions', type: 'num', opts: [2, 3, 4, 5, 6] },
  { id: 'zones', type: 'multi', opts: [['bras', 'Bras'], ['epaules', 'Épaules'], ['dos', 'Dos'], ['pecs', 'Pectoraux'], ['jambes', 'Jambes'], ['abdos', 'Abdos']] },
  { id: 'tone', type: 'choice', opts: [['bienveillant', 'Bienveillant', 'Encourageant, à ton rythme'], ['exigeant', 'Exigeant', 'Direct, sans excuse']] },
];
// computeTargets et profileValid (14-profil-coach.js), l'année fixée
function targets(p) {
  const age = Y - p.birthYear;
  const bmr = 10 * p.weight + 6.25 * p.height - 5 * age + (p.sex === 'female' ? -161 : 5);
  const tdee = bmr * (({ assis: 1.2, debout: 1.3, physique: 1.45 }[p.job] || 1.2) + 0.04 * Math.min(7, p.sportDays));
  let adj = { perte: -0.15, recompo: -0.10, prise: 0.10, forme: 0 }[p.goal] || 0;
  if (age < 18 && adj < 0) adj = 0;
  const base = Math.round((tdee * (1 + adj) - 250 * Math.min(p.sessions || 4, 7) / 7) / 50) * 50;
  const protein = Math.round(p.weight * ({ perte: 2.2, recompo: 2.0, prise: 1.8, forme: 1.6 }[p.goal] || 1.8) / 5) * 5;
  return { base, protein };
}
function valid(p) {
  const errs = [];
  if (!(p.birthYear >= 1930 && p.birthYear <= Y - 10)) errs.push('année de naissance');
  if (!(p.height >= 120 && p.height <= 230)) errs.push('taille (120 à 230 cm)');
  if (!(p.weight >= 30 && p.weight <= 250)) errs.push('poids (30 à 250 kg)');
  if (!errs.length && Y - p.birthYear < 15 && !p.parentOk) errs.push('accord d’un parent');
  return errs;
}
const COACHES = { ren: { name: 'Ren' }, aya: { name: 'Aya' } };
// le profil des données de test (tests/fixtures/data-v1.js)
const ALEX = { firstName: 'Alex', birthYear: 1996, sex: 'male', height: 178, weight: 76.5, job: 'assis', sportDays: 4, goal: 'recompo',
  experience: 'intermediaire', sessions: 4, zones: ['bras'], protein: 155, calBase: 2350 };
const ctxOf = (profile, more = {}) => ({ profile, coach: { id: 'ren', tone: 'bienveillant' }, questions: OQ, coaches: COACHES, year: Y, today: '2026-10-21', ...more });

describe('la fiche : groupes et lignes', () => {
  it('chaque ligne d’un groupe a sa définition, et chaque définition est dans un groupe', () => {
    const ids = GROUPS.flatMap((g) => g.rows);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.sort()).toEqual(Object.keys(FIELDS).sort());
    expect(GROUPS.map((g) => g.title)).toEqual(['Toi', 'Corps', 'Au quotidien', 'Objectif', 'Entraînement', 'Coach']);
  });
  it('seules les réponses qui entrent dans le calcul proposent de nouveaux objectifs', () => {
    const t = Object.keys(FIELDS).filter((k) => FIELDS[k].targets).sort();
    expect(t).toEqual(['birthYear', 'goal', 'height', 'job', 'sessions', 'sex', 'sportDays', 'weight']);
    expect(FIELDS.firstName.targets).toBeFalsy();
    expect(FIELDS.zones.targets).toBeFalsy();
  });
  it('les lignes du programme le disent, celles du coach vont dans le réglage du coach', () => {
    expect(Object.keys(FIELDS).filter((k) => FIELDS[k].prog).sort()).toEqual(['experience', 'sessions', 'zones']);
    expect(Object.keys(FIELDS).filter((k) => FIELDS[k].store === 'coach').sort()).toEqual(['coach', 'tone']);
  });
});

describe('les textes des valeurs', () => {
  it('le profil des données de test, ligne par ligne', () => {
    const ctx = ctxOf(ALEX, { weigh: { d: '2026-10-21', w: 76.5 } });
    const got = Object.fromEntries(Object.keys(FIELDS).map((k) => [k, valueText(k, ctx)]));
    expect(got).toEqual({ firstName: 'Alex', sex: 'Homme', birthYear: '1996 · 30 ans', height: '1,78 m', weight: '76,5 kg · aujourd’hui',
      job: 'Assis', sportDays: '4 par semaine', goal: 'Recomposition', experience: 'Intermédiaire', sessions: '4 par semaine', zones: 'Bras', coach: 'Ren', tone: 'Bienveillant' });
  });
  it('une valeur absente se lit « À renseigner » (null) ; zéro et une liste vide ont leur texte', () => {
    const ctx = ctxOf({ firstName: '  ', sportDays: 0, zones: [] }, { coach: {} });
    expect(valueText('firstName', ctx)).toBeNull();
    expect(valueText('height', ctx)).toBeNull();
    expect(valueText('weight', ctx)).toBeNull();
    expect(valueText('goal', ctx)).toBeNull();
    expect(valueText('coach', ctx)).toBeNull();
    expect(valueText('sportDays', ctx)).toBe('Aucun');
    expect(valueText('zones', ctx)).toBe('Aucune');
  });
  it('le poids : la dernière pesée et sa date ; sans pesée, celui du profil, sans date', () => {
    expect(valueText('weight', ctxOf(ALEX, { weigh: { d: '2026-10-20', w: 77 } }))).toBe('77,0 kg · hier');
    expect(valueText('weight', ctxOf(ALEX, { weigh: { d: '2026-10-02', w: 78.2 } }))).toBe('78,2 kg · 2 oct.');
    expect(valueText('weight', ctxOf(ALEX, { weigh: null }))).toBe('76,5 kg');
  });
  it('les dates des pesées', () => {
    expect(dayText('2026-10-21', '2026-10-21')).toBe('aujourd’hui');
    expect(dayText('2026-10-20', '2026-10-21')).toBe('hier');
    expect(dayText('2025-12-31', '2026-01-01')).toBe('hier');
    expect(dayText('', '2026-10-21')).toBe('');
  });
  it('« Un homme » se lit « Homme »', () => {
    expect(shortLabel('Un homme')).toBe('Homme');
    expect(shortLabel('Une femme')).toBe('Femme');
    expect(shortLabel('Assis')).toBe('Assis');
  });
  it('les résumés de l’en-tête et de la ligne du Profil', () => {
    expect(summaryText(ctxOf(ALEX))).toBe('Recomposition · 4 séances par semaine');
    expect(shortSummary(ctxOf(ALEX))).toBe('Alex · Recomposition');
    expect(shortSummary(ctxOf({ goal: 'prise' }))).toBe('Prise de muscle');
    expect(summaryText(ctxOf({}))).toBe('');
  });
});

describe('les options et les plages : celles de l’onboarding', () => {
  it('les options d’une question, avec leur description ; le coach a son portrait', () => {
    const job = optionsOf('job', ctxOf(ALEX));
    expect(job.map((o) => o.value)).toEqual(['assis', 'debout', 'physique']);
    expect(job[0]).toEqual({ value: 'assis', label: 'Assis', desc: 'Bureau, ordinateur' });
    expect(optionsOf('sex', ctxOf(ALEX)).map((o) => o.label)).toEqual(['Homme', 'Femme']);
    expect(optionsOf('coach', { ...ctxOf(ALEX), portrait: (id) => `/img/${id}.webp` })).toEqual([
      { value: 'ren', label: 'Ren', img: '/img/ren.webp' }, { value: 'aya', label: 'Aya', img: '/img/aya.webp' }]);
    expect(optionsOf('inconnu', ctxOf(ALEX))).toEqual([]);
  });
  it('« Perte de gras » : proposée à un adulte, retirée avant 18 ans, avec la raison', () => {
    expect(perteAllowed(ALEX, Y)).toBe(true);
    expect(perteAllowed({ birthYear: Y - ADULT }, Y)).toBe(true);
    expect(perteAllowed({ birthYear: Y - ADULT + 1 }, Y)).toBe(false);
    expect(perteAllowed({}, Y)).toBe(true);
    const goal = optionsOf('goal', ctxOf({ birthYear: 2010 })).find((o) => o.value === 'perte');
    expect(goal).toMatchObject({ disabled: true, note: 'Non proposé avant 18 ans' });
    expect(optionsOf('goal', ctxOf(ALEX)).some((o) => o.disabled)).toBe(false);
  });
  it('les plages des curseurs, élargies à une valeur plus ancienne sans jamais la rogner', () => {
    expect(numberSpec('height', OQ, 178)).toEqual({ min: 140, max: 210, step: 1, value: 178 });
    expect(numberSpec('height', OQ, 215)).toEqual({ min: 140, max: 215, step: 1, value: 215 });
    expect(numberSpec('weight', OQ, 76.5)).toEqual({ min: 40, max: 160, step: 0.1, value: 76.5 });
    expect(numberSpec('weight', OQ, null)).toEqual({ min: 40, max: 160, step: 0.1, value: 75 });
    expect(numberSpec('birthYear', OQ, 1940)).toMatchObject({ min: 1940, max: Y - 10, value: 1940 });
    expect(numberSpec('sessions', OQ, 4)).toEqual({ min: 2, max: 6, step: 1, value: 4 });
    expect(numberSpec('sportDays', OQ, undefined)).toEqual({ min: 0, max: 7, step: 1, value: 0 });
  });
});

describe('les règles d’âge et les contrôles', () => {
  it('avant 18 ans, « Perte de gras » passe à « Forme » ; sinon rien ne change', () => {
    expect(birthYearEffects({ ...ALEX, goal: 'perte' }, 2010, Y, valid)).toMatchObject({ goalToForme: true, needsParent: false, after: { birthYear: 2010, goal: 'forme' } });
    expect(birthYearEffects(ALEX, 2010, Y, valid)).toMatchObject({ goalToForme: false, after: { goal: 'recompo' } });
    expect(birthYearEffects({ ...ALEX, goal: 'perte' }, 1990, Y, valid)).toMatchObject({ goalToForme: false, after: { goal: 'perte' } });
  });
  it('avant 15 ans, l’accord d’un parent, sauf s’il est déjà donné', () => {
    expect(birthYearEffects(ALEX, 2013, Y, valid).needsParent).toBe(true);
    expect(birthYearEffects({ ...ALEX, parentOk: true }, 2013, Y, valid).needsParent).toBe(false);
    expect(birthYearEffects(ALEX, 2011, Y, valid).needsParent).toBe(false);
  });
  it('l’erreur de contrôle de la ligne modifiée, et seulement elle', () => {
    expect(fieldError('height', valid({ ...ALEX, height: 250 }))).toBe('taille (120 à 230 cm)');
    expect(fieldError('weight', valid({ ...ALEX, weight: 20 }))).toBe('poids (30 à 250 kg)');
    expect(fieldError('birthYear', valid({ ...ALEX, birthYear: 1900 }))).toBe('année de naissance');
    expect(fieldError('height', valid({ firstName: 'Sam', height: 180 }))).toBeNull();   // un profil incomplet ne bloque pas
    expect(fieldError('job', ['taille (120 à 230 cm)'])).toBeNull();
  });
});

describe('les objectifs proposés : seulement ce que la modification fait bouger', () => {
  const current = { protein: 155, base: 2350 };
  const change = (patch, cur = current) => targetChanges({ before: ALEX, after: { ...ALEX, ...patch }, current: cur, targets, valid });
  it('le calcul des données de test : base 2 000, protéines 155', () => {
    expect(targets(ALEX)).toEqual({ base: 2000, protein: 155 });
  });
  it('une réponse hors du calcul : rien à proposer', () => {
    expect(change({ firstName: 'Sam' })).toBeNull();
    expect(change({ zones: ['bras', 'dos'] })).toBeNull();
  });
  it('le poids : les protéines bougent, la base calculée non (arrondie à 50) : elle n’est pas proposée', () => {
    expect(targets({ ...ALEX, weight: 80 })).toEqual({ base: 2000, protein: 160 });
    expect(change({ weight: 80 })).toEqual({ protein: { from: 155, to: 160 } });
  });
  it('l’objectif : les deux bougent ; l’avant affiché est la valeur actuelle', () => {
    expect(change({ goal: 'prise' })).toEqual({ protein: { from: 155, to: 140 }, base: { from: 2350, to: 2450 } });
  });
  it('le travail : la base seule ; une base ajustée reste montrée telle quelle', () => {
    expect(change({ job: 'debout' })).toEqual({ base: { from: 2350, to: 2150 } });
    expect(change({ job: 'debout' }, { protein: 155, base: 2150 })).toBeNull();   // déjà la bonne valeur
  });
  it('un profil invalide ou incomplet : rien à proposer ; un avant incomplet : tout le calcul', () => {
    expect(change({ height: 300 })).toBeNull();
    expect(targetChanges({ before: { firstName: 'Sam' }, after: ALEX, current: { protein: 0, base: 0 }, targets, valid }))
      .toEqual({ protein: { from: 0, to: 155 }, base: { from: 0, to: 2000 } });
  });
  it('« Recalculer » : les objectifs actuels contre le calcul', () => {
    expect(recalcChanges({ profile: ALEX, current, targets, valid })).toEqual({ base: { from: 2350, to: 2000 } });
    expect(recalcChanges({ profile: ALEX, current: { protein: 155, base: 2000 }, targets, valid })).toBeNull();
    expect(recalcChanges({ profile: { firstName: 'Sam' }, current, targets, valid })).toBeNull();
  });
});

describe('questions', () => {
  it('une question par son identifiant, ou rien', () => {
    expect(questionOf(OQ, 'job').opts.length).toBe(3);
    expect(questionOf(OQ, 'rien')).toBeNull();
    expect(questionOf(null, 'job')).toBeNull();
  });
});
