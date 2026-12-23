// Décrire un repas (lot 5) : l'IA (simulée) lit la description aliment par aliment ; chaque aliment dit d'où
// vient sa valeur (quantité donnée, estimée, mes aliments) ; on corrige, on ajoute un oubli depuis Mes aliments,
// le total est signalé comme une estimation tant qu'une valeur vient de l'IA. La même description ne repart
// pas à l'IA ; ce qui est déjà dans Mes aliments se note sans analyse.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, showSub, collectErrors, settle, readIDB } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

const RIZ_POULET = { nom: 'Riz, poulet et huile', aliments: [
  { n: 'Riz blanc cuit', donne: true, q: 'Quelle quantité de riz ?', options: [{ l: '120 g', k: 156, p: 3.2, gluc: 34, lip: 0.4 }, { l: '150 g', k: 195, p: 4, gluc: 42, lip: 0.5 }, { l: '180 g', k: 234, p: 4.9, gluc: 50, lip: 0.5 }],
    slider: { unit: 'g', min: 30, max: 400, step: 10, k_per_unit: 1.3, p_per_unit: 0.027, gluc_per_unit: 0.28, lip_per_unit: 0.003, default: 150 } },
  { n: 'Blanc de poulet grillé', donne: true, q: 'Quelle quantité de poulet ?', options: [{ l: '150 g', k: 248, p: 46, gluc: 0, lip: 5.4 }, { l: '180 g', k: 297, p: 56, gluc: 0, lip: 6.5 }, { l: '210 g', k: 347, p: 65, gluc: 0, lip: 7.6 }] },
  { n: 'Huile d’olive', donne: false, q: 'Quelle quantité d’huile ?', options: [{ l: 'Aucune', k: 0, p: 0, gluc: 0, lip: 0 }, { l: '1 c. à soupe', k: 119, p: 0, gluc: 0, lip: 13.5 }, { l: '2 c. à soupe', k: 238, p: 0, gluc: 0, lip: 27 }] },
] };

async function open(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url);
  const st = { asked: [], reply: RIZ_POULET };
  await context.route('https://api.anthropic.com/v1/messages', (r) => {
    st.asked.push(JSON.parse(r.request().postData()));
    if (st.refuse) return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ content: [], stop_reason: 'refusal' }) });
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(st.reply) }], stop_reason: 'end_turn' }) });
  });
  const data = buildData();
  data['ai:key'] = 'sk-ant-test';
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'repas');
  return { context, page, errors, st };
}
const TXT = '150 g de riz, 180 g de poulet et une cuillère d’huile d’olive';

test('chaque aliment et sa quantité ; corriger ; mon aliment ; un oubli ; l’estimation signalée', async ({ browser }) => {
  const { context, page, errors, st } = await open(browser);
  await page.click('#aibtn');
  await page.fill('#aitext', TXT);
  await page.click('#aigo');
  await expect(page.locator('.plate-t')).toHaveText('3 aliments compris');
  expect(st.asked).toHaveLength(1);
  // Claude Haiku 5.5, sans réflexion préalable ; longueur relevée de 30 % (le même texte compte plus de jetons)
  expect(st.asked[0]).toMatchObject({ model: 'claude-haiku-5-5', max_tokens: 2400, thinking: { type: 'disabled' } });
  const prompt = st.asked[0].messages[0].content;
  expect(prompt).toContain(TXT);
  expect(prompt).toContain('"donne"');

  const items = page.locator('#aistep2 .pi');
  await expect(items.locator('.pi-n')).toHaveText(['Riz blanc cuitquantité donnée', 'Blanc de poulet grilléquantité donnée', 'Huile d’olivequantité estimée']);
  await expect(items.nth(0).locator('.qopts button.on')).toHaveText('150 g');
  await expect(page.locator('#aiestim .ev')).toHaveText('611 kcal');
  await expect(page.locator('#aiestim .e-est')).toHaveText('Estimation de l’IA : vérifie les quantités avant d’ajouter.');

  // corriger le riz : 180 g
  await items.nth(0).locator('.qopts button', { hasText: '180 g' }).click();
  await expect(items.nth(0).locator('.pi-k')).toHaveText('234 kcal');
  await expect(page.locator('#aiestim .ev')).toHaveText('650 kcal');
  // les valeurs de Grind plutôt que l'estimation : mes aliments « Riz cuit » et « Blanc de poulet », mêmes grammes
  await items.nth(0).locator('.ai-mine').click();
  await expect(items.nth(0).locator('.pi-n')).toHaveText('Riz blanc cuitmes aliments');
  await expect(items.nth(0).locator('.ai-scan-n')).toHaveText('Riz cuit (180\u00a0g)');
  await items.nth(1).locator('.ai-mine').click();
  await expect(items.nth(1).locator('.pi-k')).toHaveText('297 kcal');
  // l'huile : pas dans l'assiette finalement ; tout vient alors de Grind
  await items.nth(2).locator('.pi-h').click();
  await expect(page.locator('#aiestim .ev')).toHaveText('531 kcal');
  await expect(page.locator('#aiestim .e-est')).toHaveText('Calculé avec tes aliments et les produits scannés.');

  // un oubli, pris dans Mes aliments, sans appel à l'IA : un skyr
  await page.locator('#aistep2 .ai-add').click();
  const pk = page.locator('.pk-sheet');
  await pk.locator('input[type="search"]').fill('skyr nat');
  await pk.locator('.fr', { hasText: 'Skyr nature' }).click();
  await expect(pk.locator('#pkIn')).toHaveValue('150');
  await pk.locator('[data-k="ok"]').click();
  await expect(pk).toHaveCount(0);
  await expect(items).toHaveCount(4);
  await expect(items.nth(3).locator('.pi-n')).toHaveText('Skyr naturemes aliments');
  await expect(page.locator('#aiestim .ev')).toHaveText('626 kcal');
  expect(st.asked).toHaveLength(1);

  await page.locator('#aistep2 > .aibtn').click();
  await expect(page.locator('#aimodal')).toBeHidden();
  // aliment par aliment : mes aliments (riz, poulet) et l'oubli (skyr) avec leur quantité ; l'huile retirée n'est pas notée
  const row = (n) => page.locator('#meallog .ml', { hasText: n });
  await expect(row('Riz cuit').locator('.mq')).toHaveText('180 g');
  await expect(row('Riz cuit').locator('.mk')).toHaveText('234 kcal');
  await expect(row('Blanc de poulet').locator('.mk')).toHaveText('297 kcal');
  await expect(row('Skyr nature').locator('.mk')).toHaveText('95 kcal');
  await expect(row('Huile')).toHaveCount(0);
  await expect(page.locator('#dtot')).toContainText('1 516 kcal');             // 890 + 626

  // la même description, un peu plus tard : l'analyse revient sans nouvel appel
  await page.click('#aibtn');
  await page.fill('#aitext', TXT);
  await page.click('#aigo');
  await expect(page.locator('.plate-t')).toHaveText('3 aliments compris');
  expect(st.asked).toHaveLength(1);
  expect(errors).toEqual([]);
  await context.close();
});

