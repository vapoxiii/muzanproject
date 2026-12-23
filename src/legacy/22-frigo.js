// ---- Le frigo : « Mes aliments » ----
// Les bocaux de la cuisine ouvrent le frigo : portes qui s'ouvrent, lumière, léger rapprochement de la
// caméra, puis les aliments de l'utilisateur rangés par étage. Le calcul (bibliothèque d'illustrations,
// plan, placement, favoris et fréquence, inventaire) est dans src/nutrition/frigo (FRG) ; ici, la scène.
//
// SCENE : l'interface commune des scènes de la Nutrition (gardée en mémoire entre deux visites, cadrage,
// ouverture, retour) ; le livre de recettes pourra s'en servir de la même façon.
// L'état du frigo (places, ajouts et retraits à la main, illustrations choisies) est dans la clé « frigo ».
const FZ_REDUCED = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const FZ_ICON = {
  star: '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6l2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.6l-5.1 2.7 1-5.7-4.1-4 5.7-.8z" fill="currentColor"/></svg>',
  starO: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.6l2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.6l-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/></svg>',
  move: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg>',
  img: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8 8.5"/></svg>',
  out: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9.5 7V4.8h5V7M6.5 7l1 12.2h9L17.5 7"/></svg>',
  plus: '<svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1.5v11M1.5 7h11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  check: '<svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  back: '<svg width="9" height="15" viewBox="0 0 9 14" aria-hidden="true"><path d="M7.5 1.5 2 7l5.5 5.5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  list: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.5" cy="6.5" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="17.5" r="1"/></svg>',
};

// ---- Scène : conteneur plein écran gardé en mémoire, cadrage, ouverture et retour ----
const SCENE = {
  // Ouvre la scène `s` : { el, onOpen, onClosed, opening (ms), label }. L'élément reste dans la page
  // une fois fermé : rouvrir ne recharge rien.
  open(s) {
    const el = s.el, html = document.documentElement, reduced = FZ_REDUCED();
    clearTimeout(s.t1); clearTimeout(s.t2); clearTimeout(s.t3);
    s.prevFocus = document.activeElement;
    s.isOpen = true;
    el.hidden = false;
    html.classList.add('fz-lock');
    el.classList.remove('steady', 'reveal', 'leaving', 'closing', 'opening', 'vis');
    el.classList.add('shut');
    if (s.onOpen) s.onOpen();
    void el.offsetWidth;                                   // l'état fermé est posé avant de l'animer
    requestAnimationFrame(() => {
      el.classList.add('vis');
      s.t1 = setTimeout(() => {
        el.classList.remove('shut'); el.classList.add('opening', 'reveal');
        s.t2 = setTimeout(() => SCENE.settle(s), reduced ? 0 : s.opening || 1100);
      }, reduced ? 0 : 200);
    });
    const t = el.querySelector('[data-scene-title]');
    if (t) setTimeout(() => { try { t.focus({ preventScroll: true }); } catch (e) {} }, 30);
  },
  // fin de l'ouverture (ou on la passe en touchant l'écran)
  settle(s) {
    if (!s.isOpen) return;
    clearTimeout(s.t1); clearTimeout(s.t2);
    const el = s.el;
    el.classList.remove('shut', 'opening'); el.classList.add('vis', 'steady');
    s.t3 = setTimeout(() => el.classList.remove('reveal'), 700);
    if (s.onSettled) s.onSettled();
  },
  close(s) {
    if (!s.isOpen) return;
    s.isOpen = false;
    clearTimeout(s.t1); clearTimeout(s.t2); clearTimeout(s.t3);
    const el = s.el, reduced = FZ_REDUCED();
    el.classList.remove('steady', 'opening', 'reveal'); el.classList.add('closing', 'leaving');
    setTimeout(() => el.classList.remove('vis'), reduced ? 0 : 200);
    setTimeout(() => {
      el.hidden = true;
      el.classList.remove('closing', 'leaving', 'vis');
      document.documentElement.classList.remove('fz-lock');
      const p = s.prevFocus;
      if (p && p.focus && document.contains(p)) { try { p.focus({ preventScroll: true }); } catch (e) {} }
      if (s.onClosed) s.onClosed();
    }, reduced ? 0 : 440);
  },
};

// ---- Le frigo ----
const FZ = { el: null, isOpen: false, etat: null, places: [], debord: [], sansImage: [], use: {}, size: '', move: null, slide: false, edges: 0, opening: 1150 };

function fzEtat() { if (!FZ.etat) FZ.etat = FRG.normaliser(sget('frigo')); return FZ.etat; }
function fzSave(e) { FZ.etat = e; try { sset('frigo', JSON.stringify(e)); } catch (x) {} }

// La mémoire alimentaire de Ren (31-parler.js, src/nutrition/memoire.js) : ce qui est dit chez soi, avec son statut
function fzChez() { try { return REN.MEM.chezSoi(renMemo(), foodlib, Date.now()); } catch (x) { return []; } }
function fzStock(fid) { const f = foodById(fid); if (!f) return null; const m = renMemo(), d = REN.MEM.dispoDe(m, f); return d ? { d, statut: REN.MEM.statut(d, Date.now()) } : null; }

