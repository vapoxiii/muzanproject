// Lancement (chantier 1) : la cinématique de la première ouverture, l'arrivée rapide des ouvertures suivantes,
// « Passer », le mouvement réduit, les images absentes, le hors-ligne, et les moments de progression
// (séance validée avec records et semaine validée, bandeau hors séance), chacun une seule fois.
import { test, expect } from '@playwright/test';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildData, FIXED_NOW, weekKey, dayStr } from '../fixtures/data-v1.js';
import { ROOT, startServer, offlineThirdParties, seedLocalStorage, showView, showSub, openSession, collectErrors } from './helpers.js';
import { serve } from '../../scripts/serve.mjs';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

// Repères de temps dans la page : écran de lancement effacé, cinématique ajoutée puis retirée
const MARKS = () => {
  window.__lc = {};
  // (le script passe avant que la page n'existe : on observe le document lui-même)
  document.addEventListener('grind:splash-out', () => { window.__lc.splash = performance.now(); });
  new MutationObserver((ms) => {
    for (const m of ms) {
      for (const n of m.addedNodes) if (n.classList && n.classList.contains('lc')) window.__lc.add = performance.now();
      for (const n of m.removedNodes) {
        if (n.classList && n.classList.contains('lc')) window.__lc.rm = performance.now();
        if (n.id === 'splash') window.__lc.splashGone = performance.now();
      }
    }
  }).observe(document, { childList: true, subtree: true });
};

async function open(browser, { data = buildData(), intro = true, reduced = false, block = null, viewport = { width: 390, height: 844 } } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion: reduced ? 'reduce' : 'no-preference', hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url, { intro });
  if (data) await seedLocalStorage(context, data, { intro });
  if (block) await context.route(block, (r) => r.abort());
  await context.addInitScript(MARKS);
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  return { context, page, errors };
}
const introState = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('grind:intro') || 'null'));
const marks = (page) => page.evaluate(() => window.__lc);
const opacity = (loc) => loc.evaluate((e) => +getComputedStyle(e).opacity);
// les animations de la cinématique (API Web Animations), avec leurs images clés
const introAnims = (page) => page.evaluate(() => document.getAnimations()
  .filter((a) => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('.lc'))
  .map((a) => ({ dur: a.effect.getTiming().duration, props: [...new Set(a.effect.getKeyframes().flatMap((k) => Object.keys(k)))] })));

