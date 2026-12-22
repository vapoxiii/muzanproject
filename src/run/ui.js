// Écrans de la course : la partie Course (démarrer, semaine, records, historique), l'enregistrement
// en direct et la fiche d'une course (bilan, splits, meilleurs efforts).
//
// Le code d'origine fournit un contexte (26-course.js) :
//   runs()            courses enregistrées, de la plus récente à la plus ancienne
//   saveRun(run)      enregistre (et met à jour calories du jour et semaine) → { kcal, week }
//   deleteRun(id)
//   weight()          poids actuel (kg) ou null
//   sports()          sports à GPS proposés [{ id, n, today, prog }]
//   pref() / setPref(p)   { voice, sp, map }
//   live() / setLive(st)  course en cours sauvegardée (reprise si l'app se ferme)
//   onChange()        après un enregistrement ou une suppression (redessiner)

import { esc, el, openLayer, ask, toast, REDUCED } from '../training/ui/dom.js';
import { sportById, sportIcon } from '../training/sports.js';
import { blankTrack, startTrack, pauseTrack, resumeTrack, finishTrack, addFix, liveStats, gpsLevel, kmCrossed, P } from './track.js';
import { packRun, unpackPath, splits, EFFORTS } from './stats.js';
import { records, newRecords, weekTotals, weeksDist } from './history.js';
import { fmtKm, fmtDur, fmtDurWords, fmtPace, sayPace, sayDur, runTitle, fmtWhen } from './format.js';
import { svgPath } from './geo.js';
import { watchGps, keepAwake, awakeSupported, backgroundGps, unlockVoice, say, voiceSupported, openLocationSettings } from './gps.js';
import { mountMap } from './map.js';
import renImg from '../assets/img/ren-l-course.webp';

const IC = {
  play: '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.2 5.6v12.8c0 .8.9 1.3 1.6.9l10-6.4c.6-.4.6-1.3 0-1.7l-10-6.4c-.7-.5-1.6 0-1.6.8z" fill="currentColor"/></svg>',
  pause: '<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4.2" height="15" rx="1.4" fill="currentColor"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.4" fill="currentColor"/></svg>',
  stop: '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect x="5.5" y="5.5" width="13" height="13" rx="2.5" fill="currentColor"/></svg>',
  lock: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7"/></svg>',
  voice: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z"/><path class="wv" d="M15.5 9a4.5 4.5 0 0 1 0 6M18.3 6.3a8.4 8.4 0 0 1 0 11.4"/><path class="mute" d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
  map: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4.5 3.5 6.6v13l5.5-2.1 6 2.1 5.5-2.1v-13L15 6.6z"/><path d="M9 4.5v13M15 6.6v13"/></svg>',
  close: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  back: '<svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true"><path d="M8 2 2 8l6 6" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  target: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/></svg>',
  medal: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="15" r="5.5"/><path d="M8.5 10.5 6 3.5h4l2 5M15.5 10.5 18 3.5h-4l-1.1 2.6"/><path d="M12 12.6l.8 1.6 1.7.2-1.3 1.2.4 1.7-1.6-.9-1.6.9.4-1.7-1.3-1.2 1.7-.2z" fill="currentColor" stroke="none"/></svg>',
  watch: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6.5" y="6" width="11" height="12" rx="3"/><path d="M9 6l.8-3h4.4l.8 3M9 18l.8 3h4.4l.8-3M12 9.5V12l1.6 1"/></svg>',
};

const sportName = (id) => (sportById(id) || sportById('course')).n;
const num = (v) => '<b class="num">' + esc(v) + '</b>';

