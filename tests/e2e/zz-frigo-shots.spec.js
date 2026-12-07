// Captures du frigo (pas un test : ignoré sans CAPTURES=1).
//   CAPTURES=1 npx playwright test tests/e2e/zz-frigo-shots.spec.js  ->  .tmp/frigo/*.png
import { test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView } from './helpers.js';

test.skip(!process.env.CAPTURES, 'captures seulement sur demande (CAPTURES=1)');
let srv; test.beforeAll(async () => { srv = await startServer(); }); test.afterAll(async () => { srv && srv.server.close(); });
const OUT = '.tmp/frigo/';

// un frigo bien rempli : des favoris dans toutes les catégories
function fullData() {
  const d = buildData();
  const lib = JSON.parse(d.foodlib);
  const fav = ['f1', 'f15', 'f2', 'f3', 'f4', 'f19', 'f20', 'f8', 'f9', 'f10', 'f22', 'f13', 'f16', 'f14', 'f6', 'f7'];
  for (const f of lib) if (fav.includes(f.id)) f.fav = 1;
  const add = [['Crevettes', 'barquette'], ['Fraises', '125 g'], ['Brocoli', '100 g'], ['Tomates cerises', '100 g'], ['Ketchup', '1 c. à soupe'],
    ['Eau minérale', '50 cl'], ['Jus d’orange', '20 cl'], ['Beurre de cacahuète', '15 g'], ['Barre protéinée', '1 barre'], ['Chocolat noir 70%', '20 g'],
    ['Carottes', '100 g'], ['Myrtilles', '100 g'], ['Pesto', '1 c. à soupe'], ['Quinoa', '100 g']];
  add.forEach(([n, u], i) => lib.push({ id: 'c17700000000' + String(i).padStart(2, '0'), n, k: 100, p: 5, g: 10, l: 3, u, fav: 1 }));
  d.foodlib = JSON.stringify(lib);
  return d;
}

// la deuxième série d'illustrations, dans une journée ordinaire (produits de marque compris)
function nouveauxData() {
  const d = buildData();
  const lib = JSON.parse(d.foodlib);
  for (const f of lib) if (['f5', 'f12', 'f17'].includes(f.id)) f.fav = 1;
  const add = [['Kinder Country', '1 barre'], ['Nutella', '15 g'], ['Café au lait', '1 tasse'], ['Baguette tradition', '1/4'], ['Camembert', '30 g'],
    ['Saucisson sec', '30 g'], ['Salade verte', '1 bol'], ['Courgettes', '200 g'], ['Haricots verts', '150 g'], ['Raisin', '1 grappe'], ['Ananas', '2 tranches'],
    ['Heineken', '33 cl'], ['Sirop de grenadine', '2 cl'], ['Crème fraîche épaisse', '1 c. à soupe'], ['Créatine', '5 g'], ['Pain au chocolat', '1'],
    ['Danette chocolat', '1 pot'], ['Saumon fumé', '2 tranches'], ['Blancs d’œufs', '100 ml'], ['Prince goût chocolat', '2 biscuits']];
  add.forEach(([n, u], i) => lib.push({ id: 'c17710000000' + String(i).padStart(2, '0'), n, k: 100, p: 5, g: 10, l: 3, u, fav: 1 }));
  d.foodlib = JSON.stringify(lib);
  return d;
}

// la troisième série : plats, sodas et chocolat redessinés, épicerie
function platsData() {
  const d = buildData();
  const lib = JSON.parse(d.foodlib);
  const add = [['Pizza 4 fromages', '1/2'], ['Sushis saumon', '8 pièces'], ['Coca-Cola', '33 cl'], ['Coca-Cola Zéro', '33 cl'], ['Milka', '20 g'], ['Madeleines', '2'],
    ['Yaourt aux fruits rouges', '1 pot'], ['Kéfir', '20 cl'], ['Melon', '1/4'], ['Cerises', '150 g'], ['Citron', '1'], ['Sauce tomate', '100 g'], ['Olives vertes', '30 g'],
    ['Biscottes', '2'], ['Muffin chocolat', '1'], ['Éclair au chocolat', '1'], ['Magnum', '1'], ['Lasagnes bolognaise', '300 g'], ['Soupe de légumes', '25 cl'], ['Smoothie', '25 cl']];
  add.forEach(([n, u], i) => lib.push({ id: 'c17720000000' + String(i).padStart(2, '0'), n, k: 100, p: 5, g: 10, l: 3, u, fav: 1 }));
  d.foodlib = JSON.stringify(lib);
  return d;
}

