// Mes repas (lot 5) : la quantité en clair et la quantité précise (grammes ou portions), la recherche de
// « Ajouter un aliment » (favoris et habitudes d'abord, sans accents), retirer un aliment de sa liste sans
// effacer les jours où il a été mangé, et minuit l'app ouverte.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, showSub, collectErrors, settle, readIDB } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

const TODAY = '2026-10-21', YESTERDAY = '2026-10-20';
async function open(browser, { data = buildData(), now = FIXED_NOW } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url);
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  await page.clock.setFixedTime(now);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  return { context, page, errors };
}
const stored = async (page, k) => { const r = (await readIDB(page)).kv.find((x) => x.k === k); return r && r.v != null ? JSON.parse(r.v) : null; };
const row = (page, name) => page.locator('#meallog .ml', { hasText: name });

test('les grammes en clair, et la quantité précise en grammes ou en portions', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await expect(row(page, 'Flocons').locator('.mq')).toHaveText('40\u00a0g');
  await expect(row(page, 'Whey').locator('.mq')).toHaveText('30\u00a0g');
  await expect(row(page, 'Bowl poulet riz').locator('.mq')).toHaveCount(0);   // compté en portions : le nombre suffit

  // les flocons (portion de 40 g) : quantités toutes faites, puis 55 g tapés
  await row(page, 'Flocons').locator('.qv').click();
  const sh = page.locator('.qt-sheet');
  await expect(sh.locator('#qtIn')).toHaveValue('40');
  await expect(sh.locator('.sr-chips button')).toHaveText(['20\u00a0g', '40\u00a0g', '60\u00a0g', '80\u00a0g']);
  await sh.locator('.sr-chips button', { hasText: '60' }).click();
  await expect(sh.locator('#qtIn')).toHaveValue('60');
  await expect(sh.locator('[data-v="k"]')).toHaveText('225');
  await sh.locator('#qtIn').fill('55');
  await expect(sh.locator('[data-v="k"]')).toHaveText('206');
  await sh.locator('[data-k="ok"]').click();
  await expect(sh).toHaveCount(0);
  await expect(row(page, 'Flocons').locator('.mq')).toHaveText('55\u00a0g');
  await expect(row(page, 'Flocons').locator('.mk')).toHaveText('206 kcal');
  expect((await stored(page, 'foodlog'))[TODAY]).toContainEqual({ fid: 'f8', q: 1.375 });
  // le total du jour suit : 206,25 + 120 + 620
  await expect(page.locator('#caleaten')).toHaveText('946 mangées');

  // une saisie impossible : un message, rien ne change
  await row(page, 'Flocons').locator('.qv').click();
  await sh.locator('#qtIn').fill('0');
  await sh.locator('[data-k="ok"]').click();
  await expect(sh.locator('.qt-err')).toBeVisible();
  await sh.locator('[data-k="x"]').click();
  expect((await stored(page, 'foodlog'))[TODAY]).toContainEqual({ fid: 'f8', q: 1.375 });

  // un repas sans grammes : en portions
  await row(page, 'Bowl poulet riz').locator('.qv').click();
  await expect(sh.locator('.sr-qi span')).toHaveText('portion(s)');
  await sh.locator('#qtIn').fill('0,5');
  await sh.locator('#qtIn').press('Enter');
  await expect(row(page, 'Bowl poulet riz').locator('.qv span')).toHaveText('0,5');
  await expect(row(page, 'Bowl poulet riz').locator('.mk')).toHaveText('310 kcal');
  // − et + font au moins 36 × 44 px (32 × 36 avant)
  const b = await row(page, 'Whey').locator('[data-a="p"]').boundingBox();
  expect(b.width).toBeGreaterThanOrEqual(36); expect(b.height).toBeGreaterThanOrEqual(44);
  expect(errors).toEqual([]);
  await context.close();
});