// Qui est dans le frigo, et où (places gardées d'une fois sur l'autre)
function fzCompute() {
  let e = fzEtat();
  const clean = FRG.nettoyer(e, foodlib);
  if (clean !== e) { e = clean; fzSave(e); }
  FZ.use = FRG.usages(foodlog, foodlib, new Date());
  // ce qui est dit chez soi à Ren (mémoire alimentaire) entre aussi dans le frigo
  const chez = new Set(fzChez().filter((x) => x.food && REN.MEM.DISPONIBLE.has(x.statut)).map((x) => x.food.id));
  const c = FRG.candidats(foodlib, FZ.use, e, chez);
  const r = FRG.ranger(c.liste, e);
  if (JSON.stringify(r.pos) !== JSON.stringify(e.pos)) fzSave({ ...e, pos: r.pos });
  FZ.places = r.places; FZ.debord = r.debord; FZ.sansImage = c.sansImage;
}

function fzBuild() {
  if (FZ.el) return;
  const el = document.createElement('div');
  el.className = 'fz'; el.hidden = true;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Mon frigo');
  const comps = FRG.COMPARTIMENTS, C = FRG.CALQUES, op = FRG.CALQUE_OPACITE;
  const calques = comps.flatMap((c) => c.calques.map((k) => {
    const [x, y, w, h, sx] = C.c[k];
    return '<i class="fz-cq" style="left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px;background-image:url(' + FRG.IMG.calques + ');background-position:-' + sx + 'px 0;background-size:' + C.w + 'px ' + C.h + 'px;opacity:' + (op[k] ?? 1) + ';z-index:' + (c.z + 5) + '"></i>';
  })).join('');
  // nom de chaque compartiment, au milieu de sa place (une porte : au milieu de ses balconnets) ;
  // il ne s'affiche que sur un compartiment vide, donc ne cache jamais un produit
  const labels = comps.map((c) => {
    const xs = c.slots.map((sl) => sl.x), ys = c.slots.map((sl) => sl.y);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2;
    const y = c.zone === 'portes' ? (Math.min(...ys) + Math.max(...ys)) / 2 - c.slots[0].h / 2 : Math.min(...ys) - c.slots[0].h / 2;
    return '<span class="fz-lab' + (c.zone === 'portes' ? ' porte' : '') + '" data-comp="' + c.id + '" style="left:' + x + 'px;top:' + y + 'px">' + esc(c.nom) + '</span>';
  }).join('');
  el.innerHTML =
    '<div class="fz-bg" style="background-image:url(' + FRG.IMG.fond + ')"></div>' +
    '<header class="fz-top"><div class="fz-side"><button type="button" class="fz-back" data-a="close" aria-label="Retour à la Nutrition">' + FZ_ICON.back + '<span>Nutrition</span></button></div>' +
      '<div class="fz-tt"><h1 class="fz-t" tabindex="-1" data-scene-title>Mon frigo</h1><p class="fz-s" id="fzSub"></p></div>' +
      '<div class="fz-side r"><button type="button" class="fz-plus" data-a="add" aria-label="Ajouter au frigo">' + FZ_ICON.plus + '</button></div></header>' +
    '<div class="fz-view" id="fzView"><div class="fz-track" id="fzTrack"><i class="fz-snap" data-s="g"></i><i class="fz-snap" data-s="c"></i><i class="fz-snap" data-s="d"></i>' +
      '<div class="fz-cam" id="fzCam"><div class="fz-world" id="fzWorld">' +
        '<img class="fz-fond" src="' + FRG.IMG.fond + '" alt="" decoding="async" draggable="false">' +
        '<div class="fz-items" id="fzItems"></div>' + calques + labels +
        '<div class="fz-light"></div>' +
        '<div class="fz-slots" id="fzSlots"></div>' +
        '<div class="fz-door fz-door-g"><i></i></div><div class="fz-door fz-door-d"><i></i></div><div class="fz-seam"></div>' +
      '</div></div></div>' +
    '</div>' +
    '<div class="fz-empty" id="fzEmpty" hidden><b>Ton frigo est vide</b><p>Mets tes aliments en favoris ou note tes repas : il se remplit tout seul.</p><button type="button" class="tr-btn wide" data-a="add">Choisir mes aliments</button></div>' +
    '<div class="fz-bar"><p class="fz-hint" id="fzHint"></p><span id="fzBarB"></span></div>';
  document.body.appendChild(el);
  FZ.el = el;
  FZ.scene = { el, opening: FZ.opening, onOpen: fzOnOpen, onSettled: fzOnSettled, onClosed: () => { FZ.isOpen = false; fzMoveEnd(); } };
  el.addEventListener('click', fzClick);
  // toucher l'écran pendant l'ouverture : on la passe
  el.addEventListener('pointerdown', () => { if (el.classList.contains('opening') || el.classList.contains('shut')) SCENE.settle(FZ.scene); }, true);
  window.addEventListener('resize', () => { if (FZ.isOpen) fzLayout(); });
  el.querySelector('#fzView').addEventListener('scroll', () => { if (!FZ.edges) FZ.edges = requestAnimationFrame(fzEdges); }, { passive: true });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !FZ.isOpen) return;   // une fenêtre ouverte par-dessus la garde pour elle (dom.js)
    if (!document.getElementById('picker').hidden) return;
    if (FZ.move) { fzMoveEnd(); return; }
    fzClose();
  });
}

