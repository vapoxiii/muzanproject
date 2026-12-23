// Chantier 2, lot 1 (R3) : supprimer sans question, puis 5 s pour annuler (« Mesure supprimée · Annuler »,
// « Aliment retiré · Annuler »). Corps → Mesures et Nutrition → Mes repas : la restauration exacte (valeurs, place,
// enregistrement), les suppressions successives, pas de doublon, la suppression qui reste sans geste (après un
// rechargement aussi), et des boutons ✕ de 44 px écartés des boutons de quantité.
// Puis la règle « une seule bulle, un seul Annuler » : la bulle s'efface dès qu'on quitte l'endroit de la
// suppression (onglet, partie, entrée de Nutrition, jour), et une suppression d'un autre genre prend la bulle
// pour elle seule ; dans les deux cas, ce qui était en cours devient définitif.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW, dayStr } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, showSub, collectErrors, readIDB } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

async function open(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url);
  await seedLocalStorage(context, buildData());
  const page = await context.newPage();
  await page.clock.install({ time: FIXED_NOW });
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await page.waitForFunction(() => !!document.querySelector('.wh-sl'));
  await page.waitForTimeout(600);
  return { context, page, errors };
}
// L'horloge arrêtée : la bulle ne s'efface que quand le test fait avancer le temps
async function freeze(page) { const now = await page.evaluate(() => Date.now()); await page.clock.pauseAt(new Date(now + 500)); }
// La donnée telle qu'enregistrée sur le téléphone (IndexedDB)
async function stored(page, k) {
  await page.waitForTimeout(150);
  const r = (await readIDB(page)).kv.find((x) => x.k === k);
  return r && !r.del ? JSON.parse(r.v) : null;
}
const undoBtn = (page) => page.locator('#trUndo').getByRole('button', { name: 'Annuler' });

test('Corps → Mesures : supprimer une pesée, l’annuler, plusieurs à la suite, sans doublon ; sans geste, elle reste supprimée', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await showView(page, 'body');
  const rows = page.locator('#hist .h');
  await expect(rows).toHaveCount(6);
  const body0 = await stored(page, 'bodylog');
  expect(body0).toHaveLength(6);
  // ✕ de 44 × 44 px, dans l'écran
  for (const r of await rows.all()) {
    const b = await r.locator('.hx').boundingBox();
    expect(b.width).toBeGreaterThanOrEqual(44); expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.x + b.width).toBeLessThanOrEqual(390);
  }
  await freeze(page);
  const undo = page.locator('#trUndo'), txt = undo.locator('.tr-undo-t');

  // la pesée du jour (76,5 kg, 84 cm) : supprimée tout de suite, sans question ; « Annuler » la remet telle quelle
  await rows.nth(0).locator('.hx').click();
  await expect(rows).toHaveCount(5);
  await expect(page.locator('#st_w')).toHaveText('76,8 kg');
  await expect(page.locator('.tr-ask')).toHaveCount(0);
  await expect(undo).toBeVisible();
  await expect(txt).toHaveText('Mesure supprimée');
  expect(await stored(page, 'bodylog')).toEqual(body0.slice(0, 5));
  await undoBtn(page).click();
  await expect(undo).toBeHidden();
  await expect(rows).toHaveCount(6);
  await expect(rows.first()).toContainText('76,5 kg');
  await expect(rows.first()).toContainText('84 cm');
  await expect(page.locator('#st_w')).toHaveText('76,5 kg');
  expect(await stored(page, 'bodylog')).toEqual(body0);

  // deux à la suite : une seule bulle (« 2 mesures supprimées »), « Annuler » remet les deux
  await rows.nth(0).locator('.hx').click();
  await rows.nth(0).locator('.hx').click();
  await expect(rows).toHaveCount(4);
  await expect(txt).toHaveText('2 mesures supprimées');
  await undoBtn(page).click();
  await expect(rows).toHaveCount(6);
  expect(await stored(page, 'bodylog')).toEqual(body0);

  // pas de doublon : une nouvelle pesée du jour notée entre-temps est gardée, l'ancienne ne s'y ajoute pas
  await rows.nth(0).locator('.hx').click();
  await page.fill('#in_w', '76,2');
  await page.click('#addm');
  await expect(rows.first()).toContainText('76,2 kg');
  await undoBtn(page).click();
  await expect(rows).toHaveCount(6);
  const today = (await stored(page, 'bodylog')).filter((e) => e.d === dayStr(0));
  expect(today).toEqual([{ d: dayStr(0), w: 76.2, t: null }]);

  // sans geste : la bulle s'efface après 5 s et la suppression reste, après un rechargement aussi
  await rows.nth(0).locator('.hx').click();
  await page.clock.runFor(4800);
  await expect(undo).toBeVisible();
  await page.clock.runFor(300);
  await expect(undo).toBeHidden();
  expect(await stored(page, 'bodylog')).toEqual(body0.slice(0, 5));
  await page.clock.resume();
  await page.reload();
  await page.waitForFunction(() => !!document.querySelector('.wh-sl'));
  await page.waitForTimeout(600);
  await showView(page, 'body');
  await expect(rows).toHaveCount(5);
  await expect(page.locator('#st_w')).toHaveText('76,8 kg');
  expect(errors).toEqual([]);
  await context.close();
});

