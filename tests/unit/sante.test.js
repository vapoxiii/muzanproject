// Apple Santé / Health Connect → données de l'app : entraînements, courses de la montre, calories, pas.
import { describe, it, expect } from 'vitest';
import { workoutSport, normWorkout, isRunLike, workoutRun, workoutDays, applyWorkoutDay, mergeDays, OTHER_NAME } from '../../src/health/map.js';
import { dayKey } from '../../src/run/history.js';
import { unpackPath } from '../../src/run/stats.js';

const T0 = new Date('2026-12-16T18:30:00').getTime();
const iso = (t) => new Date(t).toISOString();
// Sortie de l'Apple Watch telle que la rend capacitor-health (iOS) : 5 km en 25 min, tracé d'un point par 5 s
function watchRun({ id = 'A1B2-C3', route = true, dist = 5000 } = {}) {
  const pts = [];
  for (let i = 0; i <= 300; i++) pts.push({ timestamp: iso(T0 + i * 5000), lat: 45 + (i * 16.667) / 111195, lng: 4, alt: 100 + (i < 150 ? i * 0.1 : 15) });
  return { startDate: iso(T0), endDate: iso(T0 + 1500000), workoutType: 'running', sourceName: 'Apple Watch de Sabri', sourceBundleId: 'com.apple.health.X', id,
    duration: 1500, distance: dist, calories: 386.4, steps: 4600, route: route ? pts : [], heartRate: [{ timestamp: iso(T0), bpm: 140 }, { timestamp: iso(T0 + 6e5), bpm: 160 }, { timestamp: iso(T0 + 12e5), bpm: 171 }] };
}

describe('types d’entraînement', () => {
  it('reconnaît HealthKit et Health Connect', () => {
    expect(workoutSport('running')).toBe('course');
    expect(workoutSport('RUNNING')).toBe('course');
    expect(workoutSport('RUNNING_TREADMILL')).toBe('tapis');
    expect(workoutSport('traditionalStrengthTraining')).toBe('muscu');
    expect(workoutSport('STRENGTH_TRAINING')).toBe('muscu');
    expect(workoutSport('highIntensityIntervalTraining')).toBe('hiit');
    expect(workoutSport('BIKING_STATIONARY')).toBe('velo-appart');
    expect(workoutSport('swimming')).toBe('natation');
    expect(workoutSport('curling')).toBe('autre-montre');
    expect(workoutSport(undefined)).toBe('autre-montre');
  });
});

describe('entraînements', () => {
  it('normalise un entraînement de la montre', () => {
    const w = normWorkout(watchRun());
    expect(w).toMatchObject({ id: 'A1B2-C3', sp: 'course', start: T0, end: T0 + 1500000, dur: 1500, dist: 5000, kcal: 386, steps: 4600, dev: 'Apple Watch de Sabri' });
    expect(w.hr).toEqual({ avg: 157, max: 171 });
    expect(w.route.length).toBe(301);
    expect(isRunLike(w)).toBe(true);
    expect(normWorkout({ startDate: 'x' })).toBeNull();
    expect(normWorkout(null)).toBeNull();
  });
  it('fait une course de la partie Course, tracé compris', () => {
    const run = workoutRun(normWorkout(watchRun()), { weight: 70, name: 'Course du soir' });
    expect(run).toMatchObject({ id: 'hk-A1B2-C3', sp: 'course', src: 'montre', dev: 'Apple Watch de Sabri', dist: 5000, el: 1500, kcal: 390, hr: { avg: 157, max: 171 } });
    expect(run.splits.length).toBe(5);
    expect(Math.abs(run.best['1k'] - 300)).toBeLessThanOrEqual(2);
    expect(Math.abs(run.best['5k'] - 1500)).toBeLessThanOrEqual(5);
    expect(run.gain).toBeGreaterThanOrEqual(12);
    const { pts } = unpackPath(run);
    expect(pts.length).toBeGreaterThan(250);
    expect(pts[0].t).toBe(T0);
  });
  it('une sortie sans tracé (tapis, montre sans GPS) garde ses chiffres', () => {
    const run = workoutRun(normWorkout(watchRun({ route: false })));
    expect(run).toMatchObject({ dist: 5000, mov: 1500, path: '', splits: [], best: {} });
    expect(isRunLike(normWorkout({ ...watchRun({ route: false }), distance: 0 }))).toBe(false);
  });
});

describe('calories des entraînements', () => {
  const ws = [
    normWorkout({ startDate: iso(T0 - 7200000), endDate: iso(T0 - 3600000), workoutType: 'traditionalStrengthTraining', id: 'm1', calories: 243 }),
    normWorkout({ startDate: iso(T0 - 900000), endDate: iso(T0 - 300000), workoutType: 'highIntensityIntervalTraining', id: 'h1', calories: 118 }),
    normWorkout({ startDate: iso(T0 - 600000), endDate: iso(T0 - 60000), workoutType: 'curling', id: 'c1', calories: 61 }),
    normWorkout(watchRun()),
  ];
  const days = workoutDays(ws, dayKey);
  it('rangées par jour, hors courses (elles vont dans Course)', () => {
    expect(days).toEqual({ '2026-12-16': { sp: { hiit: 118, 'autre-montre': 61 }, m: 243, names: { 'autre-montre': OTHER_NAME } } });
  });
  it('s’appliquent à l’activité du jour sans écraser la saisie à la main, et se mettent à jour', () => {
    const a = applyWorkoutDay({ sp: { natation: 200 } }, days['2026-12-16']);
    expect(a).toEqual({ sp: { natation: 200, hiit: 120, 'autre-montre': 60 }, spn: { 'autre-montre': OTHER_NAME }, m: true, mk: 240, hk: { hiit: 1, 'autre-montre': 1, m: 'on' } });
    // synchro suivante : le HIIT a disparu de Santé
    const b = applyWorkoutDay(a, { sp: { 'autre-montre': 61 }, m: 243, names: { 'autre-montre': OTHER_NAME } });
    expect(b.sp).toEqual({ natation: 200, 'autre-montre': 60 });
    expect(b.hk).toEqual({ 'autre-montre': 1, m: 'on' });
    // plus rien de la montre ce jour-là : la musculation qu'elle avait cochée s'en va, la natation reste
    expect(applyWorkoutDay(b, undefined)).toEqual({ sp: { natation: 200 } });
    // musculation cochée à la main : la montre ajoute sa dépense, et la coche reste si la montre s'en va
    const c = applyWorkoutDay({ m: true }, { sp: {}, m: 180, names: {} });
    expect(c).toEqual({ m: true, mk: 180, hk: { m: 'mk' } });
    expect(applyWorkoutDay(c, undefined)).toEqual({ m: true });
  });
});

describe('pas', () => {
  it('additionne pas et énergie active par jour', () => {
    const d0 = new Date('2026-12-15T00:00:00').getTime(), d1 = new Date('2026-12-16T00:00:00').getTime();
    const out = mergeDays([{ startDate: iso(d0), endDate: iso(d1), value: 8123.6 }, { startDate: iso(d1), endDate: iso(d1 + 864e5), value: 4210 }],
      [{ startDate: iso(d1), endDate: iso(d1 + 864e5), value: 312.4 }], dayKey);
    expect(out).toEqual({ '2026-12-15': { s: 8124, a: 0 }, '2026-12-16': { s: 4210, a: 312 } });
  });
});
