// ===== Personnage dessiné par l'IA : le créateur, « comme dans un jeu » =====
// Corps (silhouette en direct) → style → photo (facultative, 18 ans et plus) → accord →
// Ren dessine → on valide ou on redessine. Le dessin passe par le serveur (MS.perso) ;
// il reste ensuite sur ce téléphone : perso:img (le personnage entier, fond transparent),
// perso:face (portrait du Profil), perso:meta (date et réglages). La photo n'est jamais gardée.

const PCO = MS.perso.options;
const PC_STEPS = ['corps', 'style', 'photo', 'accord'];
const PC_NAMES = { corps: 'Corps', style: 'Style', photo: 'Photo', accord: 'Accord' };
const PC_SAY = {
  corps: 'Règle ta silhouette. Pas besoin d’être précis au centimètre.',
  style: 'Maintenant, ton style.',
  photo: 'Une photo de ton visage m’aide à te ressembler. C’est facultatif.',
  accord: 'Tout est prêt. On lance le dessin ?',
  resultat: 'Et voilà ! Ça te ressemble ?',
  vue: 'Ton personnage.',
};
const PC_DRAWING = ['Je prends tes mesures…', 'Je cale les proportions…', 'J’encre le trait…', 'Je pose les couleurs…', 'Je soigne les détails…', 'Dernières retouches…', 'Encore quelques secondes…'];
const PC_HAIR_TAG = { courts: 'cheveux courts', rases: 'cheveux rasés', boucles: 'cheveux bouclés', afro: 'coupe afro', ondules: 'cheveux mi-longs', longs: 'cheveux longs', queue: 'queue-de-cheval', chignon: 'chignon', chauve: 'crâne rasé' };
const PC_MES = [
  ['chest', 'Tour de poitrine', 70, 150, 1, 20],
  ['waist', 'Tour de taille', 55, 150, 1, 20],
  ['arm', 'Tour de bras', 20, 55, 0.5, 5],
  ['thigh', 'Tour de cuisse', 35, 85, 0.5, 10],
];
let PC = null;   // le créateur ouvert

const persoHas = () => !!sget('perso:img');
const persoFace = () => sget('perso:face') || '';
const pcFind = (list, id) => list.find(x => x[0] === id) || list[0];
const pcClamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pcFr = (v, n) => Number(v).toFixed(n).replace('.', ',');

// ---- réglages de départ : le profil, la dernière pesée, puis les réglages déjà faits ----
function pcInitial(profile) {
  const pr = profile || PROFILE || {};
  const meta = jget('perso:meta', null), draft = jget('perso:draft', null);
  const m = Object.assign({}, PCO.DEFAULTS, (meta && meta.m) || {}, draft || {});
  let lastW = null, lastT = null;
  try { loadBody(); for (const x of bodylog) { if (x.w != null) lastW = x.w; if (x.t != null) lastT = x.t; } } catch (e) { /* pas de mesures */ }
  if (pr.sex === 'male' || pr.sex === 'female') m.sex = pr.sex;
  if (+pr.height) m.height = +pr.height;
  if (lastW != null) m.weight = +lastW; else if (+pr.weight) m.weight = +pr.weight;
  if (m.waist == null && lastT != null) m.waist = +lastT;
  m.height = pcClamp(Math.round(+m.height || 175), 140, 210);
  m.weight = pcClamp(Math.round((+m.weight || 75) * 2) / 2, 40, 160);
  for (const [k, , a, b] of PC_MES) if (m[k] != null) m[k] = pcClamp(+m[k], a, b);
  return m;
}
function pcClean(m) { const o = {}; for (const k of Object.keys(PCO.DEFAULTS)) o[k] = m[k] ?? null; return o; }

// ---- la silhouette : proportions (en fractions de la taille) d'après les réglages ----
const PC_G = 402, PC_T0 = 22, PC_CX = 142;   // sol, haut de la règle (2,10 m), axe du corps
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
  const female = m.sex === 'female', base = PC_BASE[female ? 'female' : 'male'];
  const chosen = m.build && m.build !== 'auto', add = PC_BUILD[m.build] || {};
  const f = pcClamp(((PCO.bmi(m.height, m.weight) || 22.5) - 22.5) / 9, -0.4, 1.3) * (chosen ? 0.5 : 1);
  const d = { H: (m.height / 210) * (PC_G - PC_T0) };
  for (const k of Object.keys(base)) d[k] = base[k] + (PC_BMI[k] || 0) * f + (add[k] || 0);
  const c = (cm, k) => cm / (2 * Math.PI) / m.height * k;   // tour mesuré → demi-largeur
  if (m.chest) d.chest = c(m.chest, 1.05);
  if (m.waist) d.waist = c(m.waist, 1.15);
  if (m.arm) { d.arm = c(m.arm, 1); d.fore = Math.max(d.fore, d.arm * 0.82); }
  if (m.thigh) { d.thigh = c(m.thigh, 1); d.knee = Math.max(d.knee, d.thigh * 0.6); }
  d.hips = Math.max(d.hips, d.waist * 0.96);
  d.sh = Math.max(d.sh, d.chest + 0.01, d.waist * 0.9);
  return d;
}
// fondu entre deux silhouettes (changement de sexe, de carrure…)
const pcMix = (a, b, t) => { const o = {}; for (const k of Object.keys(b)) o[k] = a[k] + (b[k] - a[k]) * t; return o; };

