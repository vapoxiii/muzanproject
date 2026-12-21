// Chantier 2, lot 3 (R2) : un seul calcul du jour. La phrase de Ren (accueil), la carte du jour (accueil) et la
// salle (Training) lisent le même état du jour (src/training/day.js) : pour chaque situation, les trois disent
// la même chose. Puis le passage à un autre jour et à une nouvelle semaine, l'app restée ouverte.
// Programme d'origine : Haut A lundi, Bas A mardi, natation mercredi et samedi, Haut B jeudi, Bas B vendredi.
// Données de l'ancienne app : Haut A cochée sans séries, Bas A commencée (4 sur 7), natation de mercredi faite.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW, weekKey, dayStr } from '../fixtures/data-v1.js';
import { startServer, offlineThirdParties, seedLocalStorage, showView, collectErrors, settle, readIDB, openSession, trainingHub } from './helpers.js';
import { DEFAULT_PROGRAM } from '../../src/training/program.js';

let srv;
test.beforeAll(async () => { srv = await startServer(); });
test.afterAll(async () => { srv.server.close(); });

const DAY = 86400000;
const nb = (s) => String(s || '').replace(/[\u00a0\u202f]/g, ' ').trim();
const base = () => { const d = buildData(); delete d['coach:event']; return d; };
function withWeek(data, fn) { const st = JSON.parse(data[weekKey(0)]); fn(st); data[weekKey(0)] = JSON.stringify(st); return data; }
const tick = (st, id, n) => { st.training[id] = st.training[id].map((_, i) => i < n); };
const logged = (st, eid, x, d) => { st.log = st.log || {}; st.log[eid] = { x, d, s: [{ w: 20, r: 10 }] }; };
const program = (patch) => JSON.stringify({ ...structuredClone(DEFAULT_PROGRAM), ...patch });
const courseMer = (done) => () => {
  const d = base();
  d.program = program({ sports: [{ id: 'course', days: [2] }, { id: 'natation', days: [5] }] });
  return withWeek(d, (st) => { st.swim = [false]; st.sport = { course: [done] }; });
};

