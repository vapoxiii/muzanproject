// Personnage dessiné par l'IA, de bout en bout : le créateur (corps, style, photo, accord),
// la connexion depuis le créateur, la vraie fonction « avatar » avec son quota du mois,
// OpenAI simulé (la requête multipart est relevée), le résultat gardé sur le téléphone seulement,
// les refus et pannes rendus, la suppression, et la question de l'onboarding.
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
// captures d'écran pour relecture (CAPTURES=1)
const shot = async (p, name) => { if (process.env.CAPTURES) { await p.waitForTimeout(450); await p.screenshot({ path: '.tmp/captures/perso-' + name + '.png' }); } };
const go = (p) => p.locator('#pcFoot .pc-go').click();

test.describe.serial('personnage dessiné par l’IA', () => {
  let A;

  test('depuis le Profil : réglages, photo, connexion, accord, dessin gardé, portrait du Profil', async ({ browser }) => {
    A = await phone(browser, { seed: buildData() });
    const p = A.page;
    await showView(p, 'profile');
    await expect(p.locator('#pfPersoRow')).toBeVisible();
    await expect(p.locator('#pfPersoS')).toHaveText('Aucun');
    await p.click('#pfPersoB');
    await expect(p.locator('#perso')).toBeVisible();
    expect(await step(p)).toBe('corps');
    // le profil (1,78 m, 76,5 kg) remplit le corps ; la silhouette est dessinée
    await expect(p.locator('#pcCtl .tsl-v').first()).toHaveText('1,78 m');
    await expect(p.locator('#pcCtl .tsl-v').nth(1)).toHaveText('76,5 kg');
    await expect(p.locator('#pcFig .pc-body path').first()).toBeAttached();
    const before = await p.locator('#pcFig .pc-body').innerHTML();
    await p.click('#pcCtl [data-set="build"][data-val="costaud"]');
    await settle(p, 400);
    expect(await p.locator('#pcFig .pc-body').innerHTML()).not.toBe(before);
    // le dernier tour de taille mesuré (84 cm) est repris ; on ajoute la poitrine : le mètre ruban apparaît
    await expect(p.locator('#pcCtl .pc-mrow')).toHaveCount(1);
    await expect(p.locator('#pcCtl .pc-mrow .tsl-v')).toHaveText('84 cm');
    await p.click('#pcCtl [data-mes="chest"]');
    await expect(p.locator('#pcFig .pc-tape')).toBeAttached();
    await expect(p.locator('#pcCtl .pc-mrow')).toHaveCount(2);
    await shot(p, '1-corps');
    await go(p);
    expect(await step(p)).toBe('style');
    await expect(p.locator('#pcCtl [data-set="beard"]').first()).toBeVisible();   // homme : la barbe est proposée
    await p.click('#pcCtl [data-set="skin"][data-val="s6"]');
    await p.click('#pcCtl [data-set="hair"][data-val="boucles"]');
    await p.click('#pcCtl [data-set="beard"][data-val="courte"]');
    await p.click('#pcCtl [data-set="outfit"][data-val="sweat"]');
    await expect(p.locator('#pcCtl [data-set="outfit"][data-val="brassiere"]')).toHaveCount(0);
    await shot(p, '2-style');
    await go(p);
    expect(await step(p)).toBe('photo');
    await p.setInputFiles('#pcFile', PHOTO);
    await expect(p.locator('#pcCtl .pc-ph img')).toBeVisible();
    await expect(p.locator('#pcFoot .pc-go')).toHaveText('Continuer avec ma photo');
    await shot(p, '3-photo');
    await go(p);
    expect(await step(p)).toBe('accord');
    await expect(p.locator('#pcCtl .pc-tags')).toContainText('avec ta photo');
    await expect(p.locator('#pcCtl .pc-legal')).toContainText('OpenAI');
    // pas encore de compte : on se connecte sans quitter le créateur
    await expect(p.locator('#pcFoot .pc-go')).toHaveText('Me connecter pour dessiner');
    await go(p);
    await enterCode(p, EMAIL);
    await expect(p.locator('#accmodal')).toBeHidden({ timeout: 20000 });
    expect(await step(p)).toBe('accord');
    await expect(p.locator('#pcQ')).toHaveText('Il te reste 3 dessins ce mois-ci.');
    await expect(p.locator('#pcFoot .pc-go')).toHaveText('Dessiner mon personnage');
    await expect(p.locator('#pcFoot .pc-go')).toBeDisabled();   // l'accord d'abord
    await p.check('#pcOk');
    await shot(p, '4-accord');
    await openai({ mode: 'ok', delay: process.env.CAPTURES ? 4000 : 1500, calls: 0 });
    await go(p);
    await expect(p.locator('#perso')).toHaveAttribute('data-step', 'dessin');
    await expect(p.locator('#pcSay')).toHaveText('Je prends tes mesures…');
    await shot(p, '5-dessin');
    await expect(p.locator('#perso')).toHaveAttribute('data-step', 'resultat', { timeout: 15000 });
    await expect(p.locator('#pcImg')).toHaveAttribute('src', /^data:image\/webp;base64,/);
    await expect(p.locator('#pcCtl')).toContainText('Il te reste 2 dessins');
    if (process.env.CAPTURES) await p.waitForTimeout(1200);
    await shot(p, '6-resultat');
    // ce qui est parti chez OpenAI : la photo d'abord, Ren ensuite, fond transparent, la clé du serveur
    const o = await api('/__test/openai');
    expect(o.calls).toBe(1);
    expect(o.last).toMatchObject({ model: 'gpt-image-2.6-sunburst', background: 'transparent', size: '1024x1536', format: 'webp', fidelity: null, auth: 'Bearer cle-openai-serveur' });
    expect(o.last.images.map((x) => x.type)).toEqual(['image/jpeg', 'image/webp']);
    expect(o.last.prompt).toMatch(/an adult man/);
    expect(o.last.prompt).toMatch(/strong, muscular and broad/);
    expect(o.last.prompt).toMatch(/brown skin, short, tight dark brown curls, a short trimmed beard/);
    expect(o.last.prompt).toMatch(/purple hoodie/);
    expect(o.last.prompt).not.toMatch(/\d/);            // ni taille, ni poids, ni tours en chiffres
    expect(o.last.prompt).not.toMatch(/Alex/);
    // on garde : le portrait arrive dans le Profil
    await p.click('#pcFoot [data-pc="save"]');
    await expect(p.locator('#perso')).toHaveCount(0);
    await expect(p.locator('#pfPersoS')).toContainText('Dessiné le');
    await expect(p.locator('#pfPersoB')).toHaveText('Voir');
    await expect(p.locator('#pfFace img.pc-face')).toHaveAttribute('src', /^data:image\//);
    await shot(p, '7-profil');
    // le dessin reste sur le téléphone : rien sur le serveur
    await settle(p, 2500);
    const keys = (await api('/__test/kv?email=' + EMAIL)).map((r) => r.key);
    expect(keys).toContain('profile');
    expect(keys.filter((k) => k.startsWith('perso:'))).toEqual([]);
    expect(A.errors).toEqual([]);
  });

  test('refus d’OpenAI rendu, quota du mois, fermer sans garder, supprimer', async () => {
    const p = A.page;
    await p.click('#pfPersoB');
    expect(await step(p)).toBe('vue');
    await expect(p.locator('#pcImg')).toHaveAttribute('src', /^data:image\//);
    await shot(p, '8-vue');
    await p.click('#pcFoot [data-pc="redo"]');
    expect(await step(p)).toBe('corps');
    await expect(p.locator('#pcCtl .pc-mrow')).toHaveCount(2);       // les réglages gardés reviennent
    await go(p); await go(p);
    await p.locator('#pcFoot .pc-alt').click();                      // la photo n'a pas été gardée
    expect(await step(p)).toBe('accord');
    await expect(p.locator('#pcCtl .pc-tags')).toContainText('sans photo');
    await p.check('#pcOk');
    await openai({ mode: 'refuse', delay: 0 });
    await go(p);
    await expect(p.locator('#pcCtl .pc-err')).toContainText('filtre de sécurité');
    await expect(p.locator('#pcQ')).toHaveText('Il te reste 2 dessins ce mois-ci.');   // rendu
    await openai({ mode: 'credit' });
    await go(p);
    await expect(p.locator('#pcCtl .pc-err')).toContainText('crédit OpenAI du serveur');
    await openai({ mode: 'ok' });
    await go(p);
    await expect(p.locator('#perso')).toHaveAttribute('data-step', 'resultat', { timeout: 15000 });
    const o = await api('/__test/openai');
    expect(o.last.images.map((x) => x.type)).toEqual(['image/webp']);   // sans photo : Ren seul
    expect(o.last.fidelity).toBeNull();
    await p.click('#pcFoot [data-pc="redraw"]');
    await expect(p.locator('#perso')).toHaveAttribute('data-step', 'resultat', { timeout: 15000 });
    await expect(p.locator('#pcCtl')).toContainText('dernier dessin du mois');
    await expect(p.locator('#pcFoot [data-pc="redraw"]')).toBeDisabled();
    // fermer : on demande si on garde ; « Non » laisse l'ancien personnage
    const old = await p.locator('#pfFace img.pc-face').getAttribute('src');
    await p.click('#perso [data-pc="close"]');
    await p.click('.tr-ask [data-a="0"]');
    await expect(p.locator('#perso')).toHaveCount(0);
    expect(await p.locator('#pfFace img.pc-face').getAttribute('src')).toBe(old);
    // plus de dessin ce mois-ci
    await p.click('#pfPersoB');
    await p.click('#pcFoot [data-pc="redo"]');
    await go(p); await go(p); await p.locator('#pcFoot .pc-alt').click();
    await p.check('#pcOk');
    await expect(p.locator('#pcQ')).toHaveText('Tu as utilisé tes 3 dessins du mois. Ils reviennent le 1er.');
    await expect(p.locator('#pcFoot .pc-go')).toHaveText('Plus de dessin ce mois-ci');
    await expect(p.locator('#pcFoot .pc-go')).toBeDisabled();
    // l'offre Pro+ : illimité
    await api('/__test/plan', { method: 'POST', body: JSON.stringify({ email: EMAIL, plan: 'pro_plus' }) });
    await p.click('#perso [data-pc="back"]'); await p.locator('#pcFoot .pc-alt').click();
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
    // seules erreurs : les réponses 422 et 503 provoquées exprès (refus, crédit)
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
    await shot(p, '9-onboarding');
    await p.click('#oqCtl .oq-pc');
    await expect(p.locator('#perso')).toBeVisible();
    expect(await step(p)).toBe('corps');
    // les réponses de l'onboarding remplissent le corps (règles par défaut : 1,75 m, 75 kg)
    await expect(p.locator('#pcCtl .tsl-v').first()).toHaveText('1,75 m');
    await p.click('#perso [data-pc="close"]');
    await expect(p.locator('#perso')).toHaveCount(0);
    await expect(p.locator('#oqGoT')).toHaveText('Plus tard');
    await p.click('#oqGo');
    await p.waitForTimeout(400);
    await expect(p.locator('#oqQ')).not.toHaveText('Et si je te dessinais ?');
    expect(errors).toEqual([]);
    await context.close();
  });
});