test('ajouter un aliment : favoris et habitudes d’abord, recherche sans accents, sans les repas IA ponctuels', async ({ browser }) => {
  const data = buildData();
  const lib = JSON.parse(data.foodlib || '[]');
  const log = JSON.parse(data.foodlog);
  // (les données de test passent par le stockage local : foodlib et foodlog sont des chaînes)
  data.foodlib = JSON.stringify([...(lib.length ? lib : []), { id: 'tmp1760000000003', n: 'Mon assiette du midi', k: 540, p: 30, g: 50, l: 20, u: '1 portion' }]);
  log['2026-10-19'] = [{ fid: 'tmp1760000000003', q: 1 }];
  data.foodlog = JSON.stringify(log);
  const { context, page, errors } = await open(browser, { data });
  await page.click('#openpick');
  // (les lignes de Mes aliments ; le catalogue, dessous depuis le lot catalogue, a sa propre section : catalogue.spec.js)
  const names = () => page.locator('#foodresults .fr:not(.fr-cat) .frn').evaluateAll((els) => els.map((e) => e.firstChild.textContent));
  // les plus notés ces 30 jours d'abord (poulet et riz, deux fois hier), puis les autres habitudes et favoris
  const first = await names();
  expect(first.slice(0, 2)).toEqual(['Blanc de poulet', 'Riz cuit']);
  expect(first).toContain('Bowl poulet riz');
  expect(first).not.toContain('Mon assiette du midi');
  await page.fill('#foodsearch', 'oeuf');
  await expect.poll(names).toEqual(['Œuf']);
  await page.fill('#foodsearch', 'pates');
  await expect.poll(names).toEqual(['Pâtes cuites']);
  await page.fill('#foodsearch', 'poulet blanc');
  await expect.poll(names).toEqual(['Blanc de poulet']);
  await page.fill('#foodsearch', 'assiette');
  await expect(page.locator('#foodresults > .none').first()).toHaveText('Rien dans Mes aliments.');
  await expect.poll(names).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();
});

test('retirer un aliment de sa liste : les jours où il a été mangé gardent leurs calories ; annuler', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await page.click('#openpick');
  await page.click('#managetgl');
  const mg = (n) => page.locator('#managelist .mgr', { hasText: n });
  // jamais noté : il part
  await mg('Pomme de terre cuite').locator('[aria-label="Supprimer"]').click();
  await expect(page.locator('#trUndo')).toContainText('Aliment retiré de ta liste');
  await expect.poll(async () => (await stored(page, 'foodlib')).some((f) => f.id === 'f23')).toBe(false);
  // annuler : il revient
  await page.locator('#trUndo button').click();
  await expect.poll(async () => (await stored(page, 'foodlib')).some((f) => f.id === 'f23')).toBe(true);
  // noté hier (2 × 100 g) : caché de la liste, mais gardé pour hier
  await mg('Blanc de poulet').locator('[aria-label="Supprimer"]').click();
  await expect(mg('Blanc de poulet')).toHaveCount(0);
  await expect.poll(async () => (await stored(page, 'foodlib')).find((f) => f.id === 'f4')).toMatchObject({ old: 1 });
  await page.fill('#foodsearch', 'poulet');
  await expect(page.locator('#foodresults .frn')).toHaveCount(1);          // le bowl seulement
  await page.click('#pickclose');
  await page.locator('#daypills .pill').nth(1).click();                      // mardi, hier
  await expect(page.locator('#mealday')).toHaveText('Repas du mardi 20 octobre');
  await expect(row(page, 'Blanc de poulet').locator('.mk')).toHaveText('330 kcal');
  await expect(page.locator('#dtot')).toContainText('710 kcal');
  expect((await stored(page, 'foodlog'))[YESTERDAY]).toContainEqual({ fid: 'f4', q: 2 });
  expect(errors).toEqual([]);
  await context.close();
});

