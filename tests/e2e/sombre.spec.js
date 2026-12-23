// Thème sombre par défaut (clair et automatique au choix dans le Profil) et « Mon univers » : la voiture
// et ses deux destinations, la Maison (en coupe, on choisit la pièce) et la Salle de sport (le vestiaire,
// puis la porte de la salle).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, collectErrors, settle } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

async function open(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await offlineThirdParties(context, srv.url);
  await seedLocalStorage(context, buildData());
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  return { context, page, errors };
}
const shot = async (p, name) => { if (process.env.CAPTURES) { await p.waitForTimeout(500); await p.screenshot({ path: '.tmp/captures/sombre-' + name + '.png' }); } };
// éléments visibles restés clairs sur le thème sombre (relecture)
const lightSpots = (p) => p.evaluate(() => {
  const out = new Set();
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect(); if (r.width < 24 || r.height < 16 || r.bottom < 0 || r.top > innerHeight) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
    const m = /rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/.exec(cs.backgroundColor); if (!m) continue;
    const a = m[4] == null ? 1 : +m[4]; const L = (0.2126 * m[1] + 0.7152 * m[2] + 0.0722 * m[3]) / 255;
    if (a > 0.45 && L > 0.8) out.add(el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + '.' + [...el.classList].join('.'));
  }
  return [...out];
});

