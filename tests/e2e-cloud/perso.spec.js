// Personnage dessiné par l'IA, de bout en bout : départ avec photo ou silhouettes dessinées,
// connexion depuis le créateur, trois propositions (un dessin compté), retouche en un geste,
// révélation en carte, résultat gardé sur le téléphone seulement, refus et pannes rendus,
// quota du mois, suppression, et la question de l'onboarding. OpenAI est simulé : la requête
// multipart est relevée.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { buildData, FIXED_NOW } from '../fixtures/data-v1.js';
import { seedLocalStorage, showView, collectErrors, settle } from '../e2e/helpers.js';

const APP = () => process.env.MS_CLOUD_APP;
const STACK = () => process.env.MS_STACK;
const EMAIL = 'perso.test@exemple.fr';
const api = async (path, init) => (await fetch(STACK() + path, init)).json();
const openai = (o) => api('/__test/openai', { method: 'POST', body: JSON.stringify(o) });
const PHOTO = { name: 'moi.webp', mimeType: 'image/webp', buffer: readFileSync(new URL('../fixtures/perso-dessin.webp', import.meta.url)) };

async function phone(browser, { seed } = {}) {
  const context = await browser.newContext();
  await context.route('https://**', (r) => r.abort());
  if (seed) await seedLocalStorage(context, seed);
  const page = await context.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  const errors = collectErrors(page);
  await page.goto(APP() + '/index.html');
  await settle(page, 1500);
  return { context, page, errors };
}
async function enterCode(page, email) {
  await expect(page.locator('#accEmail')).toBeVisible();
  await page.fill('#accEmail', email);
  await page.check('#accOk');
  await page.click('#accSend');
  await expect(page.locator('#accCode')).toBeVisible();
  const { code } = await api('/__test/outbox?email=' + encodeURIComponent(email));
  await page.fill('#accCode', code);
}
const step = (p) => p.locator('#perso').getAttribute('data-step');
const foot = (p, act) => p.locator('#pcFoot [data-pc="' + act + '"]');
// captures d'écran pour relecture (CAPTURES=1)
const shot = async (p, name) => { if (process.env.CAPTURES) { await p.waitForTimeout(700); await p.screenshot({ path: '.tmp/captures/perso-' + name + '.png' }); } };

