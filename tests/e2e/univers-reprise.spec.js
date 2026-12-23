// Lot 4, étape 4 : Mon univers reprend là où on l'a laissé (la voiture, la maison ou le vestiaire), même après
// une relance ; le premier trajet prend son temps, les suivants sont raccourcis. Ses pièces ne changent pas.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, collectErrors, settle, readIDB } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

test('la dernière scène reprend, après une relance aussi ; les trajets suivants sont plus courts ; le retour', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url);
  await seedLocalStorage(context, buildData());
  const p = await context.newPage();
  await p.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(p);
  await p.goto(srv.url + '/index.html');
  await settle(p, 1200);
  await p.click('#uvBtn');
  await expect(p.locator('#uvCar')).toBeVisible();
  // le premier trajet : 1,6 s
  await p.click('#uv [data-to="maison"]');
  await p.waitForTimeout(1000);
  await expect(p.locator('#uvHouse')).toBeHidden();
  await expect(p.locator('#uvHouse')).toBeVisible({ timeout: 2000 });
  // le suivant : 0,8 s
  await p.click('#uvHouse [data-uv="car"]');
  await p.click('#uv [data-to="salle"]');
  await expect(p.locator('#uv')).toHaveAttribute('data-state', 'go');
  await expect(p.locator('#uvGym')).toBeVisible({ timeout: 1100 });
  const mem = JSON.parse((await readIDB(p)).kv.find((r) => r.k === 'ui:uv').v);
  expect(mem).toEqual({ scene: 'gym', trips: 2 });

  // relance : l'accueil, puis Mon univers reprend au vestiaire, sans trajet
  await p.reload(); await settle(p, 1200);
  await expect(p.locator('html')).toHaveAttribute('data-view', 'home');
  await p.click('#uvBtn');
  await expect(p.locator('#uvGym')).toBeVisible();
  await expect(p.locator('#uvCar')).toBeHidden();
  await expect(p.locator('#uvGymT')).toBeFocused();
  // le retour du téléphone : la voiture d'abord, puis l'accueil
  await p.goBack();
  await expect(p.locator('#uvCar')).toBeVisible();
  await p.goBack();
  await expect(p.locator('html')).toHaveAttribute('data-view', 'home');
  expect(errors).toEqual([]);
  await context.close();
});