test('sombre par défaut, clair et automatique au choix, gardés au rechargement', async ({ browser }) => {
  const { context, page: p, errors } = await open(browser);
  await expect(p.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(p.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#17151D');
  const views = ['home', 'nutrition', 'training', 'body', 'progress', 'profile'];
  const report = {};
  for (const v of views) {
    await showView(p, v);
    await expect(p.locator('html')).toHaveAttribute('data-view', v);
    await shot(p, v);
    report[v] = await lightSpots(p);
  }
  if (process.env.CAPTURES) console.log('CLAIRS ' + JSON.stringify(report, null, 1));
  await expect(p.locator('#trHub')).toHaveAttribute('data-ambiance', 'nuit');   // en sombre, la salle reste de nuit
  for (const v of views) expect(report[v], v).toEqual([]);                     // plus rien de clair sur le sombre
  await p.click('#pfTheme [data-theme="light"]');
  await expect(p.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(p.locator('#pfTheme [data-theme="light"]')).toHaveAttribute('aria-pressed', 'true');
  await p.reload(); await settle(p, 1000);
  await expect(p.locator('html')).toHaveAttribute('data-theme', 'light');
  await showView(p, 'profile');
  await p.click('#pfTheme [data-theme="auto"]');
  await expect(p.locator('html')).toHaveAttribute('data-theme', /dark|light/);
  await p.click('#pfTheme [data-theme="dark"]');
  await expect(p.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(errors).toEqual([]);
  await context.close();
});

test('Mon univers : deux destinations, la maison en coupe, le vestiaire avant la salle', async ({ browser }) => {
  const { context, page: p, errors } = await open(browser);
  await expect(p.locator('#mainnav .nv')).toHaveCount(5);
  await p.click('#uvBtn');                                     // son entrée sur l'accueil (lot 4, étape 2)
  await expect(p.locator('#v-univers')).toBeVisible();
  await expect(p.locator('#homeBtn')).toHaveAttribute('aria-current', 'page');   // Mon univers s'allume sous l'Accueil
  await expect(p.locator('#uv .uv-sign')).toHaveCount(2);
  // la voiture remplit l'écran, sans cadre (la vue n'a pas d'animation qui en ferait son repère)
  expect(await p.locator('#uv').boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  await shot(p, 'univers');
  // la Maison : D, le compteur monte, puis la maison en coupe ; on touche la cuisine et on y entre
  await p.click('#uv [data-to="maison"]');
  await expect(p.locator('#uv')).toHaveAttribute('data-state', 'go');
  await expect(p.locator('#uvSpeed')).not.toHaveText('0', { timeout: 1500 });
  await expect(p.locator('#uvHouse')).toBeVisible({ timeout: 4000 });
  await expect(p.locator('#uvCar')).toBeHidden();
  await expect(p.locator('#uvHouse .uv-floor')).toHaveText([/Rooftop/, /Chambre/, /Salon/, /Cuisine/]);
  await shot(p, 'univers-maison');
  await p.click('#uvHouse [data-room="nutrition"]');
  await expect(p.locator('html')).toHaveAttribute('data-view', 'nutrition', { timeout: 3000 });
  await expect(p.locator('.uv-zoom')).toHaveCount(0, { timeout: 2000 });
  // y revenir (l'accueil, puis Mon univers) : il reprend là où on l'avait laissé, la maison (lot 4, étape 4)
  await p.click('#homeBtn'); await p.click('#uvBtn');
  await expect(p.locator('#uvHouse')).toBeVisible();
  await expect(p.locator('#uvCar')).toBeHidden();
  // la voiture ; un toucher pendant le trajet arrive tout de suite
  await p.click('#uvHouse [data-uv="car"]');
  await expect(p.locator('#uvCar')).toBeVisible();
  await p.click('#uv [data-to="maison"]'); await p.click('#uv');
  await expect(p.locator('#uvHouse')).toBeVisible({ timeout: 1000 });
  await p.click('#uvHouse [data-room="body"]');
  await expect(p.locator('html')).toHaveAttribute('data-view', 'body', { timeout: 3000 });
  // la Salle de sport : toujours par le vestiaire ; sans perso, sa place l'attend ; la porte mène à la salle
  await p.click('#homeBtn'); await p.click('#uvBtn');
  await expect(p.locator('#uvHouse')).toBeVisible();
  await p.click('#uvHouse [data-uv="car"]');
  await p.click('#uv [data-to="salle"]');
  await expect(p.locator('#uvGym')).toBeVisible({ timeout: 4000 });
  await expect(p.locator('#uvMe')).toHaveClass(/none/);
  await expect(p.locator('#uvPersoB')).toHaveText('Crée ton perso');
  await shot(p, 'univers-vestiaire');
  await p.click('#uvGym .uv-cta');
  await expect(p.locator('html')).toHaveAttribute('data-view', 'training', { timeout: 3000 });
  // le profil, depuis le vestiaire : Mon univers y reprend
  await p.click('#homeBtn'); await p.click('#uvBtn');
  await expect(p.locator('#uvGym')).toBeVisible({ timeout: 1000 });
  await p.click('#uvGym [data-gym="profil"]');
  await expect(p.locator('html')).toHaveAttribute('data-view', 'profile');
  expect(errors).toEqual([]);
  await context.close();
});

test('Mon univers : ton perso au vestiaire, et sans animations on arrive tout de suite', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 667 }, reducedMotion: 'reduce' });
  await offlineThirdParties(context, srv.url);
  const data = buildData();
  data['perso:img'] = 'data:image/webp;base64,' + readFileSync(new URL('../fixtures/perso-dessin.webp', import.meta.url)).toString('base64');
  await seedLocalStorage(context, data);
  const p = await context.newPage();
  await p.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(p);
  await p.goto(srv.url + '/index.html');
  await settle(p, 1000);
  await p.click('#uvBtn');
  await p.click('#uv [data-to="salle"]');
  await expect(p.locator('#uv')).toHaveAttribute('data-state', 'quick');
  await expect(p.locator('#uvGym')).toBeVisible({ timeout: 1000 });
  await expect(p.locator('#uvMe img')).toHaveAttribute('alt', 'Ton personnage');
  await expect(p.locator('#uvPersoB')).toHaveText('Ton perso');
  await p.click('#uvGym .uv-cta');
  await expect(p.locator('html')).toHaveAttribute('data-view', 'training');
  await p.click('#homeBtn'); await p.click('#uvBtn');
  await expect(p.locator('#uvGym')).toBeVisible();                  // repris au vestiaire (lot 4, étape 4)
  await p.click('#uvGym [data-uv="car"]');
  await p.click('#uv [data-to="maison"]');
  await expect(p.locator('#uvHouse')).toBeVisible({ timeout: 1000 });
  await p.click('#uvHouse [data-room="progress"]');
  await expect(p.locator('html')).toHaveAttribute('data-view', 'progress');
  expect(errors).toEqual([]);
  await context.close();
});
