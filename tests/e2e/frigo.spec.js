// Nutrition : le frigo (« Mes aliments »). Les bocaux de la cuisine l'ouvrent : les portes s'ouvrent,
// la caméra avance, puis les aliments de l'utilisateur apparaissent, chacun à son étage. La fiche d'un
// produit (noter, favori, déplacer, retirer), l'ajout, l'attente faute d'illustration, la persistance
// après rechargement et le retour à la Nutrition sans rechargement.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, collectErrors } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

async function open(browser, { size = { width: 390, height: 844 }, data = buildData(), reducedMotion } = {}) {
  const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true, ...(reducedMotion ? { reducedMotion } : {}) });
  await offlineThirdParties(context, srv.url);
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  await page.clock.install({ time: FIXED_NOW });
  const errors = collectErrors(page);
  await boot(page);
  return { context, page, errors };
}
async function boot(page, reload = false) {
  if (reload) await page.reload(); else await page.goto(srv.url + '/index.html');
  await page.waitForLoadState('load'); await page.clock.runFor(1500);
  await page.waitForFunction(() => !!document.querySelector('.wh-sl')); await page.clock.runFor(500);
  await showView(page, 'nutrition'); await page.clock.runFor(800);
}
// ouvre le frigo et attend la fin de l'ouverture
async function fridge(page) {
  await page.locator('#kzJars').click();
  await expect(page.locator('.fz')).toBeVisible();
  await page.clock.runFor(1600);
  await expect(page.locator('.fz')).toHaveClass(/steady/);
}
const today = () => { const d = FIXED_NOW; return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// valeur enregistrée par l'app (IndexedDB, base « mon-suivi »)
const store = (page, k) => page.evaluate((k) => new Promise((resolve, reject) => {
  const r = indexedDB.open('mon-suivi');
  r.onerror = () => reject(r.error);
  r.onsuccess = () => {
    const db = r.result, g = db.transaction('kv').objectStore('kv').get(k);
    g.onerror = () => reject(g.error);
    g.onsuccess = () => { db.close(); const v = g.result; resolve(v && !v.del && v.v != null ? JSON.parse(v.v) : null); };
  };
}), k);
const item = (page, fid) => page.locator(`.fz-it[data-fid="${fid}"]`);
const slotOf = (page, fid) => item(page, fid).getAttribute('data-slot');

test('les bocaux ouvrent le frigo : les portes, puis les aliments de l’utilisateur, chacun à son étage', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await page.locator('#kzJars').click();
  const fz = page.locator('.fz');
  await expect(fz).toBeVisible();
  await expect(fz).toHaveClass(/shut|opening/);                 // les portes d'abord
  await expect(page.locator('.fz-door-g')).toBeVisible();
  await page.clock.runFor(1600);
  await expect(fz).toHaveClass(/steady/);
  await expect(page.locator('.fz-door-g')).toBeHidden();

  // la journée de la fixture : récents (avoine, whey, poulet, riz, skyr, saumon) et deux favoris (skyr myrtilles,
  // bowl poulet riz : un plat, rangé dans sa boîte repas)
  await expect(page.locator('.fz-it')).toHaveCount(8);
  expect(await slotOf(page, 'c1760000000001')).toMatch(/^3\./);
  expect(await slotOf(page, 'f12')).toMatch(/^1\./);            // compléments, en haut
  expect(await slotOf(page, 'f4')).toMatch(/^3\./);             // viandes et poissons
  expect(await slotOf(page, 'f20')).toMatch(/^3\./);
  expect(await slotOf(page, 'f1')).toMatch(/^2\./);             // produits laitiers
  expect(await slotOf(page, 'c1760000000002')).toMatch(/^2\./);
  expect(await slotOf(page, 'f8')).toMatch(/^4\./);             // féculents
  expect(await slotOf(page, 'f6')).toMatch(/^4\./);
  // jamais deux fois la même image : les deux skyrs ont chacun la leur
  const srcs = await page.locator('.fz-it img').evaluateAll((ns) => ns.map((n) => n.getAttribute('src')));
  expect(new Set(srcs).size).toBe(srcs.length);
  await expect(page.locator('#fzSub')).toHaveText('8 aliments · 2 favoris');
  // tout a son illustration : rien n'attend
  await expect(page.locator('.fz [data-a="wait"]')).toHaveCount(0);

  // le centre de l'intérieur est à l'écran, les produits ne se chevauchent pas
  await page.waitForFunction(() => [...document.querySelectorAll('.fz-it')].every((n) => n.classList.contains('ld')));
  const boxes = await page.locator('.fz-it').evaluateAll((ns) => ns.map((n) => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom }; }));
  for (const b of boxes) { expect(b.x).toBeGreaterThanOrEqual(-1); expect(b.r).toBeLessThanOrEqual(391); }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], c = boxes[j];
    const ix = Math.min(a.r, c.r) - Math.max(a.x, c.x), iy = Math.min(a.b, c.b) - Math.max(a.y, c.y);
    expect(ix <= 1 || iy <= 1).toBe(true);
  }
  // les compartiments vides gardent leur nom ; les pleins ne l'affichent pas
  await expect(page.locator('.fz-lab[data-comp="bf"]')).toHaveClass(/vide/);
  await expect(page.locator('.fz-lab[data-comp="e3"]')).not.toHaveClass(/vide/);
  expect(errors).toEqual([]);
  await context.close();
});

