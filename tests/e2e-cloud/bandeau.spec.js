// Lot 4, étape 5 : le bandeau « Nouvelles données reçues d'un autre appareil » s'affiche aussi sur le téléphone
// qui vient de se connecter depuis le Profil (avant : seulement au lancement suivant), et, par-dessus un écran
// plein écran, il passe sous sa barre du haut : son Retour reste visible et touchable.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { seedLocalStorage, showView, collectErrors, settle, skipIntro } from '../e2e/helpers.js';

const APP = () => process.env.MS_CLOUD_APP;
const STACK = () => process.env.MS_STACK;
const EMAIL = 'alex.bandeau@exemple.fr';
const api = async (path, init) => (await fetch(STACK() + path, init)).json();
async function online(k) {
  const r = (await api('/__test/kv?email=' + encodeURIComponent(EMAIL))).find((x) => x.key === k);
  return r ? JSON.parse(r.value) : null;
}
const POLL = { timeout: 15000 };
async function phone(browser, { seed } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route('https://**', (r) => r.abort());
  await skipIntro(context);
  if (seed) await seedLocalStorage(context, seed);
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(APP() + '/index.html');
  await settle(page, 1500);
  return { context, page, errors };
}
async function enterCode(page) {
  await page.fill('#accEmail', EMAIL);
  await page.check('#accOk');
  await page.click('#accSend');
  await expect(page.locator('#accCode')).toBeVisible();
  const { code } = await api('/__test/outbox?email=' + encodeURIComponent(EMAIL));
  await page.fill('#accCode', code);
}

test('connecté depuis le Profil : le bandeau arrive sans relancer ; sous la barre du haut d’un écran plein écran', async ({ browser }) => {
  const d = buildData();
  delete d['ai:key'];
  const A = await phone(browser, { seed: d });
  await showView(A.page, 'profile');
  await A.page.click('#accB');
  await enterCode(A.page);
  await expect(A.page.locator('#accmodal')).toBeHidden({ timeout: 20000 });
  await expect.poll(async () => (await online('profile') || {}).firstName, POLL).toBe('Alex');

  // B : un autre téléphone sur le même compte, qui change le prénom
  const B = await phone(browser);
  await B.page.click('#oqAlt');
  await B.page.evaluate(() => { window.__avant = 1; });
  await enterCode(B.page);
  await B.page.waitForFunction(() => !window.__avant && document.readyState === 'complete', null, { timeout: 20000 });
  await settle(B.page, 1500);
  await showView(B.page, 'profile');
  await B.page.click('#pfAvB');
  await B.page.locator('.mprof [data-f="firstName"]').click();
  await B.page.locator('.tr-modal .sheet input').last().fill('Sam');
  await B.page.locator('.tr-modal .sheet input').last().press('Enter');
  await expect.poll(async () => (await online('profile')).firstName, POLL).toBe('Sam');

  // A, sans relancer, dans « Mon profil » (plein écran) : il synchronise, le bandeau s'affiche sous la barre
  await A.page.click('#pfAvB');
  await expect(A.page.locator('.mprof')).toBeVisible();
  await A.page.evaluate(() => document.getElementById('accSyncB').click());
  const banner = A.page.locator('#syncBanner');
  await expect(banner).toBeVisible(POLL);
  const bar = await A.page.locator('.mprof .pe-top').boundingBox(), bb = await banner.boundingBox();
  expect(bb.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
  await A.page.locator('.mprof .pe-back').click();                 // le Retour de la fiche reste touchable
  await expect(A.page.locator('.mprof')).toHaveCount(0);
  // « Actualiser » : les données reçues s'affichent
  await A.page.evaluate(() => { window.__avant = 1; });
  await banner.locator('button').first().click();
  await A.page.waitForFunction(() => !window.__avant && document.readyState === 'complete', null, { timeout: 20000 });
  await settle(A.page, 1500);
  await showView(A.page, 'profile');
  await A.page.click('#pfAvB');
  await expect(A.page.locator('.mprof .mp-name')).toHaveText('Sam');
  expect(A.errors).toEqual([]);
  expect(B.errors).toEqual([]);
  await A.context.close();
  await B.context.close();
});
