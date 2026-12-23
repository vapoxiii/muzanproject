// Lot 4, étape 3 : les regroupements. Sports et « Démarrer une course » dans Training ; Mesures et Photos dans
// Progression (quatre onglets). Les anciens accès (roue, Mon univers) mènent aux mêmes écrans, rangés sous
// leur onglet ; le retour du téléphone suit la pile (un onglet remplace, un lien empile).
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, collectErrors, settle, showView } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

async function open(browser, { w = 390, h = 844 } = {}) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url);
  await context.route('https://tiles.openfreemap.org/**', (r) => r.abort());   // la carte de la course, hors ligne
  await seedLocalStorage(context, buildData());
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  return { context, page, errors };
}
const current = (page) => page.locator('#mainnav .nv[aria-current="page"]');
const view = (page) => page.evaluate(() => document.documentElement.getAttribute('data-view'));

test('Training : Sports et « Démarrer une course » à côté de Chrono et Programme ; Sports a son retour', async ({ browser }) => {
  for (const w of [390, 360]) {
    const { context, page, errors } = await open(browser, { w });
    await page.click('#mainnav .nv[data-tab="training"]');
    const sp = page.locator('#spOpen'), run = page.locator('#runOpen');
    await expect(sp).toBeVisible();
    await expect(run).toHaveAttribute('aria-label', 'Démarrer une course');
    for (const b of [sp, run, page.locator('#chronoOpen'), page.locator('#progOpen')]) {
      const r = await b.boundingBox();
      expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(w); expect(r.height).toBeGreaterThanOrEqual(35.5);
    }
    // deux touchers depuis n'importe où : la barre, puis Sports
    await sp.click();
    expect(await view(page)).toBe('sports');
    await expect(current(page)).toHaveAttribute('data-tab', 'training');
    await page.click('#spUp');
    expect(await view(page)).toBe('training');
    // la course : la préparation du départ s'ouvre par-dessus Training
    await run.click();
    await expect(page.locator('.tr-full[aria-label="Course en direct"]')).toBeVisible();
    await page.goBack();
    await expect(page.locator('.tr-full[aria-label="Course en direct"]')).toHaveCount(0);
    expect(await view(page)).toBe('training');
    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
    await context.close();
  }
});

test('Progression : Rang, Semaines, Mesures, Photos ; un onglet remplace, le retour revient à l’accueil', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await page.click('#mainnav .nv[data-tab="progress"]');
  const tabs = page.locator('#v-progress .sub [role="tab"]');
  await expect(tabs).toHaveText(['Rang', 'Semaines', 'Mesures', 'Photos']);
  await tabs.filter({ hasText: 'Mesures' }).click();
  expect(await view(page)).toBe('body');
  await expect(page.locator('#v-body .vh-t')).toHaveText('Progression');
  await expect(page.locator('#v-body .sub [role="tab"]')).toHaveText(['Rang', 'Semaines', 'Mesures', 'Photos']);
  await expect(page.locator('#bt-corps')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#pp-corps')).toBeVisible();
  await expect(current(page)).toHaveAttribute('data-tab', 'progress');
  await page.locator('#v-body .sub [role="tab"]', { hasText: 'Photos' }).click();
  await expect(page.locator('#pp-photos')).toBeVisible();
  await page.locator('#v-body .sub [role="tab"]', { hasText: 'Semaines' }).click();
  expect(await view(page)).toBe('progress');
  await expect(page.locator('#pt-semaines')).toHaveAttribute('aria-selected', 'true');
  // au clavier : la flèche passe de Semaines à Mesures, le focus suit
  await page.locator('#pt-semaines').focus();
  await page.keyboard.press('ArrowRight');
  expect(await view(page)).toBe('body');
  await expect(page.locator('#bt-corps')).toBeFocused();
  // un onglet remplace : le retour revient à l'accueil
  await page.goBack();
  await expect.poll(() => view(page)).toBe('home');
  // la roue (Corps) mène toujours aux mesures, rangées sous Progression
  await showView(page, 'body');
  expect(await view(page)).toBe('body');
  await expect(current(page)).toHaveAttribute('data-tab', 'progress');
  expect(errors).toEqual([]);
  await context.close();
});
