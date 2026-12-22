// Chantier 2, lot 1 (R10) : titres, sous-titres et onglets lisibles sur les décors, en thème sombre et en thème
// clair (notamment Progression et Social, dont le décor a des fleurs claires derrière l'en-tête). On mesure le
// contraste (WCAG) entre la couleur du texte et ce qu'il y a vraiment derrière lui à l'écran : le texte est rendu
// transparent le temps d'une capture (son halo léger, text-shadow, reste : il fait partie de ce qui est derrière
// les lettres), puis chaque pixel du fond est comparé à la couleur du texte. Et pas de texte essentiel sous 12 px.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, showSub, trainingHub, collectErrors, contrast } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

async function open(browser, theme) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url);
  await seedLocalStorage(context, buildData());
  await context.addInitScript((t) => { try { localStorage.setItem('grind:theme', t); } catch (e) { /* rien */ } }, theme);
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await page.waitForFunction(() => !!document.querySelector('.wh-sl'));
  await page.waitForTimeout(800);
  return { context, page, errors };
}

// WCAG AA : 4,5:1 pour le texte courant ; 3:1 pour le grand texte (24 px, ou 18,66 px en gras)
const need = (m) => (m.size >= 24 || (m.size >= 18.66 && m.weight >= 700) ? 3 : 4.5);

// Les en-têtes des parties : titre, sous-titre et onglets (sélectionné ou non)
async function headers(page, view) {
  const v = page.locator('#v-' + view);
  const out = [['titre', v.locator('.vh-t').first()], ['sous-titre', v.locator('.vh-s').first()]];
  const tabs = v.locator('.sub [role="tab"]');
  for (let i = 0; i < (await tabs.count()); i++) {
    const t = tabs.nth(i);
    if (await t.isVisible()) out.push(['onglet « ' + (await t.innerText()).trim() + ' »' + ((await t.getAttribute('aria-selected')) === 'true' ? ' (choisi)' : ''), t]);
  }
  return out;
}

const VIEWS = [['progress', 'Progression'], ['social', 'Social'], ['body', 'Corps'], ['sports', 'Sports'], ['profile', 'Profil']];
for (const theme of ['dark', 'light']) {
  test(`en-têtes lisibles sur les décors, thème ${theme === 'dark' ? 'sombre' : 'clair'} : titres, sous-titres, onglets`, async ({ browser }) => {
    const { context, page, errors } = await open(browser, theme);
    const report = [], fails = [];
    for (const [view, name] of VIEWS) {
      await showView(page, view);
      if (view === 'progress') await showSub(page, 'progress', 'rang');
      await page.waitForTimeout(500);
      for (const [what, loc] of await headers(page, view)) {
        if (!(await loc.isVisible())) continue;
        const m = await contrast(page, loc);
        const line = `${name} · ${what} : ${m.p10.toFixed(2)}:1 (min ${m.min.toFixed(2)}, ${m.size} px)`;
        report.push(line);
        if (m.p10 < need(m)) fails.push(line + ` — il faut ${need(m)}:1`);
      }
    }
    test.info().annotations.push({ type: 'contrastes', description: report.join('\n') });
    if (process.env.CONTRAST_REPORT) console.log(`\n[${theme}]\n` + report.join('\n'));
    expect(fails, 'contrastes insuffisants').toEqual([]);
    expect(errors).toEqual([]);
    await context.close();
  });
}

test('pas de texte essentiel sous 12 px : « Rang » de l’emblème, états des séances, en-têtes de Progression et Social', async ({ browser }) => {
  const { context, page, errors } = await open(browser, 'dark');
  const small = async (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)]
    .filter((e) => e.getClientRects().length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
    .map((e) => ({ t: e.textContent.trim().slice(0, 30), px: parseFloat(getComputedStyle(e).fontSize) }))
    .filter((x) => x.px < 12), sel);
  await expect(page.locator('#hzRankEm .rk-em-k')).toBeVisible();           // « Rang », dans l'emblème de l'accueil
  expect(await small('#hzRankEm .rk-em-k')).toEqual([]);
  await showView(page, 'progress');
  await showSub(page, 'progress', 'rang');
  expect(await small('#v-progress .vh *, #v-progress .sub *')).toEqual([]);
  await showView(page, 'social');
  expect(await small('#v-social .vh *, #v-social .sub *')).toEqual([]);
  await trainingHub(page);
  if (await page.locator('#thRest').isVisible()) await page.locator('#trGo').click();   // jour sans muscu : les cartes
  await expect(page.locator('#trCards .tc-st:visible').first()).toBeVisible();
  expect(await small('#trCards .tc-st, #trCards .tc-st *')).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();
});