// Cadrage : le frigo à l'échelle de l'écran, l'intérieur au centre ; les portes de côté sur un téléphone
function fzLayout(force) {
  const view = document.getElementById('fzView'), w = view.clientWidth, h = view.clientHeight;
  if (!w || !h) return;
  const key = w + 'x' + h;
  if (key === FZ.size && !force) return;
  const recentre = key !== FZ.size;
  FZ.size = key;
  const c = FRG.cadrage(w, h - 6, { max: 1 });
  const track = document.getElementById('fzTrack'), cam = document.getElementById('fzCam'), world = document.getElementById('fzWorld');
  // la caméra occupe toute la vue (l'image déborde en haut et en bas plutôt que de laisser du vide) ;
  // le frigo y est centré en hauteur
  const top = Math.round((h - c.h) / 2);
  track.style.width = c.scrollW + 'px';
  cam.style.setProperty('--cx', (c.ox + (FRG.INTERIEUR.x + FRG.INTERIEUR.w / 2) * c.s) + 'px');
  cam.style.setProperty('--cy', (top + c.h / 2) + 'px');
  world.style.transform = 'translate(' + c.ox + 'px,' + (c.oy + top) + 'px) scale(' + c.s + ')';
  FZ.slide = c.scrollW > w + 1;
  const snaps = track.querySelectorAll('.fz-snap');
  snaps[0].style.left = (w / 2) + 'px'; snaps[1].style.left = (c.centre + w / 2) + 'px'; snaps[2].style.left = (c.scrollW - w / 2) + 'px';
  if (recentre) view.scrollLeft = c.centre;
  fzEdges();
}
// quelle porte est à l'écran (sur un téléphone, on glisse pour la voir) : son nom ne s'affiche
// qu'une fois la porte en vue, jamais coupé au bord de l'écran
function fzEdges() {
  FZ.edges = 0;
  const v = document.getElementById('fzView'), max = v.scrollWidth - v.clientWidth;
  FZ.el.classList.toggle('voit-g', !FZ.slide || v.scrollLeft < max * 0.2);
  FZ.el.classList.toggle('voit-d', !FZ.slide || v.scrollLeft > max * 0.8);
}

const fzSlotLabel = (sid) => { const s = FRG.slot(sid); return s ? FRG.ZONES[s.zone] : ''; };

// Les produits : créés, déplacés, retirés (avec leurs animations) ; les nouveaux arrivent déposés
function fzRender({ entering = false } = {}) {
  const box = document.getElementById('fzItems');
  const have = new Map([...box.children].filter((n) => !n.classList.contains('out')).map((n) => [n.dataset.fid, n]));
  const e = fzEtat(), order = FRG.tousLesSlots().map((s) => s.id);
  const list = FZ.places.slice().sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
  let iNew = 0, iAll = 0;
  for (const p of list) {
    const a = FRG.aliment(p.img), im = FRG.image(p.img), b = FRG.boite(a.t, im, p.slot);
    let n = have.get(p.fid);
    const isNew = !e.vu[p.fid];
    if (!n) {
      n = document.createElement('button'); n.type = 'button'; n.className = 'fz-it'; n.dataset.fid = p.fid;
      const img = document.createElement('img'); img.alt = ''; img.decoding = 'async'; img.draggable = false;
      img.onload = () => n.classList.add('ld');
      n.appendChild(img);
      if (isNew) n.classList.add('new');
    }
    have.delete(p.fid);
    const img = n.firstChild;
    if (img.getAttribute('src') !== im.src) { n.classList.remove('ld'); img.src = im.src; if (img.complete && img.naturalWidth) n.classList.add('ld'); }
    n.style.setProperty('--x', b.x + 'px'); n.style.setProperty('--y', b.y + 'px');
    n.style.width = b.w + 'px'; n.style.height = b.h + 'px'; n.style.zIndex = b.z;
    const d = n.classList.contains('new') ? (entering ? 520 : 60) + 110 * iNew++ : 300 + Math.min(600, 28 * iAll);
    n.style.setProperty('--d', d + 'ms'); iAll++;
    n.dataset.slot = p.slot;
    n.setAttribute('aria-label', p.f.n + (p.fav ? ', favori' : '') + ' — ' + fzSlotLabel(p.slot));
    box.appendChild(n);                                       // ordre de lecture : de haut en bas
  }
  for (const n of have.values()) {                           // sortie discrète, puis retrait
    n.classList.add('out');
    setTimeout(() => n.remove(), 260);
  }
  // compartiments vides : leur nom reste visible pour se repérer
  const used = new Set(list.map((p) => FRG.slot(p.slot).comp));
  FZ.el.querySelectorAll('.fz-lab').forEach((l) => {
    l.classList.toggle('vide', !used.has(l.dataset.comp) && list.length > 0);
  });
  document.getElementById('fzEmpty').hidden = list.length > 0;
  fzBar();
}