// ---- dessin vectoriel de la silhouette ----
const pcR = v => Math.round(v * 10) / 10;
const pcPt = p => pcR(p[0]) + ' ' + pcR(p[1]);
function pcSpline(pts) {   // Catmull-Rom → Bézier, à la suite du premier point
  let s = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    s += 'C' + pcPt([p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]) + ' ' + pcPt([p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]) + ' ' + pcPt(p2);
  }
  return s;
}
// membre effilé : deux cercles reliés par leurs tangentes
function pcLimb(a, ra, b, rb) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  const th = Math.atan2(dy, dx), ph = Math.acos(pcClamp((ra - rb) / L, -1, 1));
  const at = (p, r, t) => [p[0] + r * Math.cos(t), p[1] + r * Math.sin(t)];
  const a1 = at(a, ra, th + ph), a2 = at(a, ra, th - ph), b1 = at(b, rb, th + ph), b2 = at(b, rb, th - ph);
  return 'M' + pcPt(a1) + 'L' + pcPt(b1) + 'A' + pcR(rb) + ' ' + pcR(rb) + ' 0 ' + (ph > Math.PI / 2 ? 1 : 0) + ' 0 ' + pcPt(b2)
    + 'L' + pcPt(a2) + 'A' + pcR(ra) + ' ' + pcR(ra) + ' 0 ' + (ph < Math.PI / 2 ? 1 : 0) + ' 0 ' + pcPt(a1) + 'Z';
}
function pcFigure(d, m, focus) {
  const H = d.H, top = PC_G - H, female = m.sex === 'female';
  const P = (fx, fy) => [PC_CX + fx * H, top + fy * H], Q = (fx, fy) => [PC_CX - fx * H, top + fy * H];
  const skin = pcFind(PCO.SKINS, m.skin)[1], hairC = pcFind(PCO.HAIR_COLORS, m.hairColor)[1];
  let outfit = m.outfit; if (outfit === 'brassiere' && !female) outfit = 'debardeur';
  const shapes = [], clip = [];
  const add = (dd, fill, extra) => { shapes.push('<path d="' + dd + '" fill="' + fill + '"' + (extra || '') + '/>'); };
  const body = (dd) => { add(dd, skin); clip.push(dd); };
  // bande du tronc ou d'un vêtement : profil [[y, demi-largeur], …] ; bas arrondi vers l'entrejambe ou droit
  const band = (prof, opt = {}) => {
    const R = prof.map(([y, x]) => P(x, y)), L = prof.map(([y, x]) => Q(x, y)).reverse();
    let s = 'M' + pcPt(R[0]) + pcSpline(R);
    const r = R[R.length - 1], l = L[0];
    if (opt.crotch) { const yb = top + d.crotch * H; s += 'Q' + pcPt([r[0] - (r[0] - PC_CX) * 0.15, yb]) + ' ' + pcPt([PC_CX, yb]) + 'Q' + pcPt([l[0] + (PC_CX - l[0]) * 0.15, yb]) + ' ' + pcPt(l); }
    else s += 'L' + pcPt(l);
    s += pcSpline(L);
    if (opt.scoop) s += 'Q' + pcPt([PC_CX, L[L.length - 1][1] + opt.scoop * H]) + ' ' + pcPt(R[0]);
    return s + 'Z';
  };
  d = Object.assign({ crotch: 0.53 }, d);
  const mix = d.chest * 0.6 + d.waist * 0.4, wh = (d.waist + d.hips) / 2;
  // articulations (côté droit de l'image ; la gauche en miroir)
  const sj = [d.sh - d.arm * 0.7, 0.206], ex = Math.max(d.sh + 0.004, d.waist + d.fore + 0.014), wx = Math.max(ex + 0.004, d.hips + d.wrist + 0.016);
  const el = [ex, 0.37], wr = [wx, 0.505];
  const hj = Math.max(d.hips - d.thigh * 0.95, d.thigh * 0.9), kx = hj * 0.82 + 0.006, ax = kx * 0.92;
  const side = (fn) => { fn(P); fn(Q); };
  const at = (p, s) => (s === P ? P(p[0], p[1]) : Q(p[0], p[1]));
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  // cheveux derrière la tête
  const hr = d.head * H, hcy = top + 0.064 * H, hry = 0.066 * H;
  if (m.hair === 'afro') add('M' + pcPt([PC_CX - hr * 1.75, hcy]) + 'A' + pcR(hr * 1.75) + ' ' + pcR(hry * 1.45) + ' 0 1 1 ' + pcPt([PC_CX + hr * 1.75, hcy]) + 'A' + pcR(hr * 1.75) + ' ' + pcR(hry * 1.2) + ' 0 1 1 ' + pcPt([PC_CX - hr * 1.75, hcy]) + 'Z', hairC);
  if (m.hair === 'ondules' || m.hair === 'longs') {
    const yb = top + (m.hair === 'longs' ? 0.3 : 0.2) * H, w = hr * (m.hair === 'longs' ? 1.18 : 1.3);
    add('M' + pcPt([PC_CX - hr * 1.05, hcy - hry * 0.3]) + 'C' + pcPt([PC_CX - w * 1.05, hcy + hry]) + ' ' + pcPt([PC_CX - w, yb - 0.04 * H]) + ' ' + pcPt([PC_CX - w * 0.92, yb])
      + 'Q' + pcPt([PC_CX, yb + 0.02 * H]) + ' ' + pcPt([PC_CX + w * 0.92, yb]) + 'C' + pcPt([PC_CX + w, yb - 0.04 * H]) + ' ' + pcPt([PC_CX + w * 1.05, hcy + hry]) + ' ' + pcPt([PC_CX + hr * 1.05, hcy - hry * 0.3]) + 'Z', hairC);
  }
  if (m.hair === 'queue') add(pcLimb([PC_CX + hr * 0.55, top - 0.004 * H], 0.02 * H, [PC_CX + hr * 1.5, top + 0.16 * H], 0.008 * H), hairC);
  if (m.hair === 'chignon') add('M' + pcPt([PC_CX - 0.032 * H, top + 0.004 * H]) + 'A' + pcR(0.032 * H) + ' ' + pcR(0.03 * H) + ' 0 1 1 ' + pcPt([PC_CX + 0.032 * H, top + 0.004 * H]) + 'Z', hairC);
  // capuche du sweat, derrière le cou
  if (outfit === 'sweat') add('M' + pcPt(Q(d.neck + 0.03, 0.178)) + 'Q' + pcPt([PC_CX, top + 0.118 * H]) + ' ' + pcPt(P(d.neck + 0.03, 0.178)) + 'Z', '#3A2470');

  // jambes, chaussures
  side(S => {
    const h = at([hj, 0.49], S), k = at([kx, 0.735], S), c = at([kx * 0.97, 0.8], S), a = at([ax, 0.95], S);
    body(pcLimb(h, d.thigh * H, k, d.knee * H)); body(pcLimb(k, d.knee * H, c, d.calf * H)); body(pcLimb(c, d.calf * H, a, d.ankle * H));
    const out = S === P ? 1 : -1, x0 = a[0] - out * 0.022 * H, x1 = a[0] + out * 0.034 * H;
    const xa = Math.min(x0, x1), xb = Math.max(x0, x1), y0 = top + 0.938 * H, y1 = top + H;
    add('M' + pcPt([xa, y1]) + 'L' + pcPt([xa, y0 + 0.02 * H]) + 'Q' + pcPt([xa, y0]) + ' ' + pcPt([(xa + xb) / 2, y0]) + 'Q' + pcPt([xb, y0]) + ' ' + pcPt([xb, y1 - 0.016 * H]) + 'L' + pcPt([xb, y1]) + 'Z', '#FBFAFE', ' class="pc-shoe"');
  });
  // bas : jogging (ou short)
  const pantsC = '#25222D';
  if (outfit === 'short') {
    side(S => { const h = at([hj, 0.49], S), k = at([kx, 0.735], S); add(pcLimb(h, (d.thigh + 0.009) * H, lerp(h, k, 0.52), (d.thigh * 0.85 + 0.009) * H), pantsC); });
  } else {
    side(S => {
      const h = at([hj, 0.49], S), k = at([kx, 0.735], S), c = at([kx * 0.97, 0.8], S), a = at([ax, 0.935], S);
      add(pcLimb(h, (d.thigh + 0.007) * H, k, (d.knee + 0.008) * H), pantsC);
      add(pcLimb(k, (d.knee + 0.008) * H, c, (d.calf + 0.007) * H), pantsC);
      add(pcLimb(c, (d.calf + 0.007) * H, a, (d.ankle + 0.009) * H), pantsC);
    });
  }
  add(band([[0.4, d.waist + 0.004], [0.44, wh + 0.007], [0.475, d.hips + 0.007], [0.505, d.hips * 0.97 + 0.007]], { crotch: true }), pantsC);

  // tronc
  const torso = band([[0.15, d.neck * 0.98], [0.17, d.neck + (d.sh - d.neck) * 0.42], [0.192, d.sh * 0.97], [0.212, d.sh], [0.25, Math.max(d.chest, d.sh - 0.012)], [0.3, mix], [0.385, d.waist], [0.44, wh], [0.475, d.hips], [0.505, d.hips * 0.97]], { crotch: true });
  shapes.splice(shapes.length - 1, 0, '<path d="' + torso + '" fill="' + skin + '"/>'); clip.push(torso);   // sous le bas
  // haut
  const tee = (c, pad) => band([[0.152, d.neck + 0.004], [0.168, d.neck + (d.sh - d.neck) * 0.45 + pad], [0.195, d.sh * 0.98 + pad], [0.214, d.sh + pad], [0.255, Math.max(d.chest, d.sh - 0.012) + pad + 0.001], [0.3, mix + pad + 0.002], [0.385, d.waist + pad + 0.003], [0.43, wh + pad + 0.005]], { scoop: 0.014 });
  const sleeve = (c, pad, full) => side(S => {
    const s = at(sj, S), e = at(el, S), w = at(wr, S);
    if (full) { add(pcLimb(s, (d.arm + pad) * H, e, (d.fore + pad) * H), c); add(pcLimb(e, (d.fore + pad) * H, lerp(e, w, 0.86), (d.wrist + pad + 0.002) * H), c); }
    else add(pcLimb(s, (d.arm + pad) * H, lerp(s, e, 0.48), ((d.arm + d.fore) / 2 + pad) * H), c);
  });
  // bras (peau)
  const arms = () => side(S => {
    const s = at(sj, S), e = at(el, S), w = at(wr, S), hc = at([wx + 0.003, 0.535], S);
    body(pcLimb(s, d.arm * H, e, d.fore * 0.95 * H)); body(pcLimb(e, d.fore * H, w, d.wrist * H));
    const hand = 'M' + pcPt([hc[0] - d.wrist * 1.45 * H, hc[1]]) + 'A' + pcR(d.wrist * 1.45 * H) + ' ' + pcR(0.034 * H) + ' 0 1 0 ' + pcPt([hc[0] + d.wrist * 1.45 * H, hc[1]]) + 'A' + pcR(d.wrist * 1.45 * H) + ' ' + pcR(0.034 * H) + ' 0 1 0 ' + pcPt([hc[0] - d.wrist * 1.45 * H, hc[1]]) + 'Z';
    body(hand);
  });
  arms();
  if (outfit === 'debardeur') add(band([[0.156, d.neck + 0.004], [0.168, d.neck + 0.028], [0.198, Math.min(d.sh, d.chest) * 0.9], [0.24, d.chest + 0.004], [0.3, mix + 0.005], [0.385, d.waist + 0.006], [0.43, wh + 0.008]], { scoop: 0.045 }), '#25222D');
  if (outfit === 'tshirt') { add(tee('#F4F2F8', 0.004), '#F4F2F8'); sleeve('#F4F2F8', 0.009, false); }
  if (outfit === 'short') { add(tee('#25222D', 0.004), '#2E2A38'); sleeve('#2E2A38', 0.009, false); }
  if (outfit === 'sweat' || outfit === 'brassiere') {
    const c = outfit === 'sweat' ? '#4B2F86' : '#2A2730';
    add(tee(c, 0.008), c); sleeve(c, 0.009, true);
    if (outfit === 'sweat') add(band([[0.17, 0.02], [0.2, 0.026], [0.3, 0.03], [0.385, 0.032], [0.43, 0.034]], { scoop: 0.01 }), '#25222D', ' class="pc-zip"');
    else {
      add(band([[0.17, 0.026], [0.21, 0.036], [0.3, 0.038], [0.385, 0.04], [0.43, 0.042]], { scoop: 0.012 }), skin, ' class="pc-zip"');
      add(band([[0.205, 0.035], [0.25, 0.037], [0.285, 0.037]]), '#25222D');
    }
  }
  // cou, oreilles, tête
  const neck = pcLimb([PC_CX, top + 0.11 * H], d.neck * H, [PC_CX, top + 0.165 * H], d.neck * 1.1 * H); body(neck);
  side(S => { const e = at([d.head * 0.97, 0.072], S); body('M' + pcPt([e[0], e[1] - 0.017 * H]) + 'A' + pcR(0.011 * H) + ' ' + pcR(0.017 * H) + ' 0 1 1 ' + pcPt([e[0], e[1] + 0.017 * H]) + 'A' + pcR(0.011 * H) + ' ' + pcR(0.017 * H) + ' 0 1 1 ' + pcPt([e[0], e[1] - 0.017 * H]) + 'Z'); });
  const head = 'M' + pcPt([PC_CX - hr, hcy]) + 'A' + pcR(hr) + ' ' + pcR(hry) + ' 0 1 1 ' + pcPt([PC_CX + hr, hcy]) + 'A' + pcR(hr) + ' ' + pcR(hry) + ' 0 1 1 ' + pcPt([PC_CX - hr, hcy]) + 'Z';
  body(head);
  // barbe (avant les cheveux)
  if (!female && m.beard && m.beard !== 'aucune') {
    if (m.beard === 'moustache') add('M' + pcPt([PC_CX - hr * 0.42, top + 0.099 * H]) + 'Q' + pcPt([PC_CX, top + 0.088 * H]) + ' ' + pcPt([PC_CX + hr * 0.42, top + 0.099 * H]) + 'Q' + pcPt([PC_CX, top + 0.106 * H]) + ' ' + pcPt([PC_CX - hr * 0.42, top + 0.099 * H]) + 'Z', hairC);
    else {
      const low = m.beard === 'longue' ? 0.162 : 0.14, op = m.beard === 'naissante' ? ' opacity=".3"' : '';
      add('M' + pcPt([PC_CX - hr * 0.98, top + 0.07 * H]) + 'Q' + pcPt([PC_CX - hr * 0.96, top + (low - 0.006) * H]) + ' ' + pcPt([PC_CX, top + low * H]) + 'Q' + pcPt([PC_CX + hr * 0.96, top + (low - 0.006) * H]) + ' ' + pcPt([PC_CX + hr * 0.98, top + 0.07 * H])
        + 'L' + pcPt([PC_CX + hr * 0.82, top + 0.082 * H]) + 'Q' + pcPt([PC_CX + hr * 0.55, top + 0.118 * H]) + ' ' + pcPt([PC_CX, top + 0.114 * H]) + 'Q' + pcPt([PC_CX - hr * 0.55, top + 0.118 * H]) + ' ' + pcPt([PC_CX - hr * 0.82, top + 0.082 * H]) + 'Z', hairC, op);
    }
  }
  // cheveux sur la tête
  if (m.hair !== 'chauve') {
    const fr = m.hair === 'rases' ? 0.022 : 0.04, lift = m.hair === 'rases' ? 0.004 : m.hair === 'boucles' ? 0.022 : 0.014;
    add('M' + pcPt([PC_CX - hr * 1.05, top + 0.08 * H]) + 'C' + pcPt([PC_CX - hr * 1.16, top - lift * 2 * H]) + ' ' + pcPt([PC_CX + hr * 1.16, top - lift * 2 * H]) + ' ' + pcPt([PC_CX + hr * 1.05, top + 0.08 * H])
      + 'Q' + pcPt([PC_CX + hr * 0.62, top + (fr - 0.008) * H]) + ' ' + pcPt([PC_CX, top + fr * H]) + 'Q' + pcPt([PC_CX - hr * 0.62, top + (fr - 0.008) * H]) + ' ' + pcPt([PC_CX - hr * 1.05, top + 0.08 * H]) + 'Z', hairC, m.hair === 'rases' ? ' opacity=".8"' : '');
    if (m.hair === 'boucles') for (let i = 0; i < 7; i++) { const a = Math.PI * (1.08 + i * 0.14), r = 0.019 * H; add('M' + pcPt([PC_CX + Math.cos(a) * hr * 1.02 - r, hcy + Math.sin(a) * hry * 0.98]) + 'a' + pcR(r) + ' ' + pcR(r) + ' 0 1 0 ' + pcR(2 * r) + ' 0a' + pcR(r) + ' ' + pcR(r) + ' 0 1 0 ' + pcR(-2 * r) + ' 0Z', hairC); }
  }
  // ombre et lumière, sur tout le personnage
  const shade = '<clipPath id="pcClip">' + clip.map(c => '<path d="' + c + '"/>').join('') + shapes.filter(s => s.indexOf('pc-shoe') < 0).join('') + '</clipPath>';
  const light = '<g clip-path="url(#pcClip)" class="pc-lit"><rect x="' + PC_CX + '" y="0" width="120" height="420" fill="rgba(34,20,70,.07)"/><rect x="0" y="0" width="240" height="420" fill="url(#pcHi)"/></g>';
  // mètre ruban (réglage en cours)
  let tape = '';
  const ring = (c, rx, ry, rot) => '<ellipse class="pc-tape" cx="' + pcR(c[0]) + '" cy="' + pcR(c[1]) + '" rx="' + pcR(rx) + '" ry="' + pcR(ry) + '"' + (rot ? ' transform="rotate(' + pcR(rot) + ' ' + pcPt(c) + ')"' : '') + '/>';
  if (focus === 'chest') tape = ring(P(0, 0.255), (d.chest + 0.014) * H, 0.016 * H);
  if (focus === 'waist') tape = ring(P(0, 0.385), (d.waist + 0.016) * H, 0.016 * H);
  if (focus === 'thigh') tape = ring(P(hj, 0.585), (d.thigh + 0.012) * H, 0.013 * H);
  if (focus === 'arm') { const s = P(sj[0], sj[1]), e = P(el[0], el[1]), c = lerp(s, e, 0.45); tape = ring(c, (d.arm + 0.01) * H, 0.012 * H, Math.atan2(e[1] - s[1], e[0] - s[0]) * 180 / Math.PI - 90); }
  return '<defs><linearGradient id="pcHi" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></linearGradient>' + shade + '</defs>'
    + '<g class="pc-body">' + shapes.join('') + light + '</g>' + tape;
}
// règle des tailles et marqueur, socle
function pcScene(d, m, focus) {
  const y = cm => PC_G - (cm / 210) * (PC_G - PC_T0);
  let r = '<g class="pc-ruler" aria-hidden="true"><line x1="34" x2="34" y1="' + pcR(y(140)) + '" y2="' + pcR(y(210)) + '"/>';
  for (let cm = 140; cm <= 210; cm += 5) { const yy = pcR(y(cm)), big = cm % 10 === 0; r += '<line x1="34" x2="' + (big ? 42 : 38) + '" y1="' + yy + '" y2="' + yy + '"/>' + (big ? '<text x="29" y="' + pcR(yy + 3) + '">' + pcFr(cm / 100, 1) + '</text>' : ''); }
  const top = PC_G - d.H;
  r += '<line class="pc-hl" x1="36" x2="' + pcR(PC_CX - d.head * d.H - 4) + '" y1="' + pcR(top) + '" y2="' + pcR(top) + '"/>'
    + '<g class="pc-tag' + (focus === 'height' ? ' on' : '') + '" transform="translate(0 ' + pcR(top - 12) + ')"><rect width="52" height="24" rx="12"/><text x="26" y="16.5">' + pcFr(m.height / 100, 2) + '</text></g></g>';
  const base = '<ellipse class="pc-pad" cx="' + PC_CX + '" cy="' + (PC_G + 3) + '" rx="78" ry="12"/><ellipse class="pc-pad2" cx="' + PC_CX + '" cy="' + (PC_G + 3) + '" rx="56" ry="8"/>';
  return base + r + pcFigure(d, m, focus);
}