test('modifier un aliment déjà noté : corriger aussi les jours passés, ou seulement à partir d’aujourd’hui', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  const mg = (n) => page.locator('#managelist .mgr', { hasText: n });
  const ask = page.locator('.tr-choice');
  // le poulet, noté hier (2 × 100 g), est noté aussi aujourd'hui
  await page.click('#openpick');
  await page.fill('#foodsearch', 'blanc de poulet');
  // (la ligne de Mes aliments : le catalogue, dessous, a aussi des « Blanc de poulet »)
  await page.locator('#foodresults .fr:not(.fr-cat)', { hasText: 'Blanc de poulet' }).click();
  await page.click('#managetgl');

  // le nom seul : pas de question
  await mg('Blanc de poulet').locator('[aria-label="Modifier"]').click();
  await page.fill('#nf_n', 'Blanc de poulet grillé');
  await page.click('#nf_save');
  await expect(ask).toHaveCount(0);
  await expect.poll(async () => (await stored(page, 'foodlib')).find((f) => f.id === 'f4').n).toBe('Blanc de poulet grillé');

  // les calories : la question ; Annuler ne change rien, le formulaire reste ouvert
  await mg('Blanc de poulet grillé').locator('[aria-label="Modifier"]').click();
  await page.fill('#nf_k', '120');
  await page.click('#nf_save');
  await expect(ask.locator('.ask-t')).toHaveText('Corriger aussi les jours passés ?');
  await expect(ask.locator('.ask-p')).toHaveText('Cet aliment est déjà noté sur un jour passé.');
  await expect(ask.locator('[data-a="1"]')).toBeDisabled();                  // pas de choix par défaut
  await ask.locator('[data-a="0"]').click();
  await expect(ask).toHaveCount(0);
  await expect(page.locator('#nf_k')).toHaveValue('120');
  expect((await stored(page, 'foodlib')).find((f) => f.id === 'f4').k).toBe(165);

  // « Non, à partir d'aujourd'hui » : hier garde 165 kcal pour 100 g, aujourd'hui passe à 120
  await page.click('#nf_save');
  await ask.locator('.ch-o', { hasText: 'Non, à partir d’aujourd’hui' }).click();
  await ask.locator('[data-a="1"]').click();
  await expect(page.locator('#trToast')).toContainText('les jours passés gardent les anciennes');
  await page.click('#pickclose');
  await expect(row(page, 'Blanc de poulet grillé').locator('.mk')).toHaveText('120 kcal');
  const lib = await stored(page, 'foodlib'), log = await stored(page, 'foodlog');
  const snap = lib.find((f) => f.of === 'f4');
  expect(snap).toMatchObject({ n: 'Blanc de poulet grillé', k: 165, u: '100 g', old: 1 });
  expect(lib.find((f) => f.id === 'f4')).toMatchObject({ k: 120 });
  expect(log[YESTERDAY]).toContainEqual({ fid: snap.id, q: 2 });
  expect(log[TODAY]).toContainEqual({ fid: 'f4', q: 1, s: { pdj: 1 } });
  await page.locator('#daypills .pill').nth(1).click();                      // mardi, hier
  await expect(row(page, 'Blanc de poulet grillé').locator('.mk')).toHaveText('330 kcal');
  await expect(page.locator('#dtot')).toContainText('710 kcal');
  // l'ancienne version n'est pas proposée ; le poulet reste en tête des aliments fréquents
  await page.click('#openpick');
  await page.fill('#foodsearch', 'poulet grille');
  await expect(page.locator('#foodresults .fr:not(.fr-cat) .frn')).toHaveCount(1);   // (Mes aliments ; le catalogue a sa section)
  await expect(page.locator('#quickrow .qchip', { hasText: 'Blanc de poulet grillé' })).toHaveCount(1);

  // le riz, noté hier seulement : « Oui, corriger aussi ces jours »
  await page.fill('#foodsearch', '');
  await page.click('#managetgl');
  await expect(page.locator('#managelist')).toBeVisible();
  await mg('Riz cuit').locator('[aria-label="Modifier"]').click();
  await page.fill('#nf_k', '140');
  await page.click('#nf_save');
  await ask.locator('.ch-o', { hasText: 'Oui, corriger aussi ces jours' }).click();
  await ask.locator('[data-a="1"]').click();
  await expect(ask).toHaveCount(0);
  await page.click('#pickclose');
  await expect(row(page, 'Riz cuit').locator('.mk')).toHaveText('280 kcal');
  expect((await stored(page, 'foodlib')).filter((f) => f.of === 'f6')).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();
});

