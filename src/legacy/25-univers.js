// ===== Thème (sombre, clair, automatique) et « Mon univers » : la voiture =====
// Thème : sombre par défaut ; le clair garde les cerisiers. Le choix est sur ce téléphone (localStorage,
// lu avant le premier affichage par index.html). En sombre, chaque partie a son décor (salon, cuisine,
// chambre, rooftop, vestiaire : styles/sombre.css) et la cuisine et la salle restent de nuit.
// Mon univers (styles/univers.css) : on est au volant, de nuit. Deux panneaux au-dessus de la route,
// la Maison et la Salle de sport. On en touche un : la voiture passe en D, accélère et prend la sortie
// (1,6 s la première fois, 0,8 s ensuite, raccourci si les animations sont réduites ; un toucher pendant le
// trajet arrive tout de suite). Mon univers reprend sur la dernière scène (lot 4, étape 4).
// La Maison s'ouvre en coupe, du rooftop à la cuisine : on touche la pièce et on y entre.
// La Salle de sport s'ouvre toujours sur le vestiaire (ton perso, ton profil), puis la porte mène à la salle.

const UV_PLACES = {
  maison: { name: 'Maison', sub: 'Salon, cuisine, chambre, rooftop', side: 'l', scene: 'house' },
  salle: { name: 'Salle de sport', sub: 'Vestiaire, puis la salle', side: 'r', scene: 'gym' },
};
// la maison en coupe, du toit au rez-de-chaussée : [pièce, nom, ce qu'on y trouve, partie de l'app]
const UV_ROOMS = [
  ['rooftop', 'Rooftop', 'Rangs et récompenses', 'progress'],
  ['chambre', 'Chambre', 'Corps : mesures et photos', 'body'],
  ['salon', 'Salon', 'Accueil', 'home'],
  ['cuisine', 'Cuisine', 'Repas', 'nutrition'],
];
const UV = { t: [], raf: 0, going: null, busy: false };
// (lot 4, étape 4) Mon univers reprend là où on l'a laissé : la voiture, la maison ou le vestiaire, même
// après une relance (clé ui:uv, sur ce téléphone). Le premier trajet prend son temps (1,6 s) ; les suivants
// sont raccourcis (0,8 s). Un toucher pendant le trajet arrive tout de suite, comme avant.
const UV_TRIP = 1600, UV_TRIP_FAST = 800;
function uvMem() { try { const m = JSON.parse(sget('ui:uv') || '{}'); return m && typeof m === 'object' ? m : {}; } catch (e) { return {}; } }
function uvKeep(patch) { try { sset('ui:uv', JSON.stringify(Object.assign(uvMem(), patch))); } catch (e) { /* rien */ } }
const UV_SVG = (d, w) => '<svg viewBox="0 0 24 24" width="' + (w || 18) + '" height="' + (w || 18) + '" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
const UV_ICON = {
  l: UV_SVG('<path d="M17 17 7.5 7.5M7 15V7h8"/>'),
  r: UV_SVG('<path d="M7 17l9.5-9.5M9 7h8v8"/>'),
  back: UV_SVG('<path d="M14.5 5.5 8 12l6.5 6.5"/>'),
  go: UV_SVG('<path d="M9.5 5.5 16 12l-6.5 6.5"/>', 16),
  door: UV_SVG('<path d="M5.5 21V4.2a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1V21M3 21h18"/><path d="M15.2 12.3v.2"/>', 20),
  me: UV_SVG('<circle cx="12" cy="8.2" r="3.6"/><path d="M5 20c1.1-3.6 3.9-5.6 7-5.6s5.9 2 7 5.6"/>'),
  perso: UV_SVG('<path d="M12 3.5l1.9 4.6 4.9.4-3.7 3.2 1.1 4.8L12 13.9l-4.2 2.6 1.1-4.8-3.7-3.2 4.9-.4z"/>'),
};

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