test('la fiche d’un produit : noter, favori, déplacer, retirer ; tout reste après un rechargement', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await fridge(page);

  await item(page, 'f4').click();
  const card = page.locator('.fz-card');
  await expect(card.locator('.st')).toHaveText('Blanc de poulet');
  await expect(card.locator('.fz-nut')).toContainText('165 kcal');      // les valeurs de Grind, telles quelles
  await expect(card.locator('.fz-tags')).toContainText('Mangé hier');
  await expect(card.locator('.fz-where')).toHaveText('Troisième étagère');

  // noter une portion aujourd'hui
  await card.locator('[data-k="log"]').click();
  await expect(page.locator('#trToast')).toContainText('Blanc de poulet : ajouté à ta journée');
  expect((await store(page, 'foodlog'))[today()]).toContainEqual({ fid: 'f4', q: 1, s: { pdj: 1 } });

  // favori
  await item(page, 'f4').click();
  await page.locator('.fz-card [data-k="fav"]').click();
  await page.clock.runFor(100);
  expect((await store(page, 'foodlib')).find((f) => f.id === 'f4').fav).toBe(1);
  await expect(page.locator('#fzSub')).toHaveText('8 aliments · 3 favoris');

  // changer de place : toutes les places s'affichent, on touche la nouvelle
  await item(page, 'f4').click();
  await page.locator('.fz-card [data-k="move"]').click();
  await expect(page.locator('.fz')).toHaveClass(/moving/);
  await expect(page.locator('.fz-slot')).toHaveCount(34);
  await expect(page.locator('.fz-slot.ici')).toHaveCount(1);
  await page.locator('.fz-slot[data-slot="1.4"]').click();
  await expect(page.locator('.fz')).not.toHaveClass(/moving/);
  await expect(item(page, 'f4')).toHaveAttribute('data-slot', '1.4');
  await expect(page.locator('#trToast')).toContainText('Rangé : Étagère du haut');

  // échanger deux produits
  await item(page, 'f20').click();
  await page.locator('.fz-card [data-k="move"]').click();
  const f8 = await slotOf(page, 'f8');
  const f20 = await slotOf(page, 'f20');
  await page.locator(`.fz-slot[data-slot="${f8}"]`).click();
  await expect(item(page, 'f20')).toHaveAttribute('data-slot', f8);
  await expect(item(page, 'f8')).toHaveAttribute('data-slot', f20);

  // retirer (discrètement) : il ne revient pas tout seul
  await item(page, 'f6').click();
  await page.locator('.fz-card [data-k="out"]').click();
  await page.clock.runFor(400);
  await expect(item(page, 'f6')).toHaveCount(0);
  await expect(page.locator('#trToast')).toContainText('Retiré du frigo');
  const etat = await store(page, 'frigo');
  expect(etat.pos.f4).toBe('1.4');
  expect(etat.hide.f6).toBeTruthy();

  // après un rechargement : mêmes places, le produit retiré reste dehors
  await boot(page, true);
  await fridge(page);
  await expect(item(page, 'f4')).toHaveAttribute('data-slot', '1.4');
  await expect(item(page, 'f20')).toHaveAttribute('data-slot', f8);
  await expect(item(page, 'f6')).toHaveCount(0);
  await expect(page.locator('.fz-it')).toHaveCount(7);
  // déjà vus : ils ne retombent pas à chaque ouverture
  await page.clock.runFor(2500);
  await expect(page.locator('.fz-it.new')).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

// un favori dont le nom ne dit rien : son image est devinée d'après ses valeurs (une boisson sucrée)
function avecInconnu() {
  const d = buildData();
  const lib = JSON.parse(d.foodlib);
  lib.push({ id: 'c1770000000099', n: 'Shot du matin', k: 60, p: 0.5, g: 14, l: 0, u: '15 cl', fav: 1 });
  d.foodlib = JSON.stringify(lib);
  return d;
}

test('ajouter : un favori tombe dans son bac ; un nom inconnu a une image approchante, qu’on peut rendre plus juste', async ({ browser }) => {
  const { context, page, errors } = await open(browser, { data: avecInconnu() });
  await fridge(page);
  await page.clock.runFor(2500);                                 // la première ouverture est passée

  await page.locator('.fz-plus').click();
  const sh = page.locator('.fz-addsh');
  await expect(sh).toBeVisible();
  // ranger la banane : elle arrive dans le bac à fruits, déposée
  await sh.locator('[data-in="f9"]').click();
  await expect(item(page, 'f9')).toHaveAttribute('data-slot', /^6\.1\./);
  await expect(item(page, 'f9')).toHaveClass(/new/);
  // mettre la pomme en favori depuis la liste : elle rejoint le frigo toute seule
  await sh.locator('[data-fav="f10"]').click();
  await expect(sh.locator('[data-fav="f10"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(item(page, 'f10')).toHaveAttribute('data-slot', /^6\.1\./);
  expect((await store(page, 'foodlib')).find((f) => f.id === 'f10').fav).toBe(1);
  // la recherche filtre la liste
  await sh.locator('input').fill('amand');
  await expect(sh.locator('.fz-row')).toHaveCount(1);
  await expect(sh.locator('.fz-row b')).toHaveText('Amandes');
  await sh.locator('[data-k="x"]').click();
  await expect(sh).toBeHidden();

  // retiré des favoris : il s'en va s'il n'est pas mangé souvent…
  await item(page, 'f10').click();
  await page.locator('.fz-card [data-k="fav"]').click();
  await page.clock.runFor(400);
  await expect(item(page, 'f10')).toHaveCount(0);
  // … et reste s'il l'est (le skyr myrtilles, mangé hier)
  await item(page, 'c1760000000002').click();
  await page.locator('.fz-card [data-k="fav"]').click();
  await page.clock.runFor(400);
  await expect(item(page, 'c1760000000002')).toHaveCount(1);
  await expect(page.locator('#trToast')).toContainText('Il reste : tu en prends souvent');
  // la banane, rangée à la main, ne dépend pas des favoris
  await expect(item(page, 'f9')).toHaveCount(1);

  // rien n'attend faute d'image : le « Shot du matin » est déjà dans la porte, avec une image approchante
  const shot = 'c1770000000099';
  await expect(page.locator('.fz [data-a="wait"]')).toHaveCount(0);
  await expect(item(page, shot)).toHaveAttribute('data-slot', /^[GD]/);
  await expect(item(page, shot).locator('img')).toHaveAttribute('src', /frigo\/jus-orange-/);
  await item(page, shot).click();
  await expect(page.locator('.fz-card .fz-approx')).toHaveText('Image approchante');
  await page.locator('.fz-card [data-k="img"]').click();
  const pick = page.locator('.fz-imgs');
  await expect(pick).toBeVisible();
  await pick.locator('[data-img="smoothie"]').click();
  await expect(item(page, shot).locator('img')).toHaveAttribute('src', /frigo\/smoothie-/);
  const etat = await store(page, 'frigo');
  expect(etat.img[shot]).toBe('smoothie');
  await item(page, shot).click();
  await expect(page.locator('.fz-card .fz-approx')).toHaveCount(0);     // choisie : plus approchante
  await page.locator('.fz-card [data-k="x"]').click();
  expect(errors).toEqual([]);
  await context.close();
});

test('retour à la Nutrition sans rechargement, le frigo garde son état ; la liste s’ouvre par-dessus', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await page.evaluate(() => { window.__sansRechargement = 1; });
  await fridge(page);
  const before = await page.locator('.fz-it').evaluateAll((ns) => ns.map((n) => n.dataset.fid + '@' + n.dataset.slot));

  // la liste d'aliments (recherche) s'ouvre par-dessus ; un repas noté rend l'aliment récent
  await page.locator('.fz [data-a="list"]').click();
  await expect(page.locator('#picker')).toBeVisible();
  await page.locator('#pickclose').click();
  await expect(page.locator('#picker')).toBeHidden();
  await expect(page.locator('.fz')).toBeVisible();

  await page.locator('.fz [data-a="close"]').click();
  await page.clock.runFor(600);
  await expect(page.locator('.fz')).toBeHidden();
  await expect(page.locator('#kzJars')).toBeVisible();
  expect(await page.evaluate(() => window.__sansRechargement)).toBe(1);
  expect(await page.evaluate(() => document.documentElement.classList.contains('fz-lock'))).toBe(false);

  await fridge(page);
  const after = await page.locator('.fz-it').evaluateAll((ns) => ns.map((n) => n.dataset.fid + '@' + n.dataset.slot));
  expect(after).toEqual(before);
  // Échap referme aussi
  await page.keyboard.press('Escape');
  await page.clock.runFor(600);
  await expect(page.locator('.fz')).toBeHidden();
  expect(errors).toEqual([]);
  await context.close();
});

test('mouvement réduit : pas d’animation, le frigo est ouvert tout de suite', async ({ browser }) => {
  const { context, page, errors } = await open(browser, { reducedMotion: 'reduce' });
  await page.locator('#kzJars').click();
  await page.clock.runFor(50);
  await expect(page.locator('.fz')).toHaveClass(/steady/);
  await expect(page.locator('.fz-door-g')).toBeHidden();
  await expect(page.locator('.fz-it')).toHaveCount(8);
  const anim = await page.locator('.fz-it img').first().evaluate((n) => getComputedStyle(n).animationName);
  expect(anim).toBe('none');
  expect(errors).toEqual([]);
  await context.close();
});

test('cadrage : une tablette voit tout le frigo ; un petit téléphone voit l’intérieur entier et glisse vers les portes', async ({ browser }) => {
  const big = await open(browser, { size: { width: 1024, height: 768 } });
  await fridge(big.page);
  const v = await big.page.locator('#fzView').evaluate((n) => ({ sw: n.scrollWidth, cw: n.clientWidth }));
  expect(v.sw).toBeLessThanOrEqual(v.cw + 1);
  expect(big.errors).toEqual([]);
  await big.context.close();

  const small = await open(browser, { size: { width: 375, height: 667 } });
  await fridge(small.page);
  const s = await small.page.locator('#fzView').evaluate((n) => ({ sw: n.scrollWidth, cw: n.clientWidth, sl: n.scrollLeft }));
  expect(s.sw).toBeGreaterThan(s.cw);                          // les portes de côté
  expect(s.sl).toBeGreaterThan(0);                             // centré sur l'intérieur
  for (const fid of ['f1', 'f4', 'f6', 'f8', 'f20']) await expect(item(small.page, fid)).toBeInViewport();
  await expect(small.page.locator('#fzHint')).toContainText('Glisse pour les portes');
  expect(small.errors).toEqual([]);
  await small.context.close();
});

test('la fiche d’un produit : choisir la quantité avant de la noter (lot 5)', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await fridge(page);
  await item(page, 'f4').click();
  const card = page.locator('.fz-card');
  // une portion d'abord (100 g de poulet), puis d'une demi-portion à l'autre, comme les parts d'une recette
  await expect(card.locator('.fz-eat .qty span')).toHaveText('100\u00a0g');
  await expect(card.locator('[data-k="log"]')).toContainText('165\u00a0kcal');
  await card.locator('.fz-eat [data-d="1"]').click();
  await card.locator('.fz-eat [data-d="1"]').click();
  await expect(card.locator('.fz-eat .qty span')).toHaveText('200\u00a0g');
  await expect(card.locator('[data-k="log"]')).toContainText('330\u00a0kcal');
  await card.locator('[data-k="log"]').click();
  await expect(page.locator('#trToast')).toContainText('Blanc de poulet : 200\u00a0g ajoutés à ta journée');
  expect((await store(page, 'foodlog'))[today()]).toContainEqual({ fid: 'f4', q: 2, s: { pdj: 2 } });
  expect(errors).toEqual([]);
  await context.close();
});
