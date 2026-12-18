// Chantier 2, lot 1 (R4) : « Séance validée » reste affiché le temps le plus long de ce qu'il montre.
// Séance classique 3,8 s ; avec un record 4,7 s ; avec la semaine validée 4,7 s ; avec les deux 5,6 s ; un toucher
// le ferme toujours avant. Sans compte, pas de « Partager » (avec un compte : tests/e2e-cloud/moment-partage.spec.js).
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW, weekKey, dayStr } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, openSession, collectErrors } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

// Bas A à 4 exercices sur 7 (il en faut 6). Créatine deux jours ; protéines tous les jours (la séance fait passer
// la semaine de 55 % à 67 % : validée) ou trois jours (33 % → 44 % : pas validée). Record : le squat noté plus
// lourd que la semaine passée.
function variant({ record, week }) {
  const d = buildData();
  const w0 = JSON.parse(d[weekKey(0)]), w1 = JSON.parse(d[weekKey(-1)]);
  for (let k = 1; k <= 7; k++) { w0.nutrition[k].protein = week || k <= 3 ? 6 : 0; w0.nutrition[k].crea = k <= 2; }
  w1.log = { 'basA-1': { x: 'squat', d: dayStr(-7), s: [{ w: 90, r: 8 }, { w: 90, r: 8 }, { w: 90, r: 7 }] } };
  w0.log = record ? { 'basA-1': { x: 'squat', d: dayStr(0), s: [{ w: 100, r: 8 }, { w: 95, r: 8 }, { w: 95, r: 7 }] } } : {};
  d[weekKey(0)] = JSON.stringify(w0); d[weekKey(-1)] = JSON.stringify(w1);
  return d;
}

async function open(browser, data) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url);
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  await page.clock.install({ time: FIXED_NOW });
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await page.waitForFunction(() => !!document.querySelector('.wh-sl'));
  await page.waitForTimeout(600);
  return { context, page, errors };
}

// Valide Bas A, horloge arrêtée, et rend le temps pendant lequel l'écran reste affiché, mesuré à 20 ms près.
async function validate(page) {
  const card = await openSession(page, 'basA');
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(new Date(now + 500));
  await card.locator('.ex-row[data-eid="basA-5"] .chk').click();
  await card.locator('.ex-row[data-eid="basA-6"] .chk').click();
  const mo = page.locator('#moment');
  for (let t = 0; t < 3000 && !(await mo.isVisible()); t += 20) await page.clock.runFor(20);
  await expect(mo).toBeVisible();
  return mo;
}
// l'écran est encore là juste avant ms, plus là juste après
async function expectHold(page, mo, ms) {
  await page.clock.runFor(ms - 150);
  await expect(mo).toBeVisible();
  await page.clock.runFor(300);
  await expect(mo).toBeHidden();
}

const CASES = [
  { name: 'séance classique', record: false, week: false, lines: [], ms: 3800 },
  { name: 'séance avec un record', record: true, week: false, lines: ['Record'], ms: 4700 },
  { name: 'séance qui valide la semaine', record: false, week: true, lines: ['Semaine validée'], ms: 4700 },
  { name: 'séance avec un record et la semaine validée', record: true, week: true, lines: ['Record', 'Semaine validée'], ms: 5600 },
];
for (const c of CASES) {
  test(`« Séance validée », ${c.name} : ${(c.ms / 1000).toLocaleString('fr-FR')} s`, async ({ browser }) => {
    const { context, page, errors } = await open(browser, variant(c));
    const mo = await validate(page);
    const ev = page.locator('#moEv .mo-evi');
    await expect(ev).toHaveCount(c.lines.length);
    for (let i = 0; i < c.lines.length; i++) await expect(ev.nth(i)).toContainText(c.lines[i]);
    await expect(mo).not.toHaveClass(/can-share/);
    await expect(page.locator('#moShare')).toBeHidden();
    await expectHold(page, mo, c.ms);
    expect(errors).toEqual([]);
    await context.close();
  });
}

test('« Séance validée » : un toucher le ferme toujours avant la fin', async ({ browser }) => {
  const { context, page, errors } = await open(browser, variant({ record: true, week: true }));
  const mo = await validate(page);
  await expect(page.locator('#moEv .mo-evi')).toHaveCount(2);
  await page.clock.runFor(1000);
  await mo.click();
  await expect(mo).toBeHidden();
  // et le minuteur ne le rouvre pas
  await page.clock.runFor(6000);
  await expect(mo).toBeHidden();
  expect(errors).toEqual([]);
  await context.close();
});
