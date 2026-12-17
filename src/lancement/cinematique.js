// Cinématique de la première ouverture : environ 8,7 s (6 s en mouvement réduit), « Passer » à tout moment.
//   1. la route de nuit vers la ville        « Chaque jour, la même route. »
//   2. coupe en diagonale, comme entre deux cases de manga ; la salle de nuit, ses néons s'allument
//                                             « La même salle. »
//   3. Ren, de dos, se retourne               « Mais toi, tu changes. »
//   4. flash doux, fondu : l'app apparaît (l'onboarding, ou l'accueil), avec sa propre entrée (onReveal).
//
// Seulement des images déjà dans l'app (décors du thème sombre, pose de Ren « dans la zone »), et seulement
// des transformations et des opacités : le compositeur les anime seul, sans recalcul de la page (60 i/s).
// L'app est déjà prête derrière (inerte le temps de la cinématique) : rien n'est chargé pour l'occasion.
// Mouvement réduit (réglage du téléphone) : les mêmes images et phrases, en fondus, sans zoom ni coupe.
import ROUTE from '../assets/img/theme/route.webp';
import SALLE from '../assets/img/theme/salle.webp';
import REN from '../assets/img/ren-l-dos.webp';

export const INTRO_LINES = [
  'Chaque jour,<br>la même <em>route</em>.',
  'La même <em>salle</em>.',
  'Mais toi, tu <em>changes</em>.',
];
export const INTRO_TEXT = INTRO_LINES.map((l) => l.replace(/<br>/g, ' ').replace(/<[^>]+>/g, ''));

// REVEAL : l'app apparaît (son entrée commence sous le voile qui s'efface) ; END : le voile a disparu
export const TIMING = { full: { REVEAL: 8050, END: 8700 }, reduced: { REVEAL: 5400, END: 6000 } };

const E_OUT = 'cubic-bezier(.2,.8,.2,1)';      // la courbe de l'app (--ease)
const E_INOUT = 'cubic-bezier(.65,0,.35,1)';
const E_SLOW = 'cubic-bezier(.33,0,.2,1)';
const CUT = (x) => `translate3d(${x}%,0,0) rotate(-14deg)`;

// Une phrase : elle monte en fondu, reste, puis s'efface vers le haut (tOut nul : reste jusqu'au bout)
function line(tIn, tOut) {
  const f = [
    { t: tIn, opacity: 0, transform: 'translate3d(0,12px,0)', e: E_OUT },
    { t: tIn + 550, opacity: 1, transform: 'translate3d(0,0,0)' },
  ];
  if (tOut != null) f.push({ t: tOut, opacity: 1, transform: 'translate3d(0,0,0)', e: 'ease-in' }, { t: tOut + 320, opacity: 0, transform: 'translate3d(0,-6px,0)' });
  return f;
}

// Pistes : [sélecteur (null : le voile entier), images clés à des instants absolus (ms), e : courbe du segment suivant]
export function fullTracks() {
  return [
    ['.lc-s1', [{ t: 0, opacity: 0, e: E_OUT }, { t: 900, opacity: 1 }, { t: 2890, opacity: 1 }, { t: 2900, opacity: 0 }]],
    // la caméra avance sur la route, vers la ville
    ['.lc-s1 img', [{ t: 0, transform: 'translate3d(0,0,0) scale(1.02)', e: E_SLOW }, { t: 2900, transform: 'translate3d(0,-1.2%,0) scale(1.16)' }]],
    ['.lc-l1', line(700, 2250)],
    // la coupe : une bande sombre en diagonale balaie l'écran ; on change de plan quand elle le couvre
    ['.lc-cut', [{ t: 2540, transform: CUT(-110), e: 'cubic-bezier(.5,0,.75,0)' }, { t: 2900, transform: CUT(0), e: 'cubic-bezier(.25,1,.5,1)' }, { t: 3260, transform: CUT(110) }]],
    ['.lc-s2', [{ t: 2899, opacity: 0 }, { t: 2900, opacity: 1 }]],
    ['.lc-s2 img', [{ t: 2900, transform: 'scale(1.05)', e: 'linear' }, { t: 8700, transform: 'scale(1.13)' }]],
    // les néons s'allument (deux battements, puis la lumière), puis la salle s'assombrit pour Ren
    ['.lc-dark', [{ t: 3250, opacity: 0.9 }, { t: 3300, opacity: 0.5 }, { t: 3370, opacity: 0.85 }, { t: 3440, opacity: 0.2 },
      { t: 3500, opacity: 0.65, e: E_OUT }, { t: 4000, opacity: 0 }, { t: 5050, opacity: 0, e: E_OUT }, { t: 5750, opacity: 0.55 }]],
    ['.lc-l2', line(3850, 4900)],
    ['.lc-glow', [{ t: 5200, opacity: 0, e: E_OUT }, { t: 6050, opacity: 0.8 }, { t: 7700, opacity: 0.5 }]],
    ['.lc-ren', [{ t: 5150, opacity: 0, transform: 'translate3d(9%,1.5%,0) scale(1.05)', e: E_OUT },
      { t: 6050, opacity: 1, transform: 'translate3d(0,0,0) scale(1)', e: 'linear' }, { t: 8700, opacity: 1, transform: 'translate3d(0,0,0) scale(1.03)' }]],
    ['.lc-l3', line(6100, null)],
    ['.lc-flash', [{ t: 8000, opacity: 0 }, { t: 8060, opacity: 0.18, e: 'ease-out' }, { t: 8420, opacity: 0 }]],
    ['.lc-skip', [{ t: 450, opacity: 0 }, { t: 750, opacity: 1 }, { t: 7900, opacity: 1 }, { t: 8100, opacity: 0 }]],
    [null, [{ t: 8050, opacity: 1, e: E_INOUT }, { t: 8700, opacity: 0 }]],
  ];
}

