// ===== Thème (sombre, clair, automatique) et « Mon univers » : la voiture =====
// Thème : sombre par défaut ; le clair garde les cerisiers. Le choix est sur ce téléphone (localStorage,
// lu avant le premier affichage par index.html). En sombre, chaque partie a son décor (salon, cuisine,
// chambre, rooftop, vestiaire : styles/sombre.css) et la cuisine et la salle restent de nuit.
// Mon univers : on est dans la voiture, on choisit où aller, elle démarre et nous dépose (1,6 s,
// raccourci si les animations sont réduites ; un toucher pendant le trajet arrive tout de suite).

const UV_DESTS = [
  ['salon', 'Salon', 'Accueil', 'home'],
  ['salle', 'Salle de sport', 'Entraînement', 'training'],
  ['cuisine', 'Cuisine', 'Repas', 'nutrition'],
  ['chambre', 'Chambre', 'Corps', 'body'],
  ['rooftop', 'Rooftop', 'Rangs', 'progress'],
  ['vestiaire', 'Vestiaire', 'Profil', 'profile'],
];
const UV = { t: [], raf: 0, going: null };

// ---- le thème ----
function themePref() { try { return localStorage.getItem('grind:theme') || 'dark'; } catch (e) { return 'dark'; } }
function themeNow() {
  const p = themePref();
  if (p !== 'auto') return p;
  return window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}
function themeApply() {
  const t = themeNow(), root = document.documentElement;
  root.setAttribute('data-theme', t);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t === 'dark' ? '#17151D' : '#FCFBFE');
  KIT.setForcedMoment(t === 'dark' ? 'nuit' : null);
  try { renderKitchen(); } catch (e) { /* pas encore prête */ }
  try { renderGym(); } catch (e) { /* pas encore prête */ }
  const p = themePref();
  document.querySelectorAll('#pfTheme [data-theme]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.theme === p)));
}
document.getElementById('pfTheme').addEventListener('click', e => {
  const b = e.target.closest('[data-theme]'); if (!b) return;
  try { localStorage.setItem('grind:theme', b.dataset.theme); } catch (err) { /* navigation privée */ }
  themeApply();
});
if (window.matchMedia) { try { matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (themePref() === 'auto') themeApply(); }); } catch (e) { /* vieux navigateur */ } }
themeApply();

// ---- la voiture ----
function uvBuild() {
  const box = document.getElementById('uv'); if (!box || box.dataset.built) return;
  box.dataset.built = '1';
  box.innerHTML = '<div class="uv-frame">'
    + '<div class="uv-road" aria-hidden="true"></div><div class="uv-streaks" aria-hidden="true"></div>'
    + '<div class="uv-car" aria-hidden="true"></div>'
    + '<div class="uv-speed" aria-hidden="true"><b id="uvSpeed">0</b><span>km/h</span></div>'
    + '<div class="uv-screen" aria-hidden="true"><span>Destination</span><b id="uvScreen">À toi de choisir</b></div>'
    + '<div class="uv-ui"><p class="uv-k">Mon univers</p><h1 class="uv-t" tabindex="-1">Où on va ?</h1>'
    + '<div class="uv-dests">' + UV_DESTS.map(([id, l, sub]) => '<button type="button" class="uv-d" data-to="' + id + '"><i class="uv-th uv-th-' + id + '"></i><b>' + l + '</b><span>' + sub + '</span></button>').join('') + '</div></div>'
    + '</div><div class="uv-fade" aria-hidden="true"></div>';
  box.addEventListener('click', e => {
    if (UV.going) { uvArrive(); return; }
    const b = e.target.closest('[data-to]'); if (b) uvGo(b.dataset.to);
  });
}
function uvReset() {
  UV.t.forEach(clearTimeout); UV.t = []; cancelAnimationFrame(UV.raf);
  const box = document.getElementById('uv'); if (!box) return;
  box.removeAttribute('data-state');
  const sp = document.getElementById('uvSpeed'); if (sp) sp.textContent = '0';
  const sc = document.getElementById('uvScreen'); if (sc) sc.textContent = 'À toi de choisir';
}
function uvGo(id) {
  const d = UV_DESTS.find(x => x[0] === id); if (!d) return;
  const box = document.getElementById('uv');
  UV.going = d;
  document.getElementById('uvScreen').textContent = d[1];
  if (navigator.vibrate) try { navigator.vibrate(18); } catch (e) { /* rien */ }
  const quick = REDUCED;
  box.setAttribute('data-state', quick ? 'quick' : 'go');
  if (!quick) {
    const t0 = performance.now(), sp = document.getElementById('uvSpeed');
    const tick = now => {
      const k = Math.min(1, (now - t0) / 1300);
      sp.textContent = String(Math.round(110 * k * k));
      if (k < 1 && UV.going) UV.raf = requestAnimationFrame(tick);
    };
    UV.raf = requestAnimationFrame(tick);
  }
  UV.t.push(setTimeout(uvArrive, quick ? 260 : 1600));
}
function uvArrive() {
  const d = UV.going; if (!d) return;
  UV.going = null;
  showView(d[3]);
  setTimeout(uvReset, 50);
}
const _showViewUv = showView;
showView = function (v, sub, focus) {
  if (v === 'univers') { uvBuild(); uvReset(); }
  return _showViewUv(v, sub, focus);
};
document.getElementById('uvBtn').onclick = () => { if (WHEEL && WHEEL.isOpen()) WHEEL.close(); showView('univers'); };