test('les créneaux : petit-déjeuner, déjeuner, collation, dîner ; ajouter, ranger, retirer, annuler', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  const head = (s) => page.locator(`#meallog .ms-h[data-slot="${s}"]`);
  const inSlot = (s, n) => page.locator(`#meallog .ml[data-slot="${s}"]`, { hasText: n });
  // ce qui a été noté avant les créneaux reste « sans créneau » ; les quatre repas sont là
  await expect(page.locator('#meallog .ms-n')).toHaveText(['Sans créneau', 'Petit-déjeuner', 'Déjeuner', 'Collation', 'Dîner']);
  await expect(head('').locator('.ms-k')).toHaveText('890 kcal');
  // un ajout, à 10 h : le petit-déjeuner
  await page.click('#openpick');
  await expect(page.locator('#pkSlots [aria-checked="true"]')).toHaveText('Petit-déj');
  await page.fill('#foodsearch', 'skyr nature');
  await page.locator('#foodresults .fr').first().click();
  await page.click('#pickclose');
  await expect(inSlot('pdj', 'Skyr nature')).toHaveCount(1);
  await expect(head('pdj').locator('.ms-k')).toHaveText('95 kcal');
  // depuis le dîner : le créneau choisi d'office ; le même aliment dans deux repas, deux lignes
  await head('din').locator('.ms-add').click();
  await expect(page.locator('#pkSlots [aria-checked="true"]')).toHaveText('Dîner');
  await page.fill('#foodsearch', 'skyr nature');
  await page.locator('#foodresults .fr').first().click();
  await page.click('#pickclose');
  await expect(inSlot('din', 'Skyr nature')).toHaveCount(1);
  await expect(page.locator('#meallog .ml', { hasText: 'Skyr nature' })).toHaveCount(2);
  await expect(page.locator('#dtot')).toContainText('1 080 kcal');
  expect((await stored(page, 'foodlog'))[TODAY]).toContainEqual({ fid: 'f1', q: 2, s: { pdj: 1, din: 1 } });
  // ranger les flocons (sans créneau) au petit-déjeuner, depuis leur quantité
  await inSlot('', 'Flocons').locator('.qv').click();
  await page.locator('.qt-sheet .qt-slots [data-slot="pdj"]').click();
  await page.locator('.qt-sheet [data-k="ok"]').click();
  await expect(inSlot('pdj', 'Flocons')).toHaveCount(1);
  await expect(inSlot('', 'Flocons')).toHaveCount(0);
  await expect(head('pdj').locator('.ms-k')).toHaveText('245 kcal');
  // « − » jusqu'à zéro au dîner : seul le dîner part ; « Annuler » le remet
  await inSlot('din', 'Skyr nature').locator('[data-a="m"]').click();
  await expect(inSlot('din', 'Skyr nature')).toHaveCount(0);
  await expect(inSlot('pdj', 'Skyr nature')).toHaveCount(1);
  await page.locator('#trUndo button').click();
  await expect(inSlot('din', 'Skyr nature')).toHaveCount(1);
  expect((await stored(page, 'foodlog'))[TODAY]).toContainEqual({ fid: 'f1', q: 2, s: { pdj: 1, din: 1 } });
  expect(errors).toEqual([]);
  await context.close();
});

test('minuit, l’app ouverte : Mes repas passe au nouveau jour ; un autre jour choisi reste choisi', async ({ browser }) => {
  const { context, page, errors } = await open(browser, { now: new Date('2026-10-21T23:58:00+02:00') });
  await expect(page.locator('#mealday')).toHaveText('Repas d’aujourd’hui');
  await page.clock.setFixedTime(new Date('2026-10-22T00:02:00+02:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('#mealday')).toHaveText('Repas d’aujourd’hui');
  await expect(page.locator('#daypills .pill.sel')).toHaveClass(/today/);
  await expect(page.locator('#meallog')).toContainText('Rien de noté pour ce jour');
  // un repas ajouté maintenant tombe sur jeudi, pas sur mercredi
  await page.click('#openpick');
  await page.fill('#foodsearch', 'skyr nature');
  await page.locator('#foodresults .fr').first().click();
  await page.click('#pickclose');
  const log = await stored(page, 'foodlog');
  expect(log['2026-10-22']).toEqual([{ fid: 'f1', q: 1, s: { col: 1 } }]);   // la nuit : une collation
  expect(log[TODAY]).toHaveLength(3);

  // lundi choisi à la main avant minuit : il reste choisi
  await page.locator('#daypills .pill').nth(0).click();
  await page.clock.setFixedTime(new Date('2026-10-23T00:01:00+02:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('#mealday')).toHaveText('Repas du lundi 19 octobre');
  expect(errors).toEqual([]);
  await context.close();
});

test('petit écran (360 px) : kcal et macros de chaque repas lisibles en entier', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url);
  await seedLocalStorage(context, buildData());
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  for (const d of [2, 1]) {
    await page.locator('#daypills .pill').nth(d).click();
    const cut = await page.evaluate(() => [...document.querySelectorAll('#meallog .ml')].filter((r) => { const m = r.querySelector('.mm'); return m.scrollWidth > m.clientWidth + 1; }).map((r) => r.querySelector('.mn').textContent));
    expect(cut).toEqual([]);
  }
  expect(errors).toEqual([]);
  await context.close();
});
