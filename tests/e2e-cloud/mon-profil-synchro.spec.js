// Chantier 2, lot 2 (R1), avec un compte : la fiche « Mon profil » sur deux téléphones. Elle écrit les mêmes clés
// qu'avant (profile, bodylog, coach), donc la même synchronisation : deux réponses différentes, modifiées chacune
// sur un téléphone, sont gardées toutes les deux ; la même réponse modifiée des deux côtés garde la plus récente.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW, dayStr } from '../fixtures/data-v1.js';
import { seedLocalStorage, showView, collectErrors, settle, skipIntro } from '../e2e/helpers.js';

const APP = () => process.env.MS_CLOUD_APP;
const STACK = () => process.env.MS_STACK;
const EMAIL = 'alex.profil@exemple.fr';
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
const value = (page, id) => page.locator(`.mprof [data-row="${id}"] .pf-s`);
const sheet = (page) => page.locator('.tr-modal .sheet').last();
async function openFiche(page) { await showView(page, 'profile'); await page.click('#pfAvB'); await expect(page.locator('.mprof')).toBeVisible(); }
async function closeFiche(page) { await page.locator('.mprof .pe-back').click(); await expect(page.locator('.mprof')).toHaveCount(0); }
// « Nouvelles données reçues d’un autre appareil » : le bandeau (fixe, en haut) se pose sur la barre de la fiche ;
// on le ferme (✕) comme un utilisateur. Ce qui est arrivé reste sur le téléphone.
async function dismissBanner(page) {
  await expect(page.locator('#accSyncS')).toContainText('À jour', POLL);
  const b = page.locator('#syncBanner');
  if (await b.isVisible()) { await b.locator('.ms-banner-x').click(); await expect(b).toBeHidden(); }
}
async function choose(page, id, label) {
  await page.locator(`.mprof [data-f="${id}"]`).click();
  await sheet(page).locator('.ch-o').filter({ has: page.locator('.ch-t > b', { hasText: new RegExp('^' + label + '$') }) }).click();
  await sheet(page).getByRole('button', { name: 'Enregistrer' }).click();
  const prop = page.locator('.mp-prop');
  if (await prop.isVisible().catch(() => false)) await prop.getByRole('button', { name: 'Garder mes objectifs' }).click();
  await expect(value(page, id)).toHaveText(label);
}
async function rename(page, name) {
  await page.locator('.mprof [data-f="firstName"]').click();
  await sheet(page).locator('input').fill(name);
  await sheet(page).locator('input').press('Enter');
  await expect(page.locator('.mprof .mp-name')).toHaveText(name);
}
// « Synchroniser », puis on relit : « Actualiser » si le bandeau est là, sinon on rouvre l'app (sur le téléphone
// qui vient de se connecter depuis le Profil, le bandeau ne s'affiche pas avant le prochain lancement)
async function refresh(page) {
  await showView(page, 'profile');
  await page.click('#accSyncB');
  await expect(page.locator('#accSyncS')).toContainText('À jour', POLL);
  await page.evaluate(() => { window.__avant = 1; });
  if (await page.locator('#syncBanner').isVisible()) await page.locator('#syncBanner button').first().click();
  else await page.reload();
  await page.waitForFunction(() => !window.__avant && document.readyState === 'complete');
  await settle(page, 1500);
}

test('deux téléphones : deux réponses différentes sont gardées ; la même réponse garde la plus récente', async ({ browser }) => {
  const d = buildData();
  delete d['ai:key'];
  const A = await phone(browser, { seed: d });
  await showView(A.page, 'profile');
  await A.page.click('#accB');
  await enterCode(A.page);
  await expect(A.page.locator('#accmodal')).toBeHidden({ timeout: 20000 });
  await expect.poll(async () => (await online('profile') || {}).firstName, POLL).toBe('Alex');

  const B = await phone(browser);
  await B.page.click('#oqAlt');
  await B.page.evaluate(() => { window.__avant = 1; });
  await enterCode(B.page);
  await B.page.waitForFunction(() => !window.__avant && document.readyState === 'complete', null, { timeout: 20000 });
  await settle(B.page, 1500);
  await expect(B.page.locator('#onb')).toBeHidden();

  // A : le travail ; B, sans avoir relu : le prénom. En ligne, les deux.
  await openFiche(A.page);
  await choose(A.page, 'job', 'Debout');
  await expect.poll(async () => (await online('profile')).job, POLL).toBe('debout');
  await openFiche(B.page);
  await expect(value(B.page, 'job')).toHaveText('Assis');          // B n'a pas encore relu
  await rename(B.page, 'Sam');
  await expect.poll(async () => { const p = await online('profile'); return [p.firstName, p.job]; }, POLL).toEqual(['Sam', 'debout']);

  // la même réponse des deux côtés : A d'abord, B une minute après : celle de B reste
  await choose(A.page, 'goal', 'Prise de muscle');
  await expect.poll(async () => (await online('profile')).goal, POLL).toBe('prise');
  await B.page.clock.setFixedTime(new Date(FIXED_NOW.getTime() + 60000));
  await choose(B.page, 'goal', 'Forme');
  await expect.poll(async () => (await online('profile')).goal, POLL).toBe('forme');

  // et le poids, sur B : la pesée du jour, en ligne
  await B.page.locator('.mprof [data-f="weight"]').click();
  for (let k = 0; k < 10; k++) await sheet(B.page).locator('.tsl-kn').press('ArrowLeft');
  await sheet(B.page).getByRole('button', { name: 'Enregistrer' }).click();
  const prop = B.page.locator('.mp-prop');
  if (await prop.isVisible().catch(() => false)) await prop.getByRole('button', { name: 'Garder mes objectifs' }).click();
  await expect(value(B.page, 'weight')).toHaveText('75,5 kg · aujourd’hui');
  await expect.poll(async () => ((await online('bodylog')) || []).find((e) => e.d === dayStr(0)).w, POLL).toBe(75.5);
  await expect.poll(async () => (await online('profile')).weight, POLL).toBe(75.5);
  await dismissBanner(B.page);
  await closeFiche(B.page);

  // A relit : tout est là, dans la fiche comme dans Corps
  await dismissBanner(A.page);
  await closeFiche(A.page);
  await refresh(A.page);
  await openFiche(A.page);
  await expect(A.page.locator('.mprof .mp-name')).toHaveText('Sam');
  await expect(value(A.page, 'job')).toHaveText('Debout');
  await expect(value(A.page, 'goal')).toHaveText('Forme');
  await expect(value(A.page, 'weight')).toHaveText('75,5 kg · aujourd’hui');
  // les objectifs n'ont bougé nulle part (« Garder » à chaque fois)
  expect(await online('calbase')).toBe(2350);
  expect((await online('profile')).protein).toBe(155);
  expect(A.errors).toEqual([]);
  expect(B.errors).toEqual([]);
  await A.context.close();
  await B.context.close();
});
