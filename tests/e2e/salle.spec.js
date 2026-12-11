// Training : la salle de sport. L'ambiance suit le soleil (jour, coucher de soleil, nuit, une image chacun),
// l'horloge donne l'heure du téléphone et ouvre le chrono, le tableau montre l'objectif de la semaine et le
// dernier record et ouvre « Objectifs et records », le rack ouvre le programme, le banc lance la séance,
// le sac ouvre les autres sports. Ren est dans la salle.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW, weekKey, dayStr } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, collectErrors } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

const at = (h, m = 0) => new Date(FIXED_NOW.getFullYear(), FIXED_NOW.getMonth(), FIXED_NOW.getDate(), h, m);
// des séries notées : le développé couché (record lundi), le développé incliné, le squat
function withLogs() {
  const data = buildData();
  const add = (off, log) => { const w = JSON.parse(data[weekKey(off)]); w.log = log; data[weekKey(off)] = JSON.stringify(w); };
  add(-2, { 'hautA-1': { x: 'dc-halteres', d: dayStr(-15), s: [{ w: 26, r: 10 }, { w: 26, r: 9 }] }, 'basA-1': { x: 'squat', d: dayStr(-14), s: [{ w: 80, r: 8 }] } });
  add(-1, { 'hautB-1': { x: 'di-halteres', d: dayStr(-6), s: [{ w: 22, r: 12 }, { w: 22, r: 12 }, { w: 22, r: 12 }] } });
  add(0, { 'hautA-1': { x: 'dc-halteres', d: dayStr(-2), s: [{ w: 28, r: 8 }, { w: 28, r: 8 }] } });
  return data;
}

async function open(browser, { when = at(10, 24), data = buildData(), size = { width: 390, height: 844 } } = {}) {
  const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true });
  // l'ambiance qui suit le soleil est celle du thème clair (le sombre reste de nuit : sombre.spec.js)
  await context.addInitScript(() => { try { localStorage.setItem('grind:theme', 'light'); } catch (e) { /* rien */ } });
  await offlineThirdParties(context, srv.url);
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  await page.clock.install({ time: when });
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await page.waitForLoadState('load'); await page.clock.runFor(1500);
  await page.waitForFunction(() => !!document.querySelector('.wh-sl')); await page.clock.runFor(500);
  await showView(page, 'training'); await page.clock.runFor(800);
  return { context, page, errors };
}

test('la salle le matin : image du jour, horloge à l’heure du téléphone, tableau de la semaine, tout est à portée', async ({ browser }) => {
  const { context, page, errors } = await open(browser, { data: withLogs() });
  const hub = page.locator('#trHub');
  await expect(hub).toHaveAttribute('data-moment', 'jour');
  await expect(hub).toHaveAttribute('data-ambiance', 'jour');
  await expect(page.locator('#slImg')).toHaveAttribute('src', /salle-jour/);
  await expect.poll(() => page.locator('#slImg').evaluate((i) => i.complete && i.naturalWidth > 0)).toBe(true);
  // l'horloge : 10 h 24, en sept segments (1, 0, 2, 4)
  await expect(page.locator('#slTime')).toHaveAttribute('data-time', '10:24');
  await expect(page.locator('#slClock')).toHaveAttribute('aria-label', /10 h 24/);
  const lit = await page.locator('#slTime g[data-i]').evaluateAll((gs) => gs.map((g) => [...g.querySelectorAll('polygon.on')].map((p) => p.dataset.s).sort().join('')));
  expect(lit).toEqual(['bc', 'abcdef', 'abdeg', 'bcfg']);
  // une minute plus tard, l'heure suit
  await page.clock.runFor(61_000);
  await expect(page.locator('#slTime')).toHaveAttribute('data-time', '10:25');
  // le tableau : 1 séance sur 4, une case cochée, le dernier record
  await expect(page.locator('#slWb .n')).toHaveText('1/4');
  await expect(page.locator('#slWb path.bx')).toHaveCount(4);
  await expect(page.locator('#slWb text.t')).toHaveText(['Développé couché…', '28 kg × 8']);
  await expect(page.locator('#slBoard')).toHaveAttribute('aria-label', /1 séance sur 4 cette semaine\. Dernier record : Développé couché haltères, 28 kg × 8/);
  // tout ce qu'on touche est à l'écran, et rien ne passe devant
  for (const id of ['slClock', 'slBoard', 'slRack', 'slBench', 'slBag']) {
    const el = page.locator('#' + id);
    await expect(el).toBeInViewport();
    const hit = await el.evaluate((b) => { const r = b.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === b || b.contains(t)); });
    expect(hit, id).toBe(true);
  }
  // Ren est dans la salle (un jour de repos : debout, les mains dans les poches)
  await expect(hub).toHaveAttribute('data-pose', 'forme');
  await expect(page.locator('#sl .th-p-forme')).toBeVisible();
  // les boutons du haut sont toujours là
  await expect(page.locator('#chronoOpen')).toBeInViewport();
  await expect(page.locator('#progOpen')).toBeInViewport();
  expect(errors).toEqual([]);
  await context.close();
});

