// Mes repas (lot 5) : la quantité en clair et la quantité précise (grammes ou portions), la recherche de
// « Ajouter un aliment » (favoris et habitudes d'abord, sans accents), retirer un aliment de sa liste sans
// effacer les jours où il a été mangé, et minuit l'app ouverte.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, showSub, collectErrors, settle, readIDB } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

const TODAY = '2026-10-21', YESTERDAY = '2026-10-20';
async function open(browser, { data = buildData(), now = FIXED_NOW } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url);
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  await page.clock.setFixedTime(now);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  return { context, page, errors };
}
const stored = async (page, k) => { const r = (await readIDB(page)).kv.find((x) => x.k === k); return r && r.v != null ? JSON.parse(r.v) : null; };
const row = (page, name) => page.locator('#meallog .ml', { hasText: name });

test('les grammes en clair, et la quantité précise en grammes ou en portions', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await expect(row(page, 'Flocons').locator('.mq')).toHaveText('40\u00a0g');
  await expect(row(page, 'Whey').locator('.mq')).toHaveText('30\u00a0g');
  await expect(row(page, 'Bowl poulet riz').locator('.mq')).toHaveCount(0);   // compté en portions : le nombre suffit

  // les flocons (portion de 40 g) : quantités toutes faites, puis 55 g tapés
  await row(page, 'Flocons').locator('.qv').click();
  const sh = page.locator('.qt-sheet');
  await expect(sh.locator('#qtIn')).toHaveValue('40');
  await expect(sh.locator('.sr-chips button')).toHaveText(['20\u00a0g', '40\u00a0g', '60\u00a0g', '80\u00a0g']);
  await sh.locator('.sr-chips button', { hasText: '60' }).click();
  await expect(sh.locator('#qtIn')).toHaveValue('60');
  await expect(sh.locator('[data-v="k"]')).toHaveText('225');
  await sh.locator('#qtIn').fill('55');
  await expect(sh.locator('[data-v="k"]')).toHaveText('206');
  await sh.locator('[data-k="ok"]').click();
  await expect(sh).toHaveCount(0);
  await expect(row(page, 'Flocons').locator('.mq')).toHaveText('55\u00a0g');
  await expect(row(page, 'Flocons').locator('.mk')).toHaveText('206 kcal');
  expect((await stored(page, 'foodlog'))[TODAY]).toContainEqual({ fid: 'f8', q: 1.375 });
  // le total du jour suit : 206,25 + 120 + 620
  await expect(page.locator('#caleaten')).toHaveText('946 mangées');

  // une saisie impossible : un message, rien ne change
  await row(page, 'Flocons').locator('.qv').click();
  await sh.locator('#qtIn').fill('0');
  await sh.locator('[data-k="ok"]').click();
  await expect(sh.locator('.qt-err')).toBeVisible();
  await sh.locator('[data-k="x"]').click();
  expect((await stored(page, 'foodlog'))[TODAY]).toContainEqual({ fid: 'f8', q: 1.375 });

  // un repas sans grammes : en portions
  await row(page, 'Bowl poulet riz').locator('.qv').click();
  await expect(sh.locator('.sr-qi span')).toHaveText('portion(s)');
  await sh.locator('#qtIn').fill('0,5');
  await sh.locator('#qtIn').press('Enter');
  await expect(row(page, 'Bowl poulet riz').locator('.qv span')).toHaveText('0,5');
  await expect(row(page, 'Bowl poulet riz').locator('.mk')).toHaveText('310 kcal');
  // − et + font au moins 36 × 44 px (32 × 36 avant)
  const b = await row(page, 'Whey').locator('[data-a="p"]').boundingBox();
  expect(b.width).toBeGreaterThanOrEqual(36); expect(b.height).toBeGreaterThanOrEqual(44);
  expect(errors).toEqual([]);
  await context.close();
});

test('ajouter un aliment : favoris et habitudes d’abord, recherche sans accents, sans les repas IA ponctuels', async ({ browser }) => {
  const data = buildData();
  const lib = JSON.parse(data.foodlib || '[]');
  const log = JSON.parse(data.foodlog);
  // (les données de test passent par le stockage local : foodlib et foodlog sont des chaînes)
  data.foodlib = JSON.stringify([...(lib.length ? lib : []), { id: 'tmp1760000000003', n: 'Mon assiette du midi', k: 540, p: 30, g: 50, l: 20, u: '1 portion' }]);
  log['2026-10-19'] = [{ fid: 'tmp1760000000003', q: 1 }];
  data.foodlog = JSON.stringify(log);
  const { context, page, errors } = await open(browser, { data });
  await page.click('#openpick');
  const names = () => page.locator('#foodresults .frn').evaluateAll((els) => els.map((e) => e.firstChild.textContent));
  // les plus notés ces 30 jours d'abord (poulet et riz, deux fois hier), puis les autres habitudes et favoris
  const first = await names();
  expect(first.slice(0, 2)).toEqual(['Blanc de poulet', 'Riz cuit']);
  expect(first).toContain('Bowl poulet riz');
  expect(first).not.toContain('Mon assiette du midi');
  await page.fill('#foodsearch', 'oeuf');
  await expect.poll(names).toEqual(['Œuf']);
  await page.fill('#foodsearch', 'pates');
  await expect.poll(names).toEqual(['Pâtes cuites']);
  await page.fill('#foodsearch', 'poulet blanc');
  await expect.poll(names).toEqual(['Blanc de poulet']);
  await page.fill('#foodsearch', 'assiette');
  await expect(page.locator('#foodresults')).toContainText('Aucun résultat');
  expect(errors).toEqual([]);
  await context.close();
});

