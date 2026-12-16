// Apple Santé (app native) simulée par un faux greffon : la proposition au premier lancement, la synchro
// (pas, sortie de l'Apple Watch importée dans Course, musculation de la montre dans les calories), la
// puce des pas, la fiche Activité, le Profil ; rien en double au rechargement ; rien dans la web app.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW, weekKey } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, collectErrors, readIDB, showView } from './helpers.js';
import { defaultProgram } from '../../src/training/program.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });
const DAY = '2026-10-21';
const kvOf = async (page) => Object.fromEntries((await readIDB(page)).kv.map((r) => [r.k, r]));

// Faux greffon capacitor-health (mêmes méthodes, mêmes réponses que sur iPhone), installé avant l'app
function fakeHealth() {
  const day = 864e5, iso = (t) => new Date(t).toISOString();
  const midnight = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
  window.__healthCalls = [];
  window.__GRIND_FAKE_HEALTH__ = {
    platform: 'ios',
    isHealthAvailable: async () => ({ available: true }),
    requestHealthPermissions: async (o) => { window.__healthCalls.push(['perm', o.permissions]); return { permissions: o.permissions.map((p) => ({ [p]: true })) }; },
    openAppleHealthSettings: async () => {},
    queryAggregated: async (o) => {
      window.__healthCalls.push(['agg', o.dataType]);
      const t0 = midnight(), steps = [9120, 11034, 4520, 7800, 12650, 3020, 6432], act = [420, 510, 210, 380, 640, 150, 312];
      return { aggregatedData: steps.map((v, i) => ({ startDate: iso(t0 - (6 - i) * day), endDate: iso(t0 - (5 - i) * day), value: o.dataType === 'steps' ? v : act[i] })) };
    },
    queryWorkouts: async () => {
      window.__healthCalls.push(['workouts']);
      const t0 = midnight() + 7 * 3600e3;            // 7 h ce matin
      const route = [];
      for (let i = 0; i <= 120; i++) route.push({ timestamp: iso(t0 + i * 10000), lat: 45 + (i * 30) / 111195, lng: 4 + Math.sin(i / 20) * 0.001, alt: 120 });
      return { workouts: [
        { startDate: iso(t0), endDate: iso(t0 + 1200000), workoutType: 'running', sourceName: 'Apple Watch de Sabri', id: 'AW-RUN-1', duration: 1200, distance: 3640, calories: 268, steps: 3500, route, heartRate: [{ timestamp: iso(t0), bpm: 148 }, { timestamp: iso(t0 + 6e5), bpm: 162 }] },
        { startDate: iso(t0 - 3 * 3600e3), endDate: iso(t0 - 2 * 3600e3), workoutType: 'traditionalStrengthTraining', sourceName: 'Apple Watch de Sabri', id: 'AW-MUSCU-1', duration: 3600, distance: 0, calories: 243, route: [], heartRate: [] },
      ] };
    },
  };
}

async function open(browser, { fake = true, extra = {} } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await offlineThirdParties(context, srv.url);
  await context.route('https://tiles.openfreemap.org/**', (r) => r.abort());
  if (fake) await context.addInitScript(fakeHealth);
  const d = buildData();
  const prog = defaultProgram(); prog.sports = [{ id: 'course', days: [2] }, { id: 'natation', days: [5] }];
  d.program = JSON.stringify(prog);
  await seedLocalStorage(context, { ...d, ...extra });
  const page = await context.newPage();
  await page.clock.install({ time: FIXED_NOW });
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  for (let k = 0; k < 60 && !(await page.locator('#spCourse .sp-run').count()); k++) { await page.clock.runFor(200); await page.waitForTimeout(40); }
  return { context, page, errors };
}
const realErrors = (errors) => errors.filter((e) => !/Failed to load resource/.test(e));