async function open(browser, { day = 0, data = base(), at = null, install = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await offlineThirdParties(context, srv.url);
  await seedLocalStorage(context, data);
  const page = await context.newPage();
  const t = at || new Date(FIXED_NOW.getTime() + day * DAY);
  if (install) await page.clock.install({ time: t }); else await page.clock.setFixedTime(t);
  const errors = collectErrors(page);
  await page.goto(srv.url + '/index.html');
  await settle(page, 1200);
  return { context, page, errors };
}
// ce que disent l'accueil (phrase, carte du jour) et la salle (phrase, carte du repos ou séance au centre)
async function read(page) {
  await showView(page, 'home');
  const txt = async (s) => nb(await page.locator(s).textContent());
  const home = { ren: await txt('#hdSayT'), tile: [await txt('#goalOv'), await txt('#goalT'), await txt('#goalM')] };
  await trainingHub(page);
  const rest = await page.locator('#thRest').isVisible();
  const salle = { say: await txt('#thSay'), card: rest ? await txt('#thRest .tc-n') : await page.locator('#trCards .tc.cur').getAttribute('data-sid') };
  return { ...home, ...salle };
}

// [situation, jour (0 = mercredi 21), données, ce qu'on attend : Ren, carte du jour, salle (phrase, carte)]
const CASES = [
  ['muscu prévue', 1, base, { ren: 'Haut B aujourd’hui, on y va ?', tile: ['Séance du jour', 'Haut BTirage et bras', '65 min · 9 exercices'], say: 'Aujourd’hui, c’est Haut B : tirage et bras. On y va ?', card: 'hautB' }],
  ['muscu commencée', 1, () => withWeek(base(), (st) => tick(st, 'hautB', 3)), { ren: 'Belle avancée, finis en douceur.', tile: ['Séance du jour', 'Haut BTirage et bras', 'En cours · 3/9'], say: 'Haut B est en cours : 3 exercices sur 9. On termine ?', card: 'hautB' }],
  ['muscu terminée aujourd’hui', 1, () => withWeek(base(), (st) => { tick(st, 'hautB', 9); logged(st, 'hautB-1', 'di-halteres', dayStr(1)); }), { ren: 'Bien joué, récupère bien.', tile: ['Séance du jour', 'Haut BTirage et bras', 'Validée, bravo'], say: 'Haut B, c’est fait. Prochaine : Bas B, demain.', card: 'hautB' }],
  ['séance prévue faite la veille : la suivante proposée', 1, () => withWeek(base(), (st) => { tick(st, 'hautB', 9); logged(st, 'hautB-1', 'di-halteres', dayStr(0)); }), { ren: 'Bas B aujourd’hui, on y va ?', tile: ['Séance proposée', 'Bas BJambes', '45 min · 6 exercices'], say: 'Haut B est déjà faite. Je te propose Bas B : jambes.', card: 'basB' }],
  ['sport prévu', 3, base, { ren: 'Un peu d’eau, ça fait du bien.', tile: ['Aujourd’hui', 'NatationTechnique', '≈ 30 min · bonus'], say: 'Aujourd’hui, natation. Pas de muscu prévue.', card: 'Natation' }],
  ['sport fait (données d’exemple, ancien événement du coach compris)', 0, () => buildData(), { ren: 'Natation : c’est fait, bravo !', tile: ['Aujourd’hui', 'NatationTechnique', 'Faite'], say: 'Aujourd’hui, natation : c’est fait. Pas de muscu prévue.', card: 'Natation' }],
  ['course prévue', 0, courseMer(false), { ren: 'Course à pied aujourd’hui, fais-toi plaisir.', tile: ['Aujourd’hui', 'Course à piedEndurance', '≈ 40 min · bonus'], say: 'Aujourd’hui, course à pied. Pas de muscu prévue.', card: 'Course à pied' }],
  ['course faite', 0, courseMer(true), { ren: 'Course à pied : c’est fait, bravo !', tile: ['Aujourd’hui', 'Course à piedEndurance', 'Faite'], say: 'Aujourd’hui, course à pied : c’est fait. Pas de muscu prévue.', card: 'Course à pied' }],
  ['repos', 4, base, { ren: 'Repos, ton corps se construit.', tile: ['Aujourd’hui', 'ReposJour off', 'Bras Express si tu veux'], say: 'Aujourd’hui, repos. Tes muscles se reconstruisent.', card: 'Repos' }],
  ['semaine bouclée', 4, () => withWeek(base(), (st) => { tick(st, 'basA', 7); tick(st, 'hautB', 9); tick(st, 'basB', 6); }), { ren: 'Repos, ton corps se construit.', tile: ['Semaine bouclée', 'ReposJour off', 'Bras Express si tu veux'], say: '4 sur 4 cette semaine ! Bras Express en bonus, si tu veux.', card: 'brasX' }],
  ['plusieurs activités : natation faite et Haut B faite aujourd’hui', 0, () => withWeek(base(), (st) => { tick(st, 'hautB', 9); logged(st, 'hautB-1', 'di-halteres', dayStr(0)); }), { ren: 'Séance validée, bravo !', tile: ['Séance du jour', 'Haut BTirage et bras', 'Validée, bravo'], say: 'Haut B, c’est fait. Prochaine : Bas B, vendredi.', card: 'hautB' }],
  ['absence de programme', 0, () => { const d = base(); d.program = JSON.stringify({ v: 1, sessions: [], sports: [], custom: [] }); return d; }, { ren: 'Ton programme est vide. On le construit ensemble ?', tile: ['Aujourd’hui', 'Aucune séance', 'Ton programme est vide'], say: 'Ton programme est vide. On le construit ensemble ?', card: 'Aucune séance' }],
  ['des sports, aucune séance de muscu', 0, () => { const d = base(); d.program = JSON.stringify({ v: 1, sessions: [], sports: [{ id: 'natation', days: [2, 5] }], custom: [] }); return d; }, { ren: 'Natation : c’est fait, bravo !', tile: ['Aujourd’hui', 'NatationTechnique', 'Faite'], say: 'Aujourd’hui, natation : c’est fait. Pas de séance de muscu dans ton programme.', card: 'Natation' }],
  ['une séance en option placée ce jour-là', 4, () => { const d = base(); const p = JSON.parse(program({})); p.sessions.find((s) => s.id === 'brasX').days = [6]; d.program = JSON.stringify(p); return d; }, { ren: 'Bras Express aujourd’hui, on y va ?', tile: ['Séance du jour', 'Bras ExpressMaison, optionnel', '30 min · 5 exercices'], say: 'Aujourd’hui, c’est Bras Express : à la maison. On y va ?', card: 'brasX' }],
];

for (const [name, day, data, want] of CASES) {
  test(`même situation à l’accueil et dans la salle : ${name}`, async ({ browser }) => {
    const { context, page, errors } = await open(browser, { day, data: data() });
    const got = await read(page);
    expect(got).toEqual(want);
    expect(errors).toEqual([]);
    await context.close();
  });
}

test('changement de journée, l’app ouverte : à minuit, la phrase, la carte et la salle passent au jeudi', async ({ browser }) => {
  const { context, page, errors } = await open(browser, { at: new Date('2026-10-21T23:59:30+02:00'), install: true });
  expect(await read(page)).toEqual(CASES[5][3]);                     // mercredi : la natation, faite (sans l'événement)
  await showView(page, 'home');
  await page.clock.runFor(60000);                                    // minuit passe
  await expect(page.locator('#hdSayT')).toHaveText('Haut B aujourd’hui, on y va\u00a0?');
  await expect(page.locator('#goalT')).toHaveText('Haut BTirage et bras');
  expect(await read(page)).toEqual(CASES[0][3]);
  expect(errors).toEqual([]);
  await context.close();
});

test('changement de journée, l’app rouverte le lendemain : tout est relu en revenant', async ({ browser }) => {
  const { context, page, errors } = await open(browser);             // mercredi
  await expect(page.locator('#goalT')).toHaveText('NatationTechnique');
  await page.clock.setFixedTime(new Date(FIXED_NOW.getTime() + DAY));  // jeudi matin, l'app revient au premier plan
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('#goalT')).toHaveText('Haut BTirage et bras');
  expect(await read(page)).toEqual(CASES[0][3]);
  expect(errors).toEqual([]);
  await context.close();
});

