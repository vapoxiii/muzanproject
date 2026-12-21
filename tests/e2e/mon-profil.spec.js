// Chantier 2, lot 2 (R1) : Profil → « Mon profil » ouvre une fiche, plus le questionnaire. Chaque ligne ouvre
// une petite fenêtre pour cette seule donnée : choix, curseur, texte, puces. Seule elle est enregistrée ;
// Annuler, Échap et le retour n'écrivent rien. Les objectifs (protéines, base au repos) ne changent que sur
// « Mettre à jour », avec l'avant et l'après. Le poids devient la pesée du jour. Les règles d'âge de
// l'onboarding s'appliquent. « Coach » ne relance plus le questionnaire ; sans profil, « Créer » le garde.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW, dayStr } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, collectErrors, readIDB } from './helpers.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

// Le calcul des objectifs de l'app (computeTargets, 14-profil-coach.js), pour attendre les bons chiffres
function targets(p) {
  const age = 2026 - p.birthYear;
  const bmr = 10 * p.weight + 6.25 * p.height - 5 * age + (p.sex === 'female' ? -161 : 5);
  const tdee = bmr * ({ assis: 1.2, debout: 1.3, physique: 1.45 }[p.job] + 0.04 * Math.min(7, p.sportDays));
  let adj = { perte: -0.15, recompo: -0.10, prise: 0.10, forme: 0 }[p.goal];
  if (age < 18 && adj < 0) adj = 0;
  const base = Math.round((tdee * (1 + adj) - 250 * Math.min(p.sessions || 4, 7) / 7) / 50) * 50;
  const protein = Math.round(p.weight * { perte: 2.2, recompo: 2.0, prise: 1.8, forme: 1.6 }[p.goal] / 5) * 5;
  return { base, protein };
}

async function open(browser, { data = buildData(), theme = null } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await offlineThirdParties(context, srv.url);
  await seedLocalStorage(context, data);
  if (theme) await context.addInitScript((t) => { try { localStorage.setItem('grind:theme', t); } catch (e) { /* rien */ } }, theme);
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await page.waitForFunction(() => !!document.querySelector('.wh-sl'));
  await page.waitForTimeout(500);
  await showView(page, 'profile');
  return { context, page, errors };
}
async function stored(page, k) {
  await page.waitForTimeout(150);
  const r = (await readIDB(page)).kv.find((x) => x.k === k);
  return r && !r.del ? JSON.parse(r.v) : null;
}
const fiche = (page) => page.locator('.mprof');
const value = (page, id) => page.locator(`.mprof [data-row="${id}"] .pf-s`);
async function openFiche(page) {
  await page.click('#pfAvB');
  await expect(fiche(page)).toBeVisible();
  await expect(page.locator('#onb')).toBeHidden();
}
// une ligne → sa fenêtre
async function edit(page, id) { await page.locator(`.mprof [data-f="${id}"]`).click(); await expect(page.locator('.tr-modal .sheet').last()).toBeVisible(); }
const sheet = (page) => page.locator('.tr-modal .sheet').last();
// une option par son titre exact (« Dos » n'est pas « Abdos »)
const opt = (page, label) => sheet(page).locator('.ch-o').filter({ has: page.locator('.ch-t > b', { hasText: new RegExp('^' + label + '$') }) });
const choose = async (page, label) => { await opt(page, label).click(); await sheet(page).getByRole('button', { name: 'Enregistrer' }).click(); };
const prop = (page) => page.locator('.mp-prop');
// tout le profil, sans la date de mise à jour
const same = (p) => { const o = { ...p }; delete o.updatedAt; return o; };