// ---- le créateur ----
function persoOpen(opts = {}) {
  if (PC) return;
  const pr = opts.profile || PROFILE || {};
  const m = pcInitial(opts.profile);
  PC = { from: opts.from || 'profil', onClose: opts.onClose || null, m, birthYear: pr.birthYear, step: persoHas() && !opts.redo ? 'vue' : 'corps',
    photo: null, consent: false, result: null, err: '', ctrl: null, dShown: pcDims(m), open: {}, focus: null };
  for (const [k] of PC_MES) if (m[k] != null) PC.open[k] = true;
  const node = document.createElement('div');
  node.className = 'pc'; node.id = 'perso';
  node.innerHTML = '<div class="pc-bg" aria-hidden="true"></div>'
    + '<header class="pc-top"><button type="button" class="pc-ic" data-pc="back" aria-label="Retour">' + TRUI.ICON.back + '</button>'
    + '<div class="pc-hd"><p class="pc-hd-t" id="pcHdT">Ton personnage</p><div class="pc-dots" id="pcDots" aria-hidden="true">' + '<i></i>'.repeat(PC_STEPS.length) + '</div></div>'
    + '<button type="button" class="pc-ic" data-pc="close" aria-label="Fermer">' + TRUI.ICON.close + '</button></header>'
    + '<div class="pc-stage" id="pcStage"><svg class="pc-fig" id="pcFig" viewBox="0 0 240 420" role="img" aria-label="Aperçu de ta silhouette"></svg>'
    + '<div class="pc-glow" aria-hidden="true"></div><img class="pc-img" id="pcImg" alt=""><div class="pc-spark" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div></div>'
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
  clearInterval(PC.sayT); clearTimeout(PC.focusT); cancelAnimationFrame(PC.raf);
  const cb = PC.onClose; PC = null;   // la photo part avec l'état du créateur
  try { renderProfileP1(); } catch (e) { /* rien */ }
  if (cb) cb();
}
async function pcAskClose() {
  if (!PC) return;
  if (PC.step === 'dessin') {
    if (!(await TRUI.ask({ title: 'Arrêter le dessin ?', text: 'Ce dessin compte quand même dans ceux du mois.', ok: 'Arrêter', cancel: 'Attendre' }))) return;
  } else if (PC.step === 'resultat' && PC.result) {
    const keep = await TRUI.ask({ title: 'Tu gardes ce personnage ?', ok: 'Le garder', cancel: 'Non' });
    if (!PC) return;
    if (keep) { await pcSave(); return; }
  } else if (PC.step !== 'vue') jset('perso:draft', pcClean(PC.m));
  if (PC) PC.close();
}

