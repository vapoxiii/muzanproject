// ===== Lancement et moments de progression (src/lancement/, styles dans src/styles/lancement.css) =====
// Première ouverture sur ce téléphone : la cinématique (route de nuit, salle, Ren), qui se termine sur l'app
// telle qu'elle est : l'onboarding pour un nouveau (Ren se présente), l'accueil sinon. Ouvertures suivantes :
// l'entrée de l'accueil pendant que l'écran de lancement s'efface, rien de plus. Ensuite, les moments :
// séance validée (l'écran existant, avec les records et la semaine validée), niveau, rang, semaine validée.
// Branchements seulement : les fonctions existantes sont enveloppées, jamais réécrites.

// L'écran de lancement s'efface (src/ui/brand.js) : promesse, déjà tenue s'il a disparu
const lchSplashOut = new Promise((res) => {
  const s = document.getElementById('splash');
  if (!s || s.dataset.out) { res(); return; }
  document.addEventListener('grind:splash-out', () => res(), { once: true });
  setTimeout(res, 8000);    // filet : l'écran de secours d'index.html s'efface au bout de 6 s
});

// L'app apparaît : l'onboarding rejoue la présentation de Ren, l'accueil son entrée
function lchEnter() {
  const O = document.getElementById('onb');
  if (O && !O.hidden) {
    if (ONB && ONB.qi === 0 && O.dataset.oq) { oqPoseCur = null; oqTilt.hintShown = false; oqRender(true); }
    const go = document.getElementById('oqGo'); if (go) try { go.focus({ preventScroll: true }); } catch (e) { /* rien */ }
    return;
  }
  if (curView === 'home') replayHome();
}

// first : la première ouverture (l'état est retenu) ; sinon, revoir depuis le Profil (fin sur l'accueil)
function lchIntro(first) {
  const c = LCH.playIntro({
    reduced: REDUCED,
    startWhen: first ? lchSplashOut : Promise.resolve(),
    inert: [document.getElementById('app'), document.getElementById('onb'), document.getElementById('mainnav')],
    onReveal: () => { if (!first && curView !== 'home') showView('home'); else lchEnter(); },
  });
  c.done.then((how) => { if (first) LCH.saveIntro(how); });
  return c;
}

(function lchLaunch() {
  const mode = LCH.launchMode({ reduced: REDUCED });
  document.documentElement.setAttribute('data-lancement', mode);
  if (mode.indexOf('cinematique') === 0) lchIntro(true);
  else lchSplashOut.then(lchEnter);
})();

// Profil → Revoir l'introduction
const lchIntroB = document.getElementById('pfIntroB');
if (lchIntroB) lchIntroB.onclick = () => { if (!document.querySelector('.lc')) lchIntro(false); };

// ---- Moments de progression ----
const LCH_SEEN = LCH.seenStore();
const LCH_IC = {
  rec: '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3h8l-1.5 5h-5zM12 21a6 6 0 1 0 0-12 6 6 0 0 0 0 12z" stroke="currentColor" stroke-width="1.9" fill="none" stroke-linejoin="round"/><path d="m12 12.4.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2-1.45-1.4 2-.3z" fill="currentColor"/></svg>',
  wk: '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
let lchPrev = null, lchPending = null, lchMomentOn = false;
// XP totale, semaine en cours et sa note (en %), quelle que soit la semaine affichée
function lchSnap() { return { xp: totalXP(), k: keyFor(0).k, sc: scoreAtOffset(0) }; }
const lchRank = (xp) => { const i = rankIdx(xp); return { i, k: RANKS[i][0] }; };

const _rfLch = refreshV3;
refreshV3 = function (init) {
  let cur = null;
  try {
    cur = lchSnap();
    lchPending = !init && lchPrev ? LCH.progressEvents(lchPrev, cur, { lvlOf, rank: lchRank, seen: LCH_SEEN }) : [];
  } catch (e) { console.error(e); lchPending = []; }
  lchMomentOn = false;
  try { return _rfLch.apply(this, arguments); }
  finally {
    const ev = lchPending || []; lchPending = null;
    if (cur) {
      if (ev.length && !lchMomentOn) { try { lchBanner(ev, lchPrev ? cur.xp - lchPrev.xp : 0); } catch (e) { console.error(e); } }
      lchPrev = cur;
    }
  }
};
// Un bandeau va dire les XP gagnées avec le moment : pas de bulle « +XP » en plus
const _xtLch = xpToast;
xpToast = function () { if (lchPending && lchPending.length) return; return _xtLch.apply(this, arguments); };

// Hors séance (sport, natation, protéines, créatine…) : le bandeau du haut, le toucher ouvre la Progression
function lchBanner(ev, gain) {
  const b = LCH.bannerFor(ev, { gain, streak: computeStreak(), rankTitle: (k) => (RANK_T[k] || [])[1] || k, rankTier: (k) => (RANK_T[k] || [])[0] || 'c' });
  if (!b) return;
  b.keys.forEach((k) => LCH_SEEN.add(k));
  LCH.showBanner(b, { onOpen: (x) => showView('progress', x.kind === 'semaine' ? 'semaines' : 'rang', true) });
}

// « Séance validée » : le niveau et le rang y sont déjà ; on ajoute les records de la séance et la semaine validée
const _smLch = showMoment;
showMoment = function (id) {
  const r = _smLch.apply(this, arguments);
  lchMomentOn = true;
  try { lchMomentBeats(id, lchPending || []); } catch (e) { console.error(e); }
  lchPending = [];
  return r;
};
function lchMomentBeats(id, ev) {
  ev.forEach((e) => { if (e.type !== 'semaine') LCH_SEEN.add(e.key); });
  const box = document.getElementById('moEv'); if (!box) return;
  const s = state && state.prog && state.prog.s.find((x) => x.id === id);
  const recs = s ? soRecordsOf(keyFor(weekOffset).k, state, s, lgWeeks()).map((x) => ({ n: x.n, txt: TR.fmtSets(x.mode, [x.s]) })) : [];
  const items = [], rl = LCH.recordsLine(recs), wk = ev.find((e) => e.type === 'semaine');
  if (rl) items.push(['rec', rl]);
  if (wk) { items.push(['wk', LCH.weekLine(computeStreak())]); LCH_SEEN.add(wk.key); }
  box.innerHTML = items.map(([k, l], i) => `<p class="mo-evi mo-evi-${k}" style="--i:${i}">${LCH_IC[k]}<span><b>${esc(l.title)}</b> ${esc(l.text)}</span></p>`).join('');
  box.hidden = !items.length;
  // la bande penchée descend plus bas à gauche (environ 26 px) : on la remonte juste assez au-dessus des XP
  const mo = document.getElementById('moment'), band = mo && mo.querySelector('.mo-band'), xpb = mo && mo.querySelector('.mo-xp');
  if (mo) { mo.style.setProperty('--ev-h', '0px'); mo.classList.toggle('has-ev', !!items.length); }
  if (items.length && band && xpb) { const need = band.offsetTop + band.offsetHeight + 36 - xpb.offsetTop; if (need > 0) mo.style.setProperty('--ev-h', Math.ceil(need) + 'px'); }
  // plus à lire : l'écran reste plus longtemps, mais jamais moins que ce que prévoit Partager (21-social.js) ;
  // il se ferme toujours d'un toucher
  if (items.length) { clearTimeout(moTimer); moTimer = setTimeout(hideMoment, LCH.momentHold({ lines: items.length, share: !!(mo && mo.classList.contains('can-share')) })); }
}

try { lchPrev = lchSnap(); } catch (e) { console.error(e); }
