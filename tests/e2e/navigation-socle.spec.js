// Socle de navigation (chantier 2, lot 4, étape 1) : une pile des écrans et des fenêtres reliée à
// l'historique du navigateur. Le retour du téléphone (Android : page.goBack(), comme le bouton retour)
// ferme d'abord la fenêtre du dessus, puis revient à l'écran précédent, à la position où on l'avait
// laissé ; une saisie en cours demande avant d'être perdue ; une course en cours n'est jamais arrêtée ;
// sur l'accueil sans rien d'ouvert, il ne reste aucune entrée de l'app : le retour quitte l'app.
// Rien ne change à l'écran : les anciens accès mènent où ils menaient.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW, dayStr } from '../fixtures/data-v1.js';
import { defaultProgram } from '../../src/training/program.js';
import { startServer, offlineThirdParties, seedLocalStorage, collectErrors, settle, readIDB, openSession } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

async function open(browser, { data = buildData(), ctx = {} } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, ...ctx });
  await offlineThirdParties(context, srv.url);
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  return { context, page, errors };
}
// l'entrée de l'app où l'on est dans l'historique (0 : la base, rien à quoi revenir)
const idx = (page) => page.evaluate(() => (history.state && history.state.grindNav) || 0);
const view = (page) => page.evaluate(() => document.documentElement.dataset.view);
const layers = (page) => page.locator('body > .tr-modal:not(.out), body > .tr-full:not(.out)');
// la partie affichée, et l'entrée de l'historique où l'on est quand on la connaît (une fenêtre fermée par
// l'app laisse son entrée : le retour suivant fait quand même un vrai pas ; sur l'accueil, toujours 0)
async function at(page, v, i) {
  await expect.poll(() => view(page)).toBe(v);
  if (i !== undefined) await expect.poll(() => idx(page)).toBe(i);
}
// le bouton retour du téléphone. page.goBack() lit la liste des entrées puis va sur la précédente : on
// attend que l'app ait fini d'écrire la sienne (un vrai bouton retour, lui, recule toujours d'une entrée
// depuis celle où l'on est).
async function back(page) {
  let a = await idx(page);
  for (let n = 0; n < 40; n++) { await page.waitForTimeout(80); const b = await idx(page); if (a === b) break; a = b; }
  await page.goBack();
  await page.waitForTimeout(300);
}
// la roue de l'accueil (Sports, Course, Corps, Social, Mon univers), puis une part
async function wheel(page, part) {
  await page.locator('#hdRen').tap();
  await expect(page.locator('html')).toHaveClass(/wh-open/);
  if (part) await page.locator(`.wh-sl[data-go="${part}"]`).tap();
}
// un onglet de la barre du bas (Accueil, Training, Nutrition, Progression, Profil)
const tab = (page, part) => page.locator(`#mainnav .nv[data-tab="${part}"]`).tap();
// la question ouverte (pas celle qui s'efface)
const ask = (page, sel) => page.locator('body > .tr-modal:not(.out) .tr-ask ' + sel);
const askTitle = (page) => ask(page, '.ask-t');
// toucher à côté d'une feuille du bas : sur son fond, au-dessus d'elle
async function tapOutside(page) {
  await expect(page.locator('body > .tr-modal.out, body > .tr-full.out')).toHaveCount(0);   // une fenêtre qui s'efface prend encore les touchers
  const sheet = layers(page).last().locator(':scope > *').first();
  const b = await sheet.boundingBox();
  expect(b.y).toBeGreaterThan(24);
  await page.mouse.click(b.x + b.width / 2, Math.round(b.y / 2));
}