function pcStageFigure(tween) {
  if (!PC) return;
  const target = pcDims(PC.m), svg = document.getElementById('pcFig');
  cancelAnimationFrame(PC.raf);
  if (!tween || REDUCED) { PC.dShown = target; svg.innerHTML = pcScene(target, PC.m, PC.focus); return; }
  const from = PC.dShown, t0 = performance.now();
  const step = now => {
    if (!PC) return;
    const t = Math.min(1, (now - t0) / 280), e = 1 - Math.pow(1 - t, 3);
    PC.dShown = pcMix(from, target, e); svg.innerHTML = pcScene(PC.dShown, PC.m, PC.focus);
    if (t < 1) PC.raf = requestAnimationFrame(step);
  };
  PC.raf = requestAnimationFrame(step);
}
function pcFocus(k) {
  if (!PC) return;
  PC.focus = k; clearTimeout(PC.focusT);
  PC.focusT = setTimeout(() => { if (PC) { PC.focus = null; pcStageFigure(false); } }, 1100);
}
function pcSay(t) { const el = document.getElementById('pcSay'); if (el) el.textContent = t; }

function pcRender(full, keepFig) {
  if (!PC) return;
  const s = PC.step, root = PC.node, idx = PC_STEPS.indexOf(s);
  root.dataset.step = s;
  document.getElementById('pcHdT').textContent = idx >= 0 ? 'Étape ' + (idx + 1) + ' sur 4 · ' + PC_NAMES[s] : s === 'dessin' ? 'Ren dessine' : 'Ton personnage';
  document.querySelectorAll('#pcDots i').forEach((x, i) => x.classList.toggle('on', i <= idx));
  document.getElementById('pcDots').hidden = idx < 0;
  root.querySelector('[data-pc="back"]').setAttribute('aria-label', s === 'corps' || s === 'vue' ? 'Fermer' : 'Étape précédente');
  const img = document.getElementById('pcImg');
  const showImg = s === 'resultat' || s === 'vue';
  if (showImg) {
    const src = s === 'vue' ? sget('perso:img') : PC.result;
    if (img.getAttribute('src') !== src) { img.src = src; img.classList.remove('reveal'); if (s === 'resultat' && !REDUCED) { void img.offsetWidth; img.classList.add('reveal'); } }
    img.alt = 'Ton personnage dessiné par Ren';
  } else { img.removeAttribute('src'); img.classList.remove('reveal'); }
  img.classList.toggle('on', showImg);
  if (!showImg && !keepFig) pcStageFigure(false);
  clearInterval(PC.sayT);
  if (s === 'dessin') {
    let i = 0; pcSay(PC_DRAWING[0]);
    PC.sayT = setInterval(() => { i = Math.min(PC_DRAWING.length - 1, i + 1); pcSay(PC_DRAWING[i]); }, 5200);
  } else if (s === 'photo' && !PCO.photoAllowed(PC.birthYear)) pcSay('Je te dessine d’après tes réglages.');
  else pcSay(PC_SAY[s] || '');
  const ctl = document.getElementById('pcCtl'), foot = document.getElementById('pcFoot');
  ctl.innerHTML = ''; foot.innerHTML = '';
  ({ corps: pcCorps, style: pcStyle, photo: pcPhoto, accord: pcAccord, dessin: pcDessin, resultat: pcResultat, vue: pcVue })[s](ctl, foot);
  if (full) { ctl.scrollTop = 0; ctl.classList.remove('in'); void ctl.offsetWidth; ctl.classList.add('in'); }
}
const pcBtn = (act, label, cls, extra) => '<button type="button" class="' + (cls || 'pc-go') + '" data-pc="' + act + '"' + (extra || '') + '>' + label + '</button>';
const pcChips = (key, list, cur, lbl) => '<div class="pc-chips" role="group" aria-label="' + esc(lbl) + '">' + list.map(([v, l]) => '<button type="button" class="pc-chip" data-set="' + key + '" data-val="' + v + '" aria-pressed="' + (cur === v) + '">' + esc(l) + '</button>').join('') + '</div>';
const pcSw = (key, list, cur, lbl) => '<div class="pc-sw" role="group" aria-label="' + esc(lbl) + '">' + list.map(([v, hex]) => '<button type="button" data-set="' + key + '" data-val="' + v + '" style="--c:' + hex + '" aria-pressed="' + (cur === v) + '" aria-label="' + esc(lbl) + ' ' + v.replace('s', '') + '"></button>').join('') + '</div>';

