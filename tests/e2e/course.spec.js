// Course à pied au GPS (façon Strava) : la partie Course, l'enregistrement en direct (position simulée),
// le bilan, l'historique, les records, les calories du jour, la coche de la semaine, la reprise d'une
// course interrompue. La carte (OpenFreeMap) est coupée : c'est le tracé SVG qui s'affiche.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW, weekKey } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, collectErrors, readIDB } from './helpers.js';
import { defaultProgram } from '../../src/training/program.js';
import { blankTrack, startTrack, addFix, pauseTrack, finishTrack } from '../../src/run/track.js';
import { packRun } from '../../src/run/stats.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

const M = 111195;                          // mètres par degré de latitude
const LAT = 45, LNG = 4;
const DAY = '2026-10-21';                  // FIXED_NOW : mercredi

// Programme : course à pied le mercredi (aujourd'hui), natation le samedi
function data(extra = {}) {
  const d = buildData();
  const prog = defaultProgram();
  prog.sports = [{ id: 'course', days: [2] }, { id: 'natation', days: [5] }];
  d.program = JSON.stringify(prog);
  return { ...d, ...extra };
}
async function open(browser, extra) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, permissions: ['geolocation'], geolocation: { latitude: LAT, longitude: LNG, accuracy: 6 } });
  await offlineThirdParties(context, srv.url);
  await context.route('https://tiles.openfreemap.org/**', (r) => r.abort());
  await seedLocalStorage(context, data(extra));
  const page = await context.newPage();
  await page.clock.install({ time: FIXED_NOW });
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  for (let k = 0; k < 60 && !(await page.locator('#spCourse .sp-run').count()); k++) { await page.clock.runFor(200); await page.waitForTimeout(40); }
  await page.clock.runFor(1200);
  return { context, page, errors };
}
const kvOf = async (page) => Object.fromEntries((await readIDB(page)).kv.map((r) => [r.k, r]));
const realErrors = (errors) => errors.filter((e) => !/Failed to load resource/.test(e));
// avancer de n secondes en marchant vers le nord à v m/s
async function move(context, page, from, n, v = 3.4) {
  let d = from;
  for (let i = 0; i < n; i++) {
    d += v;
    await context.setGeolocation({ latitude: LAT + d / M, longitude: LNG, accuracy: 6 });
    await page.clock.runFor(1000);
  }
  return d;
}