test('retour du téléphone : les écrans dans l’ordre, la barre repart de l’accueil, plus rien à l’accueil', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await at(page, 'home', 0);

  // une tuile de l'accueil : Mes repas ; retour : l'accueil
  await page.locator('#tdKcal').tap();
  await expect(page.locator('#np-repas')).toBeVisible();
  await at(page, 'nutrition', 1);
  await back(page);
  await at(page, 'home', 0);

  // la roue (une entrée), une de ses parts (la même entrée) ; retour : l'accueil, roue fermée
  await wheel(page);
  await expect.poll(() => idx(page)).toBe(1);
  await page.locator('.wh-sl[data-go="social"]').tap();
  await at(page, 'social', 1);
  await back(page);
  await at(page, 'home', 0);
  await expect(page.locator('html')).not.toHaveClass(/wh-open/);

  // l'onglet Nutrition (une entrée), une rubrique (une de plus) ; puis dans l'autre sens
  await tab(page, 'nutrition');
  await expect(page.locator('#nutHub')).toBeVisible();
  await at(page, 'nutrition', 1);
  await page.locator('#nutHub .nh-gb[data-sub="proteines"]').tap();
  await expect(page.locator('#np-proteines')).toBeVisible();
  await at(page, 'nutrition', 2);
  await back(page);
  await expect(page.locator('#nutHub')).toBeVisible();
  await at(page, 'nutrition', 1);
  await back(page);
  await at(page, 'home', 0);
  await expect(page.locator('html')).not.toHaveClass(/wh-open/);

  // un onglet remplace : Rang puis Semaines, un seul retour vers l'accueil
  await page.locator('#hzRankBtn').tap();
  await expect(page.locator('#pp-rang')).toBeVisible();
  await page.locator('.sub[data-sub="progress"] [data-p="semaines"]').tap();
  await expect(page.locator('#pp-semaines')).toBeVisible();
  await at(page, 'progress', 1);
  await back(page);
  await at(page, 'home', 0);

  // la barre du bas repart de l'accueil : Sports (roue) puis Progression (barre), retour → l'accueil
  await wheel(page, 'sports');
  await at(page, 'sports', 1);
  await page.locator('#progBtn').tap();
  await at(page, 'progress', 1);
  await page.locator('#profBtn').tap();
  await at(page, 'profile', 1);
  await back(page);
  await at(page, 'home', 0);

  // l'avance du navigateur ne rejoue rien : l'app reste où elle est
  await page.goForward();
  await page.waitForTimeout(400);
  await at(page, 'home', 0);

  // la barre « Accueil » vide la pile : plus aucun retour dans l'app
  await page.locator('#tdKcal').tap();
  await page.locator('#v-nutrition [data-back]').tap();
  await expect(page.locator('#nutHub')).toBeVisible();
  await at(page, 'nutrition', 1);                           // « Retour à la Nutrition » remplace : pas d'entrée en plus
  await page.locator('#homeBtn').tap();
  await at(page, 'home', 0);
  expect(errors).toEqual([]);

  // sur l'accueil sans rien d'ouvert, le retour quitte l'app
  await page.goBack();
  await expect.poll(() => page.url()).toBe('about:blank');
  await context.close();
});

test('retour : la fenêtre du dessus d’abord, une à la fois ; fermer par ✕ n’y laisse pas de retour vide', async ({ browser }) => {
  const { context, page, errors } = await open(browser);

  // une ancienne fenêtre de la page : Ajouter un aliment
  await tab(page, 'nutrition');
  await page.locator('#nutHub .ph-tile[data-act="add"]').tap();
  await expect(page.locator('#picker')).toBeVisible();
  await at(page, 'nutrition');
  await back(page);
  await expect(page.locator('#picker')).toBeHidden();
  await expect(page.locator('#nutHub')).toBeVisible();
  await at(page, 'nutrition');

  // la salle : le chrono (feuille du bas)
  await back(page);
  await tab(page, 'training');
  await expect(page.locator('#trHub')).toBeVisible();
  await page.locator('#slClock').tap();
  await expect(layers(page)).toHaveCount(1);
  await at(page, 'training');
  await back(page);
  await expect(layers(page)).toHaveCount(0);
  await at(page, 'training');

  // deux fenêtres l'une sur l'autre : le programme (plein écran), puis Ajouter des exercices
  await page.locator('#slRack').tap();
  await expect(layers(page)).toHaveCount(1);
  await layers(page).first().locator('[data-open]').first().tap();
  await expect(page.locator('#peName')).toBeVisible();
  await page.locator('.tr-full [data-act="pick"]').tap();
  await expect(layers(page)).toHaveCount(2);
  await at(page, 'training');
  await back(page);
  await expect(layers(page)).toHaveCount(1);
  await expect(page.locator('#peName')).toBeVisible();
  await at(page, 'training');
  await back(page);
  await expect(layers(page)).toHaveCount(0);
  await at(page, 'training');

  // le ✕ d'une fenêtre : le retour suivant change bien d'écran (pas de retour qui ne fait rien)
  await page.locator('#slClock').tap();
  await at(page, 'training');
  await layers(page).locator('[data-c="x"]').tap();
  await expect(layers(page)).toHaveCount(0);
  await at(page, 'training');
  await back(page);
  await at(page, 'home', 0);

  // Échap ferme toujours la fenêtre du dessus ; le retour suivant, l'écran d'avant
  await tab(page, 'training');
  await page.locator('#slClock').tap();
  await at(page, 'training');
  await page.keyboard.press('Escape');
  await expect(layers(page)).toHaveCount(0);
  await at(page, 'training');
  await back(page);
  await at(page, 'home', 0);
  expect(errors).toEqual([]);
  await context.close();
});

