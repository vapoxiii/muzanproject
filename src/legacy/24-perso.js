// ===== Personnage dessiné par l'IA : le créateur =====
// Départ : avec une photo (18 ans et plus, le plus ressemblant) ou sans photo (silhouettes et
// coiffures dessinées, à toucher). Ren dessine trois propositions, on en choisit une, on la
// retouche en un geste (« plus musclé », « autre tenue »…), puis elle se révèle en carte de
// personnage (rang, niveau). La taille et le poids viennent du profil, sans rien redemander.
// Le dessin reste sur ce téléphone : perso:img (personnage entier, fond transparent),
// perso:face (portrait du Profil), perso:meta (date et réglages). La photo n'est jamais gardée.

const PCO = MS.perso.options;
const PC_SAY = {
  depart: 'Comment veux-tu que je te dessine ?',
  silhouette: 'Quelle silhouette te ressemble le plus ?',
  look: 'Et ta tête ? Teint, coiffure, barbe.',
  pret: 'On lance ? Je te fais trois propositions.',
  choix: 'Laquelle te ressemble le plus ?',
  retouche: 'Une retouche ? Un geste suffit.',
  carte: 'Voilà ta carte de personnage.',
  vue: 'Ton personnage.',
};
const PC_TITLE = { depart: 'Ton personnage', silhouette: 'Silhouette', look: 'Visage', pret: 'Prêt', dessin: 'Ren dessine', choix: 'Propositions', retouche: 'Retouches', carte: 'Ta carte', vue: 'Ton personnage' };
const PC_DRAWING = ['Je regarde ta photo…', 'Je cale les proportions…', 'J’encre le trait…', 'Je pose les couleurs…', 'Trois versions, ça se soigne…', 'Dernières retouches…', 'Encore quelques secondes…'];
const PC_BUILDS = [['fin', 'Fin', 19.5], ['auto', 'Comme moi', 23], ['athletique', 'Athlétique', 24], ['costaud', 'Costaud', 27.5], ['rond', 'Enrobé', 31]];
let PC = null;   // le créateur ouvert

const persoHas = () => !!sget('perso:img');
const persoFace = () => sget('perso:face') || '';
const pcFind = (list, id) => list.find(x => x[0] === id) || list[0];
const pcClamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---- réglages de départ : le profil, la dernière pesée, puis le style déjà choisi ----
function pcInitial(profile) {
  const pr = profile || PROFILE || {};
  const meta = jget('perso:meta', null), draft = jget('perso:draft', null);
  const m = Object.assign({}, PCO.DEFAULTS, (meta && meta.m) || {}, draft || {});
  let lastW = null, lastT = null;
  try { loadBody(); for (const x of bodylog) { if (x.w != null) lastW = x.w; if (x.t != null) lastT = x.t; } } catch (e) { /* pas de mesures */ }
  if (pr.sex === 'male' || pr.sex === 'female') m.sex = pr.sex;
  if (+pr.height) m.height = +pr.height;
  if (lastW != null) m.weight = +lastW; else if (+pr.weight) m.weight = +pr.weight;
  m.height = pcClamp(Math.round(+m.height || 175), 140, 210);
  m.weight = pcClamp(+m.weight || 75, 40, 160);
  // la morphologie (gras, muscle) se déduit de ce que l'app sait déjà : rien à mesurer en plus
  m.chest = m.arm = m.thigh = null;
  m.waist = lastT != null && +lastT >= 45 && +lastT <= 220 ? +lastT : null;
  m.age = PCO.ageFrom(pr.birthYear);
  m.experience = ['debutant', 'intermediaire', 'avance'].includes(pr.experience) ? pr.experience : null;
  return m;
}
function pcClean(m) { const o = {}; for (const k of Object.keys(PCO.DEFAULTS)) o[k] = m[k] ?? null; return o; }