test('Profil → « Mon profil » : la fiche, pas le questionnaire ; toutes les réponses et les objectifs', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await expect(page.locator('#pfMeS')).toHaveText('Alex · Recomposition');
  await expect(page.locator('#pfAvB')).toHaveAttribute('aria-label', 'Voir mon profil');
  await openFiche(page);
  await expect(fiche(page).locator('.mp-name')).toHaveText('Alex');
  await expect(fiche(page).locator('.mp-sum')).toHaveText('Recomposition · 4 séances par semaine');
  await expect(fiche(page).locator('.grp-t')).toHaveText(['Toi', 'Corps', 'Au quotidien', 'Objectif', 'Entraînement', 'Coach', /Mes objectifs/]);
  const want = { firstName: 'Alex', sex: 'Homme', birthYear: '1996 · 30 ans', height: '1,78 m', weight: '76,5 kg · aujourd’hui', job: 'Assis', sportDays: '4 par semaine',
    goal: 'Recomposition', experience: 'Intermédiaire', sessions: '4 par semaine', zones: 'Bras', coach: 'Ren', tone: 'Bienveillant' };
  for (const [id, t] of Object.entries(want)) await expect(value(page, id), id).toHaveText(t);
  await expect(value(page, 'protein')).toHaveText('155 g par jour');
  await expect(value(page, 'base')).toHaveText('2 350 kcal');
  // chaque ligne : toute la ligne se touche, et dit ce qu'elle modifie
  await expect(page.locator('.mprof [data-f="weight"]')).toHaveAttribute('aria-label', 'Modifier : Poids, 76,5 kg · aujourd’hui');
  // le retour ferme la fiche ; rien n'a été écrit
  const p0 = await stored(page, 'profile');
  await fiche(page).locator('.pe-back').click();
  await expect(fiche(page)).toHaveCount(0);
  expect(await stored(page, 'profile')).toEqual(p0);
  expect(errors).toEqual([]);
  await context.close();
});

test('une ligne à choix : seule cette réponse change ; « Garder » laisse les objectifs, « Mettre à jour » les remplace', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await openFiche(page);
  const p0 = await stored(page, 'profile');
  // Annuler, puis Échap : rien n'est écrit
  await edit(page, 'job');
  await opt(page, 'Debout').click();
  await sheet(page).getByRole('button', { name: 'Annuler' }).click();
  await edit(page, 'job');
  await opt(page, 'Physique').click();
  await page.keyboard.press('Escape');
  await expect(value(page, 'job')).toHaveText('Assis');
  expect(await stored(page, 'profile')).toEqual(p0);

  // Debout : le calcul de la base change ; « Garder mes objectifs » n'écrit que la réponse
  await edit(page, 'job');
  await choose(page, 'Debout');
  await expect(prop(page)).toBeVisible();
  const deb = targets({ ...p0, job: 'debout' });
  await expect(prop(page).locator('.mp-prop-l p.on')).toHaveText([`Base au repos2 350 → ${deb.base.toLocaleString('fr-FR')} kcal`]);
  await prop(page).getByRole('button', { name: 'Garder mes objectifs' }).click();
  await expect(value(page, 'job')).toHaveText('Debout');
  const p1 = await stored(page, 'profile');
  expect(same(p1)).toEqual(same({ ...p0, job: 'debout' }));
  expect(await stored(page, 'calbase')).toBe(2350);
  await expect(value(page, 'base')).toHaveText('2 350 kcal');

  // Prise de muscle : protéines et base proposées ; « Mettre à jour » les écrit
  await edit(page, 'goal');
  await choose(page, 'Prise de muscle');
  const pr = targets({ ...p1, goal: 'prise' });
  await expect(prop(page).locator('.mp-prop-l p.on')).toHaveText([`Protéines155 → ${pr.protein} g par jour`, `Base au repos2 350 → ${pr.base.toLocaleString('fr-FR')} kcal`]);
  await prop(page).getByRole('button', { name: 'Mettre à jour' }).click();
  await expect(value(page, 'protein')).toHaveText(`${pr.protein} g par jour`);
  await expect(value(page, 'base')).toHaveText(`${pr.base.toLocaleString('fr-FR')} kcal`);
  expect(await stored(page, 'calbase')).toBe(pr.base);
  const p2 = await stored(page, 'profile');
  expect(same(p2)).toEqual(same({ ...p1, goal: 'prise', protein: pr.protein, calBase: pr.base }));
  // et partout ailleurs : Profil et Nutrition
  await fiche(page).locator('.pe-back').click();
  await expect(page.locator('#pfProt')).toHaveText(`${pr.protein} g par jour`);
  await expect(page.locator('#pfCal')).toHaveText(`${pr.base.toLocaleString('fr-FR')} kcal`);
  await expect(page.locator('#pfMeS')).toHaveText('Alex · Prise de muscle');
  expect(errors).toEqual([]);
  await context.close();
});

