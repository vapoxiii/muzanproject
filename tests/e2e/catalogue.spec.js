// Le catalogue d'aliments dans « Chercher » (lot catalogue) : la table Ciqual (ici un échantillon d'essai, servi à
// la place de data/ciqual.json) au fil de la frappe, la fiche du scanner pour la quantité, l'ajout à Mes aliments
// sans doublon ; puis les produits de marque d'Open Food Facts (réponse simulée), et leurs erreurs.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { ROOT, startServer, offlineThirdParties, seedLocalStorage, showView, showSub, collectErrors, settle, readIDB } from './helpers.js';

const ECH = readFileSync(ROOT + 'tests/fixtures/ciqual-echantillon.json', 'utf8');
const stored = async (page, k) => { const r = (await readIDB(page)).kv.find((x) => x.k === k); return r && r.v != null ? JSON.parse(r.v) : null; };
const today = () => { const d = FIXED_NOW; return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

async function open(browser, { off } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await offlineThirdParties(context, srv.url);
  let catalogue = 0;
  await context.route('**/data/ciqual.json', (r) => { catalogue++; return r.fulfill({ contentType: 'application/json', body: ECH }); });
  const asked = [];
  if (off) await context.route('https://fr.openfoodfacts.org/**', (r) => { asked.push(r.request().url()); return off(r); });
  await seedLocalStorage(context, buildData());
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  return { context, page, errors, asked, catalogue: () => catalogue };
}

test('catalogue Ciqual : au fil de la frappe, la fiche du scanner, ajouté à Mes aliments une seule fois', async ({ browser }) => {
  const { context, page, errors, catalogue } = await open(browser);
  const res = page.locator('#foodresults');
  await page.click('#openpick');
  // sans recherche : Mes aliments seulement, et le catalogue n'est pas lu
  await expect(res.locator('.fr-sec')).toHaveCount(0);
  expect(catalogue()).toBe(0);

  await page.fill('#foodsearch', 'sushis');
  await expect(res.locator(':scope > .none').first()).toHaveText('Rien dans Mes aliments.');
  await expect(res.locator('.fr-sec').first()).toContainText('Catalogue');
  await expect(res.locator('.fr-sec').first()).toContainText('Anses · Ciqual essai');
  const row = res.locator('.fr-cat', { hasText: 'Sushi ou maki aux produits de la mer' });
  await expect(row).toHaveCount(1);
  await expect(row.locator('small')).toHaveText('100 g · P 6 · G 27 · L 2');
  await expect(row.locator('.frk')).toHaveText('150 kcal');
  await expect(res.locator('.fr-off')).toHaveText('Chercher « sushis » dans les produits de marque');

  await row.click();
  await expect(page.locator('#scanner')).toBeVisible();
  await expect(page.locator('#scanner')).toHaveAttribute('aria-label', 'Ajouter un aliment');
  await expect(page.locator('.scan-cam')).toBeHidden();
  await expect(page.locator('#scanmsg')).toHaveText('Catalogue Ciqual');
  await expect(page.locator('.sr-name')).toHaveText('Sushi ou maki aux produits de la mer');
  await expect(page.locator('.sr-brand')).toHaveText('Anses, table Ciqual essai');
  await expect(page.locator('.sr-per')).toHaveText('150 kcal pour 100 g');
  await expect(page.locator('#scanqty')).toHaveValue('100');
  await expect(page.locator('#scanAgain')).toHaveText('Revenir à la recherche');
  await page.fill('#scanqty', '250');
  await expect(page.locator('#srK')).toHaveText('375');
  await page.click('#scanAdd');
  await expect(page.locator('#scanner')).toBeHidden();
  // la recherche, restée ouverte, montre l'aliment dans Mes aliments ; le catalogue ne le propose plus
  await expect(page.locator('#picker')).toBeVisible();
  await expect(res.locator('.fr:not(.fr-cat)').first()).toContainText('Sushi ou maki aux produits de la mer');
  await expect(res.locator('.fr-cat', { hasText: 'Sushi ou maki' })).toHaveCount(0);
  await expect(page.locator('#pickTot')).toContainText('Déjà noté');

  const lib = await stored(page, 'foodlib');
  const mine = lib.filter((f) => f.ciq === '25601');
  expect(mine).toHaveLength(1);
  expect(mine[0]).toMatchObject({ n: 'Sushi ou maki aux produits de la mer', k: 150, p: 6, g: 27, l: 2, u: '100 g', fav: 1 });
  expect(mine[0].bc).toBeUndefined();
  const day = (await stored(page, 'foodlog'))[today()];
  expect(day.find((e) => e.fid === mine[0].id)).toMatchObject({ q: 2.5 });

  // « Revenir à la recherche » referme la fiche sans rien noter
  await page.fill('#foodsearch', 'riz complet');
  await res.locator('.fr-cat', { hasText: 'Riz complet, cuit' }).click();
  await page.click('#scanAgain');
  await expect(page.locator('#scanner')).toBeHidden();
  await expect(page.locator('#picker')).toBeVisible();
  expect((await stored(page, 'foodlib')).some((f) => f.ciq === '9230')).toBe(false);

  await page.keyboard.press('Escape');
  await expect(page.locator('#picker')).toBeHidden();
  const meal = page.locator('#meallog .ml', { hasText: 'Sushi ou maki' });
  await expect(meal.locator('.mq')).toHaveText('250\u00a0g');
  await expect(meal.locator('.mk')).toHaveText('375 kcal');
  expect(catalogue()).toBe(1);
  expect(errors).toEqual([]);
  await context.close();
});

test('produits de marque : recherche à la demande, fiche, ajout avec le code-barres ; erreurs dites', async ({ browser }) => {
  let mode = 'ok';
  const PRODUITS = { products: [
    { code: '3256229164833', product_name_fr: 'Sushis saumon, barquette', brands: 'U, Système U', serving_quantity: '138',
      nutriments: { 'energy-kcal_100g': 155, proteins_100g: 6.1, carbohydrates_100g: 26, fat_100g: 2.9 } },
    { code: '3270160727810', product_name: '12 sushis au saumon', brands: 'Picard', nutriments: { 'energy-kcal_100g': 200, proteins_100g: 6 } },
  ] };
  const off = (r) => (mode === 'limite' ? r.fulfill({ status: 429, contentType: 'application/json', body: '{}' })
    : r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(PRODUITS) }));
  const { context, page, errors, asked } = await open(browser, { off });
  const res = page.locator('#foodresults');
  await page.click('#openpick');
  await page.fill('#foodsearch', 'sushi saumon');
  // rien n'est demandé à Open Food Facts avant l'appui
  await expect(res.locator('.fr-off')).toBeVisible();
  expect(asked).toEqual([]);
  await res.locator('.fr-off').click();
  await expect(res.locator('.fr-sec', { hasText: 'Produits de marque' })).toContainText('Open Food Facts');
  const rows = res.locator('.fr-cat', { hasText: 'saumon' });
  await expect(res.locator('.fr-cat', { hasText: 'Sushis saumon, barquette' }).locator('small')).toHaveText('U · 100 g · P 6,1 · G 26 · L 2,9');
  await expect(res.locator('.fr-cat', { hasText: '12 sushis au saumon' }).locator('small')).toHaveText('Picard · 100 g · P 6 · G – · L –');
  await expect(res.locator('.fr-cred')).toContainText('ODbL');
  expect(asked).toHaveLength(1);
  expect(new URL(asked[0]).searchParams.get('search_terms')).toBe('sushi saumon');
  await expect(rows).toHaveCount(2);   // les deux produits (le catalogue n'a pas de « sushi » et « saumon » à la fois)

  await res.locator('.fr-cat', { hasText: 'Sushis saumon, barquette' }).click();
  await expect(page.locator('#scanmsg')).toHaveText('Produit de marque');
  await expect(page.locator('.sr-brand')).toHaveText('U · Open Food Facts');
  await expect(page.locator('#scanqty')).toHaveValue('138');
  await expect(page.locator('#srChips button').first()).toHaveText('1 portion · 138 g');
  await page.click('#scanAdd');
  await expect(page.locator('#scanner')).toBeHidden();
  const lib = await stored(page, 'foodlib');
  expect(lib.filter((f) => f.bc === '3256229164833')).toEqual([expect.objectContaining({ n: 'Sushis saumon, barquette', k: 155, u: '100 g' })]);

  // déjà dans Mes aliments : la même fiche le dit, sans second aliment
  await res.locator('.fr-cat', { hasText: 'Sushis saumon, barquette' }).click();
  await expect(page.locator('#scanmsg')).toHaveText('Déjà dans tes aliments');
  await page.click('#scanAdd');
  expect((await stored(page, 'foodlib')).filter((f) => f.bc === '3256229164833')).toHaveLength(1);

  // trop de recherches d'affilée : le message, et « Réessayer »
  mode = 'limite';
  await page.fill('#foodsearch', 'granola');
  await res.locator('.fr-off').click();
  await expect(res.locator('.fr-err')).toHaveText('Trop de recherches d’affilée : Open Food Facts en accepte 10 par minute. Réessaie dans un instant.');
  mode = 'ok';
  await res.locator('.fr-off', { hasText: 'Réessayer' }).click();
  await expect(res.locator('.fr-sec', { hasText: 'Produits de marque' })).toBeVisible();
  await expect(res.locator('.fr-err')).toHaveCount(0);
  expect(errors.filter((e) => !/429/.test(e))).toEqual([]);
  await context.close();
});