// ---- silhouettes (cartes « Fin, Moyen… ») : proportions en fractions de la taille ----
const PC_G = 402, PC_T0 = 22, PC_CX = 142;
const PC_BASE = {
  male: { head: 0.052, neck: 0.027, sh: 0.118, chest: 0.096, waist: 0.078, hips: 0.088, thigh: 0.046, knee: 0.029, calf: 0.032, ankle: 0.017, arm: 0.027, fore: 0.023, wrist: 0.016 },
  female: { head: 0.05, neck: 0.023, sh: 0.1, chest: 0.09, waist: 0.066, hips: 0.097, thigh: 0.048, knee: 0.028, calf: 0.03, ankle: 0.016, arm: 0.022, fore: 0.019, wrist: 0.014 },
};
const PC_BMI = { head: 0.002, neck: 0.004, sh: 0.007, chest: 0.014, waist: 0.028, hips: 0.014, thigh: 0.009, knee: 0.004, calf: 0.005, ankle: 0.002, arm: 0.006, fore: 0.004, wrist: 0.001 };
const PC_BUILD = {
  fin: { sh: -0.008, chest: -0.008, waist: -0.006, hips: -0.004, thigh: -0.005, calf: -0.003, arm: -0.004, fore: -0.003, neck: -0.002 },
  athletique: { sh: 0.01, chest: 0.008, waist: -0.004, thigh: 0.003, calf: 0.002, arm: 0.006, fore: 0.003, neck: 0.002 },
  costaud: { sh: 0.02, chest: 0.016, waist: 0.008, hips: 0.004, thigh: 0.008, calf: 0.004, arm: 0.011, fore: 0.006, neck: 0.006 },
  rond: { sh: 0.004, chest: 0.012, waist: 0.032, hips: 0.016, thigh: 0.009, calf: 0.004, arm: 0.005, fore: 0.003, neck: 0.004 },
};
function pcDims(m) {
  const base = PC_BASE[m.sex === 'female' ? 'female' : 'male'], add = PC_BUILD[m.build] || {};
  const chosen = m.build && m.build !== 'auto';
  const f = pcClamp(((PCO.bmi(m.height, m.weight) || 22.5) - 22.5) / 9, -0.4, 1.3) * (chosen ? 0.5 : 1);
  const d = { H: 0.86 * (PC_G - PC_T0) };
  for (const k of Object.keys(base)) d[k] = base[k] + (PC_BMI[k] || 0) * f + (add[k] || 0);
  d.hips = Math.max(d.hips, d.waist * 0.96);
  d.sh = Math.max(d.sh, d.chest + 0.01, d.waist * 0.9);
  return d;
}
const pcR = v => Math.round(v * 10) / 10;
const pcPt = p => pcR(p[0]) + ' ' + pcR(p[1]);
function pcSpline(pts) {
  let s = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    s += 'C' + pcPt([p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]) + ' ' + pcPt([p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]) + ' ' + pcPt(p2);
  }
  return s;
}
function pcLimb(a, ra, b, rb) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  const th = Math.atan2(dy, dx), ph = Math.acos(pcClamp((ra - rb) / L, -1, 1));
  const at = (p, r, t) => [p[0] + r * Math.cos(t), p[1] + r * Math.sin(t)];
  const a1 = at(a, ra, th + ph), a2 = at(a, ra, th - ph), b1 = at(b, rb, th + ph), b2 = at(b, rb, th - ph);
  return 'M' + pcPt(a1) + 'L' + pcPt(b1) + 'A' + pcR(rb) + ' ' + pcR(rb) + ' 0 ' + (ph > Math.PI / 2 ? 1 : 0) + ' 0 ' + pcPt(b2)
    + 'L' + pcPt(a2) + 'A' + pcR(ra) + ' ' + pcR(ra) + ' 0 ' + (ph < Math.PI / 2 ? 1 : 0) + ' 0 ' + pcPt(a1) + 'Z';
}
// silhouette pleine (pictogramme), dégradé violet
function pcSilhouette(m) {
  const d = pcDims(m), H = d.H, top = PC_G - H;
  const P = (x, y) => [PC_CX + x * H, top + y * H], Q = (x, y) => [PC_CX - x * H, top + y * H];
  const mix = d.chest * 0.6 + d.waist * 0.4, wh = (d.waist + d.hips) / 2;
  const prof = [[0.15, d.neck * 0.98], [0.17, d.neck + (d.sh - d.neck) * 0.42], [0.192, d.sh * 0.97], [0.212, d.sh], [0.25, Math.max(d.chest, d.sh - 0.012)], [0.3, mix], [0.385, d.waist], [0.44, wh], [0.475, d.hips], [0.505, d.hips * 0.97]];
  const R = prof.map(([y, x]) => P(x, y)), L = prof.map(([y, x]) => Q(x, y)).reverse(), yb = top + 0.53 * H, r = R[R.length - 1], l = L[0];
  const parts = ['M' + pcPt(R[0]) + pcSpline(R) + 'Q' + pcPt([r[0] - (r[0] - PC_CX) * 0.15, yb]) + ' ' + pcPt([PC_CX, yb]) + 'Q' + pcPt([l[0] + (PC_CX - l[0]) * 0.15, yb]) + ' ' + pcPt(l) + pcSpline(L) + 'Z'];
  const sj = [d.sh - d.arm * 0.7, 0.206], ex = Math.max(d.sh + 0.004, d.waist + d.fore + 0.014), wx = Math.max(ex + 0.004, d.hips + d.wrist + 0.016);
  const hj = Math.max(d.hips - d.thigh * 0.95, d.thigh * 0.9), kx = hj * 0.82 + 0.006, ax = kx * 0.92;
  for (const S of [P, Q]) {
    const s = S(sj[0], sj[1]), e = S(ex, 0.37), w = S(wx, 0.505), hc = S(wx + 0.003, 0.535);
    parts.push(pcLimb(s, d.arm * H, e, d.fore * 0.95 * H), pcLimb(e, d.fore * H, w, d.wrist * H));
    parts.push('M' + pcPt([hc[0] - d.wrist * 1.4 * H, hc[1]]) + 'a' + pcR(d.wrist * 1.4 * H) + ' ' + pcR(0.034 * H) + ' 0 1 0 ' + pcR(d.wrist * 2.8 * H) + ' 0a' + pcR(d.wrist * 1.4 * H) + ' ' + pcR(0.034 * H) + ' 0 1 0 ' + pcR(-d.wrist * 2.8 * H) + ' 0Z');
    const h = S(hj, 0.49), k = S(kx, 0.735), c = S(kx * 0.97, 0.8), a = S(ax, 0.95);
    parts.push(pcLimb(h, d.thigh * H, k, d.knee * H), pcLimb(k, d.knee * H, c, d.calf * H), pcLimb(c, d.calf * H, a, d.ankle * H));
    const out = S === P ? 1 : -1, xa = Math.min(a[0] - out * 0.02 * H, a[0] + out * 0.034 * H), xb = Math.max(a[0] - out * 0.02 * H, a[0] + out * 0.034 * H);
    parts.push('M' + pcPt([xa, top + H]) + 'L' + pcPt([xa, top + 0.955 * H]) + 'Q' + pcPt([xa, top + 0.94 * H]) + ' ' + pcPt([(xa + xb) / 2, top + 0.94 * H]) + 'Q' + pcPt([xb, top + 0.94 * H]) + ' ' + pcPt([xb, top + 0.985 * H]) + 'L' + pcPt([xb, top + H]) + 'Z');
  }
  parts.push(pcLimb([PC_CX, top + 0.11 * H], d.neck * H, [PC_CX, top + 0.165 * H], d.neck * 1.1 * H));
  const hr = d.head * H, hcy = top + 0.064 * H, hry = 0.066 * H;
  parts.push('M' + pcPt([PC_CX - hr, hcy]) + 'a' + pcR(hr) + ' ' + pcR(hry) + ' 0 1 1 ' + pcR(2 * hr) + ' 0a' + pcR(hr) + ' ' + pcR(hry) + ' 0 1 1 ' + pcR(-2 * hr) + ' 0Z');
  return '<svg class="pc-sil" viewBox="62 ' + pcR(top - 8) + ' 160 ' + pcR(H + 16) + '" aria-hidden="true"><defs><linearGradient id="pcSg" gradientUnits="userSpaceOnUse" x1="90" y1="' + pcR(top) + '" x2="200" y2="' + pcR(top + H) + '"><stop offset="0" stop-color="#9B74F2"/><stop offset="1" stop-color="#4B2AA8"/></linearGradient></defs>'
    + '<g fill="url(#pcSg)">' + parts.map(p => '<path d="' + p + '"/>').join('') + '</g></svg>';
}
// buste (vignettes de coiffure et de barbe, aperçu du visage)
function pcBust(m, o = {}) {
  const hair = o.hair || m.hair, beard = o.beard != null ? o.beard : m.beard, female = m.sex === 'female';
  const skin = pcFind(PCO.SKINS, m.skin)[1], hc = pcFind(PCO.HAIR_COLORS, m.hairColor)[1];
  const cx = 60, cy = 54, rx = 21, ry = 26, top = cy - ry;
  const back = [], front = [];
  if (hair === 'afro') back.push('<ellipse cx="60" cy="48" rx="38" ry="35" fill="' + hc + '"/>');
  if (hair === 'ondules' || hair === 'longs') { const yb = hair === 'longs' ? 122 : 96; back.push('<path d="M36 46C30 70 30 ' + (yb - 14) + ' 33 ' + yb + 'Q60 ' + (yb + 6) + ' 87 ' + yb + 'C90 ' + (yb - 14) + ' 90 70 84 46Z" fill="' + hc + '"/>'); }
  if (hair === 'queue') back.push('<path d="' + pcLimb([73, 30], 7, [97, 74], 3) + '" fill="' + hc + '"/>');
  if (hair === 'chignon') back.push('<circle cx="60" cy="24" r="11" fill="' + hc + '"/>');
  if (hair !== 'chauve') {
    const fr = hair === 'rases' ? 33 : 40, lift = hair === 'boucles' ? 8 : hair === 'rases' ? 1 : 5;
    front.push('<path d="M' + (cx - rx * 1.06) + ' 60C' + (cx - rx * 1.18) + ' ' + (top - lift) + ' ' + (cx + rx * 1.18) + ' ' + (top - lift) + ' ' + (cx + rx * 1.06) + ' 60Q' + (cx + rx * 0.6) + ' ' + (fr - 3) + ' ' + cx + ' ' + fr + 'Q' + (cx - rx * 0.6) + ' ' + (fr - 3) + ' ' + (cx - rx * 1.06) + ' 60Z" fill="' + hc + '"' + (hair === 'rases' ? ' opacity=".75"' : '') + '/>');
    if (hair === 'boucles') for (let i = 0; i < 7; i++) { const a = Math.PI * (1.08 + i * 0.14); front.push('<circle cx="' + pcR(cx + Math.cos(a) * rx * 1.04) + '" cy="' + pcR(cy - 4 + Math.sin(a) * ry * 0.98) + '" r="6.5" fill="' + hc + '"/>'); }
  }
  if (!female && beard && beard !== 'aucune') {
    if (beard === 'moustache') front.push('<path d="M51 69Q60 64 69 69Q60 72 51 69Z" fill="' + hc + '"/>');
    else { const low = beard === 'longue' ? 94 : 82; front.push('<path d="M39 56Q40 ' + (low - 2) + ' 60 ' + low + 'Q80 ' + (low - 2) + ' 81 56L77 62Q72 73 60 73Q48 73 43 62Z" fill="' + hc + '"' + (beard === 'naissante' ? ' opacity=".32"' : '') + '/>'); }
  }
  return '<svg class="pc-bust" viewBox="0 0 120 130" aria-hidden="true">' + back.join('')
    + '<path d="M10 130C14 104 34 96 48 94L72 94C86 96 106 104 110 130Z" fill="#2E2A38"/>'
    + '<rect x="51" y="74" width="18" height="24" rx="8" fill="' + skin + '"/>'
    + '<ellipse cx="' + (cx - rx) + '" cy="58" rx="4" ry="6.5" fill="' + skin + '"/><ellipse cx="' + (cx + rx) + '" cy="58" rx="4" ry="6.5" fill="' + skin + '"/>'
    + '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="' + skin + '"/>' + front.join('') + '</svg>';
}

