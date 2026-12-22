// Socle de navigation (chantier 2, lot 4, étape 1), avec un compte : la fenêtre du compte se ferme au
// retour du téléphone et demande avant de perdre une adresse tapée ; la connexion faite, elle se ferme
// d'elle-même sans laisser de retour qui ne fait rien ; le Social connecté et ses fenêtres suivent la
// même pile (sans compte : tests/e2e/navigation-socle.spec.js).
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { seedLocalStorage, collectErrors, settle } from '../e2e/helpers.js';

const APP = () => process.env.MS_CLOUD_APP;
const STACK = () => process.env.MS_STACK;
const api = async (path, init) => (await fetch(STACK() + path, init)).json();
const EMAIL = 'alex.nav@exemple.fr';

const idx = (page) => page.evaluate(() => (history.state && history.state.grindNav) || 0);
const view = (page) => page.evaluate(() => document.documentElement.dataset.view);
// la partie affichée, et l'entrée de l'historique quand on la connaît (une fenêtre fermée par l'app laisse
// son entrée : le retour suivant fait quand même un vrai pas ; sur l'accueil, toujours 0)
async function at(page, v, i) {
  await expect.poll(() => view(page)).toBe(v);
  if (i !== undefined) await expect.poll(() => idx(page)).toBe(i);
}
// le bouton retour du téléphone, une fois l'historique de l'app stable (voir tests/e2e/navigation-socle.spec.js)
async function back(page) {
  let a = await idx(page);
  for (let n = 0; n < 40; n++) { await page.waitForTimeout(80); const b = await idx(page); if (a === b) break; a = b; }
  await page.goBack();
  await page.waitForTimeout(300);
}
const ask = (page, sel) => page.locator('body > .tr-modal:not(.out) .tr-ask ' + sel);

test('avec un compte : la fenêtre du compte, puis le Social, suivent le retour du téléphone', async ({ browser }) => {
  const d = buildData();
  delete d['ai:key'];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await context.route('https://**', (r) => r.abort());
  await seedLocalStorage(context, d);
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(APP() + '/index.html');
  await settle(page, 1500);

  // le compte, depuis le Profil : rien de tapé, le retour la ferme
  await page.locator('#profBtn').tap();
  await at(page, 'profile', 1);
  const acc = page.locator('#accmodal');
  await page.locator('#accB').tap();
  await expect(acc).toBeVisible();
  await at(page, 'profile', 2);
  await back(page);
  await expect(acc).toBeHidden();
  await at(page, 'profile', 1);

  // une adresse tapée : le retour demande ; « Rester » la garde
  await page.locator('#accB').tap();
  await page.locator('#accEmail').fill(EMAIL);
  await back(page);
  await expect(ask(page, '.ask-t')).toHaveText('Quitter sans enregistrer ?');
  await ask(page, '[data-a="0"]').tap();
  await expect(acc).toBeVisible();
  await expect(page.locator('#accEmail')).toHaveValue(EMAIL);

  // la connexion faite, la fenêtre se ferme d'elle-même et l'historique avec elle
  await page.locator('#accOk').check();
  await page.locator('#accSend').tap();
  await expect(page.locator('#accCode')).toBeVisible();
  const { code } = await api('/__test/outbox?email=' + encodeURIComponent(EMAIL));
  await page.locator('#accCode').fill(code);
  await expect(acc).toBeHidden({ timeout: 20000 });
  await at(page, 'profile');

  // le Social, connecté : son profil à créer (plein écran) ; rien de tapé, le retour le ferme
  await page.locator('#homeBtn').tap();
  await at(page, 'home', 0);
  await page.locator('#hdRen').tap();
  await page.locator('.wh-sl[data-go="social"]').tap();
  await at(page, 'social', 1);
  await expect(page.locator('#soGate')).toContainText('Ton profil social');
  const ed = page.locator('.so-ed');
  await page.locator('#soGate [data-so="create"]').tap();
  await expect(ed).toBeVisible();
  await at(page, 'social', 2);
  await back(page);
  await expect(ed).toHaveCount(0);
  await at(page, 'social', 1);
  // une bio tapée : le retour demande ; « Quitter » ferme sans rien créer
  await page.locator('#soGate [data-so="create"]').tap();
  await ed.locator('#soEdB').fill('Push, pull, legs');
  await back(page);
  await expect(ask(page, '.ask-t')).toHaveText('Quitter sans enregistrer ?');
  await ask(page, '[data-a="1"]').tap();
  await expect(ed).toHaveCount(0);
  await expect(page.locator('#soGate')).toContainText('Ton profil social');
  await at(page, 'social');
  await back(page);
  await at(page, 'home', 0);
  expect(errors).toEqual([]);
  await context.close();
});
