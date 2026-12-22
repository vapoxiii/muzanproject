// Socle de navigation (chantier 2, lot 4, étape 1), sans navigateur : la pile des écrans (src/nav/pile.js),
// le lien avec l'historique (src/nav/historique.js) et la saisie en cours (src/nav/saisie.js).
// L'historique du navigateur est simulé : une liste d'entrées, des retours et des avances traités dans
// l'ordre où ils arrivent (comme la file de l'historique du HTML), et la règle de Chrome sur les entrées
// ajoutées sans geste de l'utilisateur.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as NAV from '../../src/nav/index.js';

const S = (v, sub = '') => ({ v, sub });
const shape = (stack) => stack.map((e) => NAV.screenKey(e));
const apply = (stack, how, from, to, o) => NAV.applyNav(stack, how, from, to, o);

describe('la pile des écrans', () => {
  const HOME = [S('home')];
  it('une autre partie s’empile ; la position quittée est gardée sur l’écran du dessous', () => {
    const r = apply(HOME, 'auto', S('home'), S('nutrition', 'repas'), { hub: true, y: 240 });
    expect(r.op).toBe('push');
    expect(shape(r.stack)).toEqual(['home/', 'nutrition/repas']);
    expect(r.stack[0].y).toBe(240);
    expect(r.restore).toBe(null);
  });
  it('une partie à rubriques : une rubrique s’empile, l’entrée juste en dessous se retrouve en dépilant', () => {
    let st = apply(HOME, 'auto', S('home'), S('nutrition'), { hub: true }).stack;
    st = apply(st, 'auto', S('nutrition'), S('nutrition', 'proteines'), { hub: true, y: 30 }).stack;
    expect(shape(st)).toEqual(['home/', 'nutrition/', 'nutrition/proteines']);
    const up = apply(st, 'auto', S('nutrition', 'proteines'), S('nutrition'), { hub: true, y: 500 });
    expect(up.op).toBe('pop');
    expect(shape(up.stack)).toEqual(['home/', 'nutrition/']);
    expect(up.restore).toBe(30);
    // une rubrique vers une autre (un lien) : elle s'empile aussi
    const link = apply(st, 'auto', S('nutrition', 'proteines'), S('nutrition', 'objectif'), { hub: true });
    expect(shape(link.stack)).toEqual(['home/', 'nutrition/', 'nutrition/proteines', 'nutrition/objectif']);
  });
  it('remonter à l’entrée sans l’avoir en dessous la met à la place (pas d’écran en plus)', () => {
    const st = apply(HOME, 'auto', S('home'), S('training', 'rubrique'), { hub: true }).stack;
    const up = apply(st, 'auto', S('training', 'rubrique'), S('training'), { hub: true });
    expect(up.op).toBe('replace');
    expect(shape(up.stack)).toEqual(['home/', 'training/']);
  });
  it('un onglet remplace l’écran du dessus', () => {
    const st = apply(HOME, 'auto', S('home'), S('progress', 'rang'), {}).stack;
    const r = apply(st, 'auto', S('progress', 'rang'), S('progress', 'semaines'), {});
    expect(r.op).toBe('replace');
    expect(shape(r.stack)).toEqual(['home/', 'progress/semaines']);
  });
  it('la barre repart de l’accueil et retrouve la position de la partie', () => {
    let st = apply(HOME, 'auto', S('home'), S('sports'), {}).stack;
    st = apply(st, 'auto', S('sports'), S('course'), {}).stack;
    const memo = { 'profile/': 380 };
    const r = apply(st, 'tab', S('course'), S('profile'), { memo });
    expect(r.op).toBe('reset');
    expect(shape(r.stack)).toEqual(['home/', 'profile/']);
    expect(r.restore).toBe(380);
    // la même partie : rien ne change, et elle s'ouvre en haut comme avant
    const same = apply(r.stack, 'tab', S('profile'), S('profile'), { memo });
    expect(same.op).toBe('none');
    expect(same.restore).toBe(null);
  });
  it('l’accueil vide la pile, sans retrouver de position (il s’ouvre en haut, la roue avec)', () => {
    let st = apply(HOME, 'auto', S('home'), S('body', 'corps'), {}).stack;
    st = apply(st, 'auto', S('body', 'corps'), S('progress', 'rang'), {}).stack;
    const r = apply(st, 'auto', S('progress', 'rang'), S('home'), { memo: { 'home/': 200 } });
    expect(r.op).toBe('reset');
    expect(shape(r.stack)).toEqual(['home/']);
    expect(r.restore).toBe(null);
    expect(apply(HOME, 'auto', S('home'), S('home'), {}).op).toBe('none');
  });
  it('le même écran ne s’empile pas deux fois ; une partie déjà en dessous s’empile quand même (comme un lien)', () => {
    let st = apply(HOME, 'auto', S('home'), S('sports'), {}).stack;
    expect(apply(st, 'auto', S('sports'), S('sports'), {}).op).toBe('none');
    st = apply(st, 'auto', S('sports'), S('course'), {}).stack;
    st = apply(st, 'auto', S('course'), S('sports'), {}).stack;
    expect(shape(st)).toEqual(['home/', 'sports/', 'course/', 'sports/']);
  });
  it('un écran en arrière : l’écran du dessous et sa position ; rien sous l’accueil', () => {
    let st = apply(HOME, 'auto', S('home'), S('profile'), { y: 0 }).stack;
    st = apply(st, 'auto', S('profile'), S('progress', 'rang'), { y: 420 }).stack;
    const r = NAV.popScreen(st, 90);
    expect(r.to).toEqual(S('profile'));
    expect(r.restore).toBe(420);
    expect(shape(r.stack)).toEqual(['home/', 'profile/']);
    expect(NAV.popScreen(HOME, 0)).toBe(null);
    expect(NAV.popScreen(r.stack, 0).restore).toBe(null);           // l'accueil, en haut
  });
  it('une pile sans l’accueil en bas le retrouve', () => {
    const r = apply([S('sports')], 'auto', S('sports'), S('course'), {});
    expect(shape(r.stack)).toEqual(['home/', 'sports/', 'course/']);
  });
  it('la fenêtre du dessus : la plus haute à l’écran, puis la dernière ajoutée', () => {
    const w = (id, z, order) => ({ id, z, order });
    const s = NAV.stackWindows([w('feuille', 90, 3), w('ancienne', 60, 0), w('plein', 80, 1), w('moment', 80, 0), w('frigo', 78, 2)]);
    expect(s.map((x) => x.id)).toEqual(['ancienne', 'frigo', 'moment', 'plein', 'feuille']);
  });
});