// ---- le créateur ----
function persoOpen(opts = {}) {
  if (PC) return;
  const pr = opts.profile || PROFILE || {};
  PC = { from: opts.from || 'profil', onClose: opts.onClose || null, m: pcInitial(opts.profile), birthYear: pr.birthYear, name: (pr.firstName || '').trim(),
    step: persoHas() && !opts.redo ? 'vue' : 'depart', path: null, photo: null, consent: false, drafts: [], pick: 0, cur: null, hist: [], busy: false, err: '', ctrl: null };
  const node = document.createElement('div');
  node.className = 'pc'; node.id = 'perso';
  node.innerHTML = '<div class="pc-bg" aria-hidden="true"></div>'
    + '<header class="pc-top"><button type="button" class="pc-ic" data-pc="back" aria-label="Retour">' + TRUI.ICON.back + '</button>'
    + '<p class="pc-hd-t" id="pcHdT">Ton personnage</p>'
    + '<button type="button" class="pc-ic" data-pc="close" aria-label="Fermer">' + TRUI.ICON.close + '</button></header>'
    + '<div class="pc-stage" id="pcStage"></div>'
    + '<section class="pc-sheet"><div class="pc-say"><img src="' + RENIMG('concentre') + '" alt=""><p id="pcSay" role="status" aria-live="polite"></p></div>'
    + '<div class="pc-ctl" id="pcCtl"></div><div class="pc-foot" id="pcFoot"></div></section>'
    + '<input type="file" id="pcFile" accept="image/*" hidden>';
  node.addEventListener('click', pcClick);
  node.addEventListener('change', pcChange);
  PC.close = TRUI.openLayer(node, { sheet: false, label: 'Création de ton personnage', guard: () => pcAskClose(), onClose: pcClosed });
  PC.node = node;
  pcRender(true);
}
function pcClosed() {
  if (!PC) return;
  if (PC.ctrl) try { PC.ctrl.abort(); } catch (e) { /* rien */ }
  clearInterval(PC.sayT);
  const cb = PC.onClose; PC = null;   // la photo part avec l'état du créateur
  try { renderProfileP1(); } catch (e) { /* rien */ }
  if (cb) cb();
}
async function pcAskClose() {
  if (!PC) return;
  if (PC.ctrl) {
    if (!(await TRUI.ask({ title: 'Arrêter le dessin ?', text: 'Ce dessin compte quand même dans ceux du mois.', ok: 'Arrêter', cancel: 'Attendre' }))) return;
  } else if (PC.cur && ['choix', 'retouche', 'carte'].includes(PC.step)) {
    const keep = await TRUI.ask({ title: 'Tu gardes ce personnage ?', ok: 'Le garder', cancel: 'Non' });
    if (!PC) return;
    if (keep) { await pcSave(); return; }
  } else if (PC.step !== 'vue') jset('perso:draft', pcClean(PC.m));
  if (PC) PC.close();
}
function pcSay(t) { const el = document.getElementById('pcSay'); if (el) el.textContent = t; }
const pcBtn = (act, label, cls, extra) => '<button type="button" class="' + (cls || 'pc-go') + '" data-pc="' + act + '"' + (extra || '') + '>' + label + '</button>';
const pcSw = (key, list, cur, lbl) => '<div class="pc-sw" role="group" aria-label="' + esc(lbl) + '">' + list.map(([v, hex]) => '<button type="button" data-set="' + key + '" data-val="' + v + '" style="--c:' + hex + '" aria-pressed="' + (cur === v) + '" aria-label="' + esc(lbl) + ' ' + v.replace('s', '') + '"></button>').join('') + '</div>';
function pcTier() {
  try { const xp = totalXP(), rk = RANKS[rankIdx(xp)][0]; return { rk, tier: RANK_T[rk][0], lvl: lvlOf(xp), xp }; } catch (e) { return { rk: 'E', tier: 'e', lvl: 1, xp: 0 }; }
}
function pcCard(img, reveal) {
  const t = pcTier(), name = PC.name || (PROFILE && PROFILE.firstName) || 'Toi';
  return '<div class="pc-card3' + (reveal && !REDUCED ? ' reveal' : '') + '" data-tier="' + t.tier + '"><div class="pc-card3-art"><img src="' + img + '" alt="Ton personnage"></div>'
    + '<div class="pc-card3-foot"><span class="rk-em" data-tier="' + t.tier + '" aria-hidden="true"><span class="rk-em-in"><span class="rk-em-k">Rang</span><span class="rk-em-l">' + t.rk + '</span></span></span>'
    + '<div><b>' + esc(name) + '</b><span>Niveau ' + t.lvl + ' · Rang ' + t.rk + '</span></div></div><i class="pc-card3-shine" aria-hidden="true"></i></div>';
}

