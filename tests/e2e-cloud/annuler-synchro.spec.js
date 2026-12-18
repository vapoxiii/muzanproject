// Chantier 2, lot 1 (R3), avec un compte : « Annuler » et la synchronisation (envoi groupé 2,5 s après la dernière
// modification). Une suppression annulée revient aussi en ligne, à l'identique, qu'elle y soit déjà partie ou non ;
// une suppression rendue définitive (bulle effacée en changeant d'onglet ou de jour) part en ligne et y reste.
// L'horloge de la page est arrêtée : le test fait partir l'envoi groupé (et passer les 5 s) quand il le décide.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW, dayStr } from '../fixtures/data-v1.js';
import { seedLocalStorage, showView, showSub, collectErrors, settle } from '../e2e/helpers.js';

const APP = () => process.env.MS_CLOUD_APP;
const STACK = () => process.env.MS_STACK;
const EMAIL = 'sam.annuler@exemple.fr';
const api = async (path, init) => (await fetch(STACK() + path, init)).json();
// la valeur enregistrée sur le compte, en ligne
async function online(k) {
  const r = (await api('/__test/kv?email=' + encodeURIComponent(EMAIL))).find((x) => x.key === k);
  return r ? JSON.parse(r.value) : null;
}
const POLL = { timeout: 15000 };

test('« Annuler » et la synchronisation : une suppression annulée revient en ligne, une suppression gardée y part et y reste', async ({ browser }) => {
  const context = await browser.newContext();
  await context.route('https://**', (r) => r.abort());
  const d = buildData();
  d.profile = JSON.stringify({ ...JSON.parse(d.profile), firstName: 'Sam' });
  delete d['ai:key'];
  await seedLocalStorage(context, d);
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(APP() + '/index.html');
  await settle(page, 1500);

  // connexion depuis le Profil : les données du téléphone partent sur le compte
  await showView(page, 'profile');
  await page.click('#accB');
  await page.fill('#accEmail', EMAIL);
  await page.check('#accOk');
  await page.click('#accSend');
  await expect(page.locator('#accCode')).toBeVisible();
  const { code } = await api('/__test/outbox?email=' + encodeURIComponent(EMAIL));
  await page.fill('#accCode', code);
  await expect(page.locator('#accmodal')).toBeHidden({ timeout: 20000 });
  await expect.poll(async () => ((await online('bodylog')) || []).length, POLL).toBe(6);
  const body0 = await online('bodylog'), food0 = await online('foodlog');
  expect(food0[dayStr(0)].map((e) => e.fid)).toEqual(['f8', 'f12', 'c1760000000001']);

  await showView(page, 'body');
  const rows = page.locator('#hist .h'), undo = page.locator('#trUndo');
  const undoBtn = undo.getByRole('button', { name: 'Annuler' });
  await page.clock.pauseAt(new Date(FIXED_NOW.getTime() + 500));

  // Mesures 1 : annulée avant l'envoi groupé ; l'envoi part ensuite : en ligne, rien n'a été perdu
  await rows.nth(0).locator('.hx').click();
  await page.clock.runFor(1000);
  await undoBtn.click();
  await page.clock.runFor(3000);
  await expect(rows).toHaveCount(6);
  await expect.poll(() => online('bodylog'), POLL).toEqual(body0);

  // Mesures 2 : la suppression est déjà partie en ligne quand on annule : la pesée y revient, à l'identique
  await rows.nth(0).locator('.hx').click();
  await page.clock.runFor(2600);                                   // l'envoi groupé part
  await expect.poll(async () => (await online('bodylog')).length, POLL).toBe(5);
  await expect(undo).toBeVisible();                                // 2,6 s : la bulle est toujours là
  await undoBtn.click();
  await page.clock.runFor(2600);
  await expect.poll(() => online('bodylog'), POLL).toEqual(body0);

  // Mesures 3 : deux à la suite, annulées ensemble après l'envoi : les deux reviennent en ligne
  await rows.nth(0).locator('.hx').click();
  await rows.nth(0).locator('.hx').click();
  await page.clock.runFor(2600);
  await expect.poll(async () => (await online('bodylog')).length, POLL).toBe(4);
  await undoBtn.click();
  await page.clock.runFor(2600);
  await expect.poll(() => online('bodylog'), POLL).toEqual(body0);

  // Mesures 4 : bulle effacée en changeant d'onglet : la suppression est définitive, en ligne aussi
  await rows.nth(0).locator('.hx').click();
  await page.locator('.sub[data-sub="body"] [data-p="photos"]').click();
  await expect(undo).toBeHidden();
  await page.clock.runFor(2600);
  await expect.poll(() => online('bodylog'), POLL).toEqual(body0.slice(0, 5));
  await page.clock.runFor(6000);                                   // plus tard, rien ne revient
  await page.clock.runFor(2600);
  await page.waitForTimeout(1000);
  expect(await online('bodylog')).toEqual(body0.slice(0, 5));

  // Mes repas 1 : retrait déjà parti en ligne, puis annulé : l'aliment y revient, à sa place
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  const meals = page.locator('#meallog .ml');
  const todayOnline = async () => ((await online('foodlog'))[dayStr(0)] || []).map((e) => e.fid);
  await meals.nth(1).locator('.mx').click();                       // f12
  await page.clock.runFor(2600);
  await expect.poll(todayOnline, POLL).toEqual(['f8', 'c1760000000001']);
  await expect(undo).toBeVisible();
  await undoBtn.click();
  await page.clock.runFor(2600);
  await expect.poll(() => online('foodlog'), POLL).toEqual(food0);

  // Mes repas 2 : bulle effacée en changeant de jour : le retrait part en ligne et y reste, l'autre jour intact
  await meals.nth(0).locator('.mx').click();                       // f8
  await page.locator('#daypills .pill').nth(1).click();
  await expect(undo).toBeHidden();
  await page.clock.runFor(2600);
  await expect.poll(todayOnline, POLL).toEqual(['f12', 'c1760000000001']);
  await page.clock.runFor(8600);
  await page.waitForTimeout(1000);
  expect(await todayOnline()).toEqual(['f12', 'c1760000000001']);
  expect((await online('foodlog'))[dayStr(-1)]).toEqual(food0[dayStr(-1)]);
  expect(errors).toEqual([]);
  await context.close();
});
