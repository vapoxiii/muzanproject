// Scanner, produit déjà dans Mes aliments (lot 5) : le « Skyr myrtilles » des données de test a déjà été scanné
// (code 3017620422003, ancien aliment « · 150 g »). Il revient sans réseau, et la quantité choisie s'ajoute au
// même aliment : pas de doublon dans Mes aliments.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, showSub, collectErrors, settle, readIDB, barcodeVideo } from './helpers.js';

const CODE = '3017620422003';
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + barcodeVideo(CODE)] } });

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

test('un produit déjà scanné : sans réseau, sans doublon, la quantité choisie', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] });
  await offlineThirdParties(context, srv.url);
  let asked = 0;
  await context.route('https://world.openfoodfacts.org/**', (r) => { asked++; return r.abort(); });
  await seedLocalStorage(context, buildData());
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  const lib0 = JSON.parse((await readIDB(page)).kv.find((r) => r.k === 'foodlib').v);
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');

  await page.click('#scanOpen');
  await expect(page.locator('.sr-name')).toHaveText('Skyr myrtilles', { timeout: 20000 });
  await expect(page.locator('#scanmsg')).toHaveText('Déjà dans tes aliments');
  await expect(page.locator('.sr-per')).toHaveText('80 kcal pour 100 g');
  await expect(page.locator('#scanqty')).toHaveValue('150');            // sa portion d'avant
  await page.fill('#scanqty', '300');
  await expect(page.locator('#srK')).toHaveText('240');
  await page.click('#scanAdd');
  await expect(page.locator('#scanner')).toBeHidden();
  expect(asked).toBe(0);

  const row = page.locator('#meallog .ml', { hasText: 'Skyr myrtilles' });
  await expect(row.locator('.mq')).toHaveText('300\u00a0g');
  await expect(row.locator('.mk')).toHaveText('240 kcal');
  const kv = (await readIDB(page)).kv;
  const lib = JSON.parse(kv.find((r) => r.k === 'foodlib').v);
  expect(lib).toHaveLength(lib0.length);
  expect(JSON.parse(kv.find((r) => r.k === 'foodlog').v)['2026-10-21']).toContainEqual({ fid: 'c1760000000002', q: 2 });
  expect(errors).toEqual([]);
  await context.close();
});