// Étape 1 : le corps
function pcCorps(ctl, foot) {
  const m = PC.m;
  ctl.innerHTML = '<div class="pc-seg" role="group" aria-label="Sexe">' + PCO.SEXES.map(([v, l]) => '<button type="button" data-set="sex" data-val="' + v + '" aria-pressed="' + (m.sex === v) + '">' + l + '</button>').join('') + '</div>';
  const sl = (key, label, min, max, step, every, fmt, focus) => {
    const n = TRUI.slider({ label, min, max, step, value: m[key], every, minor: every / 2, fmt, labelFmt: String,
      onInput: v => { if (!PC) return; PC.m[key] = v; pcFocus(focus || key); pcStageFigure(false); }, cls: 'pc-sl' });
    n.dataset.k = key; return n;
  };
  ctl.appendChild(sl('height', 'Taille', 140, 210, 1, 10, v => pcFr(v / 100, 2) + ' m', 'height'));
  ctl.appendChild(sl('weight', 'Poids', 40, 160, 0.5, 20, v => pcFr(v, v % 1 ? 1 : 0) + ' kg', 'weight'));
  const b = document.createElement('div');
  b.innerHTML = '<p class="pc-k">Carrure</p>' + pcChips('build', PCO.BUILDS.map(x => [x[0], x[1]]), m.build, 'Carrure')
    + '<p class="pc-k">Mensurations <span>facultatif</span></p><div class="pc-chips pc-mes" id="pcMes">'
    + PC_MES.filter(([k]) => !PC.open[k]).map(([k, l]) => '<button type="button" class="pc-chip add" data-mes="' + k + '">+ ' + esc(l.replace('Tour de ', '')) + '</button>').join('') + '</div>';
  ctl.appendChild(b);
  for (const [k, l, a, z, st, ev] of PC_MES) {
    if (!PC.open[k]) continue;
    const row = document.createElement('div'); row.className = 'pc-mrow';
    row.appendChild(sl(k, l, a, z, st, ev, v => pcFr(v, v % 1 ? 1 : 0) + ' cm'));
    row.insertAdjacentHTML('beforeend', '<button type="button" class="pc-x" data-unmes="' + k + '" aria-label="Retirer : ' + esc(l.toLowerCase()) + '">' + TRUI.ICON.close + '</button>');
    ctl.appendChild(row);
  }
  foot.innerHTML = pcBtn('next', 'Continuer');
}
// Étape 2 : le style
function pcStyle(ctl, foot) {
  const m = PC.m, female = m.sex === 'female';
  if (!female && m.outfit === 'brassiere') m.outfit = 'debardeur';
  ctl.innerHTML = '<p class="pc-k">Teint</p>' + pcSw('skin', PCO.SKINS, m.skin, 'Teint')
    + '<p class="pc-k">Cheveux</p>' + pcChips('hair', PCO.HAIRS, m.hair, 'Coupe')
    + (m.hair === 'chauve' ? '' : '<div class="pc-gap"></div>' + pcSw('hairColor', PCO.HAIR_COLORS, m.hairColor, 'Couleur des cheveux'))
    + (female ? '' : '<p class="pc-k">Barbe</p>' + pcChips('beard', PCO.BEARDS, m.beard, 'Barbe'))
    + '<p class="pc-k">Tenue</p>' + pcChips('outfit', PCO.OUTFITS.filter(o => female || o[0] !== 'brassiere'), m.outfit, 'Tenue');
  foot.innerHTML = pcBtn('next', 'Continuer');
}
// Étape 3 : la photo (facultative)
function pcPhoto(ctl, foot) {
  if (!PCO.photoAllowed(PC.birthYear)) {
    PC.photo = null;
    ctl.innerHTML = '<div class="pc-card"><b>La photo est réservée aux 18 ans et plus.</b><p>Ton personnage sera dessiné d’après tes réglages : silhouette, teint, coiffure et tenue.</p></div>';
    foot.innerHTML = pcBtn('next', 'Continuer'); return;
  }
  const ph = PC.photo;
  ctl.innerHTML = '<div class="pc-photo"><button type="button" class="pc-ph' + (ph ? ' on' : '') + '" data-pc="pick" aria-label="' + (ph ? 'Changer de photo' : 'Ajouter une photo') + '">'
    + (ph ? '<img src="' + ph.url + '" alt="Ta photo">' : PC.photoBusy ? '<span class="pc-spin"></span>' : '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.6"/></svg>')
    + '</button><div><b>' + (ph ? 'Photo ajoutée' : 'Ajoute une photo de toi') + '</b><ul class="pc-tips"><li>De face, le visage bien visible</li><li>Bonne lumière, seul sur la photo</li></ul>'
    + (ph ? '<div class="pc-row2">' + pcBtn('pick', 'Changer', 'pc-mini') + pcBtn('unpick', 'Retirer', 'pc-mini') + '</div>' : '') + '</div></div>'
    + (PC.err ? '<p class="pc-err" role="alert">' + esc(PC.err) + '</p>' : '')
    + '<p class="pc-note">Ta photo sert seulement à ce dessin. Elle n’est gardée ni sur ton téléphone, ni par Grind.</p>';
  foot.innerHTML = ph ? pcBtn('next', 'Continuer avec ma photo') : pcBtn('pick', 'Ajouter une photo') + pcBtn('next', 'Continuer sans photo', 'pc-alt');
}
// Étape 4 : l'accord, puis le lancement
function pcQuotaLine() {
  if (!MS.perso.ready()) return 'Il faut un compte Grind (gratuit) pour lancer le dessin : 3 dessins par mois.';
  const q = MS.perso.quota();
  if (!q) return '';
  if (q.limit == null) return 'Dessins illimités avec ton offre.';
  const left = Math.max(0, q.limit - q.used);
  return left ? 'Il te reste ' + left + ' dessin' + (left > 1 ? 's' : '') + ' ce mois-ci.' : 'Tu as utilisé tes ' + q.limit + ' dessins du mois. Ils reviennent le 1er.';
}
function pcLeft() { const q = MS.perso.quota(); return !q || q.limit == null ? Infinity : Math.max(0, q.limit - q.used); }
function pcAccord(ctl, foot) {
  const m = PC.m, ph = !!PC.photo, d = PCO;
  const tags = [pcFind(d.SEXES, m.sex)[1], pcFr(m.height / 100, 2) + ' m', m.build === 'auto' ? 'carrure d’après ton poids' : pcFind(d.BUILDS, m.build)[1].toLowerCase(),
    PC_HAIR_TAG[m.hair] || 'cheveux courts', pcFind(d.OUTFITS, m.outfit)[1].toLowerCase(), ph ? 'avec ta photo' : 'sans photo'];
  ctl.innerHTML = '<div class="pc-tags">' + tags.map(t => '<span>' + esc(t) + '</span>').join('') + '</div>'
    + '<p class="pc-legal">Le dessin est fait par OpenAI (États-Unis). Ren lui envoie une description en mots (« grand, carrure athlétique, cheveux courts… »)' + (ph ? ' et ta photo' : '') + ', jamais tes mesures en chiffres ni ton prénom. OpenAI peut garder ces données jusqu’à 30 jours pour lutter contre les abus et ne s’en sert pas pour entraîner ses modèles. Ton personnage reste sur ce téléphone.</p>'
    + '<label class="pc-ok"><input type="checkbox" id="pcOk"' + (PC.consent ? ' checked' : '') + '><span>J’accepte que ma description' + (ph ? ' et ma photo soient envoyées' : ' soit envoyée') + ' à OpenAI pour ce dessin.</span></label>'
    + (PC.err ? '<p class="pc-err" role="alert">' + esc(PC.err) + '</p>' : '')
    + '<p class="pc-q" id="pcQ">' + esc(pcQuotaLine()) + '</p>';
  pcAccordFoot(foot);
  if (MS.perso.ready() && !PC.quotaAsked) { PC.quotaAsked = true; MS.perso.refreshQuota().then(() => { if (PC && PC.step === 'accord') { const q = document.getElementById('pcQ'); if (q) q.textContent = pcQuotaLine(); pcAccordFoot(document.getElementById('pcFoot')); } }); }
}
function pcAccordFoot(foot) {
  if (!foot) return;
  if (!MS.perso.ready()) { foot.innerHTML = pcBtn('login', 'Me connecter pour dessiner'); return; }
  const none = pcLeft() === 0;
  foot.innerHTML = pcBtn('draw', none ? 'Plus de dessin ce mois-ci' : 'Dessiner mon personnage', 'pc-go', (!PC.consent || none) ? ' disabled' : '');
}
// Pendant le dessin
function pcDessin(ctl, foot) {
  ctl.innerHTML = '<div class="pc-bar" aria-hidden="true"><i></i></div><p class="pc-note">Ça prend en général moins d’une minute. Si tu annules, ce dessin compte quand même.</p>';
  foot.innerHTML = pcBtn('cancel', 'Annuler', 'pc-alt');
}
function pcResultat(ctl, foot) {
  const left = pcLeft();
  ctl.innerHTML = '<p class="pc-note">' + (left === Infinity ? 'Pas ressemblant ? Ren peut le redessiner.' : left ? 'Pas ressemblant ? Il te reste ' + left + ' dessin' + (left > 1 ? 's' : '') + ' ce mois-ci.' : 'C’était ton dernier dessin du mois.') + '</p>';
  foot.innerHTML = pcBtn('save', 'C’est moi, je le garde') + '<div class="pc-row2">' + pcBtn('redraw', 'Redessiner', 'pc-alt', left ? '' : ' disabled') + pcBtn('edit', 'Changer mes réglages', 'pc-alt') + '</div>';
}
function pcVue(ctl, foot) {
  const meta = jget('perso:meta', null);
  const when = meta && meta.date ? 'Dessiné le ' + TB.parseDay(meta.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) + '.' : '';
  ctl.innerHTML = '<p class="pc-note">' + esc(when) + ' Il reste sur ce téléphone.</p>';
  foot.innerHTML = (MS.cloud.enabled ? pcBtn('redo', 'Le refaire') : '') + '<div class="pc-row2">' + pcBtn('delete', 'Supprimer', 'pc-alt pc-danger') + pcBtn('done', 'Fermer', 'pc-alt') + '</div>';
}