test('retirer un aliment de sa liste : les jours où il a été mangé gardent leurs calories ; annuler', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await page.click('#openpick');
  await page.click('#managetgl');
  const mg = (n) => page.locator('#managelist .mgr', { hasText: n });
  // jamais noté : il part
  await mg('Pomme de terre cuite').locator('[aria-label="Supprimer"]').click();
  await expect(page.locator('#trUndo')).toContainText('Aliment retiré de ta liste');
  await expect.poll(async () => (await stored(page, 'foodlib')).some((f) => f.id === 'f23')).toBe(false);
  // annuler : il revient
  await page.locator('#trUndo button').click();
  await expect.poll(async () => (await stored(page, 'foodlib')).some((f) => f.id === 'f23')).toBe(true);
  // noté hier (2 × 100 g) : caché de la liste, mais gardé pour hier
  await mg('Blanc de poulet').locator('[aria-label="Supprimer"]').click();
  await expect(mg('Blanc de poulet')).toHaveCount(0);
  await expect.poll(async () => (await stored(page, 'foodlib')).find((f) => f.id === 'f4')).toMatchObject({ old: 1 });
  await page.fill('#foodsearch', 'poulet');
  await expect(page.locator('#foodresults .frn')).toHaveCount(1);          // le bowl seulement
  await page.click('#pickclose');
  await page.locator('#daypills .pill').nth(1).click();                      // mardi, hier
  await expect(page.locator('#mealday')).toHaveText('Repas du mardi 20 octobre');
  await expect(row(page, 'Blanc de poulet').locator('.mk')).toHaveText('330 kcal');
  await expect(page.locator('#dtot')).toContainText('710 kcal');
  expect((await stored(page, 'foodlog'))[YESTERDAY]).toContainEqual({ fid: 'f4', q: 2 });
  expect(errors).toEqual([]);
  await context.close();
});

test('minuit, l’app ouverte : Mes repas passe au nouveau jour ; un autre jour choisi reste choisi', async ({ browser }) => {
  const { context, page, errors } = await open(browser, { now: new Date('2026-10-21T23:58:00+02:00') });
  await expect(page.locator('#mealday')).toHaveText('Repas d’aujourd’hui');
  await page.clock.setFixedTime(new Date('2026-10-22T00:02:00+02:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('#mealday')).toHaveText('Repas d’aujourd’hui');
  await expect(page.locator('#daypills .pill.sel')).toHaveClass(/today/);
  await expect(page.locator('#meallog')).toContainText('Rien de noté pour ce jour');
  // un repas ajouté maintenant tombe sur jeudi, pas sur mercredi
  await page.click('#openpick');
  await page.fill('#foodsearch', 'skyr nature');
  await page.locator('#foodresults .fr').first().click();
  await page.click('#pickclose');
  const log = await stored(page, 'foodlog');
  expect(log['2026-10-22']).toEqual([{ fid: 'f1', q: 1 }]);
  expect(log[TODAY]).toHaveLength(3);

  // lundi choisi à la main avant minuit : il reste choisi
  await page.locator('#daypills .pill').nth(0).click();
  await page.clock.setFixedTime(new Date('2026-10-23T00:01:00+02:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('#mealday')).toHaveText('Repas du lundi 19 octobre');
  expect(errors).toEqual([]);
  await context.close();
});

test('petit écran (360 px) : kcal et macros de chaque repas lisibles en entier', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url);
  await seedLocalStorage(context, buildData());
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  for (const d of [2, 1]) {
    await page.locator('#daypills .pill').nth(d).click();
    const cut = await page.evaluate(() => [...document.querySelectorAll('#meallog .ml')].filter((r) => { const m = r.querySelector('.mm'); return m.scrollWidth > m.clientWidth + 1; }).map((r) => r.querySelector('.mn').textContent));
    expect(cut).toEqual([]);
  }
  expect(errors).toEqual([]);
  await context.close();
});