function fzBar() {
  const n = FZ.places.length, fav = FZ.places.filter((p) => p.fav).length;
  const att = FZ.debord.length + FZ.sansImage.length;
  document.getElementById('fzSub').textContent = n ? n + ' aliment' + (n > 1 ? 's' : '') + (fav ? ' · ' + fav + ' favori' + (fav > 1 ? 's' : '') : '') : 'Vide pour l’instant';
  const hint = document.getElementById('fzHint'), bb = document.getElementById('fzBarB');
  if (FZ.move) {
    const p = FZ.places.find((x) => x.fid === FZ.move);
    hint.textContent = 'Touche la nouvelle place' + (p ? ' de « ' + p.f.n + ' »' : '') + '.';
    bb.innerHTML = '<button type="button" class="fz-pill" data-a="move-end">Annuler</button>';
    return;
  }
  hint.textContent = n ? (FZ.slide ? 'Touche un aliment. Glisse pour les portes.' : 'Touche un aliment pour le noter ou le ranger.') : '';
  bb.innerHTML = (att ? '<button type="button" class="fz-pill" data-a="wait">En attente <b>' + att + '</b></button> ' : '') +
    '<button type="button" class="fz-pill" data-a="list">' + FZ_ICON.list + 'Liste</button>';
}

function fzOnOpen() {
  FZ.isOpen = true;
  fzMoveEnd(true);
  fzCompute();
  fzLayout(true);
  fzRender({ entering: true });
}
// une fois posés, les nouveaux venus sont connus : la prochaine fois, ils ne retombent pas
function fzOnSettled() { setTimeout(fzMarkSeen, 1200); }
function fzMarkSeen() {
  const e = fzEtat(), fresh = FZ.places.map((p) => p.fid).filter((fid) => !e.vu[fid]);
  if (fresh.length) fzSave(FRG.marquerVus(e, fresh));
  setTimeout(() => FZ.el && FZ.el.querySelectorAll('.fz-it.new').forEach((n) => { if (fzEtat().vu[n.dataset.fid]) n.classList.remove('new'); }), 800);
}

function openFridge() {
  fzBuild();
  goToday();
  if (FZ.isOpen) return;
  SCENE.open(FZ.scene);
}
function fzClose() { SCENE.close(FZ.scene); }

// Après un changement (favori, ajout, retrait, déplacement…) : on recalcule et on redessine
function fzRefresh() {
  if (!FZ.el) return;
  fzCompute();
  if (FZ.isOpen) { fzRender(); setTimeout(fzMarkSeen, 900); }
}

function fzClick(e) {
  const it = e.target.closest('.fz-it');
  if (it && !FZ.move) { fzCard(it.dataset.fid); return; }
  const sl = e.target.closest('.fz-slot');
  if (sl && FZ.move) { fzMoveTo(sl.dataset.slot); return; }
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a;
  if (a === 'close') fzClose();
  else if (a === 'add') fzAddSheet();
  else if (a === 'list') { goToday(); openPicker(); }
  else if (a === 'wait') fzWaitSheet();
  else if (a === 'move-end') fzMoveEnd();
}

