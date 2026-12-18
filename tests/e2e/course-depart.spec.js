// Chantier 2, lot 1 (R11) : Sports → carte « Course GPS ». « Démarrer » lance tout de suite la préparation du
// départ (GPS, type de sortie, compte à rebours), sans passer par la présentation ; le reste de la carte ouvre la
// présentation (Course). Un double toucher n'ouvre qu'un enregistreur et ne lance pas le départ.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, collectErrors } from './helpers.js';
import { defaultProgram } from '../../src/training/program.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

const LAT = 45, LNG = 4;
// Programme : course à pied le mercredi (aujourd'hui), natation le samedi
function data() {
  const d = buildData();
  const prog = defaultProgram();
  prog.sports = [{ id: 'course', days: [2] }, { id: 'natation', days: [5] }];
  d.program = JSON.stringify(prog);
  return d;
}
async function open(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, permissions: ['geolocation'], geolocation: { latitude: LAT, longitude: LNG, accuracy: 6 } });
  await offlineThirdParties(context, srv.url);
  await context.route('https://tiles.openfreemap.org/**', (r) => r.abort());
  await seedLocalStorage(context, data());
  const page = await context.newPage();
  await page.clock.install({ time: FIXED_NOW });
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  for (let k = 0; k < 60 && !(await page.locator('#spCourse .sp-run').count()); k++) { await page.clock.runFor(200); await page.waitForTimeout(40); }
  await page.clock.runFor(1200);
  await showView(page, 'sports');
  return { context, page, errors };
}
const realErrors = (errors) => errors.filter((e) => !/Failed to load resource/.test(e));
// l'action ([data-act]) qui reçoit un toucher en (x, y)
const actAt = (page, x, y) => page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); const a = e && e.closest('[data-act]'); return a ? a.dataset.act : null; }, { x, y });

test('Sports → « Démarrer » : la préparation du départ tout de suite ; le reste de la carte : la présentation de Course', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  const box = page.locator('#spCourse');
  const go = box.locator('[data-act="start"]'), card = box.locator('[data-act="course"]');
  await expect(card).toContainText('Course GPS');
  await expect(go).toHaveText('Démarrer');
  await expect(go).toHaveAttribute('aria-label', 'Démarrer une course');
  // deux boutons distincts (pas l'un dans l'autre) ; « Démarrer » répond sur 44 px de haut
  expect(await go.evaluate((b) => !b.closest('.sp-run') && b.tagName === 'BUTTON')).toBe(true);
  const g = await go.boundingBox(), cx = g.x + g.width / 2, cy = g.y + g.height / 2;
  expect(await actAt(page, cx, cy)).toBe('start');
  expect(await actAt(page, cx, cy - 22 + 1)).toBe('start');
  expect(await actAt(page, cx, cy + 22 - 1)).toBe('start');
  const c = await card.boundingBox();
  expect(await actAt(page, c.x + 40, c.y + c.height / 2)).toBe('course');
  expect(await actAt(page, g.x - 14, cy)).toBe('course');

  // « Démarrer » : l'enregistreur s'ouvre sur la préparation (GPS, sport du jour), sans quitter Sports
  await go.click();
  const rl = page.locator('.rl');
  await expect(rl).toHaveCount(1);
  await expect(rl).toHaveAttribute('data-mode', 'pre');
  await expect(page.locator('html')).toHaveAttribute('data-view', 'sports');
  await page.clock.runFor(1500);
  await expect(rl.locator('.rl-gps')).toHaveAttribute('data-lv', 'good');
  await expect(rl.locator('.rl-chip[aria-checked="true"]')).toHaveText('Course à pied');
  await expect(rl.locator('[data-a="start"]')).toBeVisible();
  // fermé avant le départ : rien n'est enregistré, on est toujours dans Sports
  await rl.locator('[data-a="close"]').click();
  await page.clock.runFor(600);
  await expect(rl).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-view', 'sports');

  // le reste de la carte : la présentation de Course, sans enregistreur
  await card.click();
  await page.clock.runFor(800);
  await expect(page.locator('html')).toHaveAttribute('data-view', 'course');
  await expect(rl).toHaveCount(0);
  // depuis la présentation, son départ fonctionne comme avant
  await page.click('#crBody [data-act="start"]');
  await page.clock.runFor(800);
  await expect(rl).toHaveAttribute('data-mode', 'pre');
  expect(realErrors(errors)).toEqual([]);
  await context.close();
});

test('Sports → « Démarrer » touché deux fois : un seul enregistreur, pas de départ ; puis le compte à rebours et la course', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  const go = page.locator('#spCourse [data-act="start"]');
  const rl = page.locator('.rl');
  // deux touchers coup sur coup au même endroit : le second tombe sur l'enregistreur déjà ouvert, sans rien lancer
  const g = await go.boundingBox();
  await page.mouse.dblclick(g.x + g.width / 2, g.y + g.height / 2);
  await page.clock.runFor(300);
  await expect(rl).toHaveCount(1);
  await expect(rl).toHaveAttribute('data-mode', 'pre');
  // même deux clics envoyés au bouton lui-même : toujours un seul
  await rl.locator('[data-a="close"]').click();
  await page.clock.runFor(600);
  await expect(rl).toHaveCount(0);
  await go.evaluate((b) => { b.click(); b.click(); });
  await page.clock.runFor(300);
  await expect(rl).toHaveCount(1);
  await expect(rl).toHaveAttribute('data-mode', 'pre');
  // le départ : compte à rebours (touché pour partir tout de suite), puis la course
  await page.clock.runFor(1500);
  await rl.locator('[data-a="start"]').click();
  await expect(rl).toHaveAttribute('data-mode', 'count');
  await rl.locator('.rl-count').click();
  await expect(rl).toHaveAttribute('data-mode', 'run');
  await expect(rl).toHaveCount(1);
  expect(realErrors(errors)).toEqual([]);
  await context.close();
});