test('curseur, texte, puces : la taille, le prénom, les zones ; rien d’autre ne bouge, et tout reste après rechargement', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  const prog0 = await stored(page, 'program');
  await openFiche(page);
  const p0 = await stored(page, 'profile');
  // taille : + 1 cm, deux fois
  await edit(page, 'height');
  await sheet(page).locator('[data-d="1"]').click();
  await sheet(page).locator('[data-d="1"]').click();
  await sheet(page).getByRole('button', { name: 'Enregistrer' }).click();
  if (await prop(page).isVisible().catch(() => false)) await prop(page).getByRole('button', { name: 'Garder mes objectifs' }).click();
  await expect(value(page, 'height')).toHaveText('1,80 m');
  // prénom : texte, Entrée valide
  await edit(page, 'firstName');
  await sheet(page).locator('input').fill('Sam');
  await sheet(page).locator('input').press('Enter');
  await expect(fiche(page).locator('.mp-name')).toHaveText('Sam');
  await expect(prop(page)).toHaveCount(0);   // le prénom n'entre dans aucun calcul
  // zones : puces, plusieurs choix
  await edit(page, 'zones');
  await opt(page, 'Dos').click();
  await sheet(page).getByRole('button', { name: 'Enregistrer' }).click();
  await expect(value(page, 'zones')).toHaveText('Bras, Dos');
  await expect(fiche(page).locator('.mp-note')).toContainText('Ton programme ne change pas.');
  const p1 = await stored(page, 'profile');
  expect(same(p1)).toEqual(same({ ...p0, height: 180, firstName: 'Sam', zones: ['bras', 'dos'] }));
  expect(await stored(page, 'calbase')).toBe(2350);
  expect(await stored(page, 'program')).toEqual(prog0);
  // rechargement : tout reste
  await page.reload();
  await page.waitForFunction(() => !!document.querySelector('.wh-sl'));
  await showView(page, 'profile');
  await expect(page.locator('#pfName')).toHaveText('Sam');
  await openFiche(page);
  await expect(value(page, 'height')).toHaveText('1,80 m');
  await expect(value(page, 'zones')).toHaveText('Bras, Dos');
  // « Adapter avec Ren » (après une modification du programme) ouvre le constructeur, la fiche se ferme
  await edit(page, 'experience');
  await choose(page, 'Avancé');
  await fiche(page).getByRole('button', { name: 'Adapter avec Ren' }).click();
  await expect(fiche(page)).toHaveCount(0);
  await expect(page.locator('.onb.oq.cb')).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});