describe('les gestes de l’utilisateur', () => {
  const ev = (type, o = {}) => ({ isTrusted: true, type, ...o });
  it('toucher, clic, touche : oui ; Échap, une touche seule, un événement simulé : non', () => {
    expect(NAV.isActivation(ev('pointerup', { pointerType: 'touch' }))).toBe(true);
    expect(NAV.isActivation(ev('pointerdown', { pointerType: 'touch' }))).toBe(false);
    expect(NAV.isActivation(ev('pointerdown', { pointerType: 'mouse' }))).toBe(true);
    expect(NAV.isActivation(ev('pointerup', { pointerType: 'mouse' }))).toBe(false);
    expect(NAV.isActivation(ev('mousedown'))).toBe(true);
    expect(NAV.isActivation(ev('touchend'))).toBe(true);
    expect(NAV.isActivation(ev('keydown', { key: 'a' }))).toBe(true);
    expect(NAV.isActivation(ev('keydown', { key: 'Escape' }))).toBe(false);
    expect(NAV.isActivation(ev('keydown', { key: 'Shift' }))).toBe(false);
    expect(NAV.isActivation({ ...ev('mousedown'), isTrusted: false })).toBe(false);
    expect(NAV.isActivation(ev('click'))).toBe(false);
  });
});

// ---- un navigateur simulé ----
// entries : les entrées de la page (0 : la base) ; les reculs et avances passent par une file, traitée
// au fil du temps (comme dans un vrai navigateur) ; leave : le retour est sorti de la page.
function fakeBrowser() {
  const entries = [{ state: null }];
  let index = 0, user = false;
  const listeners = [], queue = [], pushes = [];
  const b = {
    left: false,
    history: {
      get state() { return entries[index].state; },
      get length() { return entries.length; },
      scrollRestoration: 'auto',
      pushState(s) { entries.splice(index + 1); entries.push({ state: structuredClone(s) }); index += 1; pushes.push({ gesture: user }); },
      replaceState(s) { entries[index] = { state: structuredClone(s) }; },
      go(d) { b.queueTraverse(d, 'app'); },
    },
    reloads: 0,
    location: { reload() { b.reloads += 1; } },
    addEventListener(t, fn) { if (t === 'popstate') listeners.push(fn); },
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (t) => clearTimeout(t),
    queueTraverse(d, who = 'user') {
      queue.push([d, who]);
      setTimeout(() => {
        const [step, by] = queue.shift(), j = index + step;
        if (j < 0) { b.left = by; return; }
        if (j >= entries.length) return;
        index = j;
        user = false;                                   // après un retour, un geste d'avant ne compte plus
        listeners.forEach((fn) => fn({ state: entries[index].state }));
      }, 5);
    },
    // le bouton retour du téléphone (ou l'avance du navigateur)
    back() { b.queueTraverse(-1); },
    forward() { b.queueTraverse(1); },
    get busy() { return queue.length > 0; },
    gesture() { user = true; },
    get index() { return index; },
    get entries() { return entries; },
    pushes,
  };
  return b;
}
// L'app simulée : des fenêtres et des écrans, comptés par depth() ; back() ferme ou recule.
function fakeApp(b, { refuse = () => false } = {}) {
  const app = { screens: 0, windows: 0, steps: 0 };
  app.depth = () => app.screens + app.windows;
  app.back = () => {
    app.steps += 1;
    if (refuse()) return false;
    if (app.windows) { app.windows -= 1; return true; }
    if (app.screens) { app.screens -= 1; return true; }
    return false;
  };
  app.link = NAV.createHistoryLink({ win: b, depth: app.depth, back: app.back, wait: 4000 });
  app.tap = (fn) => { b.gesture(); app.link.activation(); fn(); app.link.sync(); };
  app.change = (fn) => { fn(); app.link.sync(); };
  return app;
}
const settle = async (ms = 100) => { await vi.advanceTimersByTimeAsync(ms); };