test('saisie en cours : le retour, Échap et le toucher à côté demandent avant de perdre ce qu’on a écrit', async ({ browser }) => {
  const { context, page, errors } = await open(browser);

  // Sports → Ajouter un sport → en créer un : son nom ne s'enregistre qu'à la validation
  await wheel(page, 'sports');
  await page.locator('#spAdd').tap();
  await page.locator('#spkQ').fill('Padel du jeudi');
  await page.locator('.tr-modal [data-act="new"]').tap();
  const name = page.locator('#spkName');
  await name.fill('Padel entre amis');
  await at(page, 'sports');
  await back(page);
  await expect(askTitle(page)).toHaveText('Quitter sans enregistrer ?');
  await expect(ask(page, '.ask-p')).toHaveText('Ce que tu as écrit sera perdu.');
  // retour encore : la question se ferme, rien n'est perdu
  await back(page);
  await expect(askTitle(page)).toHaveCount(0);
  await expect(name).toHaveValue('Padel entre amis');
  await at(page, 'sports');
  // Échap : la même question ; « Rester »
  await page.keyboard.press('Escape');
  await expect(askTitle(page)).toHaveText('Quitter sans enregistrer ?');
  await ask(page, '[data-a="0"]').tap();
  await expect(askTitle(page)).toHaveCount(0);
  await expect(name).toHaveValue('Padel entre amis');
  // le toucher à côté de la feuille : la même question ; « Quitter »
  await tapOutside(page);
  await expect(askTitle(page)).toHaveText('Quitter sans enregistrer ?');
  await ask(page, '[data-a="1"]').tap();
  await expect(layers(page)).toHaveCount(0);
  await at(page, 'sports');
  const kv = await page.evaluate(() => localStorage.getItem('program') || '');
  expect(kv).not.toContain('Padel entre amis');

  // un champ qui s'enregistre de lui-même (le nom d'une séance) : le retour ne demande rien, le nom reste
  await back(page);
  await tab(page, 'training');
  await page.locator('#slRack').tap();
  await layers(page).first().locator('[data-open]').first().tap();
  await page.locator('#peName').fill('Haut du corps lourd');
  await back(page);
  await expect(askTitle(page)).toHaveCount(0);
  await expect(layers(page)).toHaveCount(0);
  await page.locator('#slRack').tap();
  await expect(layers(page).first().locator('.pe-ses b').first()).toHaveText('Haut du corps lourd');
  await back(page);

  // la garde d'une fenêtre (l'éditeur de recette) passe avant : sa propre question
  await back(page);
  await tab(page, 'nutrition');
  await page.locator('#kzBook').tap();
  await expect(layers(page)).toHaveCount(1);
  await layers(page).locator('[data-act="new"]').first().tap();
  await expect(layers(page)).toHaveCount(2);
  await page.locator('.rc-name input').fill('Bolo maison');
  await back(page);
  await expect(askTitle(page)).toHaveText('Quitter sans enregistrer ?');
  await expect(ask(page, '.ask-p')).toHaveText('Tes changements dans cette recette seront perdus.');
  await ask(page, '[data-a="1"]').tap();
  await expect(layers(page)).toHaveCount(1);
  await back(page);
  await expect(layers(page)).toHaveCount(0);

  // une ancienne fenêtre : la clé de l'IA tapée mais pas enregistrée (un texte d'essai, pas une vraie clé)
  await back(page);
  await page.locator('#profBtn').tap();
  const keyBefore = await page.evaluate(() => localStorage.getItem('ai:key'));
  await page.locator('#pfAiB').tap();
  await expect(page.locator('#keymodal')).toBeVisible();
  await at(page, 'profile');
  await back(page);                                        // rien de tapé : elle se ferme
  await expect(page.locator('#keymodal')).toBeHidden();
  await page.locator('#pfAiB').tap();
  await page.locator('#keyin').fill('texte-d-essai');
  await back(page);
  await expect(askTitle(page)).toHaveText('Quitter sans enregistrer ?');
  await ask(page, '[data-a="0"]').tap();                       // « Rester »
  await expect(page.locator('#keymodal')).toBeVisible();
  await expect(page.locator('#keyin')).toHaveValue('texte-d-essai');
  await back(page);
  await expect(askTitle(page)).toHaveText('Quitter sans enregistrer ?');
  await ask(page, '[data-a="1"]').tap();                       // « Quitter »
  await expect(page.locator('#keymodal')).toBeHidden();
  await at(page, 'profile');
  expect(await page.evaluate(() => localStorage.getItem('ai:key'))).toBe(keyBefore);      // rien n'a été enregistré
  expect(errors).toEqual([]);
  await context.close();
});