test('course : enregistrer, bilan, historique, calories et semaine', async ({ browser }) => {
  const { context, page, errors } = await open(browser);

  // aujourd'hui, c'est course : la tuile du jour mène à la partie Course (vide)
  await expect(page.locator('#goalT')).toContainText('Course à pied');
  await page.click('#goalB');
  await page.clock.runFor(600);
  await expect(page.locator('html')).toHaveAttribute('data-view', 'course');
  await expect(page.locator('#crBody .cr-empty-t')).toHaveText('Ta première sortie t’attend');
  await expect(page.locator('#crBody .cr-go small')).toHaveText('Course à pied · GPS');

  // avant le départ : le GPS, le sport du jour, la carte (tracé SVG faute de réseau)
  await page.click('#crBody [data-act="start"]');
  await page.clock.runFor(1500);
  const rl = page.locator('.rl');
  await expect(rl).toHaveAttribute('data-mode', 'pre');
  await expect(rl.locator('.rl-gps')).toHaveAttribute('data-lv', 'good');
  await expect(rl.locator('.rl-gps')).toContainText('GPS précis');
  await expect(rl.locator('.rl-chip[aria-checked="true"]')).toHaveText('Course à pied');
  await expect(rl.locator('.rl-map')).toHaveClass(/rm-svg/);

  // départ : compte à rebours (touché pour partir tout de suite)
  await rl.locator('[data-a="start"]').click();
  await expect(rl).toHaveAttribute('data-mode', 'count');
  await rl.locator('.rl-count').click();
  await expect(rl).toHaveAttribute('data-mode', 'run');
  let d = await move(context, page, 0, 60);                 // 204 m en 60 s
  await expect(rl.locator('#rlT')).toHaveText('1:00');
  const km = Number((await rl.locator('#rlD').textContent()).replace(',', '.'));
  expect(km).toBeGreaterThan(0.17);
  expect(km).toBeLessThan(0.22);
  await expect(rl.locator('#rlP')).toHaveText(/^4:[45]\d$/);   // 3,4 m/s ≈ 4:54 /km
  await expect(rl.locator('.rl-map path.rm-line')).toHaveCount(1);

  // pause : le temps s'arrête, on bouge sans compter
  await rl.locator('[data-a="pause"]').click();
  await expect(rl).toHaveAttribute('data-mode', 'pause');
  d = await move(context, page, d + 100, 20);
  await expect(rl.locator('#rlT')).toHaveText('1:00');
  await rl.locator('[data-a="resume"]').click();
  await expect(rl).toHaveAttribute('data-mode', 'run');
  d = await move(context, page, d, 60);

  // verrou de poche : les chiffres en grand, maintenir pour déverrouiller
  await rl.locator('[data-a="lock"]').click();
  await expect(rl.locator('.rl-lock')).toBeVisible();
  await expect(rl.locator('#rlLT')).toHaveText('2:00');
  const ub = rl.locator('.rl-unlock').boundingBox();
  const b = await ub;
  await page.mouse.move(b.x + b.width / 2, b.y + 30);
  await page.mouse.down();
  await page.clock.runFor(1000);
  await page.mouse.up();
  await expect(rl.locator('.rl-lock')).toBeHidden();

  // fin : le bilan
  await rl.locator('[data-a="pause"]').click();
  await rl.locator('[data-a="finish"]').click();
  await page.clock.runFor(800);
  const rs = page.locator('.rs');
  await expect(rs).toBeVisible();
  await expect(rs.locator('#rsName')).toHaveValue('Course du matin');
  await expect(rs.locator('.rs-when')).toBeFocused();         // pas le champ du nom : pas de clavier qui s'ouvre
  const dist = Number((await rs.locator('.rs-st').first().locator('b').textContent()).replace(/[^\d,]/g, '').replace(',', '.'));
  expect(dist).toBeGreaterThan(0.38);
  expect(dist).toBeLessThan(0.44);
  await expect(rs.locator('.rs-sp')).toHaveCount(1);
  await expect(rs.locator('.rs-src')).toHaveText('Enregistrée avec le GPS du téléphone');
  await rs.locator('#rsName').fill('Tour du lac');
  await rs.locator('[data-a="save"]').click();
  await page.clock.runFor(600);
  await expect(page.locator('#trToast')).toContainText('Course enregistrée · +');

  // la partie Course : la sortie, la semaine, le record de distance
  await expect(page.locator('#crBody .cr-item')).toHaveCount(1);
  await expect(page.locator('#crBody .cr-it-n')).toHaveText('Tour du lac');
  await expect(page.locator('#crBody .cr-wk').nth(1)).toContainText('1');
  await expect(page.locator('#crBody .cr-rec:not(.off) .k')).toHaveText(['Plus longue']);
  await expect(page.locator('#crSub')).toHaveText(/^Dernière sortie : 0,\d\d km, aujourd’hui$/);

  // calories du jour : la dépense mesurée ; la séance de course de la semaine est cochée
  await page.clock.runFor(500);
  const kv = await kvOf(page);
  const dayact = JSON.parse(kv.dayact.v);
  expect(dayact[DAY].sp.course).toBeGreaterThan(0);
  expect(dayact[DAY].run).toEqual({ course: 1 });
  const wk = JSON.parse(kv[weekKey(0)].v);
  expect(wk.sport.course).toEqual([true]);
  const runKeys = Object.keys(kv).filter((k) => k.startsWith('course:') && !kv[k].del);
  expect(runKeys).toHaveLength(1);
  expect(kv['course-live'] ? kv['course-live'].del : true).toBeTruthy();

  // Sports : la carte Course GPS résume la semaine
  await page.click('#crBack');
  await expect(page.locator('html')).toHaveAttribute('data-view', 'home');
  // fiche : renommer, puis supprimer (les calories de la course s'en vont)
  await page.click('#goalB');
  await page.clock.runFor(500);
  await page.locator('#crBody .cr-item').click();
  await expect(page.locator('.rs #rsName')).toHaveValue('Tour du lac');
  await expect(page.locator('.rs [data-a="save"]')).toHaveCount(0);
  await page.locator('.rs [data-a="del"]').click();
  await page.locator('.tr-ask [data-a="1"]').click();
  await page.clock.runFor(600);
  await expect(page.locator('#crBody .cr-empty')).toBeVisible();
  await page.clock.runFor(500);
  const kv2 = await kvOf(page);
  const dayact2 = JSON.parse(kv2.dayact.v);
  expect((dayact2[DAY] || {}).sp ? dayact2[DAY].sp.course : undefined).toBeUndefined();
  expect(realErrors(errors)).toEqual([]);
  await context.close();
});