test('Mes repas : retirer un aliment (✕ ou − jusqu’à zéro), l’annuler à sa place, plusieurs à la suite, sans doublon ; sans geste, c’est définitif', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  const rows = page.locator('#meallog .ml');
  await expect(rows).toHaveCount(3);
  const names = () => rows.locator('.mn').allTextContents();
  const start = await names();
  const log0 = await stored(page, 'foodlog');
  const fids0 = log0[dayStr(0)].map((e) => e.fid);
  expect(fids0).toEqual(['f8', 'f12', 'c1760000000001']);
  // ✕ de 44 × 44 px, à distance du « + » de la quantité
  for (const r of await rows.all()) {
    const x = await r.locator('.mx').boundingBox(), p = await r.locator('.qty [data-a="p"]').boundingBox();
    expect(x.width).toBeGreaterThanOrEqual(44); expect(x.height).toBeGreaterThanOrEqual(44);
    expect(x.x - (p.x + p.width)).toBeGreaterThanOrEqual(12);
    expect(x.x + x.width).toBeLessThanOrEqual(390);
  }
  await freeze(page);
  const undo = page.locator('#trUndo'), txt = undo.locator('.tr-undo-t');

  // ✕ sur l'aliment du milieu : retiré tout de suite, sans question ; « Annuler » le remet à sa place
  await rows.nth(1).locator('.mx').click();
  await expect(rows).toHaveCount(2);
  await expect(page.locator('.tr-ask')).toHaveCount(0);
  await expect(undo).toBeVisible();
  await expect(txt).toHaveText('Aliment retiré');
  expect((await stored(page, 'foodlog'))[dayStr(0)].map((e) => e.fid)).toEqual(['f8', 'c1760000000001']);
  await undoBtn(page).click();
  await expect(undo).toBeHidden();
  await expect(rows).toHaveCount(3);
  expect(await names()).toEqual(start);
  expect(await stored(page, 'foodlog')).toEqual(log0);

  // « − » jusqu'à zéro : retiré aussi, et « Annuler » le remet avec sa quantité
  await rows.nth(0).locator('[data-a="m"]').click();
  await expect(rows).toHaveCount(2);
  await expect(txt).toHaveText('Aliment retiré');
  await undoBtn(page).click();
  await expect(rows).toHaveCount(3);
  expect(await names()).toEqual(start);
  await expect(rows.nth(0).locator('.qty span')).toHaveText('1');
  expect(await stored(page, 'foodlog')).toEqual(log0);

  // deux à la suite : « 2 aliments retirés », tout revient dans l'ordre
  await rows.nth(0).locator('.mx').click();
  await rows.nth(0).locator('.mx').click();
  await expect(rows).toHaveCount(1);
  await expect(txt).toHaveText('2 aliments retirés');
  await undoBtn(page).click();
  await expect(rows).toHaveCount(3);
  expect(await names()).toEqual(start);
  expect(await stored(page, 'foodlog')).toEqual(log0);

  // pas de doublon : l'aliment remis entre-temps depuis la fenêtre d'ajout n'est pas ajouté une deuxième fois
  const bowl = rows.filter({ hasText: 'Bowl poulet riz' });
  await bowl.locator('.mx').click();
  await expect(bowl).toHaveCount(0);
  await page.click('#openpick');
  await page.fill('#foodsearch', 'bowl poulet');
  await page.locator('#foodresults .fr').first().click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#picker')).toBeHidden();
  await expect(bowl).toHaveCount(1);
  await undoBtn(page).click();
  await expect(bowl).toHaveCount(1);
  await expect(bowl.locator('.qty span')).toHaveText('1');
  expect((await stored(page, 'foodlog'))[dayStr(0)].filter((e) => e.fid === 'c1760000000001')).toEqual([{ fid: 'c1760000000001', q: 1, s: { pdj: 1 } }]);   // remis au petit-déjeuner (10 h)

  // sans geste : la bulle s'efface après 5 s et l'aliment reste retiré, après un rechargement aussi
  await rows.nth(0).locator('.mx').click();
  await page.clock.runFor(4800);
  await expect(undo).toBeVisible();
  await page.clock.runFor(300);
  await expect(undo).toBeHidden();
  expect((await stored(page, 'foodlog'))[dayStr(0)].map((e) => e.fid)).toEqual(['f12', 'c1760000000001']);
  await page.clock.resume();
  await page.reload();
  await page.waitForFunction(() => !!document.querySelector('.wh-sl'));
  await page.waitForTimeout(600);
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  await expect(rows).toHaveCount(2);
  expect(await names()).toEqual(start.slice(1));
  expect(errors).toEqual([]);
  await context.close();
});