test('séance validée et frigo : le retour les ferme ; effacée d’elle-même, la séance validée ne laisse pas de retour vide', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  // Bas A : il manque deux exercices pour la valider
  const card = await openSession(page, 'basA');
  await at(page, 'training');
  const mo = page.locator('#moment');
  await card.locator('.ex-row[data-eid="basA-5"] .chk').tap();
  await card.locator('.ex-row[data-eid="basA-6"] .chk').tap();
  await expect(mo).toBeVisible();
  await at(page, 'training');
  await back(page);                                        // le retour ferme l'écran « Séance validée »
  await expect(mo).toBeHidden();
  await expect(card).toBeVisible();
  await at(page, 'training');
  // décocher, recocher (l'écran ne se rejoue pas ; s'il revenait, il s'effacerait de lui-même) : le retour
  // suivant fait bien un pas, la séance → l'entrée de Training
  await card.locator('.ex-row[data-eid="basA-6"] .chk').tap();
  await card.locator('.ex-row[data-eid="basA-6"] .chk').tap();
  if (await mo.isVisible()) {
    await at(page, 'training');
    await expect(mo).toBeHidden({ timeout: 8000 });
  }
  await at(page, 'training');
  await back(page);
  await expect(page.locator('#trHub')).toBeVisible();
  await at(page, 'training');

  // le frigo (plein écran, par la cuisine) : le retour le ferme, comme son bouton « Nutrition »
  await page.locator('#homeBtn').tap();
  await tab(page, 'nutrition');
  await page.locator('#kzJars').tap();
  const fz = page.locator('.fz');
  await expect(fz).toBeVisible();
  await at(page, 'nutrition');
  await back(page);
  await expect(fz).toBeHidden();
  await expect(page.locator('#nutHub')).toBeVisible();
  await at(page, 'nutrition');
  expect(errors).toEqual([]);
  await context.close();
});

test('bulle « Annuler » (lot 1) : une fenêtre fermée par le retour la laisse ; quitter l’endroit par le retour rend le retrait définitif', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  const rows = page.locator('#meallog .ml'), undo = page.locator('#trUndo');
  const today = async () => { await page.waitForTimeout(150); const r = (await readIDB(page)).kv.find((x) => x.k === 'foodlog'); return JSON.parse(r.v)[dayStr(0)].length; };
  await page.locator('#tdKcal').tap();
  await at(page, 'nutrition', 1);
  await expect(rows).toHaveCount(3);
  await rows.nth(1).locator('.mx').tap();
  await expect(undo).toBeVisible();
  // une fenêtre ouverte par-dessus puis fermée par le retour : toujours au même endroit, la bulle reste
  await page.locator('#openpick').tap();
  await expect(page.locator('#picker')).toBeVisible();
  await at(page, 'nutrition', 2);
  await back(page);
  await expect(page.locator('#picker')).toBeHidden();
  await expect(undo).toBeVisible();
  await undo.getByRole('button', { name: 'Annuler' }).tap();
  await expect(rows).toHaveCount(3);
  expect(await today()).toBe(3);
  // retiré, puis l'endroit quitté par le retour : la bulle s'efface et le retrait est définitif
  await rows.nth(1).locator('.mx').tap();
  await expect(undo).toBeVisible();
  await back(page);
  await at(page, 'home', 0);
  await expect(undo).toBeHidden();
  expect(await today()).toBe(2);
  expect(errors).toEqual([]);
  await context.close();
});

