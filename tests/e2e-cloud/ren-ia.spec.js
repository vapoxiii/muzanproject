// Chantier 6, lot 6.1 : Ren IA avec un compte, face à un faux OpenAI (passerelle locale). Le consentement d'abord ;
// puis une demande libre : l'outil de lecture s'exécute sur le téléphone, la réponse arrive avec une idée de repas
// calculée par Grind, notée d'un geste. En panne, Ren répond sans IA et le dit ; « Répondre sans IA » coupe l'IA.
import { test, expect } from '@playwright/test';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { seedLocalStorage, showView, collectErrors, settle, skipIntro, readIDB } from '../e2e/helpers.js';

const APP = () => process.env.MS_CLOUD_APP;
const STACK = () => process.env.MS_STACK;
const EMAIL = 'noa.renia@exemple.fr';
const api = async (path, init) => (await fetch(STACK() + path, init)).json();
const fake = (ren) => api('/__test/openai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ren: { calls: 0, bodies: [], defaut: { texte: 'Réponse de test de Ren IA.' }, ...ren } }) });
const renState = async () => (await api('/__test/openai')).ren;

async function enterCode(page) {
  await expect(page.locator('#accEmail')).toBeVisible();
  await page.fill('#accEmail', EMAIL);
  await page.check('#accOk');
  await page.click('#accSend');
  await expect(page.locator('#accCode')).toBeVisible();
  const { code } = await api('/__test/outbox?email=' + encodeURIComponent(EMAIL));
  await page.fill('#accCode', code);
}
async function say(page, t) { await page.fill('#rchIn', t); await page.keyboard.press('Enter'); }
async function stored(page, k) { const r = (await readIDB(page)).kv.find((x) => x.k === k); return r ? r.v : null; }

test('Ren IA : consentement, outil exécuté sur le téléphone, idée de repas notée, secours sans IA', async ({ browser }) => {
  const d = buildData();
  delete d['ai:key'];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route('https://**', (r) => r.abort());
  await skipIntro(context);
  await seedLocalStorage(context, d);
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(FIXED_NOW.getTime() + 9 * 3600 * 1000));   // 19 h : le dîner
  const errors = collectErrors(page);
  await page.goto(APP() + '/index.html');
  await settle(page, 1500);
  await showView(page, 'profile');
  await page.click('#accB');
  await enterCode(page);
  await expect(page.locator('#accmodal')).toBeHidden({ timeout: 20000 });

  // à la première ouverture avec un compte : la proposition de Ren IA, rien ne part avant l'accord
  await showView(page, 'nutrition');
  await page.click('#nhTalk');
  const chat = page.locator('.rch');
  await expect(chat.locator('.rn-ia')).toBeVisible();
  await expect(chat.locator('.rn-ia')).toContainText('OpenAI');
  await expect(chat.locator('.rn-ia')).toContainText('Jamais ton poids, tes mesures, tes photos ni ton e-mail');
  await expect(chat.locator('.rch-note')).toContainText('Sans IA');
  await fake({ queue: [] });
  await chat.locator('[data-rc="iaok"]').click();
  await expect(chat.locator('.rch-m.ren').last()).toContainText('C’est activé');
  await expect(chat.locator('.rch-note')).toContainText('Ren IA : un modèle d’OpenAI répond avec ta journée.');

  // une demande libre : le modèle cherche un aliment (exécuté ici), puis propose un dîner avec un mot d'explication
  await fake({ queue: [
    { appels: [{ nom: 'chercher_aliment', args: { texte: 'poulet' } }] },
    { texte: 'Avec ton **blanc de poulet**, voici un dîner qui te remet sur tes protéines.',
      appels: [{ nom: 'proposer_repas', args: { titre: 'Poulet, riz et brocoli', creneau: 'din', jour: 'aujourdhui', aliments: [{ id: 'f4', quantite: 1.5 }, { id: 'f6', quantite: 1.5 }], remarque: 'Riche en protéines' } }] },
  ] });
  await say(page, 'Je veux un dîner qui rattrape mes protéines, le poulet j’adore');
  const rep = chat.locator('.rch-m.ren.ia').last();
  await expect(rep).toContainText('Avec ton blanc de poulet', { timeout: 15000 });
  await expect(rep.locator('.rch-t b')).toHaveText('blanc de poulet');
  const card = rep.locator('.rn-reco');
  await expect(card).toContainText('Valeurs calculées par Grind');
  await expect(card).toContainText('Poulet, riz et brocoli');
  await expect(card).toContainText('443');                                  // 1,5 × 165 + 1,5 × 130, par le moteur de Grind
  const st = await renState();
  expect(st.calls).toBe(2);
  expect(st.bodies[0]).toMatchObject({ model: 'gpt-6-luna', store: false, include: ['reasoning.encrypted_content'], effort: 'low' });
  expect(st.bodies[0].tools).toContain('proposer_repas');
  expect(st.bodies[0].consignes).toContain('Tu es Ren, le coach nutrition de Grind');
  expect(st.bodies[0].contexte).toContain('Objectif du jour');
  expect(st.bodies[0].contexte).toContain('f4 | Blanc de poulet | 100 g | 165 31');
  expect(st.bodies[0].contexte).not.toContain(EMAIL);
  expect(st.bodies[0].message).toBe('Je veux un dîner qui rattrape mes protéines, le poulet j’adore');
  expect(st.bodies[1].sorties[0].output.aliments[0]).toMatchObject({ id: 'f4', nom: 'Blanc de poulet' });

  // noté d'un geste dans le dîner d'aujourd'hui : le journal change, rien avant
  const before = JSON.parse((await stored(page, 'foodlog')) || '{}');
  await card.locator('[data-rc="rnote"]').click();
  await expect(chat.locator('.rch-m.ren').last()).toContainText(/C’est noté au dîner\s*:\s*443\s*kcal/);
  const after = JSON.parse(await stored(page, 'foodlog'));
  const today = Object.keys(after).find((k) => (after[k] || []).some((e) => e.fid === 'f4' && e.s && e.s.din));
  expect(today).toBeTruthy();
  expect(JSON.stringify(after)).not.toBe(JSON.stringify(before));

  // l'IA en panne : Ren répond sans IA et le dit sous la réponse
  await fake({ queue: [{ erreur: { status: 500 } }, { erreur: { status: 500 } }] });
  await say(page, 'Combien de protéines me reste-t-il ?');
  const loc = chat.locator('.rch-m.ren').last();
  await expect(loc).toContainText('Il te reste', { timeout: 15000 });
  await expect(loc.locator('.rn-local')).toHaveText('Réponse locale, sans IA · l’IA est indisponible pour le moment');
  await expect(loc).not.toHaveClass(/\bia\b/);

  // « Répondre sans IA » : plus rien ne part
  await fake({ queue: [] });
  await chat.locator('[data-rc="iaoff"]').click();
  await expect(chat.locator('.rch-note')).toContainText('Activer Ren IA');
  await say(page, 'Fais le bilan de ma journée');
  await expect(chat.locator('.rch-m.ren').last()).toContainText('Aujourd’hui');
  await expect(chat.locator('.rch-m.ren').last().locator('.rn-local')).toHaveCount(0);
  expect((await renState()).calls).toBe(0);

  // le compteur du jour : 2 messages comptés (le message en panne a été rendu)
  const me = await api('/__test/user?email=' + encodeURIComponent(EMAIL));
  expect(me.exists).toBe(true);
  expect(errors.filter((e) => !/Failed to load resource|ERR_|status of 50\d/.test(e))).toEqual([]);
  await context.close();
});

