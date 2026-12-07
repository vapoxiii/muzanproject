// ===== Training : la salle =====
// L'entrée de Training se passe dans une salle de sport dont l'ambiance suit le soleil (jour, coucher de
// soleil, nuit : src/nutrition/kitchen.js, sous le nom KIT), comme la cuisine de la Nutrition.
// L'horloge donne l'heure du téléphone et ouvre le chrono ; le tableau montre l'objectif de la semaine et
// le dernier record, et ouvre « Objectifs et records » ; le rack ouvre le programme ; le banc lance la
// séance au centre (comme le bouton) ; le sac ouvre les autres sports. Ren se tient dans la salle, sa pose
// est choisie par 11-jour.js. Rien de nouveau n'est enregistré.
const SL = { t: null, clk: null, built: false, sig: '' };

// ---- l'horloge : quatre chiffres en sept segments, posés sur l'écran dessiné (coordonnées de l'image) ----
const SL_DIG = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
function slSegs(W, H, t, g) {
  const h = H / 2, u = t / 2;
  const hor = (y, x0, x1) => [[x0, y], [x0 + u, y - u], [x1 - u, y - u], [x1, y], [x1 - u, y + u], [x0 + u, y + u]];
  const ver = (x, y0, y1) => [[x, y0], [x + u, y0 + u], [x + u, y1 - u], [x, y1], [x - u, y1 - u], [x - u, y0 + u]];
  return {
    a: hor(u, u + g, W - u - g), g: hor(h, u + g, W - u - g), d: hor(H - u, u + g, W - u - g),
    f: ver(u, u + g, h - g), b: ver(W - u, u + g, h - g), e: ver(u, h + g, H - u - g), c: ver(W - u, h + g, H - u - g),
  };
}
function slBuildClock() {
  const g = document.getElementById('slTime'); if (!g || SL.built) return;
  const seg = slSegs(17, 34, 3.6, 0.7), pts = (p) => p.map((q) => q[0].toFixed(2) + ',' + q[1].toFixed(2)).join(' ');
  let h = '';
  [0, 21, 48, 69].forEach((x, i) => {
    h += '<g data-i="' + i + '" transform="translate(' + x + ' 0)">' + Object.keys(seg).map((k) => '<polygon data-s="' + k + '" points="' + pts(seg[k]) + '"/>').join('') + '</g>';
  });
  h += '<circle class="col" cx="43.4" cy="11" r="2.1"/><circle class="col" cx="42.6" cy="23" r="2.1"/>';
  g.innerHTML = h;
  SL.built = true;
}
function slSetTime(d) {
  const g = document.getElementById('slTime'); if (!g) return;
  slBuildClock();
  const hh = d.getHours(), mm = d.getMinutes();
  const ds = [hh >= 10 ? Math.floor(hh / 10) : -1, hh % 10, Math.floor(mm / 10), mm % 10];   // pas de zéro devant l'heure
  g.querySelectorAll('g[data-i]').forEach((dg, i) => {
    const on = ds[i] < 0 ? '' : SL_DIG[ds[i]];
    dg.querySelectorAll('polygon').forEach((p) => p.classList.toggle('on', on.includes(p.dataset.s)));
  });
  g.setAttribute('data-time', String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'));
  const b = document.getElementById('slClock');
  if (b) b.setAttribute('aria-label', 'L’horloge, ' + hh + ' h ' + String(mm).padStart(2, '0') + ' : chrono et minuteur');
}
// l'heure change à la minute pile, tant que la salle est à l'écran
function slTick() {
  clearTimeout(SL.clk); SL.clk = null;
  const now = new Date(); slSetTime(now);
  const hub = document.getElementById('trHub');
  if (document.hidden || curView !== 'training' || !hub || hub.hidden) return;
  SL.clk = setTimeout(slTick, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50);
}

// ---- le tableau : l'objectif de la semaine, le dernier record ----
function slWeek() {
  const main = tdMain(), n = main.filter(tdDone).length;
  return { n: n, N: main.length };
}
// les records des exercices du programme : la meilleure série de chacun, la plus récente d'abord
function slRecords() {
  const weeks = lgWeeks(), seen = new Set(), out = [];
  state.prog.s.forEach((s) => {
    if (s.gone) return;
    s.ex.forEach((e) => {
      if (!e.x || seen.has(e.x)) return; seen.add(e.x);
      const b = TR.bestSet(e.x, e.mode, weeks); if (!b) return;
      out.push({ x: e.x, n: e.n || TR.exName(e, PROGRAM), mode: e.mode, s: b.s, d: b.d });
    });
  });
  return out.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
}
// un nom trop long pour le tableau : coupé au dernier mot qui tient
function slCut(t, n) {
  t = String(t || ''); if (t.length <= n) return t;
  const c = t.slice(0, n - 1), i = c.lastIndexOf(' ');
  return (i > n * 0.5 ? c.slice(0, i) : c).trimEnd() + '…';
}
function slBoardSvg() {
  const w = slWeek(), recs = slRecords(), r = recs[0];
  let h = '';
  if (!w.N) {
    h += '<text class="h" x="20" y="44">Ton programme</text><text class="u" x="20" y="92">est à construire</text>';
  } else {
    h += '<text class="h" x="20" y="40">Cette semaine</text>';
    h += '<text x="18" y="100"><tspan class="n">' + w.n + '/' + w.N + '</tspan><tspan class="u" dx="10">' + (w.N > 1 ? 'séances' : 'séance') + '</tspan></text>';
    // une case par séance, cochée quand elle est faite (jusqu'à cinq ; au-delà, le compte suffit)
    if (w.N <= 5) tdMain().forEach((s, i) => {
      const x = 196 + i * 27, y = 74 + i * 0.6, j = [0.8, -0.6, 0.4, -0.9, 0.6][i];
      h += '<path class="ok bx" d="M' + x + ' ' + (y + j) + 'l20 ' + (-j * 0.5) + ' ' + (j * 0.4) + ' 20 -20 ' + (j * 0.5) + 'z"/>';
      if (tdDone(s)) h += '<path class="ok" d="M' + (x + 3) + ' ' + (y + 9) + 'l6 8 13-19"/>';
    });
  }
  if (r) {
    h += '<text class="h" x="20" y="146">Record</text>';
    h += '<text class="t" x="20" y="176">' + esc(slCut(r.n, 21)) + '</text>';
    h += '<text class="t" x="20" y="206">' + esc(TR.fmtSets(r.mode, [r.s])) + '</text>';
  }
  return { h: h, label: (w.N ? w.n + ' séance' + (w.n > 1 ? 's' : '') + ' sur ' + w.N + ' cette semaine' : 'programme à construire') + (r ? '. Dernier record : ' + r.n + ', ' + TR.fmtSets(r.mode, [r.s]) : '') };
}

// ---- la salle à l'écran : l'ambiance, l'heure, le tableau ----
function renderGym() {
  const hub = document.getElementById('trHub'), img = document.getElementById('slImg'); if (!hub || !img || !state) return;
  const now = new Date(), k = KIT.gymFor(now);
  hub.setAttribute('data-moment', k.moment); hub.setAttribute('data-ambiance', k.ambiance);
  if (img.getAttribute('src') !== k.src) img.src = k.src;
  // mise à jour pile au prochain changement d'ambiance (au plus tard dans 6 h)
  clearTimeout(SL.t);
  const nx = KIT.nextChange(now); SL.t = setTimeout(renderGym, nx ? Math.min(nx.getTime() - now.getTime() + 1000, 6 * 3600e3) : 6 * 3600e3);
  // le tableau et l'heure : seulement quand la salle est à l'écran (pas pendant une séance ouverte)
  if (curView !== 'training' || hub.hidden) { clearTimeout(SL.clk); SL.clk = null; return; }
  const b = slBoardSvg(), wb = document.getElementById('slWb');
  if (wb && b.h !== SL.sig) { wb.innerHTML = b.h; SL.sig = b.h; }
  document.getElementById('slBoard').setAttribute('aria-label', 'Le tableau, ' + b.label + ' : objectifs et records');
  slTick();
}

// ---- le banc : la séance au centre, comme le bouton ----
function slBench(id, pr) {
  const go = document.getElementById('slGo'), bench = document.getElementById('slBench'); if (!go || !bench) return;
  const c = tdCta(id, pr), s = !tdResting(pr) && tdById(id);
  go.hidden = !s;
  if (s) go.innerHTML = (c.icon ? TD_IC.play.replace('width="18" height="18"', 'width="12" height="12"') : '') + '<span>' + esc(s.name) + '</span>';
  bench.setAttribute('aria-label', 'Le banc : ' + c.t + (s ? ', ' + s.name : ''));
}
const _tdSetCtaSL = tdSetCta;
tdSetCta = function (id, pr) { _tdSetCtaSL(id, pr); try { slBench(id, pr); } catch (e) { console.error(e); } };

// ---- « Objectifs et records » : la semaine, le rang, les records ----
function openBoardSheet() {
  const w = slWeek(), main = tdMain(), recs = slRecords().slice(0, 8);
  const xp = totalXP(), ri = rankIdx(xp), rk = RANKS[ri][0], nr = RANKS[ri + 1];
  const pct = nr ? Math.max(2, (xp - RANKS[ri][1]) / (nr[1] - RANKS[ri][1]) * 100) : 100;
  const ses = main.map((s) => {
    const st = tdStatus(s), done = st.k === 'done';
    return '<li class="' + (done ? 'on' : '') + '"><i aria-hidden="true">' + (done ? TD_IC.check : '') + '</i><b>' + esc(s.name) + '</b><small>' + esc(st.t) + '</small></li>';
  }).join('');
  const rec = recs.length
    ? '<ol class="wb-rec">' + recs.map((r) => '<li><span><b>' + esc(r.n) + '</b>' + (r.d ? '<small>' + esc(TR.fmtDateShort(r.d)) + '</small>' : '') + '</span><em>' + esc(TR.fmtSets(r.mode, [r.s])) + '</em></li>').join('') + '</ol>'
    : '<p class="wb-empty">Note tes séries pendant tes séances : la meilleure de chaque exercice s’écrit ici.</p>';
  const node = document.createElement('div'); node.className = 'sheet wb-sheet';
  node.innerHTML = '<div class="sheeth"><span class="st">Objectifs et records</span><button type="button" aria-label="Fermer" data-k="x">✕</button></div>' +
    '<section class="wb-sec"><h3 class="wb-k">Cette semaine</h3>' +
      (w.N ? '<p class="wb-big"><b class="num">' + w.n + '</b> séance' + (w.n > 1 ? 's' : '') + ' sur ' + w.N + (w.n >= w.N ? ' : semaine bouclée' : '') + '</p><ul class="wb-ses">' + ses + '</ul>'
        : '<p class="wb-empty">Ton programme est vide.</p>') +
      '<button type="button" class="wb-more" data-k="sem">Voir la semaine</button></section>' +
    '<section class="wb-sec"><h3 class="wb-k">Ton rang</h3>' +
      '<div class="wb-rk"><b class="wb-rl' + (rk === 'SS' ? ' ss' : '') + '">' + rk + '</b><span><b>Rang ' + rk + ' · ' + esc(RANK_T[rk][1]) + '</b><small>' + (nr ? 'Vers le rang ' + nr[0] + ' : ' + nf(nr[1] - xp) + ' XP restants' : 'Rang maximal atteint') + '</small></span></div>' +
      '<span class="bar wb-bar"><i style="width:' + pct.toFixed(1) + '%"></i></span>' +
      '<button type="button" class="wb-more" data-k="rang">Voir mon rang</button></section>' +
    '<section class="wb-sec"><h3 class="wb-k">Tes records</h3><p class="wb-sub">Ta meilleure série pour chaque exercice du programme</p>' + rec + '</section>';
  const close = TRUI.openLayer(node, { label: 'Objectifs et records' });
  node.addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    close();
    if (b.dataset.k === 'sem') showView('progress', 'semaines');
    else if (b.dataset.k === 'rang') showView('progress', 'rang');
  });
}

// ---- les zones à toucher ----
document.getElementById('slClock').onclick = () => chrOpen();
document.getElementById('slBoard').onclick = openBoardSheet;
document.getElementById('slRack').onclick = () => openProgramEditor();
document.getElementById('slBench').onclick = () => tdStart();
document.getElementById('slBag').onclick = () => showView('sports');

// Branchement : chaque rendu de l'entrée met la salle à jour ; en arrivant dans Training, l'heure a pu
// changer ; l'horloge s'arrête quand l'app passe en arrière-plan et repart au retour.
const _tdRenderSL = tdRender;
tdRender = function () { _tdRenderSL(); try { renderGym(); } catch (e) { console.error(e); } };
const _svSL = showView;
showView = function () { const r = _svSL.apply(this, arguments); try { renderGym(); } catch (e) { console.error(e); } return r; };
document.addEventListener('visibilitychange', () => { try { if (document.hidden) { clearTimeout(SL.clk); SL.clk = null; } else renderGym(); } catch (e) {} });
try { renderGym(); } catch (e) { console.error(e); }