// ---- la voiture, la maison, le vestiaire ----
function uvBuild() {
  const box = document.getElementById('uv'); if (!box || box.dataset.built) return;
  box.dataset.built = '1';
  const sign = id => {
    const p = UV_PLACES[id];
    return '<button type="button" class="uv-sign" data-to="' + id + '" aria-label="' + p.name + ' : ' + p.sub.toLowerCase() + '">'
      + '<span class="uv-sg-pic" aria-hidden="true"></span>'
      + '<span class="uv-sg-arw" aria-hidden="true">' + UV_ICON[p.side] + '</span>'
      + '<b>' + p.name + '</b><small>' + p.sub + '</small></button>';
  };
  const head = (kicker, title, id) => '<header class="uv-sh">'
    + '<button type="button" class="uv-back" data-uv="car">' + UV_ICON.back + '<span>Voiture</span></button>'
    + '<div class="uv-sh-t"><p class="uv-k">' + kicker + '</p><h1 class="uv-st" id="' + id + '" tabindex="-1">' + title + '</h1></div></header>';
  box.innerHTML = '<div class="uv-cockpit" id="uvCar">'
    + '<div class="uv-road" aria-hidden="true"></div><div class="uv-streaks" aria-hidden="true"></div><div class="uv-flash" aria-hidden="true"></div><div class="uv-glass" aria-hidden="true"></div>'
    + '<div class="uv-car" aria-hidden="true"></div>'
    + '<div class="uv-cluster" aria-hidden="true"><span class="uv-gear"><i data-g="P">P</i><i>R</i><i>N</i><i data-g="D">D</i></span>'
    + '<b id="uvSpeed">0</b><small>km/h</small></div>'
    + '<div class="uv-hud"><p class="uv-k">Mon univers</p><h1 class="uv-t" id="uvCarT" tabindex="-1">Où on va ?</h1></div>'
    + '<div class="uv-signs">' + sign('maison') + sign('salle') + '</div>'
    + '</div>'
    // la maison en coupe
    + '<section class="uv-scene uv-house" id="uvHouse" aria-labelledby="uvHouseT" hidden>' + head('Maison', 'Quelle pièce ?', 'uvHouseT')
    + '<div class="uv-bldg">' + UV_ROOMS.map(([id, n, s, v]) => '<button type="button" class="uv-floor uv-f-' + id + '" data-room="' + v + '">'
      + '<span class="uv-fl-t"><b>' + n + '</b><small>' + s + '</small></span><span class="uv-fl-go" aria-hidden="true">' + UV_ICON.go + '</span></button>').join('')
    + '</div></section>'
    // le vestiaire de la salle
    + '<section class="uv-scene uv-gym" id="uvGym" aria-labelledby="uvGymT" hidden>'
    + '<div class="uv-vest" aria-hidden="true"><i class="uv-door"></i></div>'
    + head('Salle de sport', 'Vestiaire', 'uvGymT')
    + '<button type="button" class="uv-door-tag" data-gym="in" tabindex="-1" aria-hidden="true">La salle' + UV_ICON.go + '</button>'
    + '<figure class="uv-me" id="uvMe"></figure>'
    + '<div class="uv-acts"><button type="button" class="uv-cta" data-gym="in">' + UV_ICON.door + '<span>Entrer dans la salle</span></button>'
    + '<div class="uv-acts2"><button type="button" class="uv-sec" data-gym="profil">' + UV_ICON.me + '<span>Profil</span></button>'
    + '<button type="button" class="uv-sec" data-gym="perso" id="uvPersoB">' + UV_ICON.perso + '<span>Ton perso</span></button></div></div>'
    + '</section>'
    + '<div class="uv-fade" aria-hidden="true"></div>';
  box.addEventListener('click', uvClick);
}
function uvClick(e) {
  if (UV.going) { uvArrive(); return; }
  if (UV.busy) return;
  const t = e.target.closest('[data-to], [data-uv], [data-room], [data-gym]'); if (!t) return;
  if (t.dataset.to) uvGo(t.dataset.to);
  else if (t.dataset.uv === 'car') { uvScene('car'); uvFocus('uvCarT'); }
  else if (t.dataset.room) uvRoom(t);
  else if (t.dataset.gym === 'in') uvEnterGym();
  else if (t.dataset.gym === 'profil') showView('profile', null, true);
  else if (t.dataset.gym === 'perso') persoOpen({ from: 'univers', onClose: uvPaintMe });
}
function uvFocus(id) { const t = document.getElementById(id); if (t) try { t.focus({ preventScroll: true }); } catch (e) { /* rien */ } }
// une scène à la fois : la voiture, la maison ou le vestiaire
function uvScene(name, keep) {
  const box = document.getElementById('uv'); if (!box) return;
  box.setAttribute('data-scene', name);
  if (keep !== false) uvKeep({ scene: name });
  document.getElementById('uvCar').hidden = name !== 'car';
  document.getElementById('uvHouse').hidden = name !== 'house';
  document.getElementById('uvGym').hidden = name !== 'gym';
  if (name === 'gym') uvPaintMe();
}
// le perso au vestiaire : le dessin s'il existe, sinon sa place qui l'attend
function uvPaintMe() {
  const fig = document.getElementById('uvMe'); if (!fig) return;
  const img = sget('perso:img');
  fig.classList.toggle('none', !img);
  if (img) {
    const im = new Image(); im.alt = 'Ton personnage'; im.decoding = 'async'; im.src = img;
    fig.replaceChildren(im);
  } else fig.innerHTML = '<svg viewBox="0 0 120 300" aria-hidden="true"><circle cx="60" cy="32" r="21"/>'
      + '<path d="M40 62H80Q98 62 100 80L106 160Q106 170 98 170Q91 170 90 162L85 104L84 172L82 284Q82 294 72 294Q63 294 62 284L60 186L58 284Q57 294 48 294Q38 294 38 284L36 172L35 104L30 162Q29 170 22 170Q14 170 14 160L20 80Q22 62 40 62Z"/></svg>'
      + '<figcaption>Ton perso t’attendra ici</figcaption>';
  const b = document.getElementById('uvPersoB'); if (b) b.querySelector('span').textContent = img ? 'Ton perso' : 'Crée ton perso';
}
function uvClear() { UV.t.forEach(clearTimeout); UV.t = []; cancelAnimationFrame(UV.raf); }
function uvReset() {
  uvClear(); UV.going = null; UV.busy = false;
  document.querySelectorAll('.uv-zoom').forEach(z => z.remove());
  const box = document.getElementById('uv'); if (!box) return;
  box.removeAttribute('data-state'); box.removeAttribute('data-to');
  box.querySelectorAll('[data-pick]').forEach(s => s.removeAttribute('data-pick'));
  const sp = document.getElementById('uvSpeed'); if (sp) sp.textContent = '0';
  uvScene('car', false);
}
function uvGo(id) {
  const p = UV_PLACES[id]; if (!p) return;
  const box = document.getElementById('uv');
  UV.going = id;
  box.setAttribute('data-to', id);
  const s = box.querySelector('.uv-sign[data-to="' + id + '"]'); if (s) s.setAttribute('data-pick', '');
  if (navigator.vibrate) try { navigator.vibrate(18); } catch (e) { /* rien */ }
  const quick = REDUCED, dur = (uvMem().trips || 0) > 0 ? UV_TRIP_FAST : UV_TRIP;
  box.style.setProperty('--uv-trip', dur + 'ms');
  box.setAttribute('data-state', quick ? 'quick' : 'go');
  if (!quick) {
    const t0 = performance.now(), sp = document.getElementById('uvSpeed');
    const tick = now => {
      const k = Math.min(1, Math.max(0, (now - t0 - dur * 0.11) / (dur * 0.78)));
      sp.textContent = String(Math.round(128 * k * k * (3 - 2 * k)));
      if (k < 1 && UV.going) UV.raf = requestAnimationFrame(tick);
    };
    UV.raf = requestAnimationFrame(tick);
  }
  UV.t.push(setTimeout(uvArrive, quick ? 260 : dur));
}
function uvArrive() {
  const id = UV.going; if (!id) return;
  uvClear(); UV.going = null;
  const box = document.getElementById('uv');
  box.querySelectorAll('[data-pick]').forEach(s => s.removeAttribute('data-pick'));
  box.removeAttribute('data-to');
  document.getElementById('uvSpeed').textContent = '0';
  uvScene(UV_PLACES[id].scene);
  uvKeep({ trips: (uvMem().trips || 0) + 1 });
  box.setAttribute('data-state', 'arrive');
  uvFocus(id === 'maison' ? 'uvHouseT' : 'uvGymT');
  UV.t.push(setTimeout(() => { if (box.getAttribute('data-state') === 'arrive') box.removeAttribute('data-state'); }, 900));
}
// une pièce de la maison : elle s'agrandit jusqu'à remplir l'écran, puis on y est
function uvRoom(btn) {
  const v = btn.dataset.room;
  if (REDUCED) { showView(v, null, true); return; }
  UV.busy = true;
  const box = document.getElementById('uv'), r = btn.getBoundingClientRect(), to = box.getBoundingClientRect();
  const cs = getComputedStyle(btn);
  const z = document.createElement('div');
  z.className = 'uv-zoom';
  z.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;background-image:' + cs.backgroundImage + ';background-position:' + cs.backgroundPosition;
  document.body.appendChild(z);
  btn.classList.add('uv-in');
  void z.offsetWidth;
  z.classList.add('on');
  z.style.cssText += ';left:' + to.left + 'px;top:' + to.top + 'px;width:' + to.width + 'px;height:' + to.height + 'px;border-radius:0;background-position:50% 0%';
  UV.t.push(setTimeout(() => {
    showView(v, null, true);
    z.classList.add('out');
    setTimeout(() => z.remove(), 380);
  }, 440));
}
// la porte du vestiaire : on s'en approche, la lumière de la salle remplit l'écran, on y est
function uvEnterGym() {
  if (REDUCED) { showView('training', null, true); return; }
  UV.busy = true;
  document.getElementById('uv').setAttribute('data-state', 'door');
  UV.t.push(setTimeout(() => showView('training', null, true), 520));
}
const _showViewUv = showView;
showView = function (v, sub, focus) {
  if (v === 'univers') {
    uvBuild(); uvReset();
    // là où on l'avait laissé : la maison ou le vestiaire (sinon la voiture)
    const last = uvMem().scene;
    if (last === 'house' || last === 'gym') { uvScene(last, false); setTimeout(() => { if (curView === 'univers') uvFocus(last === 'house' ? 'uvHouseT' : 'uvGymT'); }, 0); }
  }
  else if (curView === 'univers') UV.t.push(setTimeout(() => { if (curView !== 'univers') uvReset(); }, 420));
  return _showViewUv(v, sub, focus);
};
document.getElementById('uvBtn').onclick = () => { if (WHEEL && WHEEL.isOpen()) WHEEL.close(); showView('univers'); };