async function open(browser, size, data) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url);
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  await page.clock.install({ time: FIXED_NOW });
  await page.goto(srv.url + '/index.html');
  await page.waitForLoadState('load'); await page.clock.runFor(1500);
  await page.waitForFunction(() => !!document.querySelector('.wh-sl')); await page.clock.runFor(500);
  await showView(page, 'nutrition'); await page.clock.runFor(1200);
  return { context, page };
}
const shot = async (page, name, ms = 400) => { await page.clock.runFor(ms); await page.waitForTimeout(ms); await page.screenshot({ path: OUT + name + '.png' }); };

test('frigo', async ({ browser }) => {
  test.setTimeout(240_000);
  mkdirSync(OUT, { recursive: true });
  const { context, page } = await open(browser, { width: 390, height: 844 }, fullData());
  await page.locator('#kzJars').click();
  await page.clock.runFor(120); await page.waitForTimeout(120);
  await page.screenshot({ path: OUT + '01-portes.png' });
  await page.clock.runFor(350); await page.waitForTimeout(350);
  await page.screenshot({ path: OUT + '02-ouverture.png' });
  await shot(page, '03-ouvert', 1600);
  await page.locator('#fzView').evaluate((v) => { v.scrollLeft = 0; });
  await shot(page, '04-porte-gauche');
  await page.locator('#fzView').evaluate((v) => { v.scrollLeft = v.scrollWidth; });
  await shot(page, '05-porte-droite');
  await page.locator('#fzView').evaluate((v) => { v.scrollLeft = (v.scrollWidth - v.clientWidth) / 2; });
  await page.locator('.fz-it').first().click();
  await shot(page, '06-fiche');
  await page.locator('.fz-card [data-k="move"]').click();
  await shot(page, '07-deplacer');
  await page.locator('[data-a="move-end"]').click();
  await page.locator('.fz-plus').click();
  await shot(page, '08-ajouter');
  await context.close();

  const vide = await open(browser, { width: 390, height: 844 }, (() => { const d = buildData(); d.foodlog = '{}'; d.foodlib = JSON.stringify(JSON.parse(d.foodlib).map((f) => ({ ...f, fav: 0 }))); return d; })());
  await vide.page.locator('#kzJars').click();
  await shot(vide.page, '09-vide', 1800);
  await vide.context.close();

  const large = await open(browser, { width: 1024, height: 768 }, fullData());
  await large.page.locator('#kzJars').click();
  await shot(large.page, '10-tablette', 1800);
  await large.context.close();

  const partiel = await open(browser, { width: 390, height: 844 }, buildData());
  await partiel.page.locator('#kzJars').click();
  await shot(partiel.page, '12-partiel', 1800);
  await partiel.page.locator('#fzView').evaluate((v) => { v.scrollLeft = 0; });
  await shot(partiel.page, '13-partiel-porte');
  await partiel.context.close();

  const nv = await open(browser, { width: 390, height: 844 }, nouveauxData());
  await nv.page.locator('#kzJars').click();
  await shot(nv.page, '14-nouveaux', 2600);
  await nv.context.close();
  const nvt = await open(browser, { width: 1024, height: 768 }, nouveauxData());
  await nvt.page.locator('#kzJars').click();
  await shot(nvt.page, '15-nouveaux-tablette', 2600);
  await nvt.context.close();

  const pl = await open(browser, { width: 1024, height: 768 }, platsData());
  await pl.page.locator('#kzJars').click();
  await shot(pl.page, '16-plats-tablette', 2600);
  await pl.context.close();

  // un nom inconnu : son image approchante, et la fiche qui le dit
  const inc = buildData();
  const libInc = JSON.parse(inc.foodlib);
  libInc.push({ id: 'c1773000000001', n: 'Shot du matin', k: 60, p: 0.5, g: 14, l: 0, u: '15 cl', fav: 1 });
  inc.foodlib = JSON.stringify(libInc);
  const ap = await open(browser, { width: 390, height: 844 }, inc);
  await ap.page.locator('#kzJars').click(); await ap.page.clock.runFor(2600);
  await ap.page.locator('#fzView').evaluate((v) => { v.scrollLeft = 0; });
  await ap.page.locator('.fz-it[data-fid="c1773000000001"]').click();
  await shot(ap.page, '17-fiche-approchante', 400);
  await ap.context.close();

  const se = await open(browser, { width: 375, height: 667 }, fullData());
  await se.page.locator('#kzJars').click();
  await shot(se.page, '11-petit-ecran', 1800);
  await se.context.close();
});