export function reducedTracks() {
  const fade = (a, b, c, d) => [{ t: a, opacity: 0 }, { t: b, opacity: 1 }].concat(c != null ? [{ t: c, opacity: 1 }, { t: d, opacity: 0 }] : []);
  return [
    ['.lc-s1', fade(0, 400, 1800, 2200)],
    ['.lc-l1', fade(200, 600, 1600, 1900)],
    ['.lc-s2', fade(1800, 2200)],
    ['.lc-dark', [{ t: 2200, opacity: 0.9 }, { t: 2900, opacity: 0 }, { t: 3700, opacity: 0 }, { t: 4100, opacity: 0.55 }]],
    ['.lc-l2', fade(2600, 3000, 3600, 3900)],
    ['.lc-glow', [{ t: 3800, opacity: 0 }, { t: 4300, opacity: 0.6 }]],
    ['.lc-ren', fade(3800, 4300)],
    ['.lc-l3', fade(4300, 4700)],
    ['.lc-skip', fade(300, 600, 5300, 5450)],
    [null, [{ t: 5400, opacity: 1 }, { t: 6000, opacity: 0 }]],
  ];
}

// Images clés à des instants absolus → images clés de l'API Web Animations (décalages de 0 à 1),
// avec l'état tenu avant la première et après la dernière.
export function toKeyframes(frames, total) {
  const fs = frames.slice().sort((a, b) => a.t - b.t);
  const props = ({ t, e, ...p }) => p;
  const out = [];
  if (fs[0].t > 0) out.push({ ...props(fs[0]), offset: 0 });
  for (const f of fs) {
    const k = { ...props(f), offset: Math.max(0, Math.min(1, f.t / total)) };
    if (f.e) k.easing = f.e;
    out.push(k);
  }
  const last = fs[fs.length - 1];
  if (last.t < total) out.push({ ...props(last), offset: 1 });
  return out;
}