test('course en cours : le retour ne l’arrête jamais ; avant le départ il ferme ; le bilan attend un choix', async ({ browser }) => {
  const M = 111195, LAT = 45, LNG = 4;
  const data = buildData(), prog = defaultProgram();
  prog.sports = [{ id: 'course', days: [2] }, { id: 'natation', days: [5] }];        // course le mercredi (aujourd'hui)
  data.program = JSON.stringify(prog);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, permissions: ['geolocation'], geolocation: { latitude: LAT, longitude: LNG, accuracy: 6 } });
  await offlineThirdParties(context, srv.url);
  await context.route('https://tiles.openfreemap.org/**', (r) => r.abort());
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  await page.clock.install({ time: FIXED_NOW });
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  for (let k = 0; k < 60 && !(await page.locator('#spCourse .sp-run').count()); k++) { await page.clock.runFor(200); await page.waitForTimeout(40); }
  await page.clock.runFor(1200);
  const move = async (from, n, v = 3.4) => { let d = from; for (let i = 0; i < n; i++) { d += v; await context.setGeolocation({ latitude: LAT + d / M, longitude: LNG, accuracy: 6 }); await page.clock.runFor(1000); } return d; };

  // la tuile du jour : Course
  await page.locator('#goalB').tap();
  await page.clock.runFor(600);
  await at(page, 'course');
  // avant le départ, le retour ferme l'enregistreur (comme Échap)
  const rl = page.locator('.rl');
  await page.locator('#crBody [data-act="start"]').tap();
  await page.clock.runFor(1500);
  await expect(rl).toHaveAttribute('data-mode', 'pre');
  await back(page);
  await expect(rl).toHaveCount(0);
  await at(page, 'course');

  // en course : ni un retour, ni deux à la suite ne l'arrêtent ; l'historique reste en place
  await page.locator('#crBody [data-act="start"]').tap();
  await page.clock.runFor(1500);
  await rl.locator('[data-a="start"]').tap();
  await expect(rl).toHaveAttribute('data-mode', 'count');
  await back(page);
  await expect(rl).toHaveAttribute('data-mode', 'count');
  await rl.locator('.rl-count').tap();
  await expect(rl).toHaveAttribute('data-mode', 'run');
  let d = await move(0, 30);
  await back(page);
  await expect(rl).toHaveAttribute('data-mode', 'run');
  await back(page);
  await expect(rl).toHaveAttribute('data-mode', 'run');
  const km = async () => Number((await rl.locator('#rlD').textContent()).replace(',', '.'));
  const before = await km();
  d = await move(d, 10);
  expect(await km()).toBeGreaterThan(before);                // l'enregistrement continue
  // en pause non plus
  await rl.locator('[data-a="pause"]').tap();
  await expect(rl).toHaveAttribute('data-mode', 'pause');
  await back(page);
  await expect(rl).toHaveAttribute('data-mode', 'pause');

  // le bilan d'une course pas encore enregistrée : le retour ne le ferme pas, il attend Enregistrer ou Supprimer
  await rl.locator('[data-a="finish"]').tap();
  await page.clock.runFor(800);
  const rs = page.locator('.rs');
  await expect(rs).toBeVisible();
  await back(page);
  await expect(rs).toBeVisible();
  await rs.locator('[data-a="save"]').tap();
  await expect(rs).toHaveCount(0);
  await at(page, 'course');
  await page.clock.runFor(500);
  const kv = Object.fromEntries((await readIDB(page)).kv.map((r) => [r.k, r]));
  expect(Object.keys(kv).filter((k) => k.startsWith('course:') && !kv[k].del)).toHaveLength(1);   // la course est enregistrée

  // le Retour de Course : l'écran d'où l'on vient
  await page.locator('#crBack').tap();
  await at(page, 'home', 0);
  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  await context.close();
});

test('position de défilement : retrouvée au retour, et en revenant par la barre ; un lien ouvre en haut', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  const y = () => page.evaluate(() => Math.round(window.scrollY));
  // un bouton pressé au clavier, sans faire défiler la page pour l'atteindre
  const press = async (sel) => { await page.evaluate((s) => document.querySelector(s).focus({ preventScroll: true }), sel); await page.keyboard.press('Enter'); };

  await page.locator('#profBtn').tap();
  await at(page, 'profile', 1);
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect.poll(y).toBe(400);
  // un lien du Profil : la Progression s'ouvre en haut ; retour : le Profil là où on l'avait laissé
  await press('#pfFaceBtn');
  await at(page, 'progress', 2);
  expect(await y()).toBe(0);
  await back(page);
  await at(page, 'profile', 1);
  await expect.poll(y).toBe(400);

  // par la barre : Progression, puis Profil → le Profil à sa position
  await page.locator('#progBtn').tap();
  await at(page, 'progress', 1);
  expect(await y()).toBe(0);
  await page.locator('#profBtn').tap();
  await at(page, 'profile', 1);
  await expect.poll(y).toBe(400);
  // le Profil touché quand on y est : en haut, comme avant
  await page.locator('#profBtn').tap();
  await expect.poll(y).toBe(0);
  expect(errors).toEqual([]);
  await context.close();
});

