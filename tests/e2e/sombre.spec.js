// Thème sombre par défaut (clair et automatique au choix dans le Profil) et « Mon univers » : la voiture
// qui dépose dans la bonne partie.
import { test, expect } from '@playwright/test';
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

test('Mon univers : la voiture démarre et dépose dans la bonne partie', async ({ browser }) => {
  const { context, page: p, errors } = await open(browser);
  await expect(p.locator('#mainnav .nv')).toHaveCount(5);
  await p.click('#uvBtn');
  await expect(p.locator('#v-univers')).toBeVisible();
  await expect(p.locator('#uvBtn')).toHaveAttribute('aria-current', 'page');
  await expect(p.locator('#uv .uv-d')).toHaveCount(6);
  await shot(p, 'univers');
  await p.click('#uv [data-to="cuisine"]');
  await expect(p.locator('#uv')).toHaveAttribute('data-state', 'go');
  await expect(p.locator('#uvScreen')).toHaveText('Cuisine');
  if (process.env.CAPTURES) { await p.waitForTimeout(900); await p.screenshot({ path: '.tmp/captures/sombre-univers-route.png' }); }
  await expect(p.locator('html')).toHaveAttribute('data-view', 'nutrition', { timeout: 4000 });
  await expect(p.locator('#v-nutrition')).toBeVisible();
  // un toucher pendant le trajet : on arrive tout de suite
  await p.click('#uvBtn');
  await p.click('#uv [data-to="chambre"]');
  await p.click('#uv');
  await expect(p.locator('html')).toHaveAttribute('data-view', 'body', { timeout: 1000 });
  expect(errors).toEqual([]);
  await context.close();
});
