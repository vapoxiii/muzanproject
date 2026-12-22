// La barre nommée (chantier 2, lot 4, étape 2) : cinq onglets avec leur libellé — Accueil, Training,
// Nutrition, Progression, Profil — et l'onglet de la partie affichée allumé (Sports et Course sous
// Training, Corps sous Progression, Social et Mon univers sous l'Accueil). Mon univers et le Social ont
// leur entrée sur l'accueil ; la roue de Ren garde ce qui n'est pas dans la barre, et son indice se voit.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, collectErrors, settle, showView, showSub, openSession, contrast } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

async function open(browser, { w = 390, h = 844, theme = 'light', data = buildData() } = {}) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url);
  data['grind:theme'] = theme;
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1300);
  return { context, page, errors };
}
const current = (page) => page.locator('#mainnav .nv[aria-current="page"]');
const LABELS = ['Accueil', 'Training', 'Nutrition', 'Progression', 'Profil'];

test('cinq onglets nommés, d’au moins 44 px, libellés entiers et lisibles dès 360 px de large', async ({ browser }) => {
  for (const w of [390, 360]) {
    const { context, page, errors } = await open(browser, { w, h: 760 });
    const tabs = page.locator('#mainnav .nv');
    await expect(tabs).toHaveCount(5);
    await expect(tabs.locator('.nv-l')).toHaveText(LABELS);
    await expect(page.locator('#menuBtn')).toHaveCount(0);                   // Menu a quitté la barre : Ren ouvre la roue
    await expect(page.locator('#mainnav #uvBtn')).toHaveCount(0);            // Mon univers : sur l'accueil
    for (let i = 0; i < 5; i++) {
      const b = await tabs.nth(i).boundingBox();
      expect(b.width, LABELS[i]).toBeGreaterThanOrEqual(44);
      expect(b.height, LABELS[i]).toBeGreaterThanOrEqual(44);
    }
    // aucun libellé coupé ni sous 12 px, l'onglet allumé (en gras) compris
    for (const part of ['home', 'progress']) {
      await showView(page, part);
      const cut = await page.evaluate(() => [...document.querySelectorAll('#mainnav .nv-l')]
        .filter((l) => l.scrollWidth > l.clientWidth + 1 || parseFloat(getComputedStyle(l).fontSize) < 12).map((l) => l.textContent));
      expect(cut, `${w} px, ${part}`).toEqual([]);
    }
    expect(errors).toEqual([]);
    await context.close();
  }
});

test('l’onglet allumé suit la partie affichée, un seul à la fois ; la roue ouverte ne l’éteint pas', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  const OF = { home: 'Accueil', training: 'Training', sports: 'Training', course: 'Training', nutrition: 'Nutrition', progress: 'Progression', body: 'Progression', profile: 'Profil', social: 'Accueil', univers: 'Accueil' };
  for (const [part, label] of Object.entries(OF)) {
    await showView(page, part);
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.view)).toBe(part);
    await expect(current(page)).toHaveCount(1);
    await expect(current(page).locator('.nv-l'), part).toHaveText(label);
  }
  await showView(page, 'home');
  await page.locator('#hdRen').tap();
  await expect(page.locator('html')).toHaveClass(/wh-open/);
  await expect(current(page).locator('.nv-l')).toHaveText('Accueil');
  expect(errors).toEqual([]);
  await context.close();
});

test('un onglet touché dans sa partie ramène à son entrée, en haut ; touché ailleurs, à sa partie', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  // la séance → l'onglet Training : l'entrée de Training (la salle)
  await openSession(page, 'hautA');
  await expect(page.locator('#v-training > .ps')).toBeVisible();
  await page.locator('#trBtn').tap();
  await expect(page.locator('#trHub')).toBeVisible();
  expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(0);
  // une rubrique de la Nutrition → l'onglet Nutrition : la cuisine
  await page.locator('#nuBtn').tap();
  await expect(page.locator('#nutHub')).toBeVisible();
  await showSub(page, 'nutrition', 'repas');
  await expect(page.locator('#np-repas')).toBeVisible();
  await page.locator('#nuBtn').tap();
  await expect(page.locator('#nutHub')).toBeVisible();
  // depuis la Progression : la séance et le repas à deux touchers
  await page.locator('#progBtn').tap();
  await page.locator('#trBtn').tap();
  if (await page.locator('#thRest').isVisible()) await page.locator('#trGo').tap();   // un jour sans muscu : « Je m'entraîne quand même »
  await page.locator('#trGo').tap();
  await expect(page.locator('#v-training > .ps #sessions .card')).toBeVisible();
  await page.locator('#progBtn').tap();
  await page.locator('#nuBtn').tap();
  await page.locator('#nutHub .ph-tile[data-act="add"]').tap();
  await expect(page.locator('#picker')).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});