test('anciens accès : chaque entrée mène où elle menait, et chaque Retour de l’app aussi', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  const shown = (sel) => expect(page.locator(sel)).toBeVisible();

  // les cinq parts de la roue, puis retour
  const parts = { sports: '#v-sports', course: '#v-course', body: '#v-body', social: '#v-social', univers: '#uvCar' };
  for (const [k, sel] of Object.entries(parts)) {
    await wheel(page, k);
    await shown(sel);
    await at(page, k, 1);
    await back(page);
    await at(page, 'home', 0);
  }
  // les onglets de la barre, puis retour
  const tabs = { training: '#trHub', nutrition: '#nutHub', progress: '#v-progress', profile: '#v-profile' };
  for (const [k, sel] of Object.entries(tabs)) {
    await tab(page, k);
    await shown(sel);
    await at(page, k, 1);
    await back(page);
    await at(page, 'home', 0);
  }
  // les raccourcis de l'accueil
  for (const [id, v, sel] of [['#tdKcal', 'nutrition', '#np-repas'], ['#hzRankBtn', 'progress', '#pp-rang'], ['#hdWk', 'progress', '#pp-semaines']]) {
    await page.locator(id).tap();
    await shown(sel);
    await at(page, v, 1);
    await back(page);
    await at(page, 'home', 0);
  }
  await page.locator('#goalB').tap();
  await expect.poll(() => view(page)).not.toBe('home');
  await back(page);
  await at(page, 'home', 0);
  // l'accueil : Mon univers mène à la voiture, le Social à ses écrans ; l'Accueil y revient
  await page.locator('#uvBtn').tap();
  await shown('#uvCar');
  await at(page, 'univers', 1);
  await page.locator('#homeBtn').tap();
  await at(page, 'home', 0);
  await page.locator('#hdSocial').tap();
  await shown('#v-social');
  await at(page, 'social', 1);
  await back(page);
  await at(page, 'home', 0);
  // la roue s'ouvre en touchant Ren, se referme en le touchant encore : plus rien à quoi revenir
  await page.locator('#hdRen').tap();
  await expect(page.locator('html')).toHaveClass(/wh-open/);
  await expect.poll(() => idx(page)).toBe(1);
  await page.locator('.wh-mid').tap();
  await expect(page.locator('html')).not.toHaveClass(/wh-open/);
  await expect.poll(() => idx(page)).toBe(0);

  // les Retour de l'app : la rubrique → l'entrée (« Retour à la Nutrition »)
  await tab(page, 'nutrition');
  await page.locator('#nutHub .ph-tile[data-sub="repas"]').tap();
  await shown('#np-repas');
  await at(page, 'nutrition');
  await page.locator('#v-nutrition [data-back]').tap();
  await shown('#nutHub');
  await at(page, 'nutrition');
  // la séance → l'entrée de Training (« Retour à Training »)
  await page.locator('#homeBtn').tap();
  await tab(page, 'training');
  if (await page.locator('#thRest').isVisible()) await page.locator('#trGo').tap();   // un jour sans muscu : « Je m'entraîne quand même »
  const card = page.locator('#trCards .tc[data-sid="hautA"]');
  if (!/\bcur\b/.test((await card.getAttribute('class')) || '')) { await card.dispatchEvent('click'); await expect(card).toHaveClass(/\bcur\b/); }
  await page.locator('#trGo').tap();                                          // « C'est parti »
  await shown('#sessions .card[data-sid="hautA"]');
  await at(page, 'training');
  await page.locator('#v-training > .ps [data-back]').tap();
  await shown('#trHub');
  await at(page, 'training');
  // Course → Sports, d'où l'on vient
  await page.locator('#homeBtn').tap();
  await wheel(page, 'sports');
  await page.locator('#spCourse .sp-run').tap();
  await at(page, 'course');
  await page.locator('#crBack').tap();
  await at(page, 'sports');
  // Mon univers (par l'accueil) : la maison, la voiture (son Retour), une pièce, puis retour
  await page.locator('#homeBtn').tap();
  await page.locator('#uvBtn').tap();
  await page.locator('.uv-sign[data-to="maison"]').tap();
  await page.locator('#uv').tap({ position: { x: 195, y: 300 } });           // toucher pendant le trajet : on arrive
  await shown('#uvHouse');
  await at(page, 'univers');
  await page.locator('#uvHouse .uv-back').tap();
  await shown('#uvCar');
  await at(page, 'univers');
  await page.locator('.uv-sign[data-to="maison"]').tap();
  await page.locator('#uv').tap({ position: { x: 195, y: 300 } });
  await shown('#uvHouse');
  await back(page);                                                       // le retour du téléphone : la voiture
  await shown('#uvCar');
  await at(page, 'univers');
  await page.locator('.uv-sign[data-to="maison"]').tap();
  await page.locator('#uv').tap({ position: { x: 195, y: 300 } });
  await page.locator('.uv-floor[data-room="nutrition"]').tap();              // la cuisine
  await shown('#nutHub');
  await at(page, 'nutrition');
  await back(page);
  await shown('#uvHouse');                                                   // Mon univers reprend là où on l'avait laissé (lot 4, étape 4)
  await at(page, 'univers');
  await back(page);                                                          // la maison, puis la voiture
  await shown('#uvCar');
  await back(page);
  await at(page, 'home', 0);
  // le Profil → sa Progression
  await page.locator('#profBtn').tap();
  await page.locator('#pfFaceBtn').tap();
  await shown('#pp-rang');
  await at(page, 'progress');
  await back(page);
  await at(page, 'profile');
  expect(errors).toEqual([]);
  await context.close();
});