test('la bulle s’efface dès qu’on quitte Corps → Mesures (onglet, autre partie) : la suppression devient définitive', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await showView(page, 'body');
  const rows = page.locator('#hist .h');
  await expect(rows).toHaveCount(6);
  const body0 = await stored(page, 'bodylog');
  await freeze(page);                                     // l'horloge arrêtée : ce n'est jamais la fin des 5 s
  const undo = page.locator('#trUndo'), txt = undo.locator('.tr-undo-t');
  const tab = (p) => page.locator(`.sub[data-sub="body"] [data-p="${p}"]`);

  // l'onglet Photos : la bulle s'efface tout de suite ; de retour sur Mesures, pas de bulle, la pesée reste supprimée
  await rows.nth(0).locator('.hx').click();
  await expect(undo).toBeVisible();
  await tab('photos').click();
  await expect(undo).toBeHidden();
  await tab('corps').click();
  await expect(undo).toBeHidden();
  await expect(rows).toHaveCount(5);
  expect(await stored(page, 'bodylog')).toEqual(body0.slice(0, 5));

  // toucher l'onglet déjà affiché ne change pas d'endroit : la bulle reste, et « Annuler » marche
  await rows.nth(0).locator('.hx').click();
  await tab('corps').click();
  await expect(undo).toBeVisible();
  await expect(txt).toHaveText('Mesure supprimée');      // un nouveau lot : la précédente est déjà définitive
  await undoBtn(page).click();
  await expect(rows).toHaveCount(5);
  expect(await stored(page, 'bodylog')).toEqual(body0.slice(0, 5));

  // une autre partie (Progression) : même chose
  await rows.nth(0).locator('.hx').click();
  await showView(page, 'progress');
  await expect(undo).toBeHidden();
  await showView(page, 'body');
  await expect(undo).toBeHidden();
  await expect(rows).toHaveCount(4);
  expect(await stored(page, 'bodylog')).toEqual(body0.slice(0, 4));
  // plus tard, rien ne revient (le minuteur de la bulle effacée ne fait rien)
  await page.clock.runFor(6000);
  await expect(undo).toBeHidden();
  await expect(rows).toHaveCount(4);
  expect(await stored(page, 'bodylog')).toEqual(body0.slice(0, 4));
  // et l'annulation fonctionne toujours pour la suppression suivante (plusieurs à la suite comprises)
  await rows.nth(0).locator('.hx').click();
  await rows.nth(0).locator('.hx').click();
  await expect(txt).toHaveText('2 mesures supprimées');
  await undoBtn(page).click();
  await expect(rows).toHaveCount(4);
  expect(await stored(page, 'bodylog')).toEqual(body0.slice(0, 4));
  expect(errors).toEqual([]);
  await context.close();
});