test('les objets de la salle : horloge, tableau, rack, banc, sac', async ({ browser }) => {
  const { context, page, errors } = await open(browser, { data: withLogs() });
  // l'horloge : le chrono
  await page.locator('#slClock').click();
  await expect(page.locator('.sheet.chr')).toBeVisible();
  await page.keyboard.press('Escape'); await expect(page.locator('.sheet.chr')).toBeHidden();
  // le rack : le programme
  await page.locator('#slRack').click();
  await expect(page.locator('.pe')).toBeVisible();
  await page.keyboard.press('Escape'); await expect(page.locator('.pe')).toBeHidden();
  // le tableau : la semaine, le rang, les records (le plus récent d'abord)
  await page.locator('#slBoard').click();
  const sh = page.locator('.wb-sheet');
  await expect(sh).toBeVisible();
  await expect(sh.locator('.wb-big')).toHaveText('1 séance sur 4');
  await expect(sh.locator('.wb-ses li')).toHaveCount(4);
  await expect(sh.locator('.wb-ses li.on b')).toHaveText(['Haut A']);
  await expect(sh.locator('.wb-rk span b')).toHaveText(/^Rang [A-Z]+ · /);
  await expect(sh.locator('.wb-rec li b')).toHaveText(['Développé couché haltères', 'Développé incliné haltères', 'Squat ou presse']);
  await expect(sh.locator('.wb-rec li em')).toHaveText(['28 kg × 8', '22 kg × 12', '80 kg × 8']);
  await sh.locator('[data-k="sem"]').click();
  await expect(page.locator('#pp-semaines')).toBeVisible();
  // le sac : les autres sports
  await showView(page, 'training'); await page.clock.runFor(800);
  await page.locator('#slBag').click();
  await expect(page.locator('#v-sports')).toBeVisible();
  // le banc, un jour de repos : comme « Je m'entraîne quand même », puis la séance au centre
  await showView(page, 'training'); await page.clock.runFor(800);
  await expect(page.locator('#slGo')).toBeHidden();
  await page.locator('#slBench').click();
  await expect(page.locator('#trCards')).toBeVisible();
  await expect(page.locator('#slGo')).toBeVisible();
  const name = (await page.locator('#trCards .tc.cur .tc-n').textContent()).trim();
  await expect(page.locator('#slGo')).toHaveText(name);
  await page.locator('#slBench').click();
  await expect(page.locator('#trSesT')).toHaveText(name);
  expect(errors).toEqual([]);
  await context.close();
});

test('la salle suit le soleil : coucher de soleil puis nuit, le voile passe au sombre', async ({ browser }) => {
  // 21 octobre : coucher du soleil vers 18 h 45
  const { context, page } = await open(browser, { when: at(18, 0) });
  const hub = page.locator('#trHub');
  await expect(hub).toHaveAttribute('data-ambiance', 'soir');
  await expect(page.locator('#slImg')).toHaveAttribute('src', /salle-soir/);
  await expect(page.locator('#slTime')).toHaveAttribute('data-time', '18:00');
  await page.clock.fastForward(2 * 3600_000);                              // 20 h : la nuit tombe d'elle-même
  await page.clock.runFor(1500);
  await expect(hub).toHaveAttribute('data-ambiance', 'nuit');
  await expect(page.locator('#slImg')).toHaveAttribute('src', /salle-nuit/);
  await expect(page.locator('#slTime')).toHaveAttribute('data-time', '20:00');
  const white = await page.locator('#trHub .ph-t').evaluate((t) => getComputedStyle(t).color);
  expect(white).toBe('rgb(255, 255, 255)');
  await expect.poll(() => page.locator('#slImg').evaluate((i) => i.complete && i.naturalWidth > 0)).toBe(true);
  await context.close();
});

test('iPhone 16 (zone utile 393 × 759) : le sac et le rack restent au-dessus des cartes', async ({ browser }) => {
  const { context, page } = await open(browser, { size: { width: 393, height: 759 } });
  await page.locator('#trGo').click();                                     // jour de repos : on montre les séances
  await expect(page.locator('#trCards')).toBeVisible();
  const cards = await page.locator('#trCards').boundingBox();
  for (const id of ['slRack', 'slBag', 'slBench', 'slBoard', 'slClock']) {
    const b = await page.locator('#' + id).boundingBox();
    expect(b.y + 18, id).toBeLessThan(cards.y);                            // au moins le haut de l'objet, au-dessus des cartes
  }
  // la phrase de Ren ne recouvre pas l'horloge
  const say = await page.locator('#thSay').boundingBox(), clock = await page.locator('#slClock').boundingBox();
  expect(say.y + say.height).toBeLessThanOrEqual(clock.y + 8);
  await context.close();
});