function pcRender(full) {
  if (!PC) return;
  const s = PC.step, root = PC.node;
  root.dataset.step = s;
  document.getElementById('pcHdT').textContent = PC_TITLE[s] || 'Ton personnage';
  clearInterval(PC.sayT);
  if (s === 'dessin') {
    const lines = PC.photo ? PC_DRAWING : PC_DRAWING.slice(1);
    let i = 0; pcSay(lines[0]);
    PC.sayT = setInterval(() => { i = Math.min(lines.length - 1, i + 1); pcSay(lines[i]); }, 5200);
  } else pcSay(PC_SAY[s] || '');
  const stage = document.getElementById('pcStage'), ctl = document.getElementById('pcCtl'), foot = document.getElementById('pcFoot');
  ctl.innerHTML = ''; foot.innerHTML = '';
  ({ depart: pcDepart, silhouette: pcSilStep, look: pcLook, pret: pcPret, dessin: pcDessin, choix: pcChoix, retouche: pcRetouche, carte: pcCarte, vue: pcVue })[s](stage, ctl, foot, full);
  if (full) { ctl.scrollTop = 0; ctl.classList.remove('in'); void ctl.offsetWidth; ctl.classList.add('in'); }
}
// Départ : avec ou sans photo
function pcDepart(stage, ctl) {
  stage.innerHTML = '<img class="pc-ren" src="' + RENIMG('pret') + '" alt="">';
  const ok = PCO.photoAllowed(PC.birthYear);
  ctl.innerHTML = '<div class="pc-opts">'
    + '<button type="button" class="pc-opt" data-pc="pick"' + (ok ? '' : ' disabled') + '><span class="pc-opt-ic"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.6"/></svg></span>'
    + '<div><b>Avec une photo</b><span>' + (ok ? 'Le plus ressemblant. En pied, dans la tenue voulue.' : 'Réservé aux 18 ans et plus.') + '</span></div>' + (ok ? '<em>Conseillé</em>' : '') + '</button>'
    + '<button type="button" class="pc-opt" data-pc="sil"><span class="pc-opt-ic">' + pcSilhouette(Object.assign({}, PC.m, { build: 'athletique' })) + '</span>'
    + '<div><b>Sans photo</b><span>Tu choisis ta silhouette et ta coiffure.</span></div></button></div>'
    + (PC.err ? '<p class="pc-err" role="alert">' + esc(PC.err) + '</p>' : '')
    + '<p class="pc-note">Ta silhouette part de ton profil et de tes pesées : rien à mesurer.</p>';
}
// une silhouette « type » : le poids de la carte, sauf « Comme moi » qui garde celui du profil
function pcBuildM(build) {
  const m = Object.assign({}, PC.m, { build });
  if (build !== 'auto') m.weight = pcFind(PC_BUILDS, build)[2] * Math.pow(m.height / 100, 2);
  return m;
}
// Sans photo : la silhouette
function pcSilStep(stage, ctl, foot) {
  const m = PC.m;
  stage.innerHTML = '<div class="pc-big">' + pcSilhouette(pcBuildM(m.build)) + '</div>';
  ctl.innerHTML = '<div class="pc-seg" role="group" aria-label="Sexe">' + PCO.SEXES.map(([v, l]) => '<button type="button" data-set="sex" data-val="' + v + '" aria-pressed="' + (m.sex === v) + '">' + l + '</button>').join('') + '</div>'
    + '<div class="pc-sils" role="group" aria-label="Silhouette">' + PC_BUILDS.map(([v, l]) => '<button type="button" data-set="build" data-val="' + v + '" aria-pressed="' + (m.build === v) + '">' + pcSilhouette(pcBuildM(v)) + '<span>' + l + '</span></button>').join('') + '</div>';
  foot.innerHTML = pcBtn('next', 'Continuer');
}
// Sans photo : le visage
function pcLook(stage, ctl, foot) {
  const m = PC.m, female = m.sex === 'female';
  stage.innerHTML = '<div class="pc-big pc-big-bust">' + pcBust(m) + '</div>';
  ctl.innerHTML = '<p class="pc-k">Teint</p>' + pcSw('skin', PCO.SKINS, m.skin, 'Teint')
    + '<p class="pc-k">Coiffure</p><div class="pc-busts" role="group" aria-label="Coiffure">' + PCO.HAIRS.map(([v, l]) => '<button type="button" data-set="hair" data-val="' + v + '" aria-pressed="' + (m.hair === v) + '">' + pcBust(m, { hair: v, beard: 'aucune' }) + '<span>' + esc(l) + '</span></button>').join('') + '</div>'
    + (m.hair === 'chauve' ? '' : '<p class="pc-k">Couleur</p>' + pcSw('hairColor', PCO.HAIR_COLORS, m.hairColor, 'Couleur des cheveux'))
    + (female ? '' : '<p class="pc-k">Barbe</p><div class="pc-busts" role="group" aria-label="Barbe">' + PCO.BEARDS.map(([v, l]) => '<button type="button" data-set="beard" data-val="' + v + '" aria-pressed="' + (m.beard === v) + '">' + pcBust(m, { beard: v }) + '<span>' + esc(l) + '</span></button>').join('') + '</div>');
  foot.innerHTML = pcBtn('next', 'Continuer');
}
// Prêt : la tenue, l'accord, le lancement
function pcQuotaLine() {
  if (!MS.perso.ready()) return 'Il faut un compte Grind (gratuit) pour lancer le dessin : 3 dessins par mois.';
  const q = MS.perso.quota();
  if (!q) return '';
  if (q.limit == null) return 'Dessins illimités avec ton offre.';
  const left = Math.max(0, q.limit - q.used);
  return left ? 'Il te reste ' + left + ' dessin' + (left > 1 ? 's' : '') + ' ce mois-ci (les trois propositions comptent pour un, chaque retouche aussi).' : 'Tu as utilisé tes ' + q.limit + ' dessins du mois. Ils reviennent le 1er.';
}
function pcLeft() { const q = MS.perso.quota(); return !q || q.limit == null ? Infinity : Math.max(0, q.limit - q.used); }
function pcPret(stage, ctl, foot) {
  const m = PC.m, ph = !!PC.photo, female = m.sex === 'female';
  if (!PCO.outfitFits(m.sex, m.outfit)) m.outfit = 'debardeur';
  stage.innerHTML = ph ? '<div class="pc-pola"><img src="' + PC.photo.url + '" alt="Ta photo"><span>Ta photo</span></div>' : '<div class="pc-big">' + pcSilhouette(pcBuildM(m.build)) + '</div>';
  // avec une photo, le perso porte la tenue de la photo (le prompt le demande) : pas de choix ici
  ctl.innerHTML = '<p class="pc-k">Tenue</p>' + (ph ? '<p class="pc-note" id="pcTenue">Celle de ta photo : ton perso la porte telle quelle.</p>'
    : '<div class="pc-chips" role="group" aria-label="Tenue">' + PCO.OUTFITS.filter(o => PCO.outfitFits(m.sex, o[0])).map(([v, l]) => '<button type="button" class="pc-chip" data-set="outfit" data-val="' + v + '" aria-pressed="' + (m.outfit === v) + '">' + esc(l) + '</button>').join('') + '</div>')
    + (ph ? '<div class="pc-row1">' + pcBtn('pick', 'Changer de photo', 'pc-mini') + '</div>' : '')
    + '<label class="pc-ok"><input type="checkbox" id="pcOk"' + (PC.consent ? ' checked' : '') + '><span>J’accepte que ' + (ph ? 'ma photo et une description en mots soient envoyées' : 'une description en mots soit envoyée') + ' à OpenAI pour ce dessin.</span></label>'
    + '<p class="pc-legal">OpenAI (États-Unis) dessine. Il ne reçoit ni tes mesures en chiffres ni ton prénom, peut garder ces données jusqu’à 30 jours pour lutter contre les abus et ne s’en sert pas pour entraîner ses modèles.' + (ph ? ' Ta photo n’est gardée ni sur ton téléphone ni par Grind.' : '') + ' Ton personnage reste sur ce téléphone.</p>'
    + (PC.err ? '<p class="pc-err" role="alert">' + esc(PC.err) + '</p>' : '')
    + '<p class="pc-q" id="pcQ">' + esc(pcQuotaLine()) + '</p>';
  pcPretFoot(foot);
  if (MS.perso.ready() && !PC.quotaAsked) { PC.quotaAsked = true; MS.perso.refreshQuota().then(() => { if (PC && PC.step === 'pret') { const q = document.getElementById('pcQ'); if (q) q.textContent = pcQuotaLine(); pcPretFoot(document.getElementById('pcFoot')); } }); }
}
function pcPretFoot(foot) {
  if (!foot) return;
  if (!MS.perso.ready()) { foot.innerHTML = pcBtn('login', 'Me connecter pour dessiner'); return; }
  const none = pcLeft() === 0;
  foot.innerHTML = pcBtn('draw', none ? 'Plus de dessin ce mois-ci' : 'Dessiner 3 propositions', 'pc-go', (!PC.consent || none) ? ' disabled' : '');
}
function pcDessin(stage, ctl, foot) {
  stage.innerHTML = '<div class="pc-drawing">' + (PC.photo ? '<img class="pc-drawing-ph" src="' + PC.photo.url + '" alt="">' : '') + '<img class="pc-ren" src="' + RENIMG('concentre') + '" alt=""><div class="pc-spark" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div></div>';
  ctl.innerHTML = '<div class="pc-bar" aria-hidden="true"><i></i></div><p class="pc-note">En général moins d’une minute. Si tu annules, ce dessin compte quand même.</p>';
  foot.innerHTML = pcBtn('cancel', 'Annuler', 'pc-alt');
}
function pcChoix(stage, ctl, foot) {
  stage.innerHTML = '<img class="pc-img on" src="' + PC.drafts[PC.pick] + '" alt="Proposition ' + (PC.pick + 1) + '">';
  ctl.innerHTML = '<div class="pc-thumbs" role="group" aria-label="Propositions">' + PC.drafts.map((src, i) => '<button type="button" data-draft="' + i + '" aria-pressed="' + (i === PC.pick) + '" aria-label="Proposition ' + (i + 1) + '"><img src="' + src + '" alt=""></button>').join('') + '</div>'
    + (PC.err ? '<p class="pc-err" role="alert">' + esc(PC.err) + '</p>' : '');
  foot.innerHTML = pcBtn('take', 'Je prends celui-là') + pcBtn('draw', 'Trois autres propositions', 'pc-alt', pcLeft() ? '' : ' disabled');
}
function pcRetouche(stage, ctl, foot) {
  const female = PC.m.sex === 'female', left = pcLeft();
  stage.innerHTML = '<img class="pc-img on" src="' + PC.cur + '" alt="Ton personnage">' + (PC.busy ? '<div class="pc-busy"><span></span><b>Ren retouche…</b></div>' : '');
  const list = PCO.EDITS.filter(([id]) => !(female && (id === 'barbe' || id === 'rase')));
  ctl.innerHTML = '<div class="pc-chips pc-edits" role="group" aria-label="Retouches">' + list.map(([id, l]) => '<button type="button" class="pc-chip" data-edit="' + id + '"' + (PC.busy || !left ? ' disabled' : '') + '>' + esc(l) + '</button>').join('') + '</div>'
    + (PC.hist.length ? '<div class="pc-row1">' + pcBtn('undo', 'Annuler la retouche', 'pc-mini', PC.busy ? ' disabled' : '') + '</div>' : '')
    + (PC.err ? '<p class="pc-err" role="alert">' + esc(PC.err) + '</p>' : '')
    + '<p class="pc-note">' + (left === Infinity ? 'Chaque retouche garde le reste du dessin.' : left ? 'Chaque retouche compte pour un dessin. Il t’en reste ' + left + '.' : 'Plus de retouche possible ce mois-ci.') + '</p>';
  foot.innerHTML = PC.busy ? pcBtn('cancel', 'Annuler la retouche en cours', 'pc-alt') : pcBtn('final', 'C’est moi !');
}
function pcCarte(stage, ctl, foot, full) {
  stage.innerHTML = pcCard(PC.cur, full);
  ctl.innerHTML = '<p class="pc-note">Tu pourras le refaire depuis ton Profil.</p>';
  foot.innerHTML = pcBtn('save', 'Garder mon personnage') + pcBtn('back2', 'Retoucher encore', 'pc-alt');
}
function pcVue(stage, ctl, foot) {
  const meta = jget('perso:meta', null);
  stage.innerHTML = pcCard(sget('perso:img'), false);
  const when = meta && meta.date ? 'Dessiné le ' + TB.parseDay(meta.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) + '.' : '';
  ctl.innerHTML = '<p class="pc-note">' + esc(when) + ' Il reste sur ce téléphone.</p>';
  foot.innerHTML = (MS.cloud.enabled ? pcBtn('redo', 'Le refaire') : '') + '<div class="pc-row2">' + pcBtn('delete', 'Supprimer', 'pc-alt pc-danger') + pcBtn('done', 'Fermer', 'pc-alt') + '</div>';
}