describe('l’historique du navigateur', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('à l’ouverture : la base est marquée, sans entrée en plus', async () => {
    const b = fakeBrowser(), app = fakeApp(b);
    app.link.start();
    await settle();
    expect(b.entries.length).toBe(1);
    expect(b.history.state).toEqual({ [NAV.KEY]: 0 });
    expect(b.history.scrollRestoration).toBe('manual');
  });
  it('un retour possible de plus après un geste : une entrée ; le retour du téléphone fait un pas en arrière', async () => {
    const b = fakeBrowser(), app = fakeApp(b);
    app.link.start();
    app.tap(() => { app.screens = 1; });
    app.tap(() => { app.windows = 1; });
    await settle();
    expect(b.index).toBe(2);
    b.back(); await settle();
    expect(app.windows).toBe(0);
    expect(app.screens).toBe(1);
    expect(b.index).toBe(1);
    b.back(); await settle();
    expect(app.screens).toBe(0);
    expect(b.index).toBe(0);
    // à la base, plus rien : le retour sort de la page (il quitte l'app)
    b.back(); await settle();
    expect(b.left).toBe('user');
    expect(app.steps).toBe(2);
  });
  it('sans geste, aucune entrée n’est ajoutée : elle attend le prochain geste', async () => {
    const b = fakeBrowser(), app = fakeApp(b);
    app.link.start();
    app.change(() => { app.windows = 1; });                   // une fenêtre rouverte au démarrage (une course)
    await settle();
    expect(b.entries.length).toBe(1);
    app.tap(() => {});                                       // un toucher ailleurs
    await settle();
    expect(b.index).toBe(1);
    expect(b.pushes.every((p) => p.gesture)).toBe(true);
  });
  it('l’app ferme une fenêtre d’elle-même : son entrée reste, le retour suivant fait un vrai pas, puis la base', async () => {
    const b = fakeBrowser(), app = fakeApp(b);
    app.link.start();
    app.tap(() => { app.screens = 1; });
    app.tap(() => { app.windows = 2; });
    await settle();
    expect(b.index).toBe(3);
    app.change(() => { app.windows = 0; });                  // ✕, Enregistrer…
    await settle();
    expect(b.index).toBe(3);                                   // pas de recul : rien n'en dépend
    b.back(); await settle();
    expect(app.steps).toBe(1);                                 // un retour, un pas : l'écran d'avant
    expect(app.screens).toBe(0);
    expect(b.index).toBe(0);                                   // plus rien à quoi revenir : la base
    b.back(); await settle();
    expect(b.left).toBe('user');                              // le retour suivant quitte l'app
  });
  it('une fenêtre rouverte reprend l’entrée restée, sans en ajouter', async () => {
    const b = fakeBrowser(), app = fakeApp(b);
    app.link.start();
    app.tap(() => { app.screens = 1; app.windows = 1; });
    await settle();
    app.change(() => { app.windows = 0; });
    await settle();
    app.change(() => { app.windows = 1; });                  // sans geste, après un temps
    await settle(400);
    expect(b.index).toBe(2);
    expect(b.entries.length).toBe(3);
    b.back(); await settle();
    expect(app.windows).toBe(0);
    expect(app.screens).toBe(1);
  });
  it('fermé à l’accueil par l’app : l’historique revient à la base, le retour quitte l’app', async () => {
    const b = fakeBrowser(), app = fakeApp(b);
    app.link.start();
    app.tap(() => { app.windows = 1; });                      // la roue, sur l'accueil
    await settle();
    expect(b.index).toBe(1);
    app.change(() => { app.windows = 0; });
    await settle();
    expect(b.index).toBe(0);
    b.back(); await settle();
    expect(b.left).toBe('user');
    expect(app.steps).toBe(0);
  });
  it('un retour refusé (une course en cours) : l’historique revient en avant, rien n’est ajouté', async () => {
    const b = fakeBrowser();
    let running = true;
    const app = fakeApp(b, { refuse: () => running });
    app.link.start();
    app.tap(() => { app.screens = 1; app.windows = 1; });
    await settle();
    const n = b.entries.length, pushes = b.pushes.length;
    b.back(); await settle();
    b.back(); await settle();
    expect(app.windows).toBe(1);
    expect(b.index).toBe(2);
    expect(b.entries.length).toBe(n);
    expect(b.pushes.length).toBe(pushes);
    running = false;
    b.back(); await settle();
    expect(app.windows).toBe(0);
    expect(b.index).toBe(1);
  });
  it('une garde qui demande (une question s’ouvre) : pas d’entrée sans geste ; un second retour ferme la question', async () => {
    const b = fakeBrowser(), app = fakeApp(b);
    app.back = () => { app.steps += 1; if (app.windows === 1) { app.windows = 2; return false; } app.windows -= 1; return true; };   // fenêtre + question
    app.link = NAV.createHistoryLink({ win: b, depth: app.depth, back: app.back, wait: 4000 });
    app.link.start();
    app.tap(() => { app.screens = 1; app.windows = 1; });
    await settle();
    expect(b.index).toBe(2);
    b.back(); await settle();                                 // la question s'ouvre
    expect(app.windows).toBe(2);
    expect(b.index).toBe(2);                                   // revenu en avant, sans entrée ajoutée
    expect(b.pushes.every((p) => p.gesture)).toBe(true);
    b.back(); await settle();                                 // la question se ferme, la fenêtre reste
    expect(app.windows).toBe(1);
    expect(b.index).toBe(2);
    expect(b.pushes.every((p) => p.gesture)).toBe(true);
  });
  it('un retour de plusieurs entrées (appui long) : autant de pas, arrêtés au premier refusé', async () => {
    const b = fakeBrowser(), app = fakeApp(b);
    app.link.start();
    app.tap(() => { app.screens = 3; });
    await settle();
    b.queueTraverse(-2); await settle();
    expect(app.screens).toBe(1);
    expect(b.index).toBe(1);
  });
  it('l’avance du navigateur ne rejoue rien : l’app y revient en arrière', async () => {
    const b = fakeBrowser(), app = fakeApp(b);
    app.link.start();
    app.tap(() => { app.screens = 1; });
    await settle();
    b.back(); await settle();
    expect(app.screens).toBe(0);
    b.forward(); await settle();
    expect(b.index).toBe(0);
    expect(app.screens).toBe(0);
  });
  it('un retour du téléphone pendant que l’app revient en avant n’est pas pris pour le sien', async () => {
    const b = fakeBrowser();
    let running = true;
    const app = fakeApp(b, { refuse: () => running });
    app.link.start();
    app.tap(() => { app.screens = 1; app.windows = 1; });     // une course en cours : index 2
    await settle();
    b.back();                                                  // refusé : l'app revient en avant…
    await vi.advanceTimersByTimeAsync(6);
    b.back();                                                  // … et un second retour juste derrière
    await settle();
    expect(app.windows).toBe(1);
    expect(b.index).toBe(2);
    running = false;
    b.back(); await settle();                                  // la course finie, le retour ferme
    expect(app.windows).toBe(0);
    expect(app.screens).toBe(1);
  });
  it('le retour du téléphone avant l’avance de l’app : le retour compte, l’avance part de là', async () => {
    const b = fakeBrowser(), app = fakeApp(b);
    app.link.start();
    app.tap(() => { app.screens = 2; });                      // index 2
    await settle();
    b.back(); await settle();                                  // un écran en arrière : index 1
    expect(app.screens).toBe(1);
    b.back();                                                  // le retour du téléphone d'abord…
    app.change(() => { app.windows = 1; });                   // … puis une fenêtre sans geste (avance vers 2)
    await settle();
    expect(app.steps).toBe(2);                                 // un seul pas pour ce retour : la fenêtre, au-dessus
    expect(app.windows).toBe(0);
    expect(app.screens).toBe(1);
    expect(b.index).toBe(1);                                   // l'avance est partie de là : 0 → 1
    expect(b.left).toBe(false);
  });
  it('le retour du téléphone au même instant que le recul de l’app : un pas de chaque, dans les deux ordres', async () => {
    for (const userFirst of [false, true]) {
      const b = fakeBrowser(), app = fakeApp(b);
      app.link.start();
      app.tap(() => { app.screens = 1; app.windows = 1; });
      await settle();
      if (userFirst) b.back();
      app.change(() => { app.windows = 0; });                 // fermée par l'app : recul d'une entrée…
      await vi.advanceTimersByTimeAsync(1);
      if (!userFirst) b.back();                               // … et le retour du téléphone
      await settle();
      expect(app.windows).toBe(0);
      expect(app.screens).toBe(0);                             // le retour a ramené à l'écran d'avant
      expect(b.index).toBe(0);
      expect(b.left).toBe(false);
    }
  });
  it('rechargée sur une entrée de l’app : celle-ci devient la base, sans recul (il rechargerait la page encore)', async () => {
    const b = fakeBrowser();
    let app = fakeApp(b);
    app.link.start();
    app.tap(() => { app.screens = 2; });
    await settle();
    expect(b.index).toBe(2);
    app = fakeApp(b);                                          // la page rechargée : l'accueil, rien d'ouvert
    app.link.start();
    await settle();
    expect(b.index).toBe(2);                                   // aucun recul vers les entrées de la page d'avant
    expect(b.history.state).toEqual({ [NAV.KEY]: 0 });
    expect(app.steps).toBe(0);
    app.tap(() => { app.screens = 1; });
    await settle();
    expect(b.history.state).toEqual({ [NAV.KEY]: 1 });
    b.back(); await settle();
    expect(app.screens).toBe(0);
    expect(b.history.state).toEqual({ [NAV.KEY]: 0 });
  });
  it('les rechargements de l’app partent de la base : recul d’abord, puis rechargement', async () => {
    const b = fakeBrowser(), app = fakeApp(b);
    app.link.start();
    app.tap(() => { app.screens = 1; app.windows = 1; });
    await settle();
    expect(b.index).toBe(2);
    NAV.reloadApp();                                           // « Actualiser », mise à jour…
    await settle();
    expect(b.index).toBe(0);
    expect(b.reloads).toBe(1);
    expect(app.steps).toBe(0);                                 // rien n'a été fermé en route
    await vi.advanceTimersByTimeAsync(1000);
    expect(b.reloads).toBeGreaterThanOrEqual(1);
    // un recul de l'app encore en route (une fenêtre qui se ferme juste avant) : on part de là où il arrive,
    // sans jamais reculer plus loin que la base (on quitterait la page)
    const b3 = fakeBrowser(), app3 = fakeApp(b3);
    app3.link.start();
    app3.tap(() => { app3.screens = 1; app3.windows = 1; });
    await settle();
    app3.change(() => { app3.windows = 0; app3.screens = 0; });   // tout fermé : recul vers la base…
    await vi.advanceTimersByTimeAsync(1);                       // … demandé, pas encore arrivé
    NAV.reloadApp();
    await settle();
    expect(b3.left).toBe(false);
    expect(b3.index).toBe(0);
    expect(b3.reloads).toBe(1);
    // déjà à la base : rechargement tout de suite
    const b2 = fakeBrowser(), app2 = fakeApp(b2);
    app2.link.start();
    await settle();
    NAV.reloadApp();
    expect(b2.reloads).toBe(1);
  });
  it('un recul qui n’arrive jamais (historique changé ailleurs) : relu au bout du délai', async () => {
    const b = fakeBrowser(), app = fakeApp(b);
    app.link.start();
    app.tap(() => { app.screens = 1; });
    await settle();
    const go = b.history.go; b.history.go = () => {};         // le recul est perdu
    app.change(() => { app.screens = 0; });
    await settle();
    expect(app.link.info().pending).toBe(true);
    b.history.go = go;
    await vi.advanceTimersByTimeAsync(4100);
    expect(app.link.info().pending).toBe(false);
    await settle();
    expect(b.index).toBe(0);
  });
  it('aucune entrée ajoutée sans geste reçu depuis le dernier retour, quel que soit l’ordre', async () => {
    const b = fakeBrowser(), app = fakeApp(b);
    app.link.start();
    // le retour du téléphone, pas à la base (il quitterait l'app) ni au même instant qu'un mouvement de l'app
    const moves = [() => app.tap(() => { app.screens += 1; }), () => app.change(() => { app.windows += 1; }), () => app.change(() => { app.windows = Math.max(0, app.windows - 1); }), () => { if (b.index > 0 && !b.busy) b.back(); }, () => app.tap(() => { app.windows += 1; })];
    let seed = 7;
    for (let n = 0; n < 60; n++) {
      seed = (seed * 48271) % 2147483647;
      moves[seed % moves.length]();
      await vi.advanceTimersByTimeAsync(seed % 3 ? 2 : 30);
    }
    await settle(5000);
    expect(b.pushes.every((p) => p.gesture)).toBe(true);
    if (app.depth() === 0) expect(b.index).toBe(0);           // rien à quoi revenir : la base
    expect(b.left).toBe(false);
  });
});

