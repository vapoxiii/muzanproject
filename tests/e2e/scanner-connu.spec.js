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
  expect(JSON.parse(kv.find((r) => r.k === 'foodlog').v)['2026-10-21']).toContainEqual({ fid: 'c1760000000002', q: 2, s: { pdj: 2 } });
  expect(errors).toEqual([]);
  await context.close();
});

test('le même produit scanné sur deux téléphones hors connexion : un seul aliment après la synchro', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await offlineThirdParties(context, srv.url);
  const data = buildData();
  // ce que la synchro réunit : un aliment « pour 100 g » de chaque téléphone, même code, mêmes valeurs
  const lib = JSON.parse(data.foodlib), log = JSON.parse(data.foodlog);
  const A = { id: 'c1765000000001', n: 'Skyr vanille', k: 72, p: 9, g: 8.1, l: 0.2, u: '100 g', bc: '3033490004750' };
  lib.push(A, { ...A, id: 'c1765000000002', fav: 1 });
  log['2026-10-20'].push({ fid: A.id, q: 1.5 }, { fid: 'c1765000000002', q: 1 });
  data.foodlib = JSON.stringify(lib); data.foodlog = JSON.stringify(log);
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  await page.click('#openpick');
  await page.fill('#foodsearch', 'skyr vanille');
  await expect(page.locator('#foodresults .frn')).toHaveCount(1);
  await page.click('#pickclose');
  await page.locator('#daypills .pill').nth(1).click();                      // hier : une seule ligne, 250 g
  const row = page.locator('#meallog .ml', { hasText: 'Skyr vanille' });
  await expect(row).toHaveCount(1);
  await expect(row.locator('.mq')).toHaveText('250\u00a0g');
  await expect(row.locator('.mk')).toHaveText('180 kcal');
  const kv = (await readIDB(page)).kv, lib2 = JSON.parse(kv.find((r) => r.k === 'foodlib').v);
  expect(lib2.find((f) => f.id === A.id)).toMatchObject({ fav: 1 });
  expect(lib2.find((f) => f.id === 'c1765000000002')).toMatchObject({ old: 1, of: A.id });
  expect(errors).toEqual([]);
  await context.close();
});

test('un aliment du repas décrit, scanné : le produit se note tel quel, avec la quantité scannée', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] });
  await offlineThirdParties(context, srv.url);
  await context.route('https://world.openfoodfacts.org/**', (r) => r.abort());
  const reply = { nom: 'Skyr du matin', aliments: [{ n: 'Skyr aux myrtilles', donne: true, q: 'Quelle quantité de skyr ?',
    options: [{ l: '100 g', k: 80, p: 10, gluc: 6, lip: 0.2 }, { l: '150 g', k: 120, p: 15, gluc: 9, lip: 0.3 }, { l: '200 g', k: 160, p: 20, gluc: 12, lip: 0.4 }] }] };
  await context.route('https://api.anthropic.com/v1/messages', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn' }) }));
  const data = buildData();
  data['ai:key'] = 'sk-ant-test';
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  await page.click('#aibtn');
  await page.fill('#aitext', 'un skyr aux myrtilles');
  await page.click('#aigo');
  await expect(page.locator('.plate-t')).toHaveText('1 aliment compris');
  await page.locator('#aistep2 .pi .scanbtn', { hasText: 'Scanner le produit' }).click();
  await expect(page.locator('#scanmsg')).toHaveText('Déjà dans tes aliments', { timeout: 20000 });
  await page.fill('#scanqty', '300');
  await page.click('#scanAdd');
  await expect(page.locator('#aistep2 .ai-scan-n')).toHaveText('Skyr myrtilles (300 g)');
  await page.locator('#aistep2 > .aibtn').click();
  await expect(page.locator('#aimodal')).toBeHidden();
  const row = page.locator('#meallog .ml', { hasText: 'Skyr myrtilles' });
  await expect(row.locator('.mk')).toHaveText('240 kcal');
  const kv = (await readIDB(page)).kv;
  expect(JSON.parse(kv.find((r) => r.k === 'foodlog').v)['2026-10-21']).toContainEqual({ fid: 'c1760000000002', q: 2, s: { pdj: 2 } });
  expect(JSON.parse(kv.find((r) => r.k === 'foodlib').v).filter((f) => f.bc === CODE)).toHaveLength(1);   // pas de doublon
  expect(errors).toEqual([]);
  await context.close();
});
