// Lot catalogue : Ren IA et la table Ciqual, face à un faux OpenAI. Un aliment absent de Mes aliments est trouvé
// dans le catalogue (l'échantillon d'essai des tests, servi à la place de data/ciqual.json), proposé avec les
// valeurs de la table, et ne rejoint Mes aliments qu'au moment de « Noter ».
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { ROOT, seedLocalStorage, showView, collectErrors, settle, skipIntro, readIDB } from '../e2e/helpers.js';

const APP = () => process.env.MS_CLOUD_APP;
const STACK = () => process.env.MS_STACK;
const EMAIL = 'lou.catalogue@exemple.fr';
const ECH = readFileSync(ROOT + 'tests/fixtures/ciqual-echantillon.json', 'utf8');
const api = async (path, init) => (await fetch(STACK() + path, init)).json();
const fake = (ren) => api('/__test/openai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ren: { calls: 0, bodies: [], defaut: { texte: 'Réponse de test de Ren IA.' }, ...ren } }) });
const renState = async () => (await api('/__test/openai')).ren;
const stored = async (page, k) => { const r = (await readIDB(page)).kv.find((x) => x.k === k); return r && r.v != null ? JSON.parse(r.v) : null; };

test('Ren IA et le catalogue : trouvé dans Ciqual, proposé avec ses valeurs, ajouté à Mes aliments en notant', async ({ browser }) => {
  const d = buildData();
  delete d['ai:key'];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route('https://**', (r) => r.abort());
  await context.route('**/data/ciqual.json', (r) => r.fulfill({ contentType: 'application/json', body: ECH }));
  await skipIntro(context);
  await seedLocalStorage(context, d);
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(FIXED_NOW.getTime() + 9 * 3600 * 1000));   // 19 h : le dîner
  const errors = collectErrors(page);
  await page.goto(APP() + '/index.html');
  await settle(page, 1500);
  await showView(page, 'profile');
  await page.click('#accB');
  await page.fill('#accEmail', EMAIL);
  await page.check('#accOk');
  await page.click('#accSend');
  await expect(page.locator('#accCode')).toBeVisible();
  const { code } = await api('/__test/outbox?email=' + encodeURIComponent(EMAIL));
  await page.fill('#accCode', code);
  await expect(page.locator('#accmodal')).toBeHidden({ timeout: 20000 });

  await showView(page, 'nutrition');
  await page.click('#nhTalk');
  const chat = page.locator('.rch');
  await fake({ queue: [] });
  await chat.locator('[data-rc="iaok"]').click();
  await expect(chat.locator('.rch-note')).toContainText('Ren IA :');

  await fake({ queue: [
    { appels: [{ nom: 'chercher_aliment', args: { texte: 'sushi' } }] },
    { texte: 'Pas de sushis dans ta liste, mais le catalogue Ciqual les a : voici une idée pour ce soir.',
      appels: [{ nom: 'proposer_repas', args: { titre: 'Sushis et brocoli', creneau: 'din', jour: 'aujourdhui', aliments: [{ id: 'ciqual:25601', quantite: 2 }, { id: 'ciqual:20047', quantite: 1.5 }], remarque: null } }] },
  ] });
  await page.fill('#rchIn', 'Je peux manger des sushis ce soir ?');
  await page.keyboard.press('Enter');
  const rep = chat.locator('.rch-m.ren.ia').last();
  await expect(rep).toContainText('le catalogue Ciqual les a', { timeout: 15000 });
  const card = rep.locator('.rn-reco');
  await expect(card).toContainText('Sushi ou maki aux produits de la mer');
  await expect(card).toContainText('Brocoli, cuit');
  await expect(card).toContainText('345');                                     // 2 × 150 + 1,5 × 30 kcal pour 100 g, valeurs de la table
  const st = await renState();
  expect(st.calls).toBe(2);
  expect(st.bodies[1].sorties[0].output.aliments[0]).toMatchObject({ id: 'ciqual:25601', nom: 'Sushi ou maki aux produits de la mer', unite: '100 g', catalogue: true });
  expect(st.bodies[0].tools).toContain('chercher_aliment');
  // rien n'est écrit avant « Noter »
  expect((await stored(page, 'foodlib')).some((f) => f.ciq === '25601')).toBe(false);

  await card.locator('[data-rc="rnote"]').click();
  await expect(chat.locator('.rch-m.ren').last()).toContainText(/C’est noté au dîner\s*:\s*345\s*kcal/);
  // deux aliments neufs dans la même carte : deux identifiants distincts
  const all = await stored(page, 'foodlib');
  const lib = all.filter((f) => f.ciq === '25601'), broc = all.filter((f) => f.ciq === '20047');
  expect(lib).toHaveLength(1);
  expect(broc).toHaveLength(1);
  expect(lib[0].id).not.toBe(broc[0].id);
  expect(new Set(all.map((f) => f.id)).size).toBe(all.length);
  expect(lib[0]).toMatchObject({ n: 'Sushi ou maki aux produits de la mer', k: 150, u: '100 g' });
  const log = await stored(page, 'foodlog');
  const day = Object.values(log).find((list) => (list || []).some((e) => e.fid === lib[0].id));
  expect(day.find((e) => e.fid === lib[0].id)).toMatchObject({ q: 2, s: { din: 2 } });
  expect(day.find((e) => e.fid === broc[0].id)).toMatchObject({ q: 1.5, s: { din: 1.5 } });
  expect(errors).toEqual([]);
  await context.close();
});