test('le poids : la pesée du jour (tour de taille gardé), visible dans Corps ; protéines proposées, base inchangée', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await openFiche(page);
  const body0 = await stored(page, 'bodylog'), today0 = body0.find((e) => e.d === dayStr(0));
  await edit(page, 'weight');
  // 76,5 → 80 kg : End (160) puis − 0,1 jusqu'à 80 serait long ; on passe par le clavier du curseur
  const kn = sheet(page).locator('.tsl-kn');
  for (let k = 0; k < 35; k++) await kn.press('ArrowRight');
  await expect(sheet(page)).toContainText('80,0 kg');
  await sheet(page).getByRole('button', { name: 'Enregistrer' }).click();
  await expect(prop(page)).toBeVisible();
  await expect(prop(page).locator('.mp-prop-l p.on')).toHaveText(['Protéines155 → 160 g par jour']);
  await expect(prop(page).locator('.mp-prop-l p:not(.on)')).toHaveText(['Base au reposinchangée, 2 350 kcal']);
  await prop(page).getByRole('button', { name: 'Mettre à jour' }).click();
  await expect(value(page, 'weight')).toHaveText('80,0 kg · aujourd’hui');
  await expect(value(page, 'protein')).toHaveText('160 g par jour');
  const body1 = await stored(page, 'bodylog');
  expect(body1.length).toBe(body0.length);
  expect(body1.find((e) => e.d === dayStr(0))).toEqual({ ...today0, w: 80 });
  expect((await stored(page, 'profile')).weight).toBe(80);
  expect(await stored(page, 'calbase')).toBe(2350);
  await fiche(page).locator('.pe-back').click();
  await showView(page, 'body');
  await expect(page.locator('#st_w')).toHaveText('80,0 kg');
  expect(errors).toEqual([]);
  await context.close();
});

test('règles d’âge : « Perte de gras » retirée avant 18 ans, accord d’un parent avant 15 ans ; refus = rien d’écrit', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await openFiche(page);
  // adulte : « Perte de gras » possible
  await edit(page, 'goal');
  await choose(page, 'Perte de gras');
  await prop(page).getByRole('button', { name: 'Garder mes objectifs' }).click();
  await expect(value(page, 'goal')).toHaveText('Perte de gras');
  // 2010 (16 ans) : l'objectif passe à « Forme », après avoir prévenu
  await edit(page, 'birthYear');
  const kn = sheet(page).locator('.tsl-kn');
  await kn.press('End');
  for (let k = 0; k < 6; k++) await kn.press('ArrowLeft');
  await expect(sheet(page)).toContainText('2010 · 16 ans');
  await sheet(page).getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('.tr-ask .ask-t').last()).toHaveText('Avant 18 ans, l’objectif « Perte de gras » n’est pas proposé.');
  await page.locator('.tr-ask').last().getByRole('button', { name: 'Enregistrer' }).click();
  if (await prop(page).isVisible().catch(() => false)) await prop(page).getByRole('button', { name: 'Garder mes objectifs' }).click();
  await expect(value(page, 'birthYear')).toHaveText('2010 · 16 ans');
  await expect(value(page, 'goal')).toHaveText('Forme');
  // et la fenêtre de l'objectif ne la propose plus
  await edit(page, 'goal');
  await expect(opt(page, 'Perte de gras')).toBeDisabled();
  await expect(opt(page, 'Perte de gras')).toContainText('Non proposé avant 18 ans');
  await page.keyboard.press('Escape');
  // 2013 (13 ans) : un parent doit être d'accord ; « Non » n'écrit rien
  const p1 = await stored(page, 'profile');
  for (const answer of ['Non', 'Oui']) {
    await edit(page, 'birthYear');
    await sheet(page).locator('.tsl-kn').press('End');
    for (let k = 0; k < 3; k++) await sheet(page).locator('.tsl-kn').press('ArrowLeft');
    await sheet(page).getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.locator('.tr-ask .ask-t').last()).toContainText('un parent doit être d’accord');
    await page.locator('.tr-ask').last().getByRole('button', { name: answer }).click();
    if (await prop(page).isVisible().catch(() => false)) await prop(page).getByRole('button', { name: 'Garder mes objectifs' }).click();
    if (answer === 'Non') { await expect(value(page, 'birthYear')).toHaveText('2010 · 16 ans'); expect(await stored(page, 'profile')).toEqual(p1); }
  }
  await expect(value(page, 'birthYear')).toHaveText('2013 · 13 ans');
  const p2 = await stored(page, 'profile');
  expect(p2.parentOk).toBe(true);
  expect(p2.birthYear).toBe(2013);
  expect(errors).toEqual([]);
  await context.close();
});