// ---- Fiche d'un produit ----
// (espaces insécables : une valeur ne se sépare jamais de sa lettre ni de son unité)
function fzNutLine(f) {
  const N = '\u00a0';
  const mac = 'P' + N + frNum(f.p) + ' · G' + N + (f.g != null ? frNum(f.g) : '–') + ' · L' + N + (f.l != null ? frNum(f.l) : '–');
  const am = RCP.unitAmount(f.u);
  const cent = am && am.per !== 100 ? '<small>Pour 100' + N + am.unit + ' : ' + nf(f.k * 100 / am.per) + N + 'kcal · P' + N + frNum(Math.round(f.p * 1000 / am.per) / 10) +
    (f.g != null ? ' · G' + N + frNum(Math.round(f.g * 1000 / am.per) / 10) : '') + (f.l != null ? ' · L' + N + frNum(Math.round(f.l * 1000 / am.per) / 10) : '') + '</small>' : '';
  return '<p class="fz-nut"><b>' + nf(f.k) + N + 'kcal</b> pour ' + esc(f.u).replace(/ /g, N) + ' · ' + mac + cent + '</p>';
}
function fzWhen(j) {
  if (!isFinite(j)) return '';
  return j === 0 ? 'Mangé aujourd’hui' : j === 1 ? 'Mangé hier' : 'Mangé il y a ' + j + ' jours';
}
function fzCard(fid) {
  const p = FZ.places.find((x) => x.fid === fid), f = foodById(fid);
  if (!p || !f) return;
  const im = FRG.image(p.img), u = FZ.use[fid] || { n30: 0, jours: Infinity }, stock = fzStock(fid);
  // rangé par toi : compté chez toi, sauf s'il est dit épuisé (une déclaration trop ancienne n'y change rien)
  const dispo = stock && (stock.statut !== 'expire' || !fzEtat().pin[fid]) ? REN.MEM.DISPONIBLE.has(stock.statut) : !!fzEtat().pin[fid];
  const tags = [
    f.fav ? '<span class="fz-tag">' + FZ_ICON.star + 'Favori</span>' : '',
    fzEtat().pin[fid] ? '<span class="fz-tag g">Ajouté par toi</span>' : '',
    stock ? '<span class="fz-tag g fz-chez ' + (REN.MEM.DISPONIBLE.has(stock.statut) ? 'on' : 'off') + '">' + esc(REN.MEM.etiquette(stock.d, stock.statut, Date.now())) + '</span>' : '',
    u.n30 ? '<span class="fz-tag g">' + frNum(u.n30) + ' fois en 30 jours</span>' : '',
    isFinite(u.jours) && u.jours <= 14 ? '<span class="fz-tag g">' + fzWhen(u.jours) + '</span>' : '',
    p.approx ? '<span class="fz-tag g fz-approx">Image approchante</span>' : '',
  ].join('');
  const node = document.createElement('div'); node.className = 'sheet tr-sheet fz-card';
  node.innerHTML = '<div class="sheeth"><span class="st">' + esc(f.n) + '</span><button type="button" aria-label="Fermer" data-k="x">✕</button></div>' +
    '<div class="fz-hero"><img src="' + im.src + '" alt=""><div>' + (tags ? '<div class="fz-tags">' + tags + '</div>' : '') + fzNutLine(f) +
      '<p class="fz-where">' + esc(fzSlotLabel(p.slot)) + '</p></div></div>' +
    // la quantité à noter, d'une demi-portion à l'autre (comme les parts d'une recette), puis Noter
    '<div class="rc-eat fz-eat"><div class="qty" role="group" aria-label="Quantité à noter"><button type="button" data-d="-1" aria-label="Une demi-portion de moins">−</button><span aria-live="polite"></span><button type="button" data-d="1" aria-label="Une demi-portion de plus">+</button></div>' +
      '<button type="button" class="tr-btn main rc-eat-go" data-k="log"></button></div>' +
    '<div class="fz-acts">' +
      '<button type="button" class="tr-btn ghost" data-k="fav">' + (f.fav ? FZ_ICON.star + 'Retirer des favoris' : FZ_ICON.starO + 'Mettre en favori') + '</button>' +
      '<button type="button" class="tr-btn ghost" data-k="move">' + FZ_ICON.move + 'Changer de place</button>' +
      '<button type="button" class="tr-btn ghost" data-k="img">' + FZ_ICON.img + (p.approx ? 'Choisir une image plus juste' : 'Changer l’image') + '</button>' +
      // chez soi (mémoire de Ren) : épuisé, ou de nouveau là
      (dispo ? '<button type="button" class="tr-btn ghost" data-k="fini">' + FZ_ICON.out + 'Épuisé</button>' : '<button type="button" class="tr-btn ghost" data-k="chez">' + FZ_ICON.check + 'J’en ai</button>') +
      '<button type="button" class="tr-btn ghost" data-k="out">' + FZ_ICON.out + 'Retirer du frigo</button>' +
    '</div>';
  const it = FZ.el.querySelector('.fz-it[data-fid="' + CSS.escape(fid) + '"]');
  if (it) it.classList.add('sel');
  const close = TRUI.openLayer(node, { label: f.n, onClose: () => { if (it) it.classList.remove('sel'); } });
  let q = 1;
  const qn = node.querySelector('.fz-eat .qty span'), go = node.querySelector('.fz-eat [data-k="log"]');
  const upd = () => { qn.textContent = NUT.qtyLabel(f.u, q); go.innerHTML = FZ_ICON.plus + 'Noter aujourd’hui · ' + nf(f.k * q) + '\u00a0kcal'; };
  upd();
  node.addEventListener('click', (ev) => {
    const d = ev.target.closest('[data-d]');
    if (d) { q = Math.min(10, Math.max(0.5, q + (+d.dataset.d) * 0.5)); upd(); return; }
    const b = ev.target.closest('[data-k]'); if (!b) return;
    const k = b.dataset.k; close();
    if (k === 'log') {
      goToday(); logFoodQ(fid, q);
      TRUI.toast(f.n + ' : ' + (q === 1 ? 'ajouté à ta journée' : NUT.qtyLabel(f.u, q) + ' ajoutés à ta journée'));
      fzRefresh();
    } else if (k === 'fav') fzToggleFav(fid);
    else if (k === 'move') fzMoveStart(fid);
    else if (k === 'img') fzImageSheet(fid);
    else if (k === 'out') {
      fzSave(FRG.retirer(fzEtat(), fid));
      fzRefresh();
      TRUI.toast('Retiré du frigo. Le + le remet.');
    } else if (k === 'fini' || k === 'chez') {
      const m = renMemo(), now = Date.now(), st0 = fzStock(fid), item = { n: f.n, fid: f.id, ...(st0 ? { id: st0.d.id } : {}) };
      renSetMemo(k === 'fini' ? REN.MEM.epuiser(m, [item], now) : REN.MEM.declarer(m, [item], now));
      fzRefresh();
      TRUI.toast(k === 'fini' ? f.n + ' : épuisé. Ren ne compte plus dessus.' : f.n + ' : chez toi. Ren s’en sert pour ses idées de repas.');
    }
  });
}

