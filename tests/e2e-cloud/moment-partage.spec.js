// Chantier 2, lot 1 (R4), avec un compte et un profil social : « Séance validée » propose « Partager », qui demande
// 6,5 s. Les lignes ajoutées au chantier 1 (record, semaine validée) ne raccourcissent plus ce temps (avant : 5,6 s
// avec les deux, 4,7 s avec une seule) ; Partager reste visible jusqu'au bout et fonctionne.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW, weekKey, dayStr } from '../fixtures/data-v1.js';
import { seedLocalStorage, showView, collectErrors, settle, openSession } from '../e2e/helpers.js';

const APP = () => process.env.MS_CLOUD_APP;
const STACK = () => process.env.MS_STACK;
const api = async (path, init) => (await fetch(STACK() + path, init)).json();

// Bas A à 4 exercices sur 7 ; la séance valide la semaine (55 % → 67 %) ; le squat plus lourd que la semaine passée
function seed() {
  const d = buildData();
  d.profile = JSON.stringify({ ...JSON.parse(d.profile), firstName: 'Noa' });
  delete d['ai:key'];
  const w0 = JSON.parse(d[weekKey(0)]), w1 = JSON.parse(d[weekKey(-1)]);
  for (let k = 1; k <= 7; k++) { w0.nutrition[k].protein = 6; w0.nutrition[k].crea = k <= 2; }
  w1.log = { 'basA-1': { x: 'squat', d: dayStr(-7), s: [{ w: 90, r: 8 }, { w: 90, r: 8 }, { w: 90, r: 7 }] } };
  w0.log = { 'basA-1': { x: 'squat', d: dayStr(0), s: [{ w: 100, r: 8 }, { w: 95, r: 8 }, { w: 95, r: 7 }] } };
  d[weekKey(0)] = JSON.stringify(w0); d[weekKey(-1)] = JSON.stringify(w1);
  return d;
}
async function signIn(page, email) {
  await showView(page, 'social');
  await expect(page.locator('#soGate')).toContainText('Retrouve tes amis sur Grind');
  await page.locator('#soGate [data-so="signin"]').click();
  await page.fill('#accEmail', email);
  await page.check('#accOk');
  await page.click('#accSend');
  await expect(page.locator('#accCode')).toBeVisible();
  const { code } = await api('/__test/outbox?email=' + encodeURIComponent(email));
  await page.fill('#accCode', code);
  await expect(page.locator('#accmodal')).toBeHidden({ timeout: 20000 });
}
async function createProfile(page) {
  await expect(page.locator('#soGate')).toContainText('Ton profil social');
  await page.locator('#soGate [data-so="create"]').click();
  const ed = page.locator('.so-ed');
  await ed.locator('#soEdOk').check();
  await ed.locator('[data-e="save"]').click();
  await expect(ed).toHaveCount(0);
  await expect(page.locator('#soSub')).toContainText('compte privé');
}
// l'écran arrive (après un éventuel petit délai) : l'horloge, arrêtée, avance par pas de 20 ms jusqu'à le voir
async function waitMoment(page, mo) {
  for (let t = 0; t < 3000 && !(await mo.isVisible()); t += 20) await page.clock.runFor(20);
  await expect(mo).toBeVisible();
}

test('« Séance validée » avec Partager : 6,5 s, même avec un record et la semaine validée ; Partager fonctionne', async ({ browser }) => {
  const context = await browser.newContext();
  await context.route('https://**', (r) => r.abort());
  await seedLocalStorage(context, seed());
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(APP() + '/index.html');
  await settle(page, 1500);
  await signIn(page, 'noa.partage@exemple.fr');
  await createProfile(page);

  const card = await openSession(page, 'basA');
  await page.clock.pauseAt(new Date(FIXED_NOW.getTime() + 500));        // l'horloge arrêtée : le test la fait avancer
  await card.locator('.ex-row[data-eid="basA-5"] .chk').click();
  await card.locator('.ex-row[data-eid="basA-6"] .chk').click();
  const mo = page.locator('#moment'), share = page.locator('#moShare'), ev = page.locator('#moEv .mo-evi');
  await waitMoment(page, mo);
  await expect(mo).toHaveClass(/can-share/);
  await expect(share).toBeVisible();
  await expect(ev).toHaveCount(2);
  await expect(ev.nth(0)).toContainText('Record');
  await expect(ev.nth(1)).toContainText('Semaine validée');
  // encore là, Partager compris, à 6,35 s (avant : fermé à 5,6 s) ; fermé à 6,65 s
  await page.clock.runFor(5700);
  await expect(mo).toBeVisible();
  await page.clock.runFor(650);
  await expect(mo).toBeVisible();
  await expect(share).toBeVisible();
  await page.clock.runFor(300);
  await expect(mo).toBeHidden();

  // décocher puis recocher : l'écran revient avec le record seul (la semaine est déjà fêtée) ; 6,5 s aussi (avant : 4,7 s)
  await card.locator('.ex-row[data-eid="basA-6"] .chk').click();
  await card.locator('.ex-row[data-eid="basA-6"] .chk').click();
  await waitMoment(page, mo);
  await expect(ev).toHaveCount(1);
  await expect(ev.nth(0)).toContainText('Record');
  await expect(mo).toHaveClass(/can-share/);
  await page.clock.runFor(4800);
  await expect(mo).toBeVisible();
  await page.clock.runFor(1550);
  await expect(mo).toBeVisible();
  await expect(share).toBeVisible();
  // Partager, juste avant la fin : l'écran se ferme et le choix du partage s'ouvre
  await share.click();
  await expect(mo).toBeHidden();
  await page.clock.resume();
  await expect(page.locator('.so-menu .st')).toHaveText('Partager « Séance · Bas A »');
  expect(errors).toEqual([]);
  await context.close();
});
