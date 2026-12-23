// Lot 5 bis : la mémoire alimentaire de Ren. Ce qu'on lui dit est montré, confirmé, puis retenu sur le téléphone ;
// « Ce que je sais » le montre, le corrige, l'efface ; les repas proposés partent de ce qu'il y a chez soi et des
// goûts, s'adaptent à ce qu'on vient de dire et se notent d'un geste ; le frigo montre et modifie les mêmes stocks.
// Tout marche hors ligne, et rien ne part à l'IA.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, collectErrors, settle, readIDB } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

const TODAY = '2026-10-21';
const SOIR = new Date('2026-10-21T19:00:00+02:00');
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
async function say(page, t) { await page.fill('#rchIn', t); await page.keyboard.press('Enter'); }

test('retenir une préférence confirmée, la retrouver après un redémarrage, la corriger, l’effacer', async ({ browser }) => {
  const { context, page, errors, calls } = await open(browser);
  await page.click('#nhTalk');
  const chat = page.locator('.rch');
  await expect(chat.locator('.rch-mem')).toContainText('Ce que je sais');
  await expect(chat.locator('.rch-n')).toBeHidden();
  await say(page, 'J’aime le poulet, le riz et les œufs. Je n’aime pas les champignons. Je cuisine rarement plus de 20 minutes.');
  await expect(ren(page).last()).toHaveText('Je retiens ça\u00a0?');
  const card = chat.locator('.rn-mem').last();
  await expect(card.locator('.rn-ml li')).toHaveText(['Tu aimesPoulet, Riz, Œufs', 'Tu n’aimes pasChampignons', 'En cuisine20\u00a0min au plus']);
  // rien n'est retenu avant la confirmation
  expect(await stored(page, 'memoire')).toBeNull();
  await card.locator('[data-rc="mok"]').click();
  await expect(card.locator('.rn-pst')).toHaveText('Retenu');
  await expect(ren(page).last()).toHaveText('C’est retenu. Je m’en sers pour te proposer des repas\u00a0; tout est dans «\u00a0Ce que je sais\u00a0».');
  await expect(chat.locator('.rch-n')).toHaveText('5');
  await expect.poll(async () => (await stored(page, 'memoire') || { faits: [] }).faits.map((f) => [f.k, f.n])).toEqual([
    ['aime', 'Poulet'], ['aime', 'Riz'], ['aime', 'Œufs'], ['aimepas', 'Champignons'], ['temps', 'Temps de cuisine']]);

  // persistance locale : après un redémarrage, tout est là
  await page.reload();
  await settle(page, 1200);
  await showView(page, 'nutrition');
  await page.click('#nhTalk');
  await expect(page.locator('.rch .rch-n')).toHaveText('5');
  await page.locator('.rch-mem').click();
  const mem = page.locator('.rmem');
  await expect(mem.locator('.pe-tt')).toHaveText('Ce que je sais');
  const prefs = mem.locator('.rmem-s').nth(0).locator('.rmem-row');
  await expect(prefs.locator('.rmem-k')).toHaveText(['J’aime', 'J’aime', 'J’aime', 'Je n’aime pas']);
  await expect(prefs.locator('.rmem-v')).toHaveText(['Œufs', 'Poulet', 'Riz', 'Champignons']);
  await expect(mem.locator('.rmem-s').nth(1).locator('.rmem-v')).toHaveText(['20\u00a0min au plus']);
  // corriger : les champignons, finalement aimés
  await prefs.nth(3).locator('[data-m="fix"]').click();
  await page.locator('.tr-choice .ch-o', { hasText: 'J’aime' }).click();
  await page.locator('.tr-choice [data-a="1"]').click();
  await expect(prefs.nth(0).locator('.rmem-v')).toHaveText('Champignons');
  await expect.poll(async () => (await stored(page, 'memoire')).faits.find((f) => f.n === 'Champignons').k).toBe('aime');
  // effacer une information
  await mem.locator('.rmem-row', { hasText: 'Riz' }).locator('[data-m="del"]').click();
  await expect(prefs).toHaveCount(3);
  await expect.poll(async () => (await stored(page, 'memoire')).faits.map((f) => f.n)).toEqual(['Poulet', 'Œufs', 'Champignons', 'Temps de cuisine']);
  // retour à la conversation : le nombre suit
  await mem.locator('[data-m="close"]').click();
  await expect(page.locator('.rch .rch-n')).toHaveText('4');
  expect(calls).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();
});