test('l’accueil : Mon univers et le Social à un toucher ; l’indice de la roue se voit et ouvre la roue', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  const uv = page.locator('#uvBtn'), so = page.locator('#hdSocial'), hint = page.locator('#hdHint');
  for (const [b, t] of [[uv, 'Mon univers'], [so, 'Social']]) {
    await expect(b).toBeVisible();
    await expect(b).toContainText(t);
    const box = await b.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await expect(page.locator('#hdSocialN')).toBeHidden();                     // sans compte : pas de nombre
  // le niveau du rang garde son style : la pastille du Social a sa propre classe
  expect(await page.locator('#hzLvl').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText('Touche Ren pour choisir où aller');
  // l'indice ne bloque rien : le toucher passe au personnage, qui ouvre la roue
  const hb = await hint.boundingBox();
  await page.touchscreen.tap(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await expect(page.locator('html')).toHaveClass(/wh-open/);
  await expect(hint).toBeHidden();                                           // roue ouverte : l'indice s'efface
  await page.locator('.wh-mid').tap();
  await expect(page.locator('html')).not.toHaveClass(/wh-open/);
  // Mon univers et le Social, chacun en un toucher
  await uv.tap();
  await expect(page.locator('#uvCar')).toBeVisible();
  await page.locator('#homeBtn').tap();
  await so.tap();
  await expect(page.locator('#v-social')).toBeVisible();
  await expect(current(page).locator('.nv-l')).toHaveText('Accueil');
  expect(errors).toEqual([]);
  await context.close();
});

test('petit écran (375 × 667) : l’accueil garde tout visible, sans recouvrement', async ({ browser }) => {
  const { context, page, errors } = await open(browser, { w: 375, h: 667 });
  const boxes = {};
  for (const id of ['hdChr', 'uvBtn', 'hdSocial', 'hdHint', 'goalB', 'mainnav']) boxes[id] = await page.locator('#' + id).boundingBox();
  for (const id of ['hdChr', 'uvBtn', 'hdSocial', 'hdHint']) {
    expect(boxes[id].y, id).toBeGreaterThan(0);
    expect(boxes[id].y + boxes[id].height, id + ' au-dessus des cartes du jour').toBeLessThanOrEqual(boxes.goalB.y);
  }
  const over = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  expect(over(boxes.uvBtn, boxes.hdSocial)).toBe(false);
  expect(over(boxes.hdSocial, boxes.hdHint)).toBe(false);
  expect(over(boxes.hdChr, boxes.uvBtn)).toBe(false);
  expect(errors).toEqual([]);
  await context.close();
});

for (const theme of ['light', 'dark']) {
  test(`contrastes, thème ${theme === 'dark' ? 'sombre' : 'clair'} : barre, entrées de l’accueil, indice, roue`, async ({ browser }) => {
    const { context, page, errors } = await open(browser, { theme });
    const need = (m) => (m.size >= 24 || (m.size >= 18.66 && m.weight >= 700) ? 3 : 4.5);
    const report = [], fails = [];
    const check = async (what, loc) => {
      const m = await contrast(page, loc);
      const line = `${what} : ${m.p10.toFixed(2)}:1 (${m.size} px)`;
      report.push(line);
      if (m.p10 < need(m)) fails.push(line + ` — il faut ${need(m)}:1`);
    };
    for (const l of LABELS) await check('barre « ' + l + ' »' + (l === 'Accueil' ? ' (allumé)' : ''), page.locator('#mainnav .nv-l', { hasText: l }));
    await check('accueil « Mon univers »', page.locator('#uvBtn span'));
    await check('accueil « Social »', page.locator('#hdSocial span'));
    await check('indice de la roue', page.locator('#hdHint'));
    await page.locator('#hdRen').tap();
    await expect(page.locator('html')).toHaveClass(/wh-open/);
    await page.waitForTimeout(900);
    for (const k of ['sports', 'course', 'body', 'social', 'univers']) await check('roue « ' + k + ' »', page.locator(`.wh-l[data-go="${k}"] span`));
    test.info().annotations.push({ type: 'contrastes', description: report.join('\n') });
    expect(fails, 'contrastes insuffisants').toEqual([]);
    expect(errors).toEqual([]);
    await context.close();
  });
}