test.describe.serial('personnage dessiné par l’IA', () => {
  let A;

  test('avec une photo : connexion, trois propositions, retouche, carte, portrait du Profil', async ({ browser }) => {
    A = await phone(browser, { seed: buildData() });
    const p = A.page;
    await showView(p, 'profile');
    await expect(p.locator('#pfPersoS')).toHaveText('Aucun');
    await p.click('#pfPersoB');
    await expect(p.locator('#perso')).toBeVisible();
    expect(await step(p)).toBe('depart');
    await expect(p.locator('#pcCtl .pc-opt')).toHaveCount(2);
    await shot(p, '1-depart');
    // la photo choisie mène directement à « Prêt » (rien à mesurer)
    await p.setInputFiles('#pcFile', PHOTO);
    await expect(p.locator('#perso')).toHaveAttribute('data-step', 'pret');
    await expect(p.locator('#pcStage .pc-pola img')).toBeVisible();
    // avec une photo, le perso porte la tenue de la photo : pas de choix de tenue
    await expect(p.locator('#pcCtl [data-set="outfit"]')).toHaveCount(0);
    await expect(p.locator('#pcTenue')).toHaveText('Celle de ta photo : ton perso la porte telle quelle.');
    await expect(foot(p, 'login')).toHaveText('Me connecter pour dessiner');
    await foot(p, 'login').click();
    await enterCode(p, EMAIL);
    await expect(p.locator('#accmodal')).toBeHidden({ timeout: 20000 });
    await expect(p.locator('#pcQ')).toContainText('Il te reste 3 dessins ce mois-ci');
    await expect(foot(p, 'draw')).toBeDisabled();
    await p.check('#pcOk');
    await shot(p, '2-pret');
    await openai({ mode: 'ok', delay: process.env.CAPTURES ? 4000 : 1200, calls: 0 });
    await foot(p, 'draw').click();
    await expect(p.locator('#perso')).toHaveAttribute('data-step', 'dessin');
    await expect(p.locator('#pcSay')).toHaveText('Je regarde ta photo…');
    await shot(p, '3-dessin');
    await expect(p.locator('#perso')).toHaveAttribute('data-step', 'choix', { timeout: 15000 });
    await expect(p.locator('#pcCtl .pc-thumbs button')).toHaveCount(3);
    let o = await api('/__test/openai');
    expect(o.calls).toBe(1);
    expect(o.last).toMatchObject({ model: 'gpt-image-2.6-flare', n: 3, background: 'transparent', format: 'webp', fidelity: null, auth: 'Bearer cle-openai-serveur' });
    expect(o.last.images.map((x) => x.type)).toEqual(['image/jpeg', 'image/webp']);   // la photo, puis la référence de style
    // le prompt de Grind (one-shot) : la photo dit qui, la référence dit comment, la tenue est celle de la photo
    expect(o.last.prompt).toMatch(/^GRIND — ONE-SHOT PERSONALIZED CHARACTER GENERATION/);
    expect(o.last.prompt).toMatch(/IMAGE 1 — USER PHOTOGRAPH\n\nThis image determines WHO the character is\./);
    expect(o.last.prompt).toMatch(/The user’s original photograph determines the character’s clothing\./);
    expect(o.last.prompt).toMatch(/SAME IDENTITY\. SAME PHYSIQUE\. SAME CLOTHING\. CONSISTENT GRIND ART DIRECTION\.$/);
    expect(o.last.prompt).not.toMatch(/tank top, loose|purple hoodie/);   // pas de tenue imposée
    expect(o.last.prompt).not.toMatch(/178|76[.,]5|1996|Alex/);             // ni mesures, ni année, ni prénom
    // la carrure lue d'abord sur la photo (rien de gardé chez OpenAI) remplace celle du profil
    expect(o.analysis.calls).toBe(1);
    expect(o.analysis.last).toMatchObject({ model: 'gpt-6.2-sol', store: false, format: 'json_schema', strict: true, image: 'data:image/jpeg;base64,', detail: 'low', auth: 'Bearer cle-openai-serveur' });
    expect(o.last.prompt).toMatch(/BODY READING \(from this photograph\): tall, an average frame: average shoulders, no visible muscle; some extra body fat: .*Visible details: narrow shoulders, belly mostly low\./);
    expect(o.last.prompt).not.toMatch(/from the user’s profile/);
    await p.click('#pcCtl [data-draft="1"]');
    await expect(p.locator('#pcCtl [data-draft="1"]')).toHaveAttribute('aria-pressed', 'true');
    await shot(p, '4-choix');
    await foot(p, 'take').click();
    expect(await step(p)).toBe('retouche');
    await expect(p.locator('#pcCtl')).toContainText('Il t’en reste 2');
    await p.click('#pcCtl [data-edit="muscle"]');
    await expect(p.locator('#pcStage .pc-busy')).toBeVisible();
    await expect(p.locator('#pcStage .pc-busy')).toHaveCount(0, { timeout: 15000 });
    o = await api('/__test/openai');
    expect(o.last).toMatchObject({ model: 'gpt-image-2.6-sunburst', n: 1 });
    expect(o.last.images.map((x) => x.type)).toEqual(['image/webp', 'image/jpeg']);   // le dessin, puis la photo
    expect(o.last.prompt).toMatch(/more muscular/);
    expect(o.analysis.calls).toBe(1);   // pas de lecture pour une retouche
    await expect(p.locator('#pcCtl [data-pc="undo"]')).toBeVisible();
    await shot(p, '5-retouche');
    await foot(p, 'final').click();
    expect(await step(p)).toBe('carte');
    await expect(p.locator('#pcStage .pc-card3 .rk-em')).toBeVisible();
    await expect(p.locator('#pcStage .pc-card3-foot b')).toHaveText('Alex');
    await shot(p, '6-carte');
    await foot(p, 'save').click();
    await expect(p.locator('#perso')).toHaveCount(0);
    await expect(p.locator('#pfPersoS')).toContainText('Dessiné le');
    await expect(p.locator('#pfFace img.pc-face')).toHaveAttribute('src', /^data:image\//);
    await shot(p, '7-profil');
    await settle(p, 2500);
    const keys = (await api('/__test/kv?email=' + EMAIL)).map((r) => r.key);
    expect(keys.filter((k) => k.startsWith('perso:'))).toEqual([]);   // rien sur le serveur
    expect(A.errors).toEqual([]);
  });

  test('sans photo : silhouettes et coiffures dessinées, refus rendu, quota, fermer sans garder, supprimer', async () => {
    const p = A.page;
    await p.click('#pfPersoB');
    expect(await step(p)).toBe('vue');
    await expect(p.locator('#pcStage .pc-card3 img')).toHaveAttribute('src', /^data:image\//);
    await shot(p, '8-vue');
    await foot(p, 'redo').click();
    expect(await step(p)).toBe('depart');
    await p.click('#pcCtl [data-pc="sil"]');
    expect(await step(p)).toBe('silhouette');
    await expect(p.locator('#pcCtl .pc-sils button')).toHaveCount(5);
    await p.click('#pcCtl [data-set="build"][data-val="costaud"]');
    await expect(p.locator('#pcCtl [data-set="build"][data-val="costaud"]')).toHaveAttribute('aria-pressed', 'true');
    await shot(p, '9-silhouette');
    await foot(p, 'next').click();
    expect(await step(p)).toBe('look');
    await expect(p.locator('#pcCtl .pc-busts button[data-set="hair"]')).toHaveCount(9);
    await p.click('#pcCtl [data-set="hair"][data-val="boucles"]');
    await p.click('#pcCtl [data-set="beard"][data-val="courte"]');
    await shot(p, '10-visage');
    await foot(p, 'next').click();
    expect(await step(p)).toBe('pret');
    // sans photo, on choisit la tenue ; tenues d'homme : le torse nu en plus, pas la brassière
    await expect(p.locator('#pcCtl [data-set="outfit"][data-val="torse"]')).toHaveText('Torse nu');
    await expect(p.locator('#pcCtl [data-set="outfit"][data-val="brassiere"]')).toHaveCount(0);
    await p.click('#pcCtl [data-set="outfit"][data-val="sweat"]');
    await p.check('#pcOk');
    await openai({ mode: 'refuse', delay: 0 });
    await foot(p, 'draw').click();
    await expect(p.locator('#pcCtl .pc-err')).toContainText('filtre de sécurité');
    await expect(p.locator('#pcQ')).toContainText('Il te reste 1 dessin ');   // le refus est rendu
    await openai({ mode: 'ok' });
    const lus = (await api('/__test/openai')).analysis.calls;
    await foot(p, 'draw').click();
    await expect(p.locator('#perso')).toHaveAttribute('data-step', 'choix', { timeout: 15000 });
    const o = await api('/__test/openai');
    expect(o.last.images.map((x) => x.type)).toEqual(['image/webp']);    // sans photo : la référence seule
    expect(o.analysis.calls).toBe(lus);                                   // et pas de lecture de photo
    expect(o.last.prompt).toMatch(/^GRIND — PERSONALIZED CHARACTER GENERATION \(NO PHOTOGRAPH\)/);
    expect(o.last.prompt).toMatch(/BODY TO DRAW: .*a muscular frame: broad shoulders/);   // la silhouette « Costaud »
    expect(o.last.prompt).toMatch(/short, tight .* curls, a short trimmed beard/);
    expect(o.last.prompt).toMatch(/Outfit: an open dark purple hoodie/);
    await foot(p, 'take').click();
    await expect(p.locator('#pcCtl [data-edit]').first()).toBeDisabled();   // plus de dessin ce mois-ci
    await expect(p.locator('#pcCtl')).toContainText('Plus de retouche possible ce mois-ci');
    // fermer : on demande si on garde ; « Non » laisse l'ancien personnage
    const old = await p.locator('#pfFace img.pc-face').getAttribute('src');
    await p.click('#perso [data-pc="close"]');
    await p.click('.tr-ask [data-a="0"]');
    await expect(p.locator('#perso')).toHaveCount(0);
    expect(await p.locator('#pfFace img.pc-face').getAttribute('src')).toBe(old);
    // l'offre Pro+ : illimité
    await api('/__test/plan', { method: 'POST', body: JSON.stringify({ email: EMAIL, plan: 'pro_plus' }) });
    await p.click('#pfPersoB');
    await foot(p, 'redo').click();
    await p.click('#pcCtl [data-pc="sil"]');
    await foot(p, 'next').click(); await foot(p, 'next').click();
    await expect(p.locator('#pcQ')).toHaveText('Dessins illimités avec ton offre.', { timeout: 10000 });
    await p.click('#perso [data-pc="close"]');
    await expect(p.locator('#perso')).toHaveCount(0);
    // supprimer
    await p.click('#pfPersoB');
    await p.click('#pcFoot [data-pc="delete"]');
    await p.click('.tr-ask [data-a="1"]');
    await expect(p.locator('#perso')).toHaveCount(0);
    await expect(p.locator('#pfPersoS')).toHaveText('Aucun');
    await expect(p.locator('#pfFace img.pc-face')).toHaveCount(0);
    expect(A.errors.filter((e) => !/status of (422|503)/.test(e))).toEqual([]);
    await A.context.close();
  });

  test('onboarding : « Et si je te dessinais ? », plus tard ou tout de suite', async ({ browser }) => {
    const { context, page: p, errors } = await phone(browser);
    await expect(p.locator('#onb')).toBeVisible();
    let found = false;
    for (let n = 0; n < 30 && !found; n++) {
      const t = await p.evaluate(() => {
        const ctl = document.getElementById('oqCtl');
        if (ctl.querySelector('.oq-pc')) return 'persoia';
        if (document.getElementById('oqText')) return 'text';
        if (ctl.querySelector('[data-o]')) return 'choice';
        return 'autre';
      });
      if (t === 'persoia') { found = true; break; }
      if (t === 'text') await p.fill('#oqText', 'Sam');
      if (t === 'choice') await p.locator('#oqCtl [data-o]:not([disabled])').first().click();
      await p.click('#oqGo');
      await p.waitForTimeout(400);
    }
    expect(found).toBe(true);
    await expect(p.locator('#oqQ')).toHaveText('Et si je te dessinais ?', { timeout: 5000 });
    await expect(p.locator('#oqGoT')).toHaveText('Plus tard');
    await shot(p, '11-onboarding');
    await p.click('#oqCtl .oq-pc');
    await expect(p.locator('#perso')).toBeVisible();
    expect(await step(p)).toBe('depart');
    await p.click('#perso [data-pc="close"]');
    await expect(p.locator('#perso')).toHaveCount(0);
    await p.click('#oqGo');
    await p.waitForTimeout(400);
    await expect(p.locator('#oqQ')).not.toHaveText('Et si je te dessinais ?');
    expect(errors).toEqual([]);
    await context.close();
  });
});
