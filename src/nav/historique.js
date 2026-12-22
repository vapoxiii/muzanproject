// Le lien entre l'app et l'historique du navigateur (chantier 2, lot 4, étape 1).
//
// Une entrée de l'app dans l'historique par retour possible (fenêtres ouvertes, roue, écrans empilés :
// depth()). Le retour du téléphone (Android), du navigateur ou le geste de retour d'iOS dans Safari
// reculent d'une entrée : l'app fait alors un pas en arrière (back()) sur ce qui est affiché. Sans rien à
// fermer ni écran en dessous, il n'y a plus d'entrée de l'app : le retour quitte l'app, comme avant.
//
// La règle des navigateurs (Chrome : « history manipulation intervention ») : une entrée ajoutée sans
// geste de l'utilisateur depuis le dernier retour rend « sautables » toutes celles de la page, et le
// retour quitterait l'app d'un coup. D'où trois règles :
//   - une entrée ne s'ajoute qu'après un vrai geste (toucher, touche) reçu depuis le dernier retour ;
//     sinon elle attend le prochain geste ;
//   - quand l'app ferme une fenêtre ou revient d'un écran d'elle-même, son entrée reste : le retour
//     suivant fait un vrai pas sur ce qui est affiché ; quand il n'y a plus rien à quoi revenir,
//     l'historique recule jusqu'à la base (history.go(-n)), pour que le retour suivant quitte l'app ;
//   - quand un retour est refusé (une course en cours, une saisie à confirmer), l'historique revient en
//     avant sur l'entrée qui existe encore (history.go(+n)) : rien n'est ajouté.
// L'adresse de la page ne change jamais (rechargement, écran d'accueil et liens inchangés).

export const KEY = 'grindNav';

// Un geste qui compte comme une action de l'utilisateur (définition du HTML, « activation »).
export function isActivation(e) {
  if (!e || !e.isTrusted) return false;
  switch (e.type) {
    case 'keydown': return e.key !== 'Escape' && !['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key);
    case 'mousedown': case 'touchend': return true;
    case 'pointerdown': return e.pointerType === 'mouse';
    case 'pointerup': return e.pointerType !== 'mouse';
    default: return false;
  }
}

const indexOf = (st) => (st && typeof st === 'object' && Number.isInteger(st[KEY]) && st[KEY] > 0 ? st[KEY] : 0);

// Recharger l'app depuis la base de l'historique. Les entrées ajoutées par une page appartiennent à cette
// page : rechargée sur l'une d'elles, celles d'en dessous ne mènent plus qu'à un nouveau chargement (le
// retour depuis l'accueil rechargerait l'app au lieu de la quitter). Les rechargements de l'app
// (« Actualiser », mise à jour, sauvegarde restaurée…) passent donc par ici : retour à la base, puis
// rechargement. Sans lien démarré (tests, tout début du démarrage) : rechargement simple.
let current = null;
export function reloadApp() {
  if (current) current.reload();
  else location.reload();
}

// win : { history, addEventListener, setTimeout, clearTimeout } (window dans l'app, un faux dans les tests)
// depth() : le nombre de retours possibles ; back() : un pas en arrière, rend true s'il a fermé ou quitté
// quelque chose (un retour de plusieurs entrées s'arrête au premier pas refusé).
export function createHistoryLink({ win, depth, back, wait = 1500 }) {
  const h = win.history, loc = win.location || (typeof location !== 'undefined' ? location : null);
  let H = 0;          // l'entrée de l'app où l'on est (0 : la base, la page telle qu'ouverte)
  let Hmax = 0;       // la dernière entrée de l'app qui existe encore (en avant de H si on a reculé)
  let act = 0;        // gestes reçus depuis le dernier retour (ou l'ouverture)
  let pending = null; // notre recul ou notre avance en route : { d, target } (l'entrée où il doit arriver)
  let pendT = null, sched = null, started = false, reloading = false, homing = false;

  function schedule() { if (started && !sched) sched = win.setTimeout(run, 0); }
  function travel(d) {
    pending = { d, target: H + d };
    win.clearTimeout(pendT);
    pendT = win.setTimeout(() => { pending = null; H = indexOf(h.state); Hmax = Math.max(Hmax, H); schedule(); }, wait);
    h.go(d);
  }
  function run() {
    sched = null;
    if (pending || reloading) return;                 // on reprend à son arrivée
    const D = Math.max(0, depth() | 0);
    if (D === H) return;
    // des entrées en trop (l'app a fermé quelque chose d'elle-même) : gardées tant qu'il reste un retour
    // possible (chaque retour du téléphone fait quand même un vrai pas, voir onPop, et une fenêtre rouverte
    // les reprend) ; sans rien à quoi revenir, l'historique revient à la base, pour que le retour quitte l'app
    if (D < H) { if (D === 0) travel(-H); return; }
    if (act > 0) {                                    // après un vrai geste : de nouvelles entrées, tout de suite
      while (H < D) { H += 1; h.pushState({ [KEY]: H }, ''); }
      Hmax = H;
    } else if (Hmax > H) travel(Math.min(D, Hmax) - H);   // sans geste : celles qui restent en avant
  }
  function onPop(e) {
    const i = indexOf(e && e.state);
    act = 0;
    if (reloading) { home(i); return; }
    if (pending && i === pending.target) {            // notre recul ou notre avance est arrivé
      pending = null; win.clearTimeout(pendT);
      H = i; Hmax = Math.max(Hmax, i);
      schedule();
      return;
    }
    // un retour (ou une avance) de l'utilisateur ; si le nôtre est encore en route, il partira d'ici.
    // Autant de pas que d'entrées reculées, sur ce qui est affiché (des entrées en trop n'y changent rien).
    if (pending) pending.target = i + pending.d;
    const k = H - i;
    H = i; Hmax = Math.max(Hmax, i);
    for (let n = 0; n < k; n++) { let ok = false; try { ok = back(); } catch (err) { console.error(err); } if (!ok) break; }
    schedule();
  }

  // pendant un rechargement : revenir à la base (un seul recul), puis recharger
  function home(i) {
    if (i <= 0) { loc.reload(); return; }
    if (homing) return;
    homing = true;
    try { h.go(-i); } catch (e) { loc.reload(); }
  }

  return {
    // à l'ouverture : l'entrée où l'on est devient la base. Rechargée sur une entrée de l'app, la page n'y
    // revient pas en arrière : celles d'en dessous sont à la page d'avant (y aller la rechargerait).
    start() {
      if (started) return;
      started = true;
      current = this;
      try { if ('scrollRestoration' in h) h.scrollRestoration = 'manual'; } catch (e) { /* rien */ }
      const st = h.state;
      if (!(st && typeof st === 'object' && st[KEY] === 0)) h.replaceState(Object.assign({}, st && typeof st === 'object' ? st : null, { [KEY]: 0 }), '');
      win.addEventListener('popstate', onPop);
      schedule();
    },
    // recharger depuis la base (voir reloadApp) ; au plus tard après le délai, quoi qu'il arrive
    reload() {
      if (reloading) return;
      reloading = true;
      win.clearTimeout(sched); sched = null;
      win.setTimeout(() => loc.reload(), 1000);
      if (!pending) home(indexOf(h.state));         // sinon : depuis là où arrive le recul en route
    },
    sync: schedule,                                   // un écran ou une fenêtre a changé
    activation() { act += 1; schedule(); },           // un vrai geste de l'utilisateur
    info: () => ({ H, Hmax, act, pending: !!pending }),
  };
}