// Une course faite au calcul (même moteur que l'app) : n mètres à v m/s, partie de t0
function madeRun(t0, meters, v, id) {
  const st = blankTrack('course');
  startTrack(st, t0);
  const n = Math.round(meters / v);
  for (let i = 0; i <= n; i++) addFix(st, { t: t0 + i * 1000, lat: LAT + (i * v) / M, lng: LNG, acc: 5, alt: 100 });
  finishTrack(st, t0 + n * 1000);
  return packRun(st, { id, weight: 76.5, name: 'Sortie ' + id });
}

test('course : records, historique et reprise d’une course interrompue', async ({ browser }) => {
  const t = FIXED_NOW.getTime();
  const runs = [madeRun(t - 86400000 * 2, 5200, 3.5, 'a'), madeRun(t - 86400000 * 9, 10300, 3.2, 'b'), madeRun(t - 86400000 * 16, 3000, 4, 'c')];
  // une course en route, app fermée il y a 10 minutes (sauvegardée pendant qu'elle tournait)
  const live = blankTrack('footing');
  startTrack(live, t - 900000);
  for (let i = 0; i <= 240; i++) addFix(live, { t: t - 900000 + i * 1000, lat: LAT + (i * 3) / M, lng: LNG, acc: 5 });
  live.at = t - 600000;
  const extra = { 'course-live': JSON.stringify(live) };
  runs.forEach((r) => { extra['course:' + r.id] = JSON.stringify(r); });
  const { context, page, errors } = await open(browser, extra);

  // la course interrompue reprend en pause, arrêtée à sa dernière sauvegarde (le temps app fermée ne compte pas)
  const rl = page.locator('.rl');
  await expect(rl).toHaveAttribute('data-mode', 'pause');
  await expect(rl.locator('#rlT')).toHaveText('5:00');
  await expect(rl.locator('#rlMsg')).toContainText('Course en pause');
  await expect(rl.locator('[data-a="resume"]')).toBeVisible();
  await rl.locator('[data-a="finish"]').click();
  await page.clock.runFor(600);
  await expect(page.locator('.rs #rsName')).toHaveValue('Footing du matin');
  await page.locator('.rs [data-a="save"]').click();
  await page.clock.runFor(600);

  // records : 1 km, 5 km, 10 km, la plus longue ; historique du plus récent au plus ancien
  await page.click('#goalB');
  await page.clock.runFor(600);
  await expect(page.locator('#crBody .cr-item')).toHaveCount(4);
  await expect(page.locator('#crBody .cr-it-n')).toHaveText(['Footing du matin', 'Sortie a', 'Sortie b', 'Sortie c']);
  await expect(page.locator('#crBody .cr-rec .k')).toHaveText(['1 km', '5 km', '10 km', 'Plus longue']);
  await expect(page.locator('#crBody .cr-rec').nth(0).locator('b')).toHaveText('4:10');   // 1 km à 4 m/s
  await expect(page.locator('#crBody .cr-rec').nth(3).locator('b')).toHaveText('10,3 km');
  await expect(page.locator('#crBody .cr-th svg path')).toHaveCount(4);

  // la fiche de la plus longue : splits, meilleurs efforts, records détenus
  await page.locator('#crBody .cr-rec').nth(3).click();
  const rs = page.locator('.rs');
  await expect(rs.locator('#rsName')).toHaveValue('Sortie b');
  await expect(rs.locator('.rs-sp')).toHaveCount(11);
  await expect(rs.locator('.rs-be .k')).toHaveText(['1 km', '5 km', '10 km']);
  await expect(rs.locator('.rs-be.pr .k')).toHaveText(['10 km']);
  await rs.locator('[data-a="close"]').click();
  expect(realErrors(errors)).toEqual([]);
  await context.close();
});