test('onboarding et cinématique : le retour revient à la question d’avant et passe la cinématique revue', async ({ browser }) => {
  const data = buildData();
  delete data.profile; delete data['onb:done'];
  const { context, page, errors } = await open(browser, { data });

  // l'introduction revue depuis le Profil : le retour la passe, comme Échap
  await page.locator('#profBtn').tap();
  await page.locator('#pfIntroB').tap();
  await expect(page.locator('.lc')).toHaveCount(1);
  await at(page, 'profile', 2);
  await back(page);
  await expect(page.locator('.lc')).toHaveCount(0);
  await at(page, 'home', 0);

  // le questionnaire (« Créer » mon profil) : le retour revient à la question d'avant, comme sa flèche
  await page.locator('#profBtn').tap();
  await page.locator('#pfAvB').tap();
  const onb = page.locator('#onb'), q = page.locator('#oqQ');
  // la question s'écrit lettre à lettre : son texte une fois fini
  const asked = async () => { let a = '', b = await q.textContent(); while (a !== b) { a = b; await page.waitForTimeout(300); b = await q.textContent(); } return b; };
  await expect(onb).toBeVisible();
  await expect(page.locator('#oqBack')).toBeVisible();
  await at(page, 'profile', 2);
  const q0 = await asked();
  await page.locator('#oqGo').tap();
  await expect.poll(asked).not.toBe(q0);
  await at(page, 'profile', 2);
  await back(page);
  await expect.poll(asked).toBe(q0);
  await expect(onb).toBeVisible();
  // jusqu'à la première question : là, plus de retour dans le questionnaire, et il ne se ferme pas (il n'a
  // pas de sortie) ; il garde l'entrée du Profil
  for (let n = 0; n < 6 && (await page.locator('#oqBack').isVisible()); n++) await back(page);
  await expect(page.locator('#oqBack')).toBeHidden();
  await at(page, 'profile', 1);
  await back(page);
  await expect(onb).toBeVisible();
  await at(page, 'profile', 1);
  expect(errors).toEqual([]);
  await context.close();
});

test('relance : l’app repart de l’accueil et l’historique de sa base ; tout fonctionne ensuite', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await tab(page, 'nutrition');
  await page.locator('#nutHub .nh-gb[data-sub="proteines"]').tap();
  await at(page, 'nutrition', 2);
  await page.reload();
  await settle(page, 1500);
  await at(page, 'home', 0);
  await page.locator('#tdKcal').tap();
  await at(page, 'nutrition', 1);
  await back(page);
  await at(page, 'home', 0);
  expect(errors).toEqual([]);
  await context.close();
});