// ---------------------------------------------------------------- partie Course
let RUNS_SHOWN = 20;
export function renderCourse(ctx, root) {
  const runs = ctx.runs(), now = Date.now();
  const sp = chosenSport(ctx);
  let h = `<div class="cr-start">
    <button type="button" class="cr-go" data-act="start">${IC.play}<span class="cr-go-t"><b>Démarrer une course</b><small>${esc(sp.n)} · GPS</small></span></button>
    ${backgroundGps() ? '' : '<p class="cr-note">Pendant la course, garde Grind à l’écran : il reste allumé tout seul. Écran verrouillé, une web app perd le GPS ; l’app iPhone, elle, continuera.</p>'}
  </div>`;
  if (!runs.length) {
    h += `<div class="cr-empty"><img src="${renImg}" alt="" class="cr-empty-img" decoding="async"><div class="cr-empty-tx">
      <p class="cr-empty-t">Ta première sortie t’attend</p>
      <p class="cr-empty-s">Le GPS trace ton parcours, ton allure à chaque kilomètre et tes records : 1 km, 5 km, 10 km… Tes calories s’ajoutent à ton objectif du jour.</p></div></div>`;
  } else {
    h += weekHTML(runs, now) + recordsHTML(runs) + listHTML(runs);
  }
  root.innerHTML = h;
  if (!root._wired) {
    root._wired = true;
    root.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="start"]')) { openRecorder(ctx); return; }
      if (e.target.closest('[data-act="more"]')) { RUNS_SHOWN += 30; renderCourse(ctx, root); return; }
      const b = e.target.closest('[data-run]');
      if (b) { const r = ctx.runs().find((x) => x.id === b.dataset.run); if (r) openRun(ctx, r); }
    });
  }
}

function weekHTML(runs, now) {
  const w = weekTotals(runs, now), ws = weeksDist(runs, now, 8);
  const max = Math.max(1000, ...ws.map((x) => x.dist)), step = 300 / ws.length;
  const bars = ws.map((x, i) => {
    const hgt = Math.max(4, Math.round((x.dist / max) * 36));
    return `<rect x="${(i * step + (step - 22) / 2).toFixed(1)}" y="${40 - hgt}" width="22" height="${hgt}" rx="5" class="${i === ws.length - 1 ? 'cur' : ''}${x.dist ? '' : ' nil'}"/>`;
  }).join('');
  return `<h2 class="grp-t">Cette semaine</h2>
  <div class="cr-week">
    <div class="cr-wk"><span>${num(fmtKm(w.dist, 1))} km</span><small>distance</small></div>
    <div class="cr-wk"><span>${num(w.n)}</span><small>sortie${w.n > 1 ? 's' : ''}</small></div>
    <div class="cr-wk"><span>${num(w.mov ? fmtDurWords(w.mov) : '0 min')}</span><small>en mouvement</small></div>
    <svg class="cr-bars" viewBox="0 0 300 54" role="img" aria-label="Distance des 8 dernières semaines">${bars}<text x="2" y="52">il y a 8 semaines</text><text x="298" y="52" class="r">cette semaine</text></svg>
  </div>`;
}

function recordsHTML(runs) {
  const r = records(runs);
  const tiles = EFFORTS.filter((ef) => ef.d <= 10000 || r[ef.k]).map((ef) => {
    const b = r[ef.k];
    if (!b) return `<div class="cr-rec off"><span class="k">${ef.n}</span><b>—</b><small>pas encore</small></div>`;
    return `<button type="button" class="cr-rec" data-run="${esc(b.id)}"><span class="k">${ef.n}</span>${num(fmtDur(b.t))}<small>${fmtPace((b.t / ef.d) * 1000)} /km</small></button>`;
  });
  if (r.longest) tiles.push(`<button type="button" class="cr-rec" data-run="${esc(r.longest.id)}"><span class="k">Plus longue</span><b class="num">${fmtKm(r.longest.d, 1)} km</b><small>${esc(new Date(r.longest.start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }))}</small></button>`);
  return `<h2 class="grp-t">Records</h2><div class="cr-recs">${tiles.join('')}</div>`;
}