function fzToggleFav(fid) {
  const f = foodById(fid); if (!f) return;
  f.fav = f.fav ? 0 : 1;
  saveFoodlib();
  try { renderQuick(); } catch (e) {}
  const before = FZ.places.some((p) => p.fid === fid);
  fzRefresh();
  const after = FZ.places.some((p) => p.fid === fid);
  if (f.fav) TRUI.toast(after && !before ? 'En favori : rangé dans le frigo' : 'Ajouté aux favoris');
  else TRUI.toast(after ? 'Retiré des favoris. Il reste : tu en prends souvent.' : 'Retiré des favoris');
}

// ---- Déplacer : les emplacements s'affichent, on touche le nouveau ----
function fzMoveStart(fid) {
  const p = FZ.places.find((x) => x.fid === fid); if (!p) return;
  FZ.move = fid;
  const taken = new Map(FZ.places.map((x) => [x.slot, x.fid]));
  document.getElementById('fzSlots').innerHTML = FRG.tousLesSlots().map((s) => {
    const occ = taken.get(s.id), cls = s.id === p.slot ? ' ici' : occ ? ' pris' : '';
    const lab = s.id === p.slot ? 'Place actuelle' : occ ? 'Échanger avec ' + (foodById(occ) || {}).n : 'Place libre : ' + FRG.ZONES[s.zone];
    return '<button type="button" class="fz-slot' + cls + '" data-slot="' + s.id + '" aria-label="' + esc(lab) + '" style="left:' + (s.x - s.w / 2) + 'px;top:' + (s.y - s.h) + 'px;width:' + s.w + 'px;height:' + s.h + 'px"></button>';
  }).join('');
  FZ.el.classList.add('moving');
  const it = FZ.el.querySelector('.fz-it[data-fid="' + CSS.escape(fid) + '"]'); if (it) it.classList.add('sel');
  fzBar();
}
function fzMoveTo(sid) {
  const fid = FZ.move; if (!fid) return;
  const cur = FZ.places.find((x) => x.fid === fid);
  if (cur && cur.slot !== sid) {
    const occ = FZ.places.find((x) => x.slot === sid);
    fzSave(FRG.deplacer(fzEtat(), fid, sid, occ && occ.fid));
    fzRefresh();
    TRUI.toast(occ ? 'Places échangées' : 'Rangé : ' + fzSlotLabel(sid));
  }
  fzMoveEnd();
}
function fzMoveEnd(quiet) {
  if (!FZ.el) return;
  const was = FZ.move;
  FZ.move = null;
  FZ.el.classList.remove('moving');
  document.getElementById('fzSlots').innerHTML = '';
  FZ.el.querySelectorAll('.fz-it.sel').forEach((n) => n.classList.remove('sel'));
  if (was && !quiet) fzBar();
}

// ---- Choisir l'illustration d'un aliment ----
function fzImageSheet(fid, after) {
  const f = foodById(fid); if (!f) return;
  const cur = FRG.illustrationDe(f, fzEtat()), a = cur && FRG.aliment(cur);
  const first = a ? [cur, ...(a.var || [])] : [];
  const sameCat = a ? FRG.ALIMENTS.filter((x) => x.cat === a.cat).map((x) => x.id) : [];
  const ids = [...new Set([...first, ...sameCat, ...FRG.ALIMENTS.map((x) => x.id)])];
  const node = document.createElement('div'); node.className = 'sheet tr-sheet fz-imgs';
  node.innerHTML = '<div class="sheeth"><span class="st">Image de « ' + esc(f.n) + ' »</span><button type="button" aria-label="Fermer" data-k="x">✕</button></div>' +
    '<div class="fz-grid">' + ids.map((id) => {
      const x = FRG.aliment(id), im = FRG.image(id);
      return '<button type="button" class="fz-pick' + (id === cur ? ' on' : '') + '" data-img="' + id + '"><img src="' + im.src + '" alt="" loading="lazy">' + esc(x.n) + '</button>';
    }).join('') + '</div>';
  const close = TRUI.openLayer(node, { label: 'Image de ' + f.n });
  node.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-img],[data-k]'); if (!b) return;
    close();
    if (!b.dataset.img) return;
    let e = FRG.illustrer(fzEtat(), fid, b.dataset.img);
    if (after === 'pin') e = FRG.ajouter(e, fid);
    fzSave(e);
    fzRefresh();
    if (after === 'pin') TRUI.toast('Rangé dans le frigo');
  });
}