test('ce soir : des repas avec ce qu’il y a chez soi, adaptés en cours de conversation, notés au dîner ; le frigo suit', async ({ browser }) => {
  const { context, page, errors, calls } = await open(browser, { now: SOIR });
  await page.click('#nhTalk');
  const chat = page.locator('.rch');
  await say(page, 'Je n’aime pas le brocoli');
  await chat.locator('.rn-mem [data-rc="mok"]').last().click();
  // sans stocks connus : une question, pas un repas inventé
  await chat.locator('.rch-chip', { hasText: 'manger ce soir' }).click();
  await expect(ren(page).last()).toHaveText(/^Pour te proposer un repas, dis-moi ce que tu as chez toi/);
  await expect(chat.locator('.rn-reco')).toHaveCount(0);
  // la réponse : des repas tout de suite, et la proposition de retenir les stocks
  await say(page, 'J’ai du riz, des œufs, du thon et du brocoli chez moi.');
  await expect(ren(page).last()).toHaveText(/^D’accord, avec ça\. Pour ce soir, vise environ/);
  const ideas = chat.locator('.rch-m.ren').last().locator('.rn-reco');
  await expect(ideas.first().locator('.rn-rt')).toHaveText('Thon au naturel et riz cuit');
  await expect(ideas.first().locator('.rn-why')).toContainText('Avec ce que tu as');
  await expect(chat.locator('.rch-m.ren').last().locator('.rn-reco .rn-pn', { hasText: 'Brocoli' })).toHaveCount(0);   // pas aimé
  await chat.locator('.rch-m.ren').last().locator('.rn-mem [data-rc="mok"]').click();
  await expect.poll(async () => (await stored(page, 'memoire')).dispo.map((d) => d.n)).toEqual(['Riz cuit', 'Œuf', 'Thon au naturel', 'Brocoli']);
  // « je n'ai pas de thon » : la proposition s'adapte sans tout recommencer
  await say(page, 'Je n’ai pas de thon');
  await expect(ren(page).last()).toHaveText(/^D’accord, sans thon\. Pour ce soir/);
  // (le message des idées, même quand d'autres messages suivent)
  const last = chat.locator('.rch-m.ren', { has: page.locator('.rn-reco') }).last();
  await expect(last.locator('.rn-reco .rn-pn', { hasText: 'Thon' })).toHaveCount(0);
  await expect(last.locator('.rn-reco').first().locator('.rn-rt')).toHaveText('Œuf et riz cuit');
  // le thon était compté chez soi : épuisé ? confirmé ici
  await last.locator('.rn-mem [data-rc="mok"]').click();
  await expect.poll(async () => (await stored(page, 'memoire')).dispo.find((d) => d.n === 'Thon au naturel').fin).toBeGreaterThan(0);
  // noter l'idée au dîner : le journal, dans le bon créneau
  await last.locator('.rn-reco').first().locator('[data-rc="rnote"]').click();
  await expect(last.locator('.rn-reco').first().locator('.rn-pst')).toHaveText('Noté au dîner');
  await expect(ren(page).last()).toHaveText(/^C’est noté au dîner\u00a0: \d[\d\u202f]*\u00a0kcal\. Il te reste [\d\u202f]+\u00a0kcal\.$/);
  await expect.poll(async () => (await stored(page, 'foodlog'))[TODAY].filter((e) => e.s && e.s.din).map((e) => e.fid).sort()).toEqual(['f3', 'f6']);

  // le frigo : le riz, dit chez soi, y est, avec son statut ; « Épuisé » vient de là aussi
  await page.locator('.rch [data-rc="close"]').click();
  await page.locator('#kzJars').click();
  await expect(page.locator('.fz')).toHaveClass(/steady/, { timeout: 6000 });
  await page.locator('.fz-it[data-fid="f6"]').click();
  const fcard = page.locator('.fz-card');
  await expect(fcard.locator('.fz-chez')).toHaveText('Chez toi · dit aujourd’hui');
  await fcard.locator('[data-k="fini"]').click();
  await expect.poll(async () => (await stored(page, 'memoire')).dispo.find((d) => d.fid === 'f6').fin).toBeGreaterThan(0);
  await page.locator('.fz-it[data-fid="f6"]').click();
  await expect(page.locator('.fz-card .fz-chez')).toHaveText('Épuisé');
  await expect(page.locator('.fz-card [data-k="chez"]')).toHaveText('J’en ai');
  expect(calls).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();
});