function listHTML(runs) {
  const shown = runs.slice(0, RUNS_SHOWN);
  return `<h2 class="grp-t">Mes courses<span class="grp-m">${runs.length}</span></h2><div class="grp cr-list">${shown.map(itemHTML).join('')}</div>`
    + (runs.length > shown.length ? '<button type="button" class="cr-more" data-act="more">Voir plus</button>' : '');
}
function itemHTML(r) {
  const pace = r.dist >= 50 && r.mov ? fmtPace(r.mov / (r.dist / 1000)) : '–:–';
  return `<button type="button" class="cr-item" data-run="${esc(r.id)}">
    <span class="cr-th">${thumb(r, 58)}</span>
    <span class="cr-it"><b class="cr-it-n">${esc(r.name || runTitle(r.start, sportName(r.sp)))}</b><small>${esc(fmtWhen(r.start))}${r.src === 'montre' ? ' · ' + IC.watch : ''}</small>
      <span class="cr-it-m"><span>${num(fmtKm(r.dist))} km</span><span>${num(pace)} /km</span><span>${num(fmtDur(r.mov || r.el))}</span></span></span>
  </button>`;
}

// Miniature du tracé (SVG), gardée en mémoire
const THUMBS = new Map();
export function thumb(r, size = 58) {
  const key = r.id + ':' + size + ':' + (r.path || '').length;
  if (THUMBS.has(key)) return THUMBS.get(key);
  const { pts, segs } = unpackPath(r);
  let svg;
  if (pts.length < 2) svg = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" class="cr-th-none" aria-hidden="true">${sportIcon(sportById(r.sp) || sportById('course'), 24).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>`;
  else {
    const p = svgPath(pts, size, size, { pad: 7, segs, minPx: 0.8 });
    svg = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><path d="${p.d}" class="cr-th-l"/><circle cx="${p.end[0].toFixed(1)}" cy="${p.end[1].toFixed(1)}" r="2.6" class="cr-th-e"/></svg>`;
  }
  THUMBS.set(key, svg);
  return svg;
}

// Sport proposé au départ : celui du jour, sinon le dernier choisi, sinon le premier du programme
function chosenSport(ctx) {
  const list = ctx.sports(), pref = ctx.pref();
  const pick = list.find((s) => s.today) || list.find((s) => s.id === pref.sp) || list.find((s) => s.prog) || list[0] || { id: 'course', n: 'Course à pied' };
  return pick;
}

// ---------------------------------------------------------------- enregistrement en direct
let OPEN = null;
export function recorderOpen() { return !!OPEN; }

export function openRecorder(ctx, { saved = null } = {}) {
  if (OPEN) return;
  const pref = { voice: true, map: true, ...ctx.pref() };
  const sports = ctx.sports();
  let sp = saved ? { id: saved.sp, n: sportName(saved.sp) } : chosenSport(ctx);
  const st = saved || blankTrack(sp.id);
  let mode = st.status === 'idle' ? 'pre' : st.status;          // pre | count | run | pause
  let map = null, stopGps = null, tick = 0, lastSave = 0, lastMap = 0, gpsErr = null, firstFix = false;

  const chips = sports.map((s) => `<button type="button" class="rl-chip" role="radio" aria-checked="${s.id === sp.id}" data-sp="${esc(s.id)}">${esc(s.n)}</button>`).join('');
  const node = el(`<div class="rl" data-mode="${mode}" data-map="${pref.map ? 1 : 0}" data-voice="${pref.voice ? 1 : 0}">
    <div class="rl-map" aria-hidden="true"></div>
    <div class="rl-top">
      <button type="button" class="rl-btn rl-x" data-a="close" aria-label="Fermer">${IC.close}</button>
      <button type="button" class="rl-btn rl-lk" data-a="lock" aria-label="Verrouiller l’écran (mode poche)">${IC.lock}</button>
      <p class="rl-gps" data-lv="none" role="status"><i aria-hidden="true"></i><span>Recherche du GPS…</span></p>
      <button type="button" class="rl-btn" data-a="map" aria-pressed="${pref.map}" aria-label="Afficher la carte">${IC.map}</button>
    </div>
    <button type="button" class="rl-btn rl-ctr" data-a="center" aria-label="Recentrer la carte">${IC.target}</button>
    <div class="rl-panel">
      <div class="rl-sports" role="radiogroup" aria-label="Sport">${chips}</div>
      <div class="rl-main"><b class="num rl-t" id="rlT">0:00</b><small>Durée</small></div>
      <div class="rl-row">
        <div><b class="num" id="rlD">0,00</b><small>km</small></div>
        <div><b class="num" id="rlP">–:–</b><small>allure /km</small></div>
        <div><b class="num" id="rlA">–:–</b><small>moyenne /km</small></div>
      </div>
      <p class="rl-msg" id="rlMsg" aria-live="polite"></p>
      <div class="rl-ctl">
        <button type="button" class="rl-sm" data-a="voice" aria-pressed="${pref.voice}" aria-label="Annonces vocales à chaque kilomètre">${IC.voice}</button>
        <button type="button" class="rl-big go" data-a="start">${IC.play}<span>Démarrer</span></button>
        <button type="button" class="rl-big ps" data-a="pause" aria-label="Pause">${IC.pause}</button>
        <button type="button" class="rl-big end" data-a="finish">${IC.stop}<span>Terminer</span></button>
        <button type="button" class="rl-big rs" data-a="resume">${IC.play}<span>Reprendre</span></button>
      </div>
    </div>
    <div class="rl-count" hidden><b class="num">3</b><small>Touche pour partir tout de suite</small></div>
    <div class="rl-lock" hidden>
      <div class="rl-lk-t"><b class="num" id="rlLT">0:00</b><small>Durée</small></div>
      <div class="rl-lk-r"><div><b class="num" id="rlLD">0,00</b><small>km</small></div><div><b class="num" id="rlLP">–:–</b><small>allure /km</small></div></div>
      <button type="button" class="rl-unlock" data-a="unlock"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28" class="rl-ring-bg"/><circle cx="32" cy="32" r="28" class="rl-ring"/></svg>${IC.lock}<span>Maintiens pour déverrouiller</span></button>
    </div>
  </div>`);
  const $ = (s) => node.querySelector(s);
  const close = openLayer(node, { sheet: false, label: 'Course en direct', guard: () => { if (mode === 'pre') quit(); } });
  OPEN = { node };

  const setMode = (m) => { mode = m; node.dataset.mode = m; requestAnimationFrame(fitPanel); };
  // le bouton « recentrer » se pose juste au-dessus du panneau des chiffres
  const fitPanel = () => { const p = node.querySelector('.rl-panel'); if (p) node.style.setProperty('--rl-ph', p.offsetHeight + 'px'); };
  window.addEventListener('resize', fitPanel);
  const msg = (t, kind = '') => { const m = $('#rlMsg'); m.textContent = t || ''; m.dataset.k = kind; };
  const persist = (force) => {
    const now = Date.now();
    if (!force && now - lastSave < 10000) return;
    lastSave = now;
    st.at = now;
    ctx.setLive(mode === 'pre' || mode === 'count' ? null : st);
  };

  // --- affichage
  function paint() {
    const now = Date.now(), L = liveStats(st, now);
    const lv = gpsLevel(L.acc, L.fixAge);
    const g = $('.rl-gps');
    g.dataset.lv = gpsErr ? 'none' : lv;
    g.lastChild.textContent = gpsErr === 'denied' ? 'Position refusée' : gpsErr ? 'GPS indisponible'
      : lv === 'good' ? 'GPS précis' : lv === 'ok' ? 'GPS correct' : lv === 'weak' ? 'Signal faible' : 'Recherche du GPS…';
    const T = fmtDur(L.elapsed), D = fmtKm(L.dist), Pc = fmtPace(L.pace), A = fmtPace(L.avgPace);
    $('#rlT').textContent = T; $('#rlD').textContent = D; $('#rlP').textContent = Pc; $('#rlA').textContent = A;
    $('#rlLT').textContent = T; $('#rlLD').textContent = D; $('#rlLP').textContent = Pc;
    return L;
  }
  let mapLater = 0;
  function paintMap(force) {
    if (!map || map.pending || !pref.map || node.querySelector('.rl-lock:not([hidden])')) return;
    const now = Date.now();
    if (!force && now - lastMap < 900) {
      // trop tôt : on redessinera juste après (la dernière position n'est jamais perdue)
      if (!mapLater) mapLater = setTimeout(() => { mapLater = 0; paintMap(true); }, 900 - (now - lastMap));
      return;
    }
    clearTimeout(mapLater); mapLater = 0;
    lastMap = now;
    const segs = [];
    const pts = st.pts.map((p, i) => { if (i && p[P.s] !== st.pts[i - 1][P.s]) segs.push(i); return { lat: p[P.lat], lng: p[P.lng] }; });
    map.setTrack(pts, segs);
    if (st.raw) map.setPos(st.raw, st.raw.acc);
  }

  // --- GPS
  function onFix(fix) {
    gpsErr = null;
    const r = addFix(st, fix);
    if (!firstFix) { firstFix = true; if (mode === 'pre') msg(''); }
    if (r === 'gap') msg(backgroundGps() ? 'Signal GPS retrouvé.' : 'Le GPS s’est arrêté écran verrouillé : on a relié ton trajet en ligne droite.', 'warn');
    if (mode === 'run') {
      const k = kmCrossed(st);
      if (k) announce(k);
      persist(false);
    }
    paint(); paintMap(false);
  }
  function onGpsError(code) {
    gpsErr = code;
    paint();
    if (code === 'denied') {
      msg(backgroundGps() ? 'Grind n’a pas accès à ta position : autorise-la dans les réglages.' : 'Grind n’a pas accès à ta position. Sur iPhone : Réglages › Confidentialité › Service de localisation › Safari (ou Grind), puis « Lorsque l’app est active ».', 'err');
      if (backgroundGps()) openLocationSettings();
    } else if (!firstFix) msg('Pas encore de signal. Mets-toi à découvert, loin des grands bâtiments.', 'warn');
  }
  function announce(k) {
    if (!pref.voice) return;
    const sp2 = splits(st.pts).filter((s) => s[0] === 1000);
    const last = sp2[k - 1] || sp2[sp2.length - 1];
    const L = liveStats(st, Date.now());
    say(`${k} kilomètre${k > 1 ? 's' : ''}. Temps : ${sayDur(L.elapsed)}.` + (last ? ` Dernier kilomètre : ${sayPace(last[1])}.` : ''));
  }
  stopGps = watchGps(onFix, onGpsError);

  // --- carte
  if (pref.map) startMap();
  function startMap() {
    if (map) return;
    map = { pending: true };
    mountMap($('.rl-map'), { live: true, dark: true }).then((m) => {
      if (!OPEN || OPEN.node !== node) { m.destroy(); return; }
      map = m; paintMap(true);
    }).catch(() => { map = null; });
  }

  // --- horloge
  tick = setInterval(() => { const L = paint(); if (mode === 'run') persist(false); if (mode === 'run' && L.fixAge > 30000 && firstFix) msg('Signal GPS perdu… on continue dès qu’il revient.', 'warn'); }, 1000);
  const onVis = () => { if (document.visibilityState === 'hidden' && (mode === 'run' || mode === 'pause')) persist(true); };
  document.addEventListener('visibilitychange', onVis);

  // --- démarrer (compte à rebours), pause, reprise, fin
  let countT = 0;
  function begin() {
    if (pref.voice) unlockVoice();
    keepAwake(true);
    if (REDUCED) { go(); return; }
    setMode('count');
    const c = $('.rl-count'), b = c.querySelector('b');
    c.hidden = false;
    let n = 3; b.textContent = n;
    countT = setInterval(() => { n--; if (n <= 0) go(); else { b.textContent = n; b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; } }, 900);
  }
  function go() {
    clearInterval(countT); $('.rl-count').hidden = true;
    startTrack(st, Date.now());
    setMode('run'); msg(firstFix ? '' : 'On attend le signal GPS : le temps tourne déjà.', firstFix ? '' : 'warn');
    if (pref.voice) say('C’est parti !');
    ctx.setPref({ ...ctx.pref(), sp: st.sp });
    persist(true); paint();
  }
  function pause() { pauseTrack(st, Date.now()); setMode('pause'); persist(true); paint(); if (pref.voice) say('Pause.'); }
  function resume() { if (pref.voice) unlockVoice(); resumeTrack(st, Date.now()); setMode('run'); msg(''); persist(true); paint(); if (pref.voice) say('On repart.'); }
  function finish() {
    finishTrack(st, Date.now());
    ctx.setLive(st);
    teardown();
    close();
    const run = packRun(st, { weight: ctx.weight(), name: runTitle(st.start, sportName(st.sp)) });
    openRun(ctx, run, { fresh: true });
  }
  function teardown() {
    clearInterval(tick); clearInterval(countT); clearTimeout(mapLater);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('resize', fitPanel);
    if (stopGps) stopGps();
    keepAwake(false);
    if (map && map.destroy) map.destroy();
    OPEN = null;
  }
  function quit() { teardown(); ctx.setLive(null); close(); }

  // --- verrou de poche
  let holdT = 0;
  const lockEl = $('.rl-lock'), ring = lockEl.querySelector('.rl-ring');
  function lockOn() { lockEl.hidden = false; }
  function holdStart(e) {
    e.preventDefault();
    lockEl.classList.add('hold');
    holdT = setTimeout(() => { lockEl.hidden = true; lockEl.classList.remove('hold'); paintMap(true); }, 900);
  }
  function holdEnd() { clearTimeout(holdT); lockEl.classList.remove('hold'); }
  const ub = lockEl.querySelector('.rl-unlock');
  ub.addEventListener('pointerdown', holdStart);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => ub.addEventListener(t, holdEnd));
  void ring;

  node.addEventListener('click', (e) => {
    const chip = e.target.closest('.rl-chip');
    if (chip && mode === 'pre') {
      st.sp = chip.dataset.sp;
      node.querySelectorAll('.rl-chip').forEach((c) => c.setAttribute('aria-checked', String(c === chip)));
      return;
    }
    if (!e.target.closest('.rl-count:not([hidden])') && !e.target.closest('[data-a]')) return;
    if (e.target.closest('.rl-count')) { if (mode === 'count') go(); return; }
    const a = e.target.closest('[data-a]').dataset.a;
    if (a === 'close') { if (mode === 'pre') quit(); }
    else if (a === 'start') begin();
    else if (a === 'pause') pause();
    else if (a === 'resume') resume();
    else if (a === 'finish') {
      if (st.dist < 50) {
        ask({ title: 'Terminer sans enregistrer ?', text: 'Moins de 50 m parcourus : il n’y a rien à garder.', ok: 'Terminer', danger: true })
          .then((ok) => { if (ok) quit(); });
      } else finish();
    }
    else if (a === 'lock') lockOn();
    else if (a === 'center') { if (map && map.recenter) map.recenter(); }
    else if (a === 'voice') {
      pref.voice = !pref.voice; node.dataset.voice = pref.voice ? 1 : 0;
      e.target.closest('[data-a]').setAttribute('aria-pressed', String(pref.voice));
      ctx.setPref({ ...ctx.pref(), voice: pref.voice });
      if (pref.voice) { unlockVoice(); toast('Annonces à chaque kilomètre'); } else toast('Annonces coupées');
    } else if (a === 'map') {
      pref.map = !pref.map; node.dataset.map = pref.map ? 1 : 0;
      e.target.closest('[data-a]').setAttribute('aria-pressed', String(pref.map));
      ctx.setPref({ ...ctx.pref(), map: pref.map });
      if (pref.map) { if (!map) startMap(); else { map.resize && map.resize(); paintMap(true); } }
    }
  });

  if (!voiceSupported()) node.querySelector('[data-a="voice"]').hidden = true;
  if (saved) {
    msg(st.status === 'pause' ? 'Course en pause : reprends quand tu veux, ou termine-la.' : '', 'warn');
    if (st.status === 'run') keepAwake(true);
  } else if (!awakeSupported() && !backgroundGps()) msg('Garde l’écran allumé pendant la course : le GPS s’arrête quand il se verrouille.', 'warn');
  paint();
  requestAnimationFrame(fitPanel);
}

// ---------------------------------------------------------------- fiche d'une course
export function openRun(ctx, run, { fresh = false } = {}) {
  const others = ctx.runs();
  // records : battus par cette course (nouvelle) ou qu'elle détient encore (déjà enregistrée)
  const held = records(others);
  const prs = fresh ? newRecords(run, others) : Object.keys(held).filter((k) => held[k].id === run.id);
  const pace = run.dist >= 50 && run.mov ? run.mov / (run.dist / 1000) : null;
  const spName = sportName(run.sp);
  const sps = run.splits || [];
  const full = sps.filter((s) => s[0] >= 1000);
  const fast = full.length ? Math.min(...full.map((s) => s[1])) : 0, slow = full.length ? Math.max(...full.map((s) => s[1])) : 0;
  const splitRows = sps.map((s, i) => {
    const sp = s[0] > 0 ? s[1] / (s[0] / 1000) : 0;
    const w = slow > fast ? 40 + 60 * ((slow - s[1] / (s[0] / 1000)) / (slow - fast)) : 100;
    const kmLabel = s[0] >= 1000 ? String(i + 1) : fmtKm(s[0], 2).replace(/^0/, '0');
    return `<div class="rs-sp${full.length > 1 && s[0] >= 1000 && s[1] === fast ? ' best' : ''}"><span class="k num">${kmLabel}</span><span class="v num">${fmtPace(sp)}</span><span class="bar"><i style="width:${Math.max(8, Math.min(100, w)).toFixed(0)}%"></i></span><span class="g num">${s[2] ? (s[2] > 0 ? '+' : '') + s[2] + ' m' : ''}</span></div>`;
  }).join('');
  const bests = EFFORTS.filter((ef) => run.best && run.best[ef.k]).map((ef) => {
    const isPr = prs.includes(ef.k);
    return `<div class="rs-be${isPr ? ' pr' : ''}"><span class="k">${ef.n}</span><span class="v num">${fmtDur(run.best[ef.k])}</span><span class="p num">${fmtPace((run.best[ef.k] / ef.d) * 1000)} /km</span>${isPr ? '<span class="tag">Record</span>' : ''}</div>`;
  }).join('');
  const prLine = fresh && prs.length ? `<div class="rs-prs">${IC.medal}<span>${prs.length === 1 ? 'Nouveau record' : prs.length + ' nouveaux records'} : ${prs.map((k) => k === 'longest' ? 'plus longue course' : (EFFORTS.find((e) => e.k === k) || {}).n).join(', ')}</span></div>` : '';
  const stat = (k, v, u = '') => `<div class="rs-st"><small>${k}</small><b class="num">${esc(v)}${u ? '<i>' + u + '</i>' : ''}</b></div>`;
  const src = run.src === 'montre' ? `Importée depuis ${run.dev ? esc(run.dev) : 'ta montre'} (Apple Santé)` : 'Enregistrée avec le GPS du téléphone';

  const node = el(`<div class="rs">
    <header class="rs-hd">
      ${fresh ? '' : `<button type="button" class="vh-back" data-a="close" aria-label="Retour">${IC.back}</button>`}
      <div class="rs-hd-t"><p class="rs-when" tabindex="-1" data-autofocus>${esc(fmtWhen(run.start))} · ${esc(spName)}</p>
      <input class="rs-name" id="rsName" data-noguard value="${esc(run.name || runTitle(run.start, spName))}" maxlength="60" aria-label="Nom de la course" enterkeyhint="done"></div>
    </header>
    <div class="rs-map" aria-hidden="true"></div>
    ${fresh ? `<p class="rs-bravo">${run.dist >= 1000 ? 'Bien joué ! ' : ''}${esc(fmtKm(run.dist))} km en ${esc(fmtDur(run.mov))}.</p>` : ''}
    ${prLine}
    <div class="rs-stats">
      ${stat('Distance', fmtKm(run.dist), 'km')}
      ${stat('Allure moyenne', fmtPace(pace), '/km')}
      ${stat('Temps en mouvement', fmtDur(run.mov))}
      ${stat('Dénivelé +', String(run.gain || 0), 'm')}
      ${stat('Calories', String(run.kcal || 0), 'kcal')}
      ${run.hr && run.hr.avg ? stat('Cardio moyen', String(run.hr.avg), 'bpm') : stat('Temps total', fmtDur(run.el))}
    </div>
    ${sps.length ? `<h2 class="grp-t">Splits<span class="grp-m">allure /km</span></h2><div class="rs-splits">${splitRows}</div>` : ''}
    ${bests ? `<h2 class="grp-t">Meilleurs efforts</h2><div class="rs-bests">${bests}</div>` : ''}
    <p class="rs-src">${src}${run.hr && run.hr.max ? ' · cardio max ' + run.hr.max + ' bpm' : ''}</p>
    <div class="rs-act">
      ${fresh ? `<button type="button" class="tr-btn" data-a="save"${run.dist < 50 ? ' disabled' : ''}>Enregistrer la course</button>` : ''}
      <button type="button" class="tr-btn ghost danger" data-a="del">${fresh ? 'Supprimer' : 'Supprimer la course'}</button>
    </div>
  </div>`);
  const $ = (s) => node.querySelector(s);
  let map = null, done = false;
  const close = openLayer(node, { sheet: false, label: run.name || 'Course', guard: fresh ? () => {} : null, onClose: () => { if (map) map.destroy(); } });
  const { pts, segs } = unpackPath(run);
  requestAnimationFrame(() => mountMap($('.rs-map'), { live: false }).then((m) => { map = m; m.showRun(pts, segs); }).catch(() => {}));

  const name = () => ($('#rsName').value || '').trim().slice(0, 60) || runTitle(run.start, spName);
  if (!fresh) {
    $('#rsName').addEventListener('change', () => { const n = name(); if (n !== run.name) { run.name = n; ctx.saveRun(run, { edit: true }); } });
  }
  $('#rsName').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
  node.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (!b || done) return;
    const a = b.dataset.a;
    if (a === 'close') close();
    else if (a === 'save') {
      done = true;
      run.name = name();
      const res = ctx.saveRun(run, { fresh: true }) || {};
      ctx.setLive(null);
      close();
      toast('Course enregistrée' + (res.kcal ? ' · +' + res.kcal + ' kcal sur ton objectif du jour' : ''));
    } else if (a === 'del') {
      ask({ title: fresh ? 'Supprimer cette course ?' : 'Supprimer « ' + name() + ' » ?', text: 'Son tracé et ses chiffres seront effacés.', ok: 'Supprimer', danger: true }).then((ok) => {
        if (!ok) return;
        done = true;
        if (fresh) ctx.setLive(null); else ctx.deleteRun(run.id);
        close();
        toast('Course supprimée');
      });
    }
  });
}

// Petite phrase pour l'accueil ou Sports : « Dernière course : 5,23 km, mardi »
export function lastRunLine(runs) {
  const r = runs[0];
  if (!r) return '';
  const d = new Date(r.start), today = new Date();
  const same = (a, b) => a.toDateString() === b.toDateString();
  const y = new Date(today); y.setDate(y.getDate() - 1);
  const when = same(d, today) ? 'aujourd’hui' : same(d, y) ? 'hier' : d.toLocaleDateString('fr-FR', { weekday: 'long' });
  return 'Dernière sortie : ' + fmtKm(r.dist) + ' km, ' + when;
}
