// Captures de la salle de Training, pour le contrôle visuel (pas un test : ignoré sans CAPTURES=1).
//   CAPTURES=1 npx playwright test tests/e2e/zz-salle-shots.spec.js  ->  .tmp/salle-shots/NN-nom.png
// 393 × 759 : la zone utile d'un iPhone 16 dans l'app installée (852 moins la barre d'état et le bas).
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { buildData, FIXED_NOW, weekKey, dayStr } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, settle } from './helpers.js';

test.skip(!process.env.CAPTURES, 'captures seulement sur demande (CAPTURES=1)');
let srv; test.beforeAll(async () => { srv = await startServer(); }); test.afterAll(async () => { srv && srv.server.close(); });
const OUT = '.tmp/salle-shots/';
const at = (h, m = 0) => new Date(FIXED_NOW.getFullYear(), FIXED_NOW.getMonth(), FIXED_NOW.getDate(), h, m);
function withLogs() {
  const data = buildData();
  const add = (off, log) => { const w = JSON.parse(data[weekKey(off)]); w.log = log; data[weekKey(off)] = JSON.stringify(w); };
  add(-2, { 'hautA-1': { x: 'dc-halteres', d: dayStr(-15), s: [{ w: 26, r: 10 }, { w: 26, r: 9 }] }, 'basA-1': { x: 'squat', d: dayStr(-14), s: [{ w: 80, r: 8 }] } });
  add(-1, { 'hautB-1': { x: 'di-halteres', d: dayStr(-6), s: [{ w: 22, r: 12 }, { w: 22, r: 12 }, { w: 22, r: 12 }] } });
  add(0, { 'hautA-1': { x: 'dc-halteres', d: dayStr(-2), s: [{ w: 28, r: 8 }, { w: 28, r: 8 }] } });
  return data;
}
async function open(browser, size, when) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url); await seedLocalStorage(context, withLogs());
  const page = await context.newPage(); await page.clock.setFixedTime(when);
  await page.goto(srv.url + '/index.html'); await settle(page, 1800);
  await showView(page, 'training'); await settle(page, 900);
  return { context, page };
}

test('planche : la salle', async ({ browser }) => {
  test.setTimeout(240_000);
  mkdirSync(OUT, { recursive: true });
  const IP = { width: 393, height: 759 };
  for (const [n, h] of [['01-jour', at(10, 24)], ['02-coucher', at(18, 5)], ['03-nuit', at(21, 40)]]) {
    const { context, page } = await open(browser, IP, h);
    await page.screenshot({ path: OUT + n + '.png' });
    if (n === '01-jour') {
      await page.locator('#trGo').click(); await settle(page, 900); await page.screenshot({ path: OUT + '04-seances.png' });
      await page.locator('#slBoard').click(); await expect(page.locator('.wb-sheet')).toBeVisible(); await settle(page, 700);
      await page.screenshot({ path: OUT + '05-objectifs-records.png' });
    }
    await context.close();
  }
  for (const [n, size] of [['06-390x844', { width: 390, height: 844 }], ['07-petit-375x667', { width: 375, height: 667 }], ['08-large-1024x768', { width: 1024, height: 768 }]]) {
    const { context, page } = await open(browser, size, at(10, 24));
    await page.screenshot({ path: OUT + n + '.png' });
    await context.close();
  }
});