// ---- Ajouter au frigo : tes aliments (étoile, dans le frigo ou non), puis d'autres produits ----
function fzThumb(id, name) {
  const im = id && FRG.image(id);
  return '<span class="fz-th">' + (im ? '<img src="' + im.src + '" alt="" loading="lazy">' : esc((name || '?').trim().charAt(0).toUpperCase())) + '</span>';
}
function fzAddSheet() {
  let q = '';
  const node = document.createElement('div'); node.className = 'sheet tr-sheet fz-addsh';
  node.innerHTML = '<div class="sheeth"><span class="st">Ajouter au frigo</span><button type="button" aria-label="Fermer" data-k="x">✕</button></div>' +
    '<label class="fz-q">' + TRUI.ICON.search + '<input type="search" placeholder="Un aliment…" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-label="Chercher un aliment"></label>' +
    '<div class="fz-addl"></div>';
  const list = node.querySelector('.fz-addl'), input = node.querySelector('input');
  const draw = () => {
    const e = fzEtat(), shown = new Set(FZ.places.map((p) => p.fid)), nq = FRG.normalise(q);
    const mine = foodlib.filter((f) => !f.old && !f.rec && (!nq || FRG.normalise(f.n).includes(nq)))
      .sort((a, b) => a.n.localeCompare(b.n, 'fr'));
    const usedImg = new Set(foodlib.filter((f) => !f.old && !f.rec).map((f) => FRG.illustrationDe(f, e)).filter(Boolean));
    const others = FRG.ALIMENTS.filter((x) => x.keys.length && !usedImg.has(x.id) && (!nq || FRG.normalise(x.n).includes(nq)));
    const row = (f) => {
      const img = FRG.illustrationDe(f, e), inF = shown.has(f.id), wait = !inF && e.pin[f.id];
      const small = nf(f.k) + ' kcal · ' + f.u + (inF ? ' · dans le frigo' : wait ? ' · en attente de place' : !img ? ' · sans image' : '');
      return '<div class="fz-row">' + fzThumb(img, f.n) + '<span class="fz-rn"><b>' + esc(f.n) + '</b><small>' + esc(small) + '</small></span>' +
        '<button type="button" class="fz-star' + (f.fav ? ' on' : '') + '" data-fav="' + esc(f.id) + '" aria-pressed="' + !!f.fav + '" aria-label="' + esc((f.fav ? 'Retirer des favoris : ' : 'Mettre en favori : ') + f.n) + '">' + (f.fav ? FZ_ICON.star : FZ_ICON.starO) + '</button>' +
        '<button type="button" class="fz-in' + (inF || wait ? ' on' : ' add') + '" data-in="' + esc(f.id) + '" aria-label="' + esc((inF || wait ? 'Retirer du frigo : ' : 'Ranger dans le frigo : ') + f.n) + '">' + (inF || wait ? FZ_ICON.check : FZ_ICON.plus) + '</button></div>';
    };
    list.innerHTML = (mine.length ? '<p class="fz-sec">Tes aliments</p>' + mine.map(row).join('') : '<p class="fz-note">Aucun de tes aliments ne correspond.</p>') +
      (others.length ? '<p class="fz-sec">D’autres produits à ranger</p><div class="fz-grid">' + others.map((x) =>
        '<button type="button" class="fz-pick" data-new="' + x.id + '"><img src="' + FRG.image(x.id).src + '" alt="" loading="lazy">' + esc(x.n) + '</button>').join('') + '</div>' : '');
  };
  draw();
  const close = TRUI.openLayer(node, { label: 'Ajouter au frigo' });
  input.addEventListener('input', () => { q = input.value; draw(); });
  node.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-k],[data-fav],[data-in],[data-new]'); if (!b) return;
    if (b.dataset.k === 'x') { close(); return; }
    if (b.dataset.fav) { fzToggleFav(b.dataset.fav); draw(); return; }
    if (b.dataset.in) {
      const fid = b.dataset.in, f = foodById(fid), e = fzEtat();
      if (FZ.places.some((p) => p.fid === fid) || e.pin[fid]) { fzSave(FRG.retirer(e, fid)); fzRefresh(); draw(); return; }
      if (!FRG.illustrationDe(f, e)) { close(); fzImageSheet(fid, 'pin'); return; }
      fzSave(FRG.ajouter(e, fid)); fzRefresh(); draw();
      if (!FZ.places.some((p) => p.fid === fid)) TRUI.toast('Plus de place : il attend qu’une place se libère');
      return;
    }
    if (b.dataset.new) { close(); fzNewFood(b.dataset.new); }
  });
}