function pcErrText(e) {
  return ({
    quota: 'Tu as utilisé tes dessins du mois. Ils reviennent le 1er.',
    refused: 'Le filtre de sécurité d’OpenAI a bloqué ce dessin. Essaie une autre photo ou une autre tenue. Ce dessin ne t’a pas été compté.',
    credit: 'Le dessin est indisponible pour le moment : le crédit OpenAI du serveur est épuisé. Ce dessin ne t’a pas été compté.',
    verify: 'Le dessin est indisponible : l’organisation OpenAI du serveur doit d’abord être vérifiée. Ce dessin ne t’a pas été compté.',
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
  PC.err = ''; PC.ctrl = new AbortController(); PC.step = 'dessin'; pcRender(true);
  try {
    const r = await MS.perso.generate(PC.m, { photo: PC.photo, signal: PC.ctrl.signal });
    if (!PC) return;
    PC.result = r.image; PC.step = 'resultat'; pcRender(true);
  } catch (e) {
    if (!PC) return;
    if (e.code !== 'abort') PC.err = pcErrText(e);
    if (e.code === 'session') PC.consent = PC.consent && MS.perso.ready();
    PC.step = 'accord'; pcRender(true);
  } finally { if (PC) PC.ctrl = null; }
}
async function pcSave() {
  if (!PC || !PC.result) return;
  const img = PC.result; let face = '';
  try { face = await MS.perso.face(img); } catch (e) { face = ''; }
  sset('perso:img', img);
  if (face) sset('perso:face', face); else sdel('perso:face');
  jset('perso:meta', { date: todayStr(), m: pcClean(PC.m), photo: !!PC.photo });
  sdel('perso:draft');
  if (!PC) return;
  PC.result = null; PC.close();
  TRUI.toast('Ton personnage est prêt.');
}
async function pcDelete() {
  const ok = await TRUI.ask({ title: 'Supprimer ton personnage ?', text: 'Il sera effacé de ce téléphone. Tu pourras en dessiner un autre.', ok: 'Supprimer', danger: true });
  if (!ok || !PC) return;
  sdel('perso:img'); sdel('perso:face'); sdel('perso:meta');
  PC.close();
}

function pcGo(step) { if (!PC) return; PC.err = ''; PC.step = step; if (step === 'accord') PC.quotaAsked = false; jset('perso:draft', pcClean(PC.m)); pcRender(true); }
function pcClick(e) {
  if (!PC) return;
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const m = PC.m, act = b.dataset.pc;
  if (b.dataset.set) {
    const k = b.dataset.set, v = b.dataset.val, was = m[k];
    m[k] = v;
    b.parentElement.querySelectorAll('[data-set="' + k + '"]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    if (k === 'sex' || k === 'hair') { pcRender(false, k === 'sex'); pcStageFigure(k === 'sex'); }
    else pcStageFigure(k === 'build' && was !== v);
    return;
  }
  if (b.dataset.mes) {
    const k = b.dataset.mes, d = PC.dShown, h = m.height;
    const est = { chest: d.chest * 2 * Math.PI * h / 1.05, waist: d.waist * 2 * Math.PI * h / 1.15, arm: d.arm * 2 * Math.PI * h, thigh: d.thigh * 2 * Math.PI * h }[k];
    const def = PC_MES.find(x => x[0] === k);
    m[k] = pcClamp(Math.round(est), def[2], def[3]); PC.open[k] = true;
    pcRender(false); pcFocus(k); pcStageFigure(false);
    return;
  }
  if (b.dataset.unmes) { const k = b.dataset.unmes; m[k] = null; delete PC.open[k]; pcRender(false, true); pcStageFigure(true); return; }
  if (act === 'back') {
    const s = PC.step;
    if (s === 'corps' || s === 'vue') { pcAskClose(); return; }
    if (s === 'dessin') { pcAskClose(); return; }
    if (s === 'resultat') { pcGo('accord'); return; }
    pcGo(PC_STEPS[Math.max(0, PC_STEPS.indexOf(s) - 1)]);
    return;
  }
  if (act === 'close' || act === 'done') { pcAskClose(); return; }
  if (act === 'next') { pcGo(PC_STEPS[PC_STEPS.indexOf(PC.step) + 1]); return; }
  if (act === 'pick') { const f = document.getElementById('pcFile'); f.value = ''; f.click(); return; }
  if (act === 'unpick') { PC.photo = null; PC.consent = false; pcRender(false); return; }
  if (act === 'login') { MS.openAccount({ from: 'perso' }); return; }
  if (act === 'draw' || act === 'redraw') { pcGenerate(); return; }
  if (act === 'cancel') { if (PC.ctrl) PC.ctrl.abort(); return; }
  if (act === 'save') { pcSave(); return; }
  if (act === 'edit' || act === 'redo') { PC.result = null; pcGo('corps'); return; }
  if (act === 'delete') { pcDelete(); }
}
async function pcChange(e) {
  if (!PC) return;
  if (e.target.id === 'pcOk') { PC.consent = e.target.checked; pcAccordFoot(document.getElementById('pcFoot')); return; }
  if (e.target.id !== 'pcFile') return;
  const f = e.target.files && e.target.files[0]; if (!f) return;
  PC.photoBusy = true; PC.err = ''; pcRender(false);
  try { const ph = await MS.perso.photo(f); if (!PC) return; PC.photo = ph; PC.consent = false; }
  catch (err) { if (PC) PC.err = 'Cette image ne peut pas être lue. Essaie une autre photo.'; }
  if (PC) { PC.photoBusy = false; pcRender(false); }
}
// connexion depuis le créateur : on reprend là où on en était
window.addEventListener('ms:auth', () => { if (PC && PC.step === 'accord') { PC.quotaAsked = false; PC.err = ''; pcRender(false); } });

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