test('nouvelle semaine, l’app ouverte : lundi charge la semaine neuve, la précédente reste intacte', async ({ browser }) => {
  // dimanche 25, semaine bouclée ; minuit passe
  const data = withWeek(base(), (st) => { tick(st, 'basA', 7); tick(st, 'hautB', 9); tick(st, 'basB', 6); });
  const { context, page, errors } = await open(browser, { at: new Date('2026-10-25T23:59:30+01:00'), data, install: true });
  await expect(page.locator('#goalOv')).toHaveText('Semaine bouclée');
  const before = (await readIDB(page)).kv.find((r) => r.k === weekKey(0)).v;
  await page.clock.runFor(60000);
  await expect(page.locator('#goalT')).toHaveText('Haut APoussée et bras');
  await expect(page.locator('#goalM')).toHaveText(/^\d+ min · 9 exercices$/);
  await expect(page.locator('#hdSayT')).toHaveText(/Haut A/);
  await trainingHub(page);
  await expect(page.locator('#trmeta')).toHaveText('0 séance sur 4 cette semaine');
  await expect(page.locator('#trCards .tc.cur')).toHaveAttribute('data-sid', 'hautA');
  // une coche lundi : dans la nouvelle semaine ; la semaine d'avant n'a pas bougé
  await openSession(page, 'hautA');
  await page.locator('#sessions .ex-row').first().locator('.chk').click();
  await expect(page.locator('#sessions .card .cnt')).toHaveText('1/9');
  await page.waitForTimeout(300);
  const kv = (await readIDB(page)).kv;
  const lundi = new Date('2026-10-26T12:00:00+01:00'), k1 = 'fitweek:2026-W44';
  expect(lundi.getDay()).toBe(1);
  expect(JSON.parse(kv.find((r) => r.k === k1).v).training.hautA[0]).toBe(true);
  expect(kv.find((r) => r.k === weekKey(0)).v).toBe(before);
  expect(errors).toEqual([]);
  await context.close();
});

test('nouvelle semaine pendant une séance ouverte : la séance garde sa semaine jusqu’à ce qu’on la quitte', async ({ browser }) => {
  const { context, page, errors } = await open(browser, { at: new Date('2026-10-25T23:58:00+01:00'), install: true });
  await openSession(page, 'basB');                                    // dimanche soir, Bas B à rattraper
  const rows = page.locator('#sessions .ex-row');
  await rows.nth(0).locator('.chk').click();
  await page.clock.runFor(150000);                                    // lundi 0 h 00 min 30 s
  await expect(page.locator('#sessions .card[data-sid="basB"] .cnt')).toHaveText('1/6');
  await rows.nth(1).locator('.chk').click();
  await expect(page.locator('#sessions .card .cnt')).toHaveText('2/6');
  await page.waitForTimeout(300);
  let kv = (await readIDB(page)).kv;
  expect(JSON.parse(kv.find((r) => r.k === weekKey(0)).v).training.basB.slice(0, 2)).toEqual([true, true]);   // dans sa semaine
  expect(kv.find((r) => r.k === 'fitweek:2026-W44')).toBeUndefined();                                     // rien dans la nouvelle
  // on quitte la séance : lundi, la nouvelle semaine
  await page.locator('#v-training [data-back]').click();
  await expect(page.locator('#trHub')).toBeVisible();
  await expect(page.locator('#trmeta')).toHaveText('0 séance sur 4 cette semaine');
  await expect(page.locator('#thSay')).toHaveText(/^Aujourd’hui, c’est Haut A/);
  await showView(page, 'home');
  await expect(page.locator('#goalT')).toHaveText('Haut APoussée et bras');
  kv = (await readIDB(page)).kv;
  expect(JSON.parse(kv.find((r) => r.k === weekKey(0)).v).training.basB.slice(0, 2)).toEqual([true, true]);
  expect(errors).toEqual([]);
  await context.close();
});
