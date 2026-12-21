// Chantier 2, lot 3 (R2), avec un compte : l'état du jour se lit dans les données synchronisées. Une séance faite
// sur un téléphone change la situation du jour sur l'autre, de la même façon à l'accueil et dans la salle.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW, weekKey } from '../fixtures/data-v1.js';
import { seedLocalStorage, showView, collectErrors, settle, skipIntro, openSession, trainingHub } from '../e2e/helpers.js';

const APP = () => process.env.MS_CLOUD_APP;
const STACK = () => process.env.MS_STACK;
const EMAIL = 'alex.jour@exemple.fr';
const JEUDI = new Date(FIXED_NOW.getTime() + 86400000);
const api = async (path, init) => (await fetch(STACK() + path, init)).json();
async function online(k) {
  const r = (await api('/__test/kv?email=' + encodeURIComponent(EMAIL))).find((x) => x.key === k);
  return r ? JSON.parse(r.value) : null;
}
const POLL = { timeout: 15000 };
const nb = (s) => String(s || '').replace(/[\u00a0\u202f]/g, ' ').trim();

async function phone(browser, { seed } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route('https://**', (r) => r.abort());
  await skipIntro(context);
  if (seed) await seedLocalStorage(context, seed);
  const page = await context.newPage();
  await page.clock.setFixedTime(JEUDI);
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
// l'accueil (phrase de Ren, carte du jour) et la salle (phrase, carte au centre ou du repos)
async function read(page) {
  await showView(page, 'home');
  const txt = async (s) => nb(await page.locator(s).textContent());
  const home = { ren: await txt('#hdSayT'), tile: [await txt('#goalOv'), await txt('#goalT'), await txt('#goalM')] };
  await trainingHub(page);
  const rest = await page.locator('#thRest').isVisible();
  return { ...home, say: await txt('#thSay'), card: rest ? await txt('#thRest .tc-n') : await page.locator('#trCards .tc.cur').getAttribute('data-sid') };
}
// « Synchroniser », puis relire (« Actualiser » si le bandeau est là, sinon rouvrir l'app)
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

const HAUT_B = { ren: 'Haut B aujourd’hui, on y va ?', tile: ['Séance du jour', 'Haut BTirage et bras', '65 min · 9 exercices'], say: 'Aujourd’hui, c’est Haut B : tirage et bras. On y va ?', card: 'hautB' };
const BAS_B = { ren: 'Bas B aujourd’hui, on y va ?', tile: ['Séance proposée', 'Bas BJambes', '45 min · 6 exercices'], say: 'Haut B est déjà faite. Je te propose Bas B : jambes.', card: 'basB' };

test('deux téléphones, jeudi : Haut B faite sur B, la situation du jour change pareil sur A, à l’accueil et dans la salle', async ({ browser }) => {
  const d = buildData();
  delete d['ai:key'];
  delete d['coach:event'];
  const A = await phone(browser, { seed: d });
  await showView(A.page, 'profile');
  await A.page.click('#accB');
  await enterCode(A.page);
  await expect(A.page.locator('#accmodal')).toBeHidden({ timeout: 20000 });
  await expect.poll(async () => !!(await online(weekKey(0))), POLL).toBe(true);

  const B = await phone(browser);
  await B.page.click('#oqAlt');
  await B.page.evaluate(() => { window.__avant = 1; });
  await enterCode(B.page);
  await B.page.waitForFunction(() => !window.__avant && document.readyState === 'complete', null, { timeout: 20000 });
  await settle(B.page, 1500);

  // les deux, sans compte comme avec : Haut B, partout
  expect(await read(A.page)).toEqual(HAUT_B);
  expect(await read(B.page)).toEqual(HAUT_B);

  // B coche toute la séance Haut B (sans séries notées : « faite cette semaine »)
  await openSession(B.page, 'hautB');
  const rows = B.page.locator('#sessions .ex-row');
  for (let i = 0; i < 9; i++) await rows.nth(i).locator('.chk').click();
  await expect(B.page.locator('#sessions .card .cnt')).toHaveText('9/9');
  await expect.poll(async () => ((await online(weekKey(0))).training.hautB || []).filter(Boolean).length, POLL).toBe(9);
  expect(await read(B.page)).toEqual(BAS_B);

  // A relit les données du compte : la même situation, aux trois endroits
  await refresh(A.page);
  expect(await read(A.page)).toEqual(BAS_B);
  expect(A.errors).toEqual([]);
  expect(B.errors).toEqual([]);
  await A.context.close();
  await B.context.close();
});