test('première ouverture, sans données : la cinématique, puis Ren se présente ; jamais deux fois', async ({ browser }) => {
  test.setTimeout(60_000);
  const { context, page, errors } = await open(browser, { data: null });
  const lc = page.locator('.lc');
  await expect(lc).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-lancement', 'cinematique');
  await expect(page.locator('#app')).toHaveAttribute('inert', '');
  await expect(lc).toHaveAttribute('aria-label', 'Introduction de Grind');
  await expect(page.locator('.lc-line')).toHaveText(['Chaque jour,la même route.', 'La même salle.', 'Mais toi, tu changes.']);
  // les plans s'enchaînent : la première phrase, puis la troisième
  await expect.poll(() => opacity(page.locator('.lc-l1')), { timeout: 4000 }).toBeGreaterThan(0.9);
  await expect.poll(() => opacity(page.locator('.lc-skip'))).toBeGreaterThan(0.9);
  const anims = await introAnims(page);
  expect(anims.length).toBeGreaterThan(10);
  // que des opacités et des transformations (pas de propriété qui recalcule la page)
  expect([...new Set(anims.flatMap((a) => a.props))].filter((p) => !['opacity', 'transform', 'offset', 'easing', 'composite', 'computedOffset'].includes(p))).toEqual([]);
  await expect.poll(() => opacity(page.locator('.lc-l3')), { timeout: 9000 }).toBeGreaterThan(0.9);
  await expect(lc).toHaveCount(0, { timeout: 5000 });
  // la fin : l'onboarding, Ren se présente, l'app n'est plus inerte
  await expect(page.locator('#onb')).toBeVisible();
  await expect(page.locator('#oqQ')).toHaveText('Salut, moi c’est Ren.', { timeout: 4000 });
  expect(await page.locator('#app').getAttribute('inert')).toBeNull();
  const m = await marks(page);
  const dur = m.rm - Math.max(m.splash, m.add);
  expect(dur).toBeGreaterThan(8000);          // environ 8,7 s : entre 6 et 10 s demandés
  expect(dur).toBeLessThan(10000);
  expect((await introState(page)).etat).toBe('vue');
  // ouverture suivante : pas de cinématique, l'onboarding tout de suite
  await page.reload();
  await expect(page.locator('#onb')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-lancement', 'arrivee');
  await page.waitForTimeout(1200);
  await expect(page.locator('.lc')).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

test('avec des données, jamais vue : la cinématique se termine sur l’accueil, qui fait son entrée', async ({ browser }) => {
  test.setTimeout(60_000);
  const { context, page, errors } = await open(browser);
  await expect(page.locator('.lc')).toBeVisible();
  await expect(page.locator('.lc')).toHaveCount(0, { timeout: 14000 });
  await expect(page.locator('#v-home')).toBeVisible();
  await expect(page.locator('#onb')).toBeHidden();
  await expect(page.locator('#hd')).toHaveClass(/\benter\b/);
  expect((await introState(page)).etat).toBe('vue');
  expect(errors).toEqual([]);
  await context.close();
});

test('« Passer » : l’app tout de suite, retenu comme passée ; Échap aussi', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await expect.poll(() => opacity(page.locator('.lc-skip'))).toBeGreaterThan(0.5);
  await page.waitForTimeout(600);
  const t0 = await page.evaluate(() => performance.now());
  await page.locator('.lc-skip').click();
  await expect(page.locator('.lc')).toHaveCount(0, { timeout: 2000 });
  const t1 = await page.evaluate(() => window.__lc.rm);
  expect(t1 - t0).toBeLessThan(700);
  await expect(page.locator('#v-home')).toBeVisible();
  await expect(page.locator('#hd')).toHaveClass(/\benter\b/);
  expect((await introState(page)).etat).toBe('passee');
  expect(await page.locator('#app').getAttribute('inert')).toBeNull();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-lancement', 'arrivee');
  await page.waitForTimeout(1200);
  await expect(page.locator('.lc')).toHaveCount(0);
  // Échap, sur un autre téléphone
  const b = await open(browser);
  await expect.poll(() => opacity(b.page.locator('.lc-skip'))).toBeGreaterThan(0.5);
  await b.page.keyboard.press('Escape');
  await expect(b.page.locator('.lc')).toHaveCount(0, { timeout: 2000 });
  expect((await introState(b.page)).etat).toBe('passee');
  expect(errors.concat(b.errors)).toEqual([]);
  await b.context.close();
  await context.close();
});

test('mouvement réduit : fondus seulement, plus courte', async ({ browser }) => {
  test.setTimeout(40_000);
  const { context, page, errors } = await open(browser, { reduced: true });
  await expect(page.locator('html')).toHaveAttribute('data-lancement', 'cinematique-reduite');
  await expect.poll(() => opacity(page.locator('.lc-l1')), { timeout: 4000 }).toBeGreaterThan(0.9);
  const anims = await introAnims(page);
  expect(anims.length).toBeGreaterThan(5);
  expect(anims.some((a) => a.props.includes('transform'))).toBe(false);
  await expect(page.locator('.lc-cut')).toBeHidden();
  await expect(page.locator('.lc')).toHaveCount(0, { timeout: 9000 });
  const m = await marks(page);
  expect(m.rm - Math.max(m.splash, m.add)).toBeLessThan(7000);
  await expect(page.locator('#v-home')).toBeVisible();
  expect((await introState(page)).etat).toBe('vue');
  expect(errors).toEqual([]);
  await context.close();
});

test('images indisponibles : l’app s’ouvre normalement, la cinématique attendra la prochaine fois', async ({ browser }) => {
  const { context, page } = await open(browser, { block: '**/route-*.webp' });
  await page.waitForFunction(() => window.__lc && window.__lc.add && window.__lc.splashGone, null, { timeout: 8000 });
  await expect(page.locator('.lc')).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator('#v-home')).toBeVisible();
  expect(await page.locator('#app').getAttribute('inert')).toBeNull();
  expect(await introState(page)).toBeNull();
  await context.close();
});

test('ouverture habituelle : pas de cinématique, l’accueil arrive en moins de 1,5 s sans rien bloquer', async ({ browser }) => {
  const { context, page, errors } = await open(browser, { intro: false });
  await expect(page.locator('html')).toHaveAttribute('data-lancement', 'arrivee');
  await expect(page.locator('#hd')).toHaveClass(/\benter\b/);
  // pendant l'entrée, l'accueil répond déjà : rien ne le recouvre
  const free = await page.evaluate(() => { const r = document.getElementById('hzRankBtn').getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(e && e.closest('#hzRankBtn')); });
  expect(free).toBe(true);
  // l'entrée finie : le personnage en place, moins de 1,5 s après l'ouverture
  const done = await page.evaluate(() => new Promise((res) => {
    const fig = document.querySelector('#hd .hd-fig');
    const check = () => { const a = fig.getAnimations(); if (!a.length || a.every((x) => x.playState === 'finished')) res(performance.now()); else requestAnimationFrame(check); };
    check();
  }));
  expect(done).toBeLessThan(1500);
  await expect(page.locator('.lc')).toHaveCount(0);
  // retour à l'accueil : son entrée habituelle, jamais la cinématique
  await showView(page, 'progress');
  await showView(page, 'home');
  await expect(page.locator('.lc')).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

test('Profil : revoir l’introduction, puis retour à l’accueil', async ({ browser }) => {
  const { context, page, errors } = await open(browser, { intro: false });
  await page.waitForTimeout(800);
  await showView(page, 'profile');
  await page.locator('#pfIntroB').click();
  await expect(page.locator('.lc')).toBeVisible();
  await expect.poll(() => opacity(page.locator('.lc-skip'))).toBeGreaterThan(0.5);
  await page.locator('.lc-skip').click();
  await expect(page.locator('.lc')).toHaveCount(0, { timeout: 2000 });
  await expect(page.locator('html')).toHaveAttribute('data-view', 'home');
  expect(errors).toEqual([]);
  await context.close();
});

// Semaine à 55 % (une séance sur quatre, protéines tous les jours, créatine deux jours) ; Bas A à 4 exercices
// sur 7 ; le squat noté plus lourd que la semaine passée (un record)
function momentData({ crea = [1, 1, 0, 0, 0, 0, 0] } = {}) {
  const d = buildData();
  const w0 = JSON.parse(d[weekKey(0)]), w1 = JSON.parse(d[weekKey(-1)]);
  for (let k = 1; k <= 7; k++) { w0.nutrition[k].protein = 6; w0.nutrition[k].crea = !!crea[k - 1]; }
  w1.log = { 'basA-1': { x: 'squat', d: dayStr(-7), s: [{ w: 90, r: 8 }, { w: 90, r: 8 }, { w: 90, r: 7 }] } };
  w0.log = { 'basA-1': { x: 'squat', d: dayStr(0), s: [{ w: 100, r: 8 }, { w: 95, r: 8 }, { w: 95, r: 7 }] } };
  d[weekKey(0)] = JSON.stringify(w0); d[weekKey(-1)] = JSON.stringify(w1);
  return d;
}

test('séance validée : les records de la séance et la semaine validée, une seule fois', async ({ browser }) => {
  const { context, page, errors } = await open(browser, { data: momentData(), intro: false });
  await page.waitForTimeout(900);
  const card = await openSession(page, 'basA');
  await card.locator('.ex-row[data-eid="basA-5"] .chk').click();
  await card.locator('.ex-row[data-eid="basA-6"] .chk').click();
  const mo = page.locator('#moment');
  await expect(mo).toBeVisible();
  const ev = page.locator('#moEv .mo-evi');
  await expect(ev).toHaveCount(2);
  await expect(ev.nth(0)).toContainText('Record');
  await expect(ev.nth(0)).toContainText('Squat ou presse · 100 kg × 8');
  await expect(ev.nth(1)).toContainText('Semaine validée');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('grind:moments')))).toContain('semaine:' + 'fitweek:2026-W43');
  await mo.click();
  await expect(mo).toBeHidden();
  // décocher puis recocher : l'écran revient (comme avant), sans la semaine déjà fêtée
  await card.locator('.ex-row[data-eid="basA-6"] .chk').click();
  await card.locator('.ex-row[data-eid="basA-6"] .chk').click();
  await expect(mo).toBeVisible();
  await expect(ev).toHaveCount(1);
  await expect(ev.nth(0)).toContainText('Record');
  await expect(page.locator('.lmb')).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

test('hors séance : la semaine validée par la créatine, en bandeau ; une seule fois ; il mène à la Progression', async ({ browser }) => {
  // 1 séance sur 4, protéines 7 jours, créatine 3 jours (pas aujourd'hui) : 58 % ; la créatine du jour → 60 %
  const { context, page, errors } = await open(browser, { data: momentData({ crea: [1, 1, 0, 1, 0, 0, 0] }), intro: false });
  await page.waitForTimeout(900);
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'proteines');
  const crea = page.locator('#habits .row').filter({ hasText: 'Créatine' }).locator('.chk');
  await crea.click();
  const b = page.locator('.lmb');
  await expect(b).toBeVisible();
  await expect(b).toContainText('Semaine validée');
  await expect(b).toContainText('XP');
  await expect(page.locator('#xpToast')).not.toHaveClass(/\bon\b/);
  await expect(page.locator('#moment')).toBeHidden();
  await b.locator('.lmb-b').click();
  await expect(page.locator('html')).toHaveAttribute('data-view', 'progress');
  await expect(page.locator('.lmb')).toHaveCount(0, { timeout: 1000 });
  // décocher, recocher : la bulle +XP habituelle, pas de second bandeau
  await showView(page, 'nutrition');
  await showSub(page, 'nutrition', 'proteines');
  await crea.click();
  await crea.click();
  await expect(page.locator('#xpToast')).toHaveClass(/\bon\b/);
  await expect(page.locator('.lmb')).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

test.describe('hors ligne', () => {
  test.use({ serviceWorkers: 'allow' });
  test('la cinématique joue sans réseau, avec les images gardées par le service worker', async ({ browser }) => {
    test.setTimeout(60_000);
    const dir = mkdtempSync(join(tmpdir(), 'ms-dist-'));
    cpSync(join(ROOT, 'dist'), dir, { recursive: true });
    const s2 = await serve({ root: dir });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await seedLocalStorage(context, buildData(), { intro: true });
    const page = await context.newPage();
    await page.clock.setFixedTime(FIXED_NOW);
    await page.goto(s2.url + '/');
    // en ligne, la première fois : on la passe
    await expect.poll(() => opacity(page.locator('.lc-skip')), { timeout: 8000 }).toBeGreaterThan(0.5);
    await page.locator('.lc-skip').click();
    await expect(page.locator('.lc')).toHaveCount(0, { timeout: 2000 });
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.waitForFunction(async () => { const k = await caches.keys(); if (!k.length) return false; const c = await caches.open(k[0]); return (await c.keys()).length > 20; });
    // sans réseau, serveur coupé, comme une première ouverture
    await context.setOffline(true);
    s2.server.close();
    await page.evaluate(() => localStorage.removeItem('grind:intro'));
    await page.reload();
    await expect(page.locator('.lc')).toBeVisible();
    await expect.poll(() => opacity(page.locator('.lc-l1')), { timeout: 6000 }).toBeGreaterThan(0.9);
    expect(await page.evaluate(() => [...document.querySelectorAll('.lc img')].filter((i) => !i.complete || !i.naturalWidth).length)).toBe(0);
    await page.locator('.lc-skip').click();
    await expect(page.locator('.lc')).toHaveCount(0, { timeout: 2000 });
    await expect(page.locator('#v-home')).toBeVisible();
    await context.close();
  });
});