function pcErrText(e) {
  return ({
    quota: 'Tu as utilisé tes dessins du mois. Ils reviennent le 1er.',
    refused: 'Le filtre de sécurité d’OpenAI a bloqué ce dessin. Essaie une autre photo ou une autre tenue. Ce dessin ne t’a pas été compté.',
    credit: 'Le dessin est indisponible pour le moment : le crédit OpenAI du serveur est épuisé. Ce dessin ne t’a pas été compté.',
    verify: 'Le dessin est indisponible : le modèle d’image n’est pas accessible avec le compte OpenAI du serveur. Ce dessin ne t’a pas été compté.',
    config: 'Le dessin est indisponible : la clé OpenAI du serveur est absente ou refusée. Ce dessin ne t’a pas été compté.',
    busy: 'Le dessinateur est débordé. Réessaie dans un moment. Ce dessin ne t’a pas été compté.',
    rate: 'Trop de demandes en même temps. Réessaie dans une minute.',
    network: 'Pas de connexion. Vérifie ton réseau et réessaie.',
    session: 'Ta session a expiré. Reconnecte-toi pour dessiner.',
    off: 'Le dessin n’est pas disponible sur cette version de l’app.',
  })[e && e.code] || 'Le dessin n’a pas marché' + (e && e.message ? ' (' + e.message + ')' : '') + '. Réessaie.';
}
async function pcGenerate() {
  if (!PC) return;
  if (!MS.perso.ready()) { MS.openAccount({ from: 'perso' }); return; }
  const back = PC.step;
  PC.err = ''; PC.ctrl = new AbortController(); PC.step = 'dessin'; pcRender(true);
  try {
    const r = await MS.perso.generate(PC.m, { photo: PC.photo, n: 3, signal: PC.ctrl.signal });
    if (!PC) return;
    PC.drafts = r.images; PC.pick = 0; PC.step = 'choix'; pcRender(true);
  } catch (e) {
    if (!PC) return;
    if (e.code !== 'abort') PC.err = pcErrText(e);
    PC.step = back === 'choix' && PC.drafts.length ? 'choix' : 'pret'; pcRender(true);
  } finally { if (PC) PC.ctrl = null; }
}
async function pcEdit(action) {
  if (!PC || PC.busy) return;
  PC.err = ''; PC.busy = true; PC.ctrl = new AbortController();
  if (action === 'tenue') PC.m.outfit = PCO.nextOutfit(PC.m);
  pcRender(false);
  try {
    const r = await MS.perso.edit(PC.cur, action, PC.m, { photo: PC.photo, signal: PC.ctrl.signal });
    if (!PC) return;
    PC.hist.push(PC.cur); PC.cur = r.images[0];
  } catch (e) { if (PC && e.code !== 'abort') PC.err = pcErrText(e); }
  if (PC) { PC.busy = false; PC.ctrl = null; pcRender(false); }
}
async function pcSave() {
  if (!PC || !PC.cur) return;
  const img = PC.cur; let face = '';
  try { face = await MS.perso.face(img); } catch (e) { face = ''; }
  sset('perso:img', img);
  if (face) sset('perso:face', face); else sdel('perso:face');
  jset('perso:meta', { date: todayStr(), m: pcClean(PC.m), photo: !!PC.photo });
  sdel('perso:draft');
  if (!PC) return;
  PC.cur = null; PC.drafts = []; PC.close();
  TRUI.toast('Ton personnage est prêt.');
}
async function pcDelete() {
  const ok = await TRUI.ask({ title: 'Supprimer ton personnage ?', text: 'Il sera effacé de ce téléphone. Tu pourras en dessiner un autre.', ok: 'Supprimer', danger: true });
  if (!ok || !PC) return;
  sdel('perso:img'); sdel('perso:face'); sdel('perso:meta');
  PC.close();
}

