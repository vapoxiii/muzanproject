// « Parler à Ren » (lot 5) : l'assistant de la Nutrition, première version sans IA. Il répond avec la
// journée calculée par Grind, prépare un ajout que l'on confirme, renvoie un aliment inconnu vers la
// création ou l'analyse existante, garde son historique sur le téléphone ; aucun appel à l'IA.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, collectErrors, settle, readIDB } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

const TODAY = '2026-10-21';
async function open(browser, { data = buildData(), now = FIXED_NOW } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url);
  const calls = [];
  await context.route('https://api.anthropic.com/**', (r) => { calls.push(r.request().url()); return r.abort(); });
  await context.route('**/functions/v1/**', (r) => { calls.push(r.request().url()); return r.abort(); });
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  await page.clock.setFixedTime(now);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  await showView(page, 'nutrition');
  return { context, page, errors, calls };
}
const stored = async (page, k) => { const r = (await readIDB(page)).kv.find((x) => x.k === k); return r && r.v != null ? JSON.parse(r.v) : null; };
const ren = (page) => page.locator('.rch-m.ren .rch-b > p');

test('les réponses de la journée, sans IA : ce qui reste, le bilan, les valeurs d’un aliment', async ({ browser }) => {
  const { context, page, errors, calls } = await open(browser);
  await expect(page.locator('#nhTalk')).toHaveText('Parler à Ren');
  await page.click('#nhTalk');
  const chat = page.locator('.rch');
  await expect(chat.locator('.rch-who')).toHaveText('Ren');
  await expect(ren(page).first()).toHaveText('890 kcal sur 2\u202f600 aujourd’hui, il t’en reste 1\u202f710. Demande-moi ce qu’il te reste ou un bilan, ou dis-moi ce que tu as mangé.');
  await expect(chat.locator('.rch-day')).toHaveText(['Aujourd’hui']);

  await chat.locator('.rch-chip', { hasText: 'protéines' }).click();
  await expect(chat.locator('.rch-m.me p').last()).toHaveText('Combien de protéines me reste\u2011t\u2011il\u00a0?');
  await expect(ren(page).last()).toHaveText('Il te reste 81\u00a0g de protéines\u00a0: 74\u00a0g sur 155.');
  await expect(chat.locator('.rn-card').last().locator('.rn-gv')).toHaveText('74 / 155\u00a0g');

  await chat.locator('.rch-chip', { hasText: 'bilan' }).click();
  await expect(ren(page).last()).toHaveText('Aujourd’hui\u00a0: 890 kcal sur 2\u202f600, il en reste 1\u202f710. 3 aliments notés, dont 1 sans glucides ni lipides.');
  await expect(chat.locator('.rn-card').last().locator('.rn-gk')).toHaveText(['Calories', 'Protéines', 'Glucides', 'Lipides']);

  await page.fill('#rchIn', 'Combien de calories dans 150 g de riz ?');
  await page.keyboard.press('Enter');
  await expect(ren(page).last()).toHaveText('Riz cuit, 150\u00a0g\u00a0: 195 kcal, 4,1\u00a0g de protéines, 42\u00a0g de glucides et 0,5\u00a0g de lipides.');
  await expect(page.locator('#rchIn')).toHaveValue('');

  // un repas à proposer sans rien savoir de ce qu'il y a chez soi : Ren le demande (lot 5 bis), aucune IA
  await page.fill('#rchIn', 'Propose-moi un dîner');
  await page.click('.rch-send');
  await expect(ren(page).last()).toContainText('Pour te proposer un repas, dis-moi ce que tu as chez toi');
  expect(calls).toEqual([]);
  // le retour du téléphone ferme l'écran
  await page.goBack();
  await expect(chat).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

test('« J’ai mangé… » : l’ajout montré, confirmé, puis noté ; l’inconnu vers la création ou l’analyse', async ({ browser }) => {
  const { context, page, errors, calls } = await open(browser);
  await page.click('#nhTalk');
  const chat = page.locator('.rch');
  await chat.locator('.rch-chip', { hasText: 'J’ai mangé' }).click();
  await expect(page.locator('#rchIn')).toHaveValue('J’ai mangé ');
  await page.locator('#rchIn').pressSequentially('200 g de poulet et une crème brûlée');
  await page.keyboard.press('Enter');
  await expect(ren(page).last()).toHaveText('Je ne trouve pas «\u00a0une crème brûlée\u00a0» dans tes aliments. Je note le reste\u00a0?');
  const plan = chat.locator('.rn-plan');
  await expect(plan.locator('.rn-pl li')).toHaveText(['Blanc de poulet200\u00a0g330\u00a0kcal']);
  // rien n'est écrit avant la confirmation
  expect((await stored(page, 'foodlog'))[TODAY]).toHaveLength(3);
  await plan.locator('[data-rc="ok"]').click();
  await expect(plan.locator('.rn-pt')).toHaveText('À noter au petit-déjeuner');                 // le créneau de l'heure (10 h)
  await expect(plan.locator('.rn-pst')).toHaveText('Ajouté au petit-déjeuner');
  await expect(ren(page).last()).toHaveText('C’est noté\u00a0: 330 kcal de plus. Il te reste 1\u202f380 kcal.');
  expect((await stored(page, 'foodlog'))[TODAY]).toContainEqual({ fid: 'f4', q: 2, s: { pdj: 2 } });
  await expect(page.locator('#nhKcal')).toHaveText('1\u202f220');

  // un deuxième ajout, annulé : rien ne change
  await page.fill('#rchIn', 'Ajoute 150 g de riz');
  await page.keyboard.press('Enter');
  await chat.locator('.rn-plan').last().locator('[data-rc="no"]').click();
  await expect(ren(page).last()).toHaveText('D’accord, je n’ajoute rien.');
  expect((await stored(page, 'foodlog'))[TODAY].some((e) => e.fid === 'f6')).toBe(false);

  // l'inconnu : le créer, avec son nom
  await chat.locator('[data-rc="create"]').first().click();
  await expect(chat).toHaveCount(0);
  await expect(page.locator('#picker')).toBeVisible();
  await expect(page.locator('#nf_n')).toHaveValue('Crème brûlée');
  await page.click('#pickclose');
  // ou le décrire à l'analyse existante (rien n'est envoyé tant qu'on n'analyse pas)
  await page.click('#nhTalk');
  await page.locator('.rch [data-rc="ai"]').first().click();
  await expect(page.locator('#aimodal')).toBeVisible();
  await expect(page.locator('#aitext')).toHaveValue('une crème brûlée');
  expect(calls).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();
});

test('l’historique : gardé sur le téléphone (20 messages), le lendemain sous « Hier » ; Aya si c’est elle', async ({ browser }) => {
  const data = buildData();
  data.coach = JSON.stringify({ id: 'aya', tone: 'bienveillant' });
  const { context, page, errors } = await open(browser, { data });
  await expect(page.locator('#nhTalk')).toHaveText('Parler à Aya');
  await page.click('#nhTalk');
  await expect(page.locator('.rch-who')).toHaveText('Aya');
  for (let i = 0; i < 11; i++) await page.locator('.rch-chip').nth(i % 3).click();
  await expect(page.locator('.rch-m')).toHaveCount(23);            // l'accueil, puis 11 questions et leurs réponses
  // un ajout qui attend sa confirmation n'est pas gardé
  await page.fill('#rchIn', 'Ajoute 150 g de riz');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await stored(page, 'ren:chat')).length).toBe(20);
  const h = await stored(page, 'ren:chat');
  expect(h.at(-1)).toMatchObject({ who: 'me', t: 'Ajoute 150 g de riz' });
  expect(h.some((m) => m.plan)).toBe(false);
  await page.click('.rch .pe-back');

  // le lendemain : les messages d'hier sous « Hier », la nouvelle journée en dessous
  await page.clock.setFixedTime(new Date(FIXED_NOW.getTime() + 86400e3));
  await page.click('#nhTalk');
  await expect(page.locator('.rch-day')).toHaveText(['Hier', 'Aujourd’hui']);
  await expect(page.locator('.rch-m')).toHaveCount(21);
  await expect(ren(page).last()).toContainText('Rien de noté aujourd’hui');
  expect(errors).toEqual([]);
  await context.close();
});