test('la bulle s’efface dès qu’on quitte Mes repas (autre jour, entrée de Nutrition) : le retrait devient définitif', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  const rows = page.locator('#meallog .ml');
  await expect(rows).toHaveCount(3);
  const log0 = await stored(page, 'foodlog');
  const yest0 = log0[dayStr(-1)];
  await freeze(page);
  const undo = page.locator('#trUndo'), txt = undo.locator('.tr-undo-t'), pill = (i) => page.locator('#daypills .pill').nth(i);
  const today = async () => ((await stored(page, 'foodlog'))[dayStr(0)] || []).map((e) => e.fid);

  // un autre jour (mardi) : la bulle s'efface ; de retour sur mercredi, l'aliment reste retiré
  await rows.nth(0).locator('.mx').click();               // f8
  await expect(undo).toBeVisible();
  await pill(1).click();
  await expect(undo).toBeHidden();
  await pill(2).click();
  await expect(undo).toBeHidden();
  await expect(rows).toHaveCount(2);
  expect(await today()).toEqual(['f12', 'c1760000000001']);
  expect((await stored(page, 'foodlog'))[dayStr(-1)]).toEqual(yest0);   // l'autre jour n'a pas bougé

  // l'entrée de Nutrition (le retour en haut de la rubrique) : même chose
  await rows.nth(0).locator('.mx').click();               // f12
  await expect(undo).toBeVisible();
  await page.locator('#v-nutrition > .ps [data-back]').click();
  await expect(undo).toBeHidden();
  await showSub(page, 'nutrition', 'repas');
  await expect(undo).toBeHidden();
  await expect(rows).toHaveCount(1);
  expect(await today()).toEqual(['c1760000000001']);

  // ensuite, « Annuler » fonctionne toujours, à sa place
  await rows.nth(0).locator('[data-a="m"]').click();      // − jusqu'à zéro
  await expect(txt).toHaveText('Aliment retiré');
  await undoBtn(page).click();
  await expect(rows).toHaveCount(1);
  expect(await today()).toEqual(['c1760000000001']);
  await page.clock.runFor(6000);
  await expect(undo).toBeHidden();
  expect(errors).toEqual([]);
  await context.close();
});

test('une suppression d’un autre genre prend la bulle : la précédente devient définitive, « Annuler » ne défait que la nouvelle', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  const body0 = await stored(page, 'bodylog');
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  const meals = page.locator('#meallog .ml'), undo = page.locator('#trUndo'), txt = undo.locator('.tr-undo-t');
  await freeze(page);

  // dans l'app : deux aliments retirés, puis Corps (la bulle s'efface), une mesure supprimée, « Annuler »
  await meals.nth(0).locator('.mx').click();
  await meals.nth(0).locator('.mx').click();
  await expect(txt).toHaveText('2 aliments retirés');
  await showView(page, 'body');
  await expect(undo).toBeHidden();
  await page.locator('#hist .h').nth(0).locator('.hx').click();
  await expect(txt).toHaveText('Mesure supprimée');
  await undoBtn(page).click();
  await expect(undo).toBeHidden();
  expect(await stored(page, 'bodylog')).toEqual(body0);
  expect((await stored(page, 'foodlog'))[dayStr(0)].map((e) => e.fid)).toEqual(['c1760000000001']);   // définitif

  // même sans changer d'endroit (déclenché ici par programme : les deux listes ne sont jamais à l'écran
  // ensemble) : une mesure supprimée pendant la bulle d'un aliment la remplace ; « Annuler » ne remet que la mesure
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  await meals.nth(0).locator('.mx').click();              // le dernier aliment du jour
  await expect(txt).toHaveText('Aliment retiré');
  await page.evaluate(() => document.querySelector('#hist .h .hx').click());
  await expect(undo).toBeVisible();
  await expect(txt).toHaveText('Mesure supprimée');
  await undoBtn(page).click();
  await expect(undo).toBeHidden();
  expect(await stored(page, 'bodylog')).toEqual(body0);
  expect((await stored(page, 'foodlog'))[dayStr(0)]).toBeUndefined();   // l'aliment reste retiré
  await expect(meals).toHaveCount(0);
  // et rien ne bouge ensuite
  await page.clock.runFor(6000);
  await expect(undo).toBeHidden();
  await expect(meals).toHaveCount(0);
  expect(await stored(page, 'bodylog')).toEqual(body0);
  expect(errors).toEqual([]);
  await context.close();
});