function pcGo(step) { if (!PC) return; PC.err = ''; PC.step = step; if (step === 'pret') PC.quotaAsked = false; jset('perso:draft', pcClean(PC.m)); pcRender(true); }
async function pcClick(e) {
  if (!PC) return;
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const m = PC.m, act = b.dataset.pc;
  if (b.dataset.set) {
    const k = b.dataset.set;
    m[k] = b.dataset.val;
    if (k === 'sex' && m.sex === 'female') m.beard = 'aucune';
    const ctl = document.getElementById('pcCtl'), keep = ctl.scrollTop;
    pcRender(false);
    ctl.scrollTop = keep;
    return;
  }
  if (b.dataset.draft != null) {
    PC.pick = +b.dataset.draft;
    const img = document.querySelector('#pcStage .pc-img'); if (img) img.src = PC.drafts[PC.pick];
    document.querySelectorAll('#pcCtl [data-draft]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    return;
  }
  if (b.dataset.edit) { pcEdit(b.dataset.edit); return; }
  if (act === 'back') {
    const s = PC.step;
    if (s === 'depart' || s === 'vue' || s === 'dessin') { pcAskClose(); return; }
    if (s === 'retouche' && PC.busy) return;
    if (s === 'choix') { if (await TRUI.ask({ title: 'Revenir aux réglages ?', text: 'Ces propositions seront perdues.', ok: 'Revenir', cancel: 'Rester' })) { PC.drafts = []; PC.cur = null; pcGo('pret'); } return; }
    pcGo({ silhouette: 'depart', look: 'silhouette', pret: PC.path === 'photo' ? 'depart' : 'look', retouche: 'choix', carte: 'retouche' }[s] || 'depart');
    return;
  }
  if (act === 'close' || act === 'done') { pcAskClose(); return; }
  if (act === 'pick') { const f = document.getElementById('pcFile'); f.value = ''; f.click(); return; }
  if (act === 'sil') { PC.path = 'sil'; PC.photo = null; PC.consent = false; pcGo('silhouette'); return; }
  if (act === 'next') { pcGo(PC.step === 'silhouette' ? 'look' : 'pret'); return; }
  if (act === 'login') { MS.openAccount({ from: 'perso' }); return; }
  if (act === 'draw') { pcGenerate(); return; }
  if (act === 'cancel') { if (PC.ctrl) PC.ctrl.abort(); return; }
  if (act === 'take') { PC.cur = PC.drafts[PC.pick]; PC.hist = []; pcGo('retouche'); return; }
  if (act === 'undo') { if (PC.hist.length) { PC.cur = PC.hist.pop(); pcRender(false); } return; }
  if (act === 'final') { pcGo('carte'); return; }
  if (act === 'back2') { pcGo('retouche'); return; }
  if (act === 'save') { pcSave(); return; }
  if (act === 'redo') { PC.cur = null; PC.drafts = []; PC.photo = null; PC.path = null; pcGo('depart'); return; }
  if (act === 'delete') { pcDelete(); }
}
async function pcChange(e) {
  if (!PC) return;
  if (e.target.id === 'pcOk') { PC.consent = e.target.checked; pcPretFoot(document.getElementById('pcFoot')); return; }
  if (e.target.id !== 'pcFile') return;
  const f = e.target.files && e.target.files[0]; if (!f) return;
  PC.err = '';
  try {
    const ph = await MS.perso.photo(f);
    if (!PC) return;
    PC.photo = ph; PC.path = 'photo'; PC.consent = false; PC.m.build = 'auto';
    pcGo('pret');
  } catch (err) { if (PC) { PC.err = 'Cette image ne peut pas être lue. Essaie une autre photo.'; pcRender(false); } }
}
// connexion depuis le créateur : on reprend là où on en était
window.addEventListener('ms:auth', () => { if (PC && PC.step === 'pret') { PC.quotaAsked = false; PC.err = ''; pcRender(false); } });

// ---- Profil : le portrait et la ligne « Mon personnage » ----
const _renderPfFacePc = renderPfFace;
renderPfFace = function () {
  const f = persoFace(), box = document.getElementById('pfFace');
  if (!f || !box) return _renderPfFacePc();
  const nm = document.getElementById('pfName'); if (nm) nm.textContent = PROFILE && PROFILE.firstName ? PROFILE.firstName : 'Ton profil';
  pfFaceHash = '';
  let im = box.querySelector('img.pc-face');
  if (!im) { box.innerHTML = ''; im = document.createElement('img'); im.className = 'pc-face'; im.alt = ''; box.appendChild(im); }
  if (im.getAttribute('src') !== f) im.src = f;
};
function renderPersoRow() {
  const row = document.getElementById('pfPersoRow'); if (!row) return;
  const has = persoHas();
  row.hidden = !MS.cloud.enabled && !has;
  const meta = jget('perso:meta', null);
  document.getElementById('pfPersoS').textContent = has ? (meta && meta.date ? 'Dessiné le ' + TB.parseDay(meta.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : 'Prêt') : 'Aucun';
  document.getElementById('pfPersoB').textContent = has ? 'Voir' : 'Créer';
}
const _renderProfileP1Pc = renderProfileP1;
renderProfileP1 = function () { _renderProfileP1Pc(); renderPersoRow(); };
document.getElementById('pfPersoB').onclick = () => persoOpen({ from: 'profil' });
renderPersoRow();