describe('la saisie en cours', () => {
  const field = (o = {}) => ({ tagName: 'INPUT', value: '', defaultValue: '', isConnected: true, disabled: false, readOnly: false,
    attrs: { type: 'text', ...(o.attrs || {}) }, noguard: false, getAttribute(k) { return this.attrs[k] ?? null; },
    closest(sel) { return sel === '[data-noguard]' && this.noguard ? this : null; }, ...o });
  it('les champs de texte libre comptent ; pas les recherches, les cases, les champs qui s’enregistrent d’eux-mêmes', () => {
    expect(NAV.isTypingField(field())).toBe(true);
    expect(NAV.isTypingField(field({ attrs: { type: null } }))).toBe(true);
    expect(NAV.isTypingField(field({ attrs: { type: 'email' } }))).toBe(true);
    expect(NAV.isTypingField(field({ tagName: 'TEXTAREA', attrs: {} }))).toBe(true);
    expect(NAV.isTypingField(field({ attrs: { type: 'search' } }))).toBe(false);
    expect(NAV.isTypingField(field({ attrs: { type: 'checkbox' } }))).toBe(false);
    expect(NAV.isTypingField(field({ attrs: { type: 'range' } }))).toBe(false);
    expect(NAV.isTypingField(field({ attrs: { type: 'text', role: 'searchbox' } }))).toBe(false);
    expect(NAV.isTypingField(field({ noguard: true }))).toBe(false);
    expect(NAV.isTypingField(field({ readOnly: true }))).toBe(false);
    expect(NAV.isTypingField(field({ disabled: true }))).toBe(false);
    expect(NAV.isTypingField({ tagName: 'BUTTON' })).toBe(false);
  });
  it('modifié depuis l’ouverture : la valeur d’avant la première frappe ; retiré de la page, il ne compte plus', () => {
    const fns = [];
    const root = { addEventListener: (t, fn) => fns.push([t, fn]) };
    const w = NAV.watchTyping(root);
    const fire = (type, f) => fns.filter(([t]) => t === type).forEach(([, fn]) => fn({ type, target: f }));
    const pseudo = field({ value: 'sam' });
    expect(w.dirty()).toBe(false);
    fire('beforeinput', pseudo); pseudo.value = 'samy'; fire('input', pseudo);
    expect(w.dirty()).toBe(true);
    pseudo.value = 'sam ';                                     // revenu à la valeur d'avant (espaces près)
    expect(w.dirty()).toBe(false);
    pseudo.value = 'samuel';
    expect(w.dirty()).toBe(true);
    pseudo.isConnected = false;                                // la fenêtre a redessiné son contenu
    expect(w.dirty()).toBe(false);
    // sans beforeinput : la valeur d'origine du champ
    const msg = field({ tagName: 'TEXTAREA', attrs: {}, defaultValue: '' });
    msg.value = 'salut'; fire('input', msg);
    expect(w.dirty()).toBe(true);
    w.reset();
    expect(w.dirty()).toBe(false);
    // une recherche ne compte jamais
    const q = field({ attrs: { type: 'search' } });
    fire('beforeinput', q); q.value = 'padel'; fire('input', q);
    expect(w.dirty()).toBe(false);
  });
  it('même texte : espaces autour ignorés', () => {
    expect(NAV.sameText(' a ', 'a')).toBe(true);
    expect(NAV.sameText(null, '')).toBe(true);
    expect(NAV.sameText('a', 'b')).toBe(false);
  });
});