test('santé : relier Apple Santé, pas, sortie de la montre, calories', async ({ browser }) => {
  const { context, page, errors } = await open(browser);

  // premier lancement dans l'app : on propose de relier Apple Santé
  await page.clock.runFor(1800);
  const ask = page.locator('.tr-ask');
  await expect(ask.locator('.ask-t')).toHaveText('Relier Apple Santé ?');
  await ask.locator('[data-a="1"]').click();
  for (let k = 0; k < 20 && !(await page.locator('#hdPas:not([hidden])').count()); k++) { await page.clock.runFor(200); await page.waitForTimeout(40); }
  const calls = await page.evaluate(() => window.__healthCalls);
  expect(calls[0]).toEqual(['perm', ['READ_STEPS', 'READ_ACTIVE_CALORIES', 'READ_WORKOUTS', 'READ_DISTANCE', 'READ_HEART_RATE', 'READ_ROUTE']]);

  // l'accueil : les pas du jour à la place du logo
  await expect(page.locator('#hdPas')).toBeVisible();
  await expect(page.locator('#hdPasN')).toHaveText('6 432');
  await expect(page.locator('#hdLowTop')).toHaveClass(/pas/);

  // la sortie de la montre est dans Course (cardio, montre), la séance de course de la semaine cochée
  await page.click('#goalB');
  await page.clock.runFor(600);
  await expect(page.locator('#crBody .cr-item')).toHaveCount(1);
  await expect(page.locator('#crBody .cr-it-n')).toHaveText('Course du matin');
  await expect(page.locator('#crBody .cr-it small svg')).toHaveCount(1);
  await page.locator('#crBody .cr-item').click();
  const rs = page.locator('.rs');
  await expect(rs.locator('.rs-src')).toHaveText('Importée depuis Apple Watch de Sabri (Apple Santé) · cardio max 162 bpm');
  await expect(rs.locator('.rs-st').nth(5)).toContainText('155');
  await expect(rs.locator('.rs-sp')).toHaveCount(4);
  await rs.locator('[data-a="close"]').click();

  // calories : la course (mesurée par la montre) ; la musculation, déjà cochée à la main ce jour-là
  // (données de test), prend la dépense mesurée par la montre au lieu du forfait
  await page.clock.runFor(400);
  const kv = await kvOf(page);
  const a = JSON.parse(kv.dayact.v)[DAY];
  expect(a.sp.course).toBe(270);
  expect(a).toMatchObject({ m: true, mk: 240, hk: { m: 'mk' }, run: { course: 1 } });
  expect(JSON.parse(kv[weekKey(0)].v).sport.course).toEqual([true]);
  expect(JSON.parse(kv['sante:jours'].v)[DAY]).toEqual({ s: 6432, a: 312 });
  expect(kv['course:hk-AW-RUN-1']).toBeTruthy();

  // la fiche Activité : la semaine, les entraînements de la montre
  await page.click('#crBack');
  await page.click('#hdPas');
  const sa = page.locator('.sa');
  await expect(sa.locator('.sa-n b')).toHaveText('6 432');
  await expect(sa.locator('.sa-week rect')).toHaveCount(7);
  await expect(sa.locator('.sa-week rect.ok')).toHaveCount(3);                 // 9 120, 11 034 et 12 650 pas ≥ 8 000
  await expect(sa.locator('.sa-w b')).toHaveText(['Course à pied', 'Musculation']);
  await page.keyboard.press('Escape');

  // le Profil : Apple Santé connectée, l'objectif de pas
  await showView(page, 'profile');
  await expect(page.locator('#pfSante')).toBeVisible();
  await expect(page.locator('#pfSanteK')).toHaveText('Apple Santé');
  await expect(page.locator('#pfSanteS')).toHaveText('Connectée');
  await page.click('#pfPasB');
  await page.locator('.tr-sheet button:has-text("Enregistrer")').click();
  await expect(page.locator('#pfPas')).toHaveText('8 000 par jour');

  // au rechargement : nouvelle synchro, rien en double
  await page.reload();
  for (let k = 0; k < 60 && !(await page.locator('#spCourse .sp-run').count()); k++) { await page.clock.runFor(200); await page.waitForTimeout(40); }
  await page.clock.runFor(4 * 60000);
  await page.clock.runFor(2000);
  const kv2 = await kvOf(page);
  expect(Object.keys(kv2).filter((k) => k.startsWith('course:') && !kv2[k].del)).toHaveLength(1);
  expect(JSON.parse(kv2.dayact.v)[DAY].mk).toBe(240);
  expect(realErrors(errors)).toEqual([]);
  await context.close();
});

test('santé : rien dans la web app', async ({ browser }) => {
  const { context, page, errors } = await open(browser, { fake: false });
  await page.clock.runFor(2500);
  await expect(page.locator('.tr-ask')).toHaveCount(0);
  await expect(page.locator('#hdPas')).toBeHidden();
  await showView(page, 'profile');
  await expect(page.locator('#pfSante')).toBeHidden();
  await expect(page.locator('#pfSanteT')).toBeHidden();
  expect(realErrors(errors)).toEqual([]);
  await context.close();
});