test('hors ligne et sans IA : l’hypothèse n’est pas retenue, le temporaire dure la journée, les remarques restent locales', async ({ browser }) => {
  const { context, page, errors, calls } = await open(browser, { now: SOIR });
  await context.setOffline(true);
  await page.click('#nhTalk');
  const chat = page.locator('.rch');
  await say(page, 'Si j’aimais le poisson, je mangerais du saumon');
  await expect(ren(page).last()).toHaveText('Je ne retiens rien\u00a0: c’est une hypothèse. Dis-le-moi quand c’est vrai pour toi.');
  await expect(chat.locator('.rn-mem')).toHaveCount(0);
  await say(page, 'Ce soir j’ai du saumon');
  await expect(chat.locator('.rn-mem').last().locator('.rn-ml li')).toHaveText(['Pour aujourd’huiSaumon']);
  await chat.locator('.rn-mem [data-rc="mok"]').last().click();
  await expect.poll(async () => { const d = (await stored(page, 'memoire')).dispo[0]; return d.jusqu - new Date('2026-10-21T23:59:59.999+02:00').getTime(); }).toBe(0);
  await say(page, 'Qu’est-ce que je peux manger ce soir ?');
  await expect(chat.locator('.rch-m.ren').last().locator('.rn-reco').first().locator('.rn-pn')).toContainText(['Saumon']);
  await chat.locator('.rch-chip', { hasText: 'remarqué' }).click();
  await expect(ren(page).last()).toHaveText(/^Rien de marquant pour l’instant/);
  expect(calls).toEqual([]);
  // hors ligne, seules des images pas encore chargées manquent ; aucune erreur de l'app
  expect(errors.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e))).toEqual([]);
  await context.close();
});

test('un stock dit il y a trois semaines n’est plus compté : à vérifier, et Ren redemande', async ({ browser }) => {
  const data = buildData();
  const old = FIXED_NOW.getTime() - 21 * 86_400_000;
  data.memoire = JSON.stringify({ v: 1, faits: [{ id: 'g:a:poulet', k: 'aime', n: 'Poulet', at: old, maj: old }],
    dispo: [{ id: 'f:f4', n: 'Blanc de poulet', fid: 'f4', at: old }, { id: 'f:f6', n: 'Riz cuit', fid: 'f6', at: old }], vu: {} });
  const { context, page, errors, calls } = await open(browser, { data });
  await page.click('#nhTalk');
  await expect(page.locator('.rch .rch-n')).toHaveText('1');                 // seul le goût compte encore
  await say(page, 'Propose-moi un dîner');
  await expect(ren(page).last()).toHaveText(/^Pour te proposer un repas, dis-moi ce que tu as chez toi/);
  await page.locator('.rch-mem').click();
  const rows = page.locator('.rmem .rmem-s').nth(3).locator('.rmem-row');
  await expect(rows.locator('.rmem-st')).toHaveText(['À vérifier · dit il y a 3 semaines', 'À vérifier · dit il y a 3 semaines']);
  await rows.nth(1).locator('[data-m="chez"]').click();                       // « J'en ai » : de nouveau compté
  await expect(rows.nth(0).locator('.rmem-st')).toHaveText('Chez toi · dit aujourd’hui');
  await expect.poll(async () => (await stored(page, 'memoire')).dispo.find((d) => d.fid === 'f6').at).toBe(FIXED_NOW.getTime());
  expect(calls).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();
});

test('une recette rapide du livre : son temps de préparation, puis proposée quand ses ingrédients sont là', async ({ browser }) => {
  const { context, page, errors, calls } = await open(browser, { now: SOIR });
  await page.locator('#kzBook').click();
  await page.locator('.rc-book .rc-empty [data-act="new"]').click();
  const ed = page.locator('.rc-ed');
  await ed.locator('.rc-name input').fill('Omelette express');
  await ed.locator('[data-act="add"]').click();
  const pk = page.locator('.rc-pk');
  await pk.locator('.pk-q input').fill('oeuf'); await page.waitForTimeout(250);
  await pk.locator('.pk-it', { hasText: 'Œuf' }).first().click();
  await page.locator('.rc-pk [data-act="close"]').click();
  await ed.locator('.rc-ing input').first().fill('3');
  await expect(ed.locator('.rc-min input')).toHaveAttribute('placeholder', '20');
  await ed.locator('.rc-min input').fill('10');
  await ed.locator('[data-act="save"]').click();
  await expect(ed).toHaveCount(0);
  await expect.poll(async () => (await stored(page, 'recettes'))[0]).toMatchObject({ n: 'Omelette express', min: 10 });
  await page.locator('.rc-book .rc-card .rc-open').click();
  await expect(page.locator('.rc-sheet .rc-sh-s')).toContainText('10\u00a0min');
  await page.locator('.rc-sheet [data-act="close"]').click();
  await page.locator('.rc-book [data-act="close"]').first().click();
  // Ren la propose quand les œufs sont chez soi et qu'on veut rapide
  await page.click('#nhTalk');
  await say(page, 'J’ai des œufs chez moi.');
  await page.locator('.rch .rn-mem [data-rc="mok"]').last().click();
  await say(page, 'Propose-moi un dîner rapide');
  const first = page.locator('.rch .rch-m.ren').last().locator('.rn-reco').first();
  await expect(first.locator('.rn-pt')).toHaveText('Idée 1 · Recette');
  await expect(first.locator('.rn-rt')).toHaveText('Omelette express');
  await expect(first.locator('.rn-why')).toContainText('Prête en 10\u00a0min');
  expect(calls).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();
});