const CHEV = '<svg width="8" height="13" viewBox="0 0 8 13" aria-hidden="true"><path d="M1.5 1.5 6.5 6.5l-5 5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// Lance la cinématique. Rend { done, skip, root } ; done : 'vue', 'passee' ou 'echec' (images indisponibles :
// le voile s'efface tout de suite et rien n'est retenu).
//   startWhen  : promesse attendue avant le premier plan (l'écran de lancement qui s'efface)
//   inert      : éléments de l'app rendus inertes pendant la cinématique (clavier, lecteur d'écran)
//   onReveal   : appelé quand l'app apparaît (fin, « Passer » ou échec), une seule fois
export function playIntro({ reduced = false, startWhen = Promise.resolve(), inert = [], onReveal = () => {}, decodeTimeout = 2500 } = {}) {
  const T = reduced ? TIMING.reduced : TIMING.full;
  const root = document.createElement('div');
  root.className = 'lc' + (reduced ? ' lc-reduit' : '');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Introduction de Grind');
  root.innerHTML = '<div class="lc-stage" aria-hidden="true">'
    + `<div class="lc-sh lc-s1"><img src="${ROUTE}" alt="" decoding="async" fetchpriority="high"></div>`
    + `<div class="lc-sh lc-s2"><img src="${SALLE}" alt="" decoding="async"><i class="lc-dark"></i></div>`
    + `<i class="lc-glow"></i><div class="lc-renw"><img class="lc-ren" src="${REN}" alt="" decoding="async"></div>`
    + '<i class="lc-vig"></i><i class="lc-cut"></i><i class="lc-flash"></i><i class="lc-clock"></i></div>'
    + '<div class="lc-lines">' + INTRO_LINES.map((l, i) => `<p class="lc-line lc-l${i + 1}">${l}</p>`).join('') + '</div>'
    + `<button type="button" class="lc-skip">Passer${CHEV}</button>`;
  document.body.appendChild(root);

  const anims = [];
  let started = false, revealed = false, ended = false, resolveDone;
  const done = new Promise((r) => { resolveDone = r; });
  const held = inert.filter(Boolean).map((el) => [el, el.hasAttribute('inert')]);
  held.forEach(([el]) => el.setAttribute('inert', ''));

  const reveal = () => {
    if (revealed) return;
    revealed = true;
    root.style.pointerEvents = 'none';
    held.forEach(([el, was]) => { if (!was) el.removeAttribute('inert'); });
    try { onReveal(); } catch (e) { console.error(e); }
  };
  const cleanup = (how) => {
    if (ended) return;
    ended = true;
    document.removeEventListener('keydown', onKey);
    reveal();
    anims.forEach((a) => { try { a.cancel(); } catch (e) { /* déjà fini */ } });
    root.remove();
    resolveDone(how);
  };
  // l'app apparaît tout de suite, le voile s'efface en un quart de seconde
  const leave = (how) => {
    if (ended || root.dataset.out) return;
    root.dataset.out = how;
    reveal();
    let a = null;
    try { a = root.animate([{ opacity: Number(getComputedStyle(root).opacity) || 1 }, { opacity: 0 }], { duration: reduced ? 180 : 260, easing: 'ease-out', fill: 'forwards' }); } catch (e) { /* sans animations */ }
    if (a) { anims.push(a); a.finished.then(() => cleanup(how), () => cleanup(how)); } else cleanup(how);
  };
  const skip = () => leave('passee');
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); skip(); } };
  root.querySelector('.lc-skip').addEventListener('click', skip);
  document.addEventListener('keydown', onKey);

  const start = () => {
    if (ended || root.dataset.out || started) return;
    started = true;
    let rootAnim = null;
    for (const [sel, frames] of (reduced ? reducedTracks() : fullTracks())) {
      const el = sel ? root.querySelector(sel) : root;
      if (!el) continue;
      const a = el.animate(toKeyframes(frames, T.END), { duration: T.END, fill: 'both' });
      anims.push(a);
      if (!sel) rootAnim = a;
    }
    // l'instant où l'app apparaît, compté par le même horloge que les images
    const clock = root.querySelector('.lc-clock').animate([{ opacity: 0 }, { opacity: 0 }], { duration: T.REVEAL, fill: 'forwards' });
    anims.push(clock);
    clock.finished.then(reveal, () => {});
    rootAnim.finished.then(() => cleanup('vue'), () => {});
    try { root.querySelector('.lc-skip').focus({ preventScroll: true }); } catch (e) { /* rien */ }
  };

  const imgs = [...root.querySelectorAll('img')];
  const ready = Promise.all(imgs.map((i) => (typeof i.decode === 'function' ? i.decode()
    : new Promise((res, rej) => { if (i.complete && i.naturalWidth) res(); else { i.onload = res; i.onerror = rej; } }))));
  const late = new Promise((_, rej) => setTimeout(() => rej(new Error('images trop lentes')), decodeTimeout));
  const imgsOk = Promise.race([ready, late]).then(() => true, () => false);
  // images absentes (hors ligne avant la mise en cache, réseau trop lent) : l'app apparaît normalement
  Promise.all([imgsOk, startWhen]).then(([ok]) => (ok ? start() : leave('echec')), () => leave('echec'));

  return { done, skip, root };
}