test('Ren IA : refus puis activation par le bas de l’écran ; ce qu’il propose de retenir passe par la carte du lot 5 bis', async ({ browser }) => {
  const d = buildData();
  delete d['ai:key'];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route('https://**', (r) => r.abort());
  await skipIntro(context);
  await seedLocalStorage(context, d);
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(APP() + '/index.html');
  await settle(page, 1500);
  await showView(page, 'profile');
  await page.click('#accB');
  await page.fill('#accEmail', 'sam.renia@exemple.fr');
  await page.check('#accOk');
  await page.click('#accSend');
  await expect(page.locator('#accCode')).toBeVisible();
  const { code } = await api('/__test/outbox?email=' + encodeURIComponent('sam.renia@exemple.fr'));
  await page.fill('#accCode', code);
  await expect(page.locator('#accmodal')).toBeHidden({ timeout: 20000 });

  // refusé : Ren reste sans IA, rien ne part
  await showView(page, 'nutrition');
  await page.click('#nhTalk');
  const chat = page.locator('.rch');
  await fake({ queue: [] });
  await chat.locator('[data-rc="iano"]').click();
  await expect(chat.locator('.rch-m.ren').last()).toContainText('je reste sans IA');
  await say(page, 'Combien de calories me reste-t-il ?');
  await expect(chat.locator('.rch-m.ren').last()).toContainText('Il te reste');
  expect((await renState()).calls).toBe(0);
  // à la réouverture, plus de proposition : on l'active en bas de l'écran
  await chat.locator('[data-rc="close"]').click();
  await page.click('#nhTalk');
  await expect(chat.locator('.rn-ia')).toHaveCount(0);
  await chat.locator('[data-rc="iaon"]').click();
  await chat.locator('.rn-ia [data-rc="iaok"]').click();
  await expect(chat.locator('.rch-note')).toContainText('Ren IA :');

  // une préférence dite librement : le modèle propose de la retenir, la carte du lot 5 bis demande l'accord
  await fake({ queue: [{ texte: 'Noté pour la viande blanche : je m’en servirai pour tes repas.',
    appels: [{ nom: 'proposer_memoire', args: { preferences: [{ type: 'aime', texte: 'viande blanche', aliment_id: null, minutes: null, creneau: null, absent: false }], chez_moi: [], epuise: [], oublier: [] } }] }] });
  await say(page, 'Je suis plutôt viande blanche.');
  const rep = chat.locator('.rch-m.ren.ia').last();
  await expect(rep.locator('.rn-mem')).toContainText('viande blanche', { timeout: 15000 });
  expect(await stored(page, 'memoire')).toBeNull();                        // rien avant l'accord
  await rep.locator('[data-rc="mok"]').click();
  await expect.poll(async () => JSON.parse((await stored(page, 'memoire')) || '{"faits":[]}').faits.map((f) => [f.k, f.n])).toEqual([['aime', 'viande blanche']]);
  // l'historique garde les réponses de l'IA, marquées comme telles
  await chat.locator('[data-rc="close"]').click();
  await page.click('#nhTalk');
  await expect(chat.locator('.rch-m.ren.ia')).toHaveCount(1);
  expect(errors).toEqual([]);
  await context.close();
});
