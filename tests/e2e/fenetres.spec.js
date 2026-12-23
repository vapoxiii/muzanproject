// Lot 4, étape 5 : les anciennes fenêtres se ferment comme celles de la pile : ✕, Échap, un toucher à côté
// (les feuilles). Échap fait comme le retour du téléphone : la fenêtre du dessus d'abord, et on demande avant
// de perdre une analyse ou une saisie.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, showSub, collectErrors, settle } from './helpers.js';
import { PLATE } from '../fixtures/ai-plate.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

async function open(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await offlineThirdParties(context, srv.url);
  await context.route('https://api.anthropic.com/v1/messages', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(PLATE) }], stop_reason: 'end_turn' }) }));
  const data = buildData();
  data['ai:key'] = 'sk-ant-test';
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  return { context, page, errors };
}
const ask = (page) => page.locator('.tr-ask');

test('analyse IA : Échap ferme ; une analyse en cours demande, au clavier comme à côté ; une feuille au-dessus d’abord', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  const ai = page.locator('#aimodal');
  await page.click('#aibtn');
  await expect(ai).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ai).toBeHidden();
  // une analyse : Échap demande ; « Rester » la garde
  await page.click('#aibtn');
  await page.fill('#aitext', 'poulet riz brocolis');
  await page.click('#aigo');
  await expect(page.locator('.plate-t')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ask(page).locator('.ask-t')).toHaveText('Quitter sans ajouter ce repas ?');
  await ask(page).locator('[data-a="0"]').click();
  await expect(ai).toBeVisible();
  // une feuille par-dessus (un oubli, depuis Mes aliments) : Échap ne ferme qu'elle
  await page.locator('#aistep2 .ai-add').click();
  await expect(page.locator('.pk-sheet')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.pk-sheet')).toHaveCount(0);
  await expect(ai).toBeVisible();
  // un toucher à côté : la même question ; « Quitter » ferme
  await page.mouse.click(195, 12);
  await expect(ask(page).locator('.ask-t')).toHaveText('Quitter sans ajouter ce repas ?');
  await ask(page).locator('[data-a="1"]').click();
  await expect(ai).toBeHidden();
  expect(errors).toEqual([]);
  await context.close();
});

test('clé IA, ajout d’aliment, photo agrandie, scanner : Échap ferme ; une saisie demande avant', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  // la clé : une saisie en cours demande
  await showView(page, 'profile');
  await page.click('#pfAiB');
  await expect(page.locator('#keymodal')).toBeVisible();
  await page.fill('#keyin', 'sk-ant-nouvelle');
  await page.keyboard.press('Escape');
  await expect(ask(page).locator('.ask-t')).toHaveText('Quitter sans enregistrer ?');
  await ask(page).locator('[data-a="1"]').click();
  await expect(page.locator('#keymodal')).toBeHidden();
  // l'ajout d'aliment : Échap, et un toucher à côté
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  await page.click('#openpick');
  await page.keyboard.press('Escape');
  await expect(page.locator('#picker')).toBeHidden();
  await page.click('#openpick');
  await page.mouse.click(195, 12);
  await expect(page.locator('#picker')).toBeHidden();
  // la photo agrandie
  await showView(page, 'body');
  await showSub(page, 'body', 'photos');
  await page.locator('#photogrid img').first().click();
  await expect(page.locator('#lightbox')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#lightbox')).toBeHidden();
  // le scanner (sans caméra ici) : Échap le ferme
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  await page.click('#scanOpen');
  await expect(page.locator('#scanner')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#scanner')).toBeHidden();
  expect(errors.filter((e) => !/getUserMedia|NotAllowed|Permission|camera|caméra/i.test(e))).toEqual([]);
  await context.close();
});
