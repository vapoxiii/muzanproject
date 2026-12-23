// Lot 5, avec un compte : une quantité précise, un aliment retiré de sa liste et un aliment ajouté deux fois
// partent en ligne et arrivent sur un second téléphone, sans doublon ; les jours passés gardent leurs calories.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW, dayStr } from '../fixtures/data-v1.js';
import { seedLocalStorage, showView, showSub, collectErrors, settle, skipIntro } from '../e2e/helpers.js';

const APP = () => process.env.MS_CLOUD_APP;
const STACK = () => process.env.MS_STACK;
const EMAIL = 'lou.repas@exemple.fr';
const api = async (path, init) => (await fetch(STACK() + path, init)).json();
async function online(k) {
  const r = (await api('/__test/kv?email=' + encodeURIComponent(EMAIL))).find((x) => x.key === k);
  return r ? JSON.parse(r.value) : null;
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

test('quantité précise, aliment retiré, aliment ajouté deux fois : en ligne et sur un autre téléphone, sans doublon', async ({ browser }) => {
  const d = buildData();
  delete d['ai:key'];
  const A = await phone(browser, d);
  const p = A.page;
  await showView(p, 'profile');
  await p.click('#accB');
  await enterCode(p);
  await expect(p.locator('#accmodal')).toBeHidden({ timeout: 20000 });
  await expect.poll(async () => ((await online('foodlog')) || {})[dayStr(0)]?.length, POLL).toBe(3);

  await showView(p, 'nutrition');
  await showSub(p, 'nutrition', 'repas');
  // 55 g de flocons
  await p.locator('#meallog .ml', { hasText: 'Flocons' }).locator('.qv').click();
  await p.locator('.qt-sheet #qtIn').fill('55');
  await p.locator('.qt-sheet [data-k="ok"]').click();
  // le skyr, ajouté deux fois : une seule ligne, deux portions
  await p.click('#openpick');
  await p.fill('#foodsearch', 'skyr nature');
  await p.locator('#foodresults .fr').first().click();
  await p.locator('#foodresults .fr').first().click();
  // le poulet, mangé hier, retiré de la liste
  await p.click('#managetgl');
  await p.locator('#managelist .mgr', { hasText: 'Blanc de poulet' }).locator('[aria-label="Supprimer"]').click();
  await p.click('#pickclose');

  await expect.poll(async () => ((await online('foodlog')) || {})[dayStr(0)], POLL)
    .toEqual([{ fid: 'f8', q: 1.375 }, { fid: 'f12', q: 1 }, { fid: 'c1760000000001', q: 1 }, { fid: 'f1', q: 2, s: { pdj: 2 } }]);   // au petit-déjeuner (10 h)
  await expect.poll(async () => ((await online('foodlib')) || []).find((f) => f.id === 'f4'), POLL).toMatchObject({ old: 1 });
  expect((await online('foodlog'))[dayStr(-1)]).toContainEqual({ fid: 'f4', q: 2 });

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
  await showSub(q, 'nutrition', 'repas');
  const rows = q.locator('#meallog .ml');
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({ hasText: 'Flocons' }).locator('.mq')).toHaveText('55\u00a0g');
  await expect(rows.filter({ hasText: 'Skyr nature' }).locator('.qv span')).toHaveText('2');
  await q.click('#openpick');
  await q.fill('#foodsearch', 'poulet');
  await expect(q.locator('#foodresults .frn')).toHaveCount(1);         // le bowl seulement
  await q.click('#pickclose');
  await q.locator('#daypills .pill').nth(1).click();
  await expect(rows.filter({ hasText: 'Blanc de poulet' }).locator('.mk')).toHaveText('330 kcal');
  expect(A.errors).toEqual([]);
  expect(B.errors).toEqual([]);
  await A.context.close();
  await B.context.close();
});
