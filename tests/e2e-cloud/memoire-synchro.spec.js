// Lot 5 bis, avec un compte : ce que Ren a retenu (goûts, ce qu'il y a chez soi) part en ligne et arrive sur un
// second téléphone ; ce qu'on y efface disparaît aussi en ligne. L'historique de la conversation, lui, reste local.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { seedLocalStorage, showView, collectErrors, settle, skipIntro } from '../e2e/helpers.js';

const APP = () => process.env.MS_CLOUD_APP;
const STACK = () => process.env.MS_STACK;
const EMAIL = 'noa.memoire@exemple.fr';
const api = async (path, init) => (await fetch(STACK() + path, init)).json();
async function online(k) {
  const r = (await api('/__test/kv?email=' + encodeURIComponent(EMAIL))).find((x) => x.key === k);
  return r && r.value != null ? JSON.parse(r.value) : null;
}
const POLL = { timeout: 15000 };

async function phone(browser, seed) {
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
  await expect(page.locator('#accEmail')).toBeVisible();
  await page.fill('#accEmail', EMAIL);
  await page.check('#accOk');
  await page.click('#accSend');
  await expect(page.locator('#accCode')).toBeVisible();
  const { code } = await api('/__test/outbox?email=' + encodeURIComponent(EMAIL));
  await page.fill('#accCode', code);
}
async function say(page, t) { await page.fill('#rchIn', t); await page.keyboard.press('Enter'); }

test('ce que Ren a retenu suit le compte : sur un second téléphone, et effacé partout', async ({ browser }) => {
  const d = buildData();
  delete d['ai:key'];
  const A = await phone(browser, d);
  const p = A.page;
  await showView(p, 'profile');
  await p.click('#accB');
  await enterCode(p);
  await expect(p.locator('#accmodal')).toBeHidden({ timeout: 20000 });

  // sur le premier téléphone : des goûts et un stock, confirmés
  await showView(p, 'nutrition');
  await p.click('#nhTalk');
  await say(p, 'J’aime le poulet. Je n’aime pas les champignons.');
  await p.locator('.rch .rn-mem [data-rc="mok"]').last().click();
  await say(p, 'J’ai du riz et des œufs chez moi.');
  await p.locator('.rch .rn-mem [data-rc="mok"]').last().click();
  await expect.poll(async () => ((await online('memoire')) || { faits: [] }).faits.map((f) => [f.k, f.n]), POLL).toEqual([['aime', 'Poulet'], ['aimepas', 'Champignons']]);
  await expect.poll(async () => ((await online('memoire')) || { dispo: [] }).dispo.map((x) => x.fid), POLL).toEqual(['f6', 'f3']);
  expect(await online('ren:chat')).toBeNull();                            // la conversation reste sur le téléphone

  // un second téléphone, neuf : « J'ai déjà un compte »
  const B = await phone(browser);
  const q = B.page;
  await expect(q.locator('#onb')).toBeVisible();
  await q.click('#oqAlt');
  await q.evaluate(() => { window.__avant = 1; });
  await enterCode(q);
  await q.waitForFunction(() => !window.__avant && document.readyState === 'complete', null, { timeout: 20000 });
  await settle(q, 1500);
  await showView(q, 'nutrition');
  await q.click('#nhTalk');
  await expect(q.locator('.rch .rch-n')).toHaveText('4');
  // pas l'historique de l'autre téléphone : le mot d'accueil, puis (chantier 6) la proposition de Ren IA, que le
  // consentement se donne sur chaque téléphone
  await expect(q.locator('.rch .rch-m')).toHaveCount(2);
  await expect(q.locator('.rch .rch-m.me')).toHaveCount(0);
  await expect(q.locator('.rch .rch-m').nth(1).locator('.rn-ia')).toBeVisible();
  await q.locator('.rch-mem').click();
  const prefs = q.locator('.rmem .rmem-s').nth(0).locator('.rmem-row');
  await expect(prefs.locator('.rmem-v')).toHaveText(['Poulet', 'Champignons']);
  await expect(q.locator('.rmem .rmem-s').nth(3).locator('.rmem-k')).toHaveText(['Œuf', 'Riz cuit']);
  // effacé ici : effacé en ligne
  await prefs.nth(1).locator('[data-m="del"]').click();
  await expect.poll(async () => (await online('memoire')).faits.map((f) => f.n), POLL).toEqual(['Poulet']);
  expect(A.errors).toEqual([]);
  expect(B.errors).toEqual([]);
  await A.context.close();
  await B.context.close();
});