test('déjà dans Mes aliments : un toucher, sans analyse', async ({ browser }) => {
  const { context, page, errors, st } = await open(browser);
  await page.click('#aibtn');
  await expect(page.locator('#aiLocal')).toBeHidden();
  await page.fill('#aitext', 'mon bowl poulet riz du midi');
  await expect(page.locator('#aiLocal .qchip')).toHaveText(['Bowl poulet riz620']);
  await page.locator('#aiLocal .qchip').click();
  await expect(page.locator('#aimodal')).toBeHidden();
  await expect(page.locator('#trToast')).toContainText('Bowl poulet riz : ajouté à ta journée');
  const log = JSON.parse((await readIDB(page)).kv.find((r) => r.k === 'foodlog').v);
  expect(log['2026-10-21']).toContainEqual({ fid: 'c1760000000001', q: 2, s: { pdj: 1 } });   // la portion d'avant reste sans créneau
  expect(st.asked).toHaveLength(0);
  expect(errors).toEqual([]);
  await context.close();
});

test('rien de reconnu : un message clair, réécrire ou ajouter à la main', async ({ browser }) => {
  const { context, page, errors, st } = await open(browser);
  st.reply = { nom: '', aliments: [] };
  await page.click('#aibtn');
  await page.fill('#aitext', 'bonne journée');
  await page.click('#aigo');
  await expect(page.locator('#aistep2')).toContainText('Je n’ai pas reconnu de repas dans ce texte');
  await page.locator('#aistep2 .aibtn', { hasText: 'Réécrire' }).click();
  await expect(page.locator('#aitext')).toHaveValue('bonne journée');
  expect(errors).toEqual([]);
  await context.close();
});

test('demande refusée par l’IA : un message clair, la description revient pour la reformuler', async ({ browser }) => {
  const { context, page, errors, st } = await open(browser);
  st.refuse = true;
  await page.click('#aibtn');
  await page.fill('#aitext', TXT);
  await page.click('#aigo');
  await expect(page.locator('#aistep2 .ai-err .err')).toHaveText('L’IA n’a pas pu traiter cette demande. Reformule-la, ou ajoute l’aliment à la main.');
  await page.locator('#aistep2 .ai-err .aibtn', { hasText: 'Modifier ma description' }).click();
  await expect(page.locator('#aistep1')).toBeVisible();
  await expect(page.locator('#aitext')).toHaveValue(TXT);
  expect(st.asked).toHaveLength(1);
  // le refus n'est pas gardé : la même description repart à l'IA
  st.refuse = false;
  await page.click('#aigo');
  await expect(page.locator('.plate-t')).toHaveText('3 aliments compris');
  expect(st.asked).toHaveLength(2);
  expect(errors).toEqual([]);
  await context.close();
});
