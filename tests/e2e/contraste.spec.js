// Chantier 2, lot 1 (R10) : titres, sous-titres et onglets lisibles sur les décors, en thème sombre et en thème
// clair (notamment Progression et Social, dont le décor a des fleurs claires derrière l'en-tête). On mesure le
// contraste (WCAG) entre la couleur du texte et ce qu'il y a vraiment derrière lui à l'écran : le texte est rendu
// transparent le temps d'une capture (son halo léger, text-shadow, reste : il fait partie de ce qui est derrière
// les lettres), puis chaque pixel du fond est comparé à la couleur du texte. Et pas de texte essentiel sous 12 px.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, showSub, trainingHub, collectErrors } from './helpers.js';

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

const lum = (r, g, b) => { const L = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * L(r) + 0.7152 * L(g) + 0.0722 * L(b); };
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

// Contraste d'un texte avec son fond réel : celui que dépassent 90 % des pixels du fond sous le texte
// (les quelques pixels les plus défavorables, bords d'un pétale par exemple, ne comptent pas seuls).
async function contrast(page, loc) {
  const info = await loc.evaluate((e) => {
    const r = document.createRange(); r.selectNodeContents(e);
    const rs = [...r.getClientRects()].filter((x) => x.width > 0 && x.height > 0);
    const box = { x: Math.min(...rs.map((x) => x.left)), y: Math.min(...rs.map((x) => x.top)) };
    box.width = Math.max(...rs.map((x) => x.right)) - box.x; box.height = Math.max(...rs.map((x) => x.bottom)) - box.y;
    const c = getComputedStyle(e).color.match(/[\d.]+/g).map(Number);
    return { box, color: c, size: parseFloat(getComputedStyle(e).fontSize), weight: +getComputedStyle(e).fontWeight };
  });
  // ce qu'il y a derrière les lettres : le texte (et ses enfants) transparent le temps de la capture
  await loc.evaluate((e) => { for (const n of [e, ...e.querySelectorAll('*')]) { n.dataset.ctS = n.getAttribute('style') || ''; n.style.setProperty('color', 'transparent', 'important'); n.style.setProperty('-webkit-text-fill-color', 'transparent', 'important'); } });
  const png = await page.screenshot({ clip: info.box, animations: 'disabled' });
  await loc.evaluate((e) => { for (const n of [e, ...e.querySelectorAll('*')]) { if (n.dataset.ctS) n.setAttribute('style', n.dataset.ctS); else n.removeAttribute('style'); delete n.dataset.ctS; } });
  const px = await page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    return Array.from(x.getImageData(0, 0, c.width, c.height).data);
  }, png.toString('base64'));
  const [r, g, b, a = 1] = info.color;
  const out = [];
  for (let i = 0; i < px.length; i += 4) {
    // une couleur de texte translucide se mélange au fond
    const fr = r * a + px[i] * (1 - a), fg = g * a + px[i + 1] * (1 - a), fb = b * a + px[i + 2] * (1 - a);
    out.push(ratio(lum(fr, fg, fb), lum(px[i], px[i + 1], px[i + 2])));
  }
  out.sort((p, q) => p - q);
  return { p10: out[Math.floor(out.length * 0.1)], min: out[0], size: info.size, weight: info.weight };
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
