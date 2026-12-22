// Scanner, produit inconnu (lot 5) : Open Food Facts ne le connaît pas, ou ne répond pas. Le parcours ne bloque
// pas : on saisit les valeurs de l'emballage (pour 100 g) et la quantité mangée ; l'aliment garde son code et
// revient au scan suivant, sans réseau.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, showSub, collectErrors, settle, readIDB, barcodeVideo, contrast } from './helpers.js';

const CODE = '2000000000008';
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + barcodeVideo(CODE)] } });

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

async function open(browser, route, theme = 'light') {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] });
  await offlineThirdParties(context, srv.url);
  const st = { asked: 0 };
  await context.route('https://world.openfoodfacts.org/**', (r) => { st.asked++; return route(r); });
  const data = buildData(); data['grind:theme'] = theme;
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  return { context, page, errors, st };
}

test('produit inconnu : saisie de l’emballage, ajout, puis reconnu sans réseau', async ({ browser }) => {
  const { context, page, errors, st } = await open(browser, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: 0, status_verbose: 'product not found' }) }));
  await page.click('#scanOpen');
  await expect(page.locator('#scanres')).toContainText('Produit inconnu d’Open Food Facts (' + CODE + ')', { timeout: 20000 });
  expect(st.asked).toBe(1);
  // les calories manquent : un message, rien n'est ajouté
  await page.fill('#smN', 'Granola maison');
  await page.click('#scanAdd');
  await expect(page.locator('#smErr')).toHaveText('Les calories pour 100 g : un nombre entre 0 et 950.');
  await page.fill('#smK', '450');
  await page.fill('#smP', '9');
  await page.fill('#smG', '60,5');
  await page.fill('#smL', '18');
  await page.fill('#scanqty', '60');
  await page.click('#scanAdd');
  await expect(page.locator('#scanner')).toBeHidden();
  const row = page.locator('#meallog .ml', { hasText: 'Granola maison' });
  await expect(row.locator('.mq')).toHaveText('60\u00a0g');
  await expect(row.locator('.mk')).toHaveText('270 kcal');
  await expect(row.locator('.mmc')).toHaveText('P 5 · G 36 · L 11');
  const lib = JSON.parse((await readIDB(page)).kv.find((r) => r.k === 'foodlib').v);
  expect(lib.filter((f) => f.bc === CODE)).toEqual([expect.objectContaining({ n: 'Granola maison', u: '100 g', k: 450, p: 9, g: 60.5, l: 18 })]);

  // le scan suivant : reconnu tout de suite, sans nouvelle demande
  await page.click('#scanOpen');
  await expect(page.locator('.sr-name')).toHaveText('Granola maison', { timeout: 20000 });
  await expect(page.locator('#scanmsg')).toHaveText('Déjà dans tes aliments');
  expect(st.asked).toBe(1);
  await page.click('#scanclose');
  expect(errors).toEqual([]);
  await context.close();
});

test('Open Food Facts ne répond pas : la saisie reste possible', async ({ browser }) => {
  const { context, page, errors } = await open(browser, (r) => r.abort());
  await page.click('#scanOpen');
  await expect(page.locator('#scanres')).toContainText('Open Food Facts ne répond pas', { timeout: 20000 });
  await expect(page.locator('#smK')).toBeVisible();
  await expect(page.locator('#scanAgain')).toHaveText('Scanner un autre produit');
  // (la seule erreur : la demande coupée, celle que le navigateur signale)
  expect(errors.filter((e) => !e.includes('Failed to load resource'))).toEqual([]);
  await context.close();
});

for (const theme of ['light', 'dark']) {
  test(`le scanner se lit dans le thème ${theme === 'dark' ? 'sombre' : 'clair'} ; sa croix se voit`, async ({ browser }) => {
    const { context, page, errors } = await open(browser, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: 0 }) }), theme);
    await page.click('#scanOpen');
    await expect(page.locator('#smK')).toBeVisible({ timeout: 20000 });
    const fails = [];
    for (const [what, loc] of [['titre', '#scanmsg'], ['message', '#scanres .sr-msg'], ['étiquette', '.sr-f span'], ['croix', '#scanclose']]) {
      const m = await contrast(page, page.locator(loc).first());
      const need = m.size >= 24 || (m.size >= 18.66 && m.weight >= 700) ? 3 : 4.5;
      if (m.p10 < need) fails.push(`${what} : ${m.p10.toFixed(2)}:1`);
    }
    expect(fails).toEqual([]);
    expect(errors).toEqual([]);
    await context.close();
  });
}