// ---- Un produit de la bibliothèque qui n'est pas encore dans « Mes aliments » ----
// Ses valeurs viennent de l'utilisateur (ou du repère de Grind, s'il existe) : rien n'est inventé.
function fzNewFood(imgId) {
  const a = FRG.aliment(imgId); if (!a) return;
  const ref = FRG.repere(a, FOOD_SEED);
  const node = document.createElement('div'); node.className = 'sheet tr-sheet fz-newsh';
  node.innerHTML = '<div class="sheeth"><span class="st">Ranger « ' + esc(a.n) + ' »</span><button type="button" aria-label="Fermer" data-k="x">✕</button></div>' +
    '<div class="fz-hero"><img src="' + FRG.image(imgId).src + '" alt=""><p class="fz-note">Il rejoint tes aliments, avec les valeurs de ton produit : regarde l’étiquette.</p></div>' +
    '<div class="fz-form">' +
      '<label class="w">Nom<input data-f="n" value="' + esc(a.n) + '" autocomplete="off"></label>' +
      '<label class="w">Portion<input data-f="u" placeholder="100 g, 1 pot, 1 tranche…" autocomplete="off"></label>' +
      '<label>Calories (kcal)<input data-f="k" inputmode="decimal" autocomplete="off"></label>' +
      '<label>Protéines (g)<input data-f="p" inputmode="decimal" autocomplete="off"></label>' +
      '<label>Glucides (g)<input data-f="g" inputmode="decimal" autocomplete="off"></label>' +
      '<label>Lipides (g)<input data-f="l" inputmode="decimal" autocomplete="off"></label>' +
    '</div>' +
    (ref ? '<div class="fz-ref">Repère de Grind : ' + esc(ref.nom) + ', ' + nf(ref.k) + ' kcal pour ' + esc(ref.u) + '.<br><button type="button" data-k="ref">Reprendre ces valeurs</button></div>' : '') +
    '<button type="button" class="tr-btn wide" data-k="ok">Ranger dans le frigo</button>';
  const val = (f) => node.querySelector('[data-f="' + f + '"]');
  const close = TRUI.openLayer(node, { label: 'Ranger ' + a.n });
  node.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-k]'); if (!b) return;
    const k = b.dataset.k;
    if (k === 'x') { close(); return; }
    if (k === 'ref' && ref) {
      val('n').value = ref.nom; val('u').value = ref.u; val('k').value = ref.k; val('p').value = frNum(ref.p);
      val('g').value = ref.g != null ? frNum(ref.g) : ''; val('l').value = ref.l != null ? frNum(ref.l) : '';
      return;
    }
    if (k !== 'ok') return;
    const n = val('n').value.trim(), kc = parseNum(val('k').value);
    if (!n) { val('n').focus(); return; }
    if (kc == null) { val('k').focus(); TRUI.toast('Indique ses calories pour une portion'); return; }
    const id = 'c' + Date.now();
    foodlib.push({ id, n, k: Math.round(kc), p: parseNum(val('p').value) ?? 0, g: parseNum(val('g').value), l: parseNum(val('l').value), u: val('u').value.trim() || '1 portion' });
    saveFoodlib();
    fzSave(FRG.ajouter(fzEtat(), id, imgId));
    close();
    fzRefresh();
    TRUI.toast(FZ.places.some((p) => p.fid === id) ? 'Rangé dans le frigo' : 'Ajouté. Il attend qu’une place se libère');
  });
}

// ---- En attente : faute de place, ou sans illustration ----
function fzWaitSheet() {
  const node = document.createElement('div'); node.className = 'sheet tr-sheet fz-waitsh';
  const row = (c, why, act) => '<div class="fz-row">' + fzThumb(c.img, c.f.n) + '<span class="fz-rn"><b>' + esc(c.f.n) + '</b><small>' + esc(why) + '</small></span>' + act + '</div>';
  const place = FZ.debord.map((c) => row(c, c.raison === 'doublon' ? 'Même image qu’un autre aliment : choisis-en une autre' : 'Plus de place à son étage',
    c.raison === 'doublon' ? '<button type="button" class="fz-in add" data-img="' + esc(c.fid) + '" aria-label="Choisir une image">' + FZ_ICON.img + '</button>'
      : '<button type="button" class="fz-in add" data-pin="' + esc(c.fid) + '" aria-label="' + esc('Le faire passer en priorité : ' + c.f.n) + '">' + FZ_ICON.plus + '</button>'));
  const noimg = FZ.sansImage.map((c) => row(c, 'Pas encore d’illustration', '<button type="button" class="fz-in add" data-img="' + esc(c.fid) + '" aria-label="' + esc('Choisir une image : ' + c.f.n) + '">' + FZ_ICON.img + '</button>'));
  node.innerHTML = '<div class="sheeth"><span class="st">En attente</span><button type="button" aria-label="Fermer" data-k="x">✕</button></div>' +
    (place.length ? '<p class="fz-note">Ils ont leur place dans le frigo, mais elle est prise. Retire un aliment, ou fais passer celui-ci en priorité.</p>' + place.join('') : '') +
    (noimg.length ? '<p class="fz-sec">Sans illustration</p>' + noimg.join('') : '');
  const close = TRUI.openLayer(node, { label: 'En attente' });
  node.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-k],[data-pin],[data-img]'); if (!b) return;
    close();
    if (b.dataset.pin) { fzSave(FRG.ajouter(fzEtat(), b.dataset.pin)); fzRefresh(); }
    else if (b.dataset.img) fzImageSheet(b.dataset.img, 'pin');
  });
}

// les bocaux de la cuisine ouvrent le frigo
document.getElementById('kzJars').onclick = openFridge;
// un aliment modifié ailleurs (liste, scanner, IA) : le frigo suit à sa prochaine ouverture, ou tout de suite s'il est ouvert
const _sfFZ = saveFoodlib;
saveFoodlib = function () { _sfFZ.apply(this, arguments); if (FZ.isOpen) setTimeout(fzRefresh, 0); };
// un repas noté depuis la liste ouverte par-dessus le frigo : l'aliment devient récent, le frigo suit
const _lfFZ = logFood;
logFood = function () { _lfFZ.apply(this, arguments); if (FZ.isOpen) setTimeout(fzRefresh, 0); };