test('« Coach » dans le Profil : une fenêtre de choix, plus de questionnaire ; la base de calories ne bouge pas', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  const cal0 = await stored(page, 'calbase'), p0 = await stored(page, 'profile');
  await page.click('#pfCoachB');
  await expect(page.locator('#onb')).toBeHidden();
  await choose(page, 'Aya');
  await expect(page.locator('#pfCoachS')).toHaveText('Aya, bienveillant');
  expect(await stored(page, 'coach')).toEqual({ id: 'aya', tone: 'bienveillant' });
  expect(await stored(page, 'calbase')).toBe(cal0);
  expect(await stored(page, 'profile')).toEqual(p0);
  // et le ton, depuis la fiche
  await openFiche(page);
  await edit(page, 'tone');
  await choose(page, 'Exigeant');
  await expect(value(page, 'tone')).toHaveText('Exigeant');
  expect(await stored(page, 'coach')).toEqual({ id: 'aya', tone: 'exigeant' });
  expect(errors).toEqual([]);
  await context.close();
});

test('« Recalculer depuis mon profil » : les objectifs actuels contre le calcul, sur accord', async ({ browser }) => {
  const { context, page, errors } = await open(browser);
  await openFiche(page);
  const p0 = await stored(page, 'profile'), t = targets(p0);
  await fiche(page).getByRole('button', { name: 'Recalculer depuis mon profil' }).click();
  // la base des données de test (2 350) n'est pas celle du calcul ; les protéines, si
  await expect(prop(page).locator('.mp-prop-l p.on')).toHaveText([`Base au repos2 350 → ${t.base.toLocaleString('fr-FR')} kcal`]);
  await prop(page).getByRole('button', { name: 'Garder mes objectifs' }).click();
  expect(await stored(page, 'calbase')).toBe(2350);
  await fiche(page).getByRole('button', { name: 'Recalculer depuis mon profil' }).click();
  await prop(page).getByRole('button', { name: 'Mettre à jour' }).click();
  expect(await stored(page, 'calbase')).toBe(t.base);
  await fiche(page).getByRole('button', { name: 'Recalculer depuis mon profil' }).click();
  await expect(page.locator('#trToast')).toHaveText('Tes objectifs sont à jour');
  await expect(prop(page)).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

test('sans profil : « Créer » garde le questionnaire du premier lancement', async ({ browser }) => {
  const data = buildData();
  delete data.profile;
  const { context, page, errors } = await open(browser, { data });
  await expect(page.locator('#pfAvB')).toHaveText('Créer');
  await expect(page.locator('#pfMeS')).toHaveText('');
  await page.click('#pfAvB');
  await expect(page.locator('#onb')).toBeVisible();
  await expect(fiche(page)).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

// Contraste des lignes de la fiche (fonds unis ici) : libellés et valeurs, thèmes sombre et clair
for (const theme of ['dark', 'light']) {
  test(`fiche lisible en thème ${theme === 'dark' ? 'sombre' : 'clair'} : contraste des libellés et des valeurs`, async ({ browser }) => {
    const { context, page, errors } = await open(browser, { theme });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await openFiche(page);
    const ratios = await page.evaluate(() => {
      const rgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number);
      const lum = ([r, g, b]) => { const L = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * L(r) + 0.7152 * L(g) + 0.0722 * L(b); };
      const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(.*, 0\)$/.test(c) && c !== 'transparent') return rgb(c); } return [255, 255, 255]; };
      const out = [];
      document.querySelectorAll('.mprof .pf-k, .mprof .pf-s, .mprof .grp-t, .mprof .mp-sum').forEach((el) => {
        const a = lum(rgb(getComputedStyle(el).color)), b = lum(bgOf(el));
        out.push({ t: el.textContent.trim().slice(0, 20), r: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) });
      });
      return out;
    });
    const low = ratios.filter((x) => x.r < 4.5);
    expect(low, JSON.stringify(low)).toEqual([]);
    expect(errors).toEqual([]);
    await context.close();
  });
}
