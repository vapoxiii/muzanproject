// Le personnage dessiné par l'IA : ce qu'on demande au dessinateur.
//
// Les réglages de l'utilisateur (morphologie, style) deviennent une description en anglais,
// la langue que les modèles d'image suivent le mieux. Aucun chiffre brut ne part : la taille,
// le poids, le tour de taille et les estimations de masse grasse et musculaire sont traduits en
// mots (« a soft, slightly rounded lower belly »), ce qui suffit pour dessiner et en dit moins
// sur la personne.
//
// Module pur (pas de réseau, pas de DOM) : testé dans tests/unit/perso.test.js. Le vocabulaire du corps
// est partagé avec la fonction « avatar », qui peut réécrire la ligne « Body » d'après la photo.

import { bodyText, bodyLine, HEIGHT_WORDS } from '../../supabase/functions/_shared/perso-corps.js';

export const SEXES = [['male', 'Homme'], ['female', 'Femme']];

// gabarit choisi sur une silhouette (sans photo) : [id, libellé, niveau de gras, niveau de muscle] ;
// « auto » : d'après le profil et les pesées (voir bodyLevels)
export const BUILDS = [
  ['auto', 'D’après mon profil', null, null],
  ['fin', 'Fin', 2, 0],
  ['athletique', 'Athlétique', 1, 3],
  ['costaud', 'Costaud', 3, 3],
  ['rond', 'Enrobé', 5, 1],
];

// teint : couleur de la pastille, description
export const SKINS = [
  ['s1', '#F6DDC9', 'very fair skin'],
  ['s2', '#EBC6A6', 'fair skin'],
  ['s3', '#DDB088', 'light skin'],
  ['s4', '#C99A6C', 'olive skin'],
  ['s5', '#B07E54', 'tan skin'],
  ['s6', '#8E5B3A', 'brown skin'],
  ['s7', '#6A3F27', 'dark brown skin'],
  ['s8', '#47291A', 'very dark skin'],
];

// coupe : {c} reçoit la couleur
export const HAIRS = [
  ['courts', 'Courts', 'short {c} hair'],
  ['rases', 'Rasés', 'a {c} buzz cut'],
  ['boucles', 'Bouclés', 'short, tight {c} curls'],
  ['afro', 'Afro', 'a {c} afro'],
  ['ondules', 'Mi-longs', 'wavy shoulder-length {c} hair'],
  ['longs', 'Longs', 'long straight {c} hair'],
  ['queue', 'Queue-de-cheval', '{c} hair tied in a high ponytail'],
  ['chignon', 'Chignon', '{c} hair in a bun'],
  ['chauve', 'Chauve', 'a bald head'],
];

export const HAIR_COLORS = [
  ['noir', '#1B1614', 'black'],
  ['brun', '#3B2A20', 'dark brown'],
  ['chatain', '#6E4A30', 'chestnut brown'],
  ['blond', '#C9A46A', 'blond'],
  ['roux', '#A3492A', 'ginger'],
  ['gris', '#A8A6AE', 'grey'],
  ['blanc', '#E8E4DC', 'white'],
  ['violet', '#6E4BD8', 'dyed purple'],
];

export const BEARDS = [
  ['aucune', 'Aucune', 'clean-shaven'],
  ['naissante', 'Naissante', 'light stubble'],
  ['courte', 'Courte', 'a short trimmed beard'],
  ['longue', 'Fournie', 'a full beard'],
  ['moustache', 'Moustache', 'a moustache'],
];

export const OUTFITS = [
  ['debardeur', 'Débardeur', 'a fitted black tank top, loose black joggers and white sneakers'],
  ['tshirt', 'T-shirt', 'a plain white t-shirt, loose black joggers and white sneakers'],
  ['sweat', 'Sweat', 'an open dark purple hoodie over a black tank top, black joggers and white sneakers'],
  ['short', 'Short', 'a black t-shirt, black training shorts and white sneakers'],
  ['brassiere', 'Brassière', 'a black sports bra under an open black zip jacket, high-waisted black joggers and white sneakers'],
  ['torse', 'Torse nu', 'no top (bare-chested), loose black joggers and white sneakers'],
];
// tenues réservées : la brassière aux femmes, le torse nu aux hommes
export function outfitFits(sex, id) { return sex === 'female' ? id !== 'torse' : id !== 'brassiere'; }

export const DEFAULTS = {
  sex: 'male', height: 175, weight: 75, build: 'auto', chest: null, waist: null, arm: null, thigh: null,
  age: null, experience: null,
  skin: 's4', hair: 'courts', hairColor: 'brun', beard: 'aucune', outfit: 'debardeur',
};

const find = (list, id) => list.find((x) => x[0] === id);
const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);

export function bmi(height, weight) {
  const h = num(height), w = num(weight);
  return h && w ? w / Math.pow(h / 100, 2) : null;
}

// la taille, en mots, selon le sexe
export function heightWords(sex, height) {
  const h = num(height); if (!h) return 'average height';
  const t = sex === 'female' ? [155, 165, 175] : [165, 175, 185];
  return h < t[0] ? 'short' : h < t[1] ? 'average height' : h < t[2] ? 'tall' : 'very tall';
}

// ---- La morphologie : autant de muscle et de gras que la personne, ni plus ni moins ----
// On estime deux choses avec ce que l'app sait déjà (sexe, âge, taille, dernière pesée, dernier
// tour de taille, ancienneté en musculation) :
// - la masse grasse : RFM (Woolcott et Bergman, 2018) quand le tour de taille est noté, sinon la
//   formule de Deurenberg (IMC, âge, sexe), corrigée par l'ancienneté (à IMC égal, un pratiquant
//   a plus de muscle et moins de gras) ;
// - la masse maigre rapportée à la taille (FFMI, normalisé à 1,80 m), qui dit la carrure.
// Chacune devient un niveau, puis des mots que le dessinateur sait voir. Le muscle est borné par
// l'ancienneté (un débutant n'est pas dessiné bodybuildé, un pratiquant avancé pas « non entraîné »),
// et quand le gras couvre le muscle, les mots parlent de carrure plutôt que de muscles dessinés.
const FAT_CUTS = { male: [10, 14, 19, 24, 29, 35], female: [18, 22, 27, 32, 37, 43] };
const LEAN_CUTS = { male: [18, 20, 22, 24], female: [15, 17.5, 19, 20.5] };
const MUSCLE_RANGE = { debutant: [0, 2], intermediaire: [1, 3], avance: [2, 4] };
// les mots de chaque niveau : supabase/functions/_shared/perso-corps.js
const levelOf = (v, cuts) => cuts.filter((c) => v >= c).length;
const sexKey = (sex) => (sex === 'female' ? 'female' : 'male');

// masse grasse estimée, en % (ou null sans taille ni poids)
export function bodyFat(m) {
  const p = Object.assign({}, DEFAULTS, m || {});
  const female = p.sex === 'female';
  const h = num(p.height), waist = num(p.waist);
  let bf;
  if (h && waist && waist >= 45 && waist <= 220) bf = (female ? 76 : 64) - 20 * (h / waist);
  else {
    const b = bmi(p.height, p.weight); if (b == null) return null;
    const age = num(p.age) != null ? Math.min(90, Math.max(18, num(p.age))) : 30;
    bf = 1.2 * b + 0.23 * age - (female ? 0 : 10.8) - 5.4 - ({ intermediaire: 2, avance: 4 }[p.experience] || 0);
  }
  return Math.min(60, Math.max(female ? 10 : 4, bf));
}
// masse maigre / taille² (FFMI), normalisée à 1,80 m
export function leanIndex(m, bf = bodyFat(m)) {
  const p = Object.assign({}, DEFAULTS, m || {});
  const h = num(p.height), w = num(p.weight);
  if (!h || !w || bf == null) return null;
  const hm = h / 100;
  return (w * (1 - bf / 100)) / (hm * hm) + 6.1 * (1.8 - hm);
}
// les deux niveaux : gras 0 (très sec) à 6, muscle 0 (frêle) à 4 ; un gabarit choisi les impose
export function bodyLevels(m) {
  const p = Object.assign({}, DEFAULTS, m || {});
  const chosen = find(BUILDS, p.build);
  if (chosen && chosen[2] != null) return { fat: chosen[2], muscle: chosen[3] };
  const sx = sexKey(p.sex), bf = bodyFat(p), ffmi = leanIndex(p, bf);
  const fat = bf == null ? 3 : levelOf(bf, FAT_CUTS[sx]);
  // un corps plus lourd porte plus de masse maigre sans muscle visible : un cran de moins quand le gras couvre
  const raw = ffmi == null ? 1 : levelOf(ffmi, LEAN_CUTS[sx]) - (fat >= 4 ? 1 : 0);
  const range = MUSCLE_RANGE[p.experience] || [0, 3];
  return { fat, muscle: Math.min(range[1], Math.max(range[0], raw)) };
}

// le corps : ce que le serveur reçoit (des niveaux et la taille en mots, jamais de chiffres de mesure)
export function bodyParams(m) {
  const p = Object.assign({}, DEFAULTS, m || {});
  const { fat, muscle } = bodyLevels(p);
  const height = heightWords(p.sex, p.height);
  return { sex: sexKey(p.sex), height: HEIGHT_WORDS.includes(height) ? height : 'average height', fat, muscle };
}
// le corps en mots : taille, carrure (muscle), masse grasse
export function bodyWords(m) { return bodyText(bodyParams(m)); }

// le style : teint, cheveux, barbe
export function lookWords(m) {
  const p = Object.assign({}, DEFAULTS, m || {});
  const skin = (find(SKINS, p.skin) || find(SKINS, DEFAULTS.skin))[2];
  const style = find(HAIRS, p.hair) || find(HAIRS, DEFAULTS.hair);
  const color = (find(HAIR_COLORS, p.hairColor) || find(HAIR_COLORS, DEFAULTS.hairColor))[2];
  const out = [skin, style[2].replace('{c}', color)];
  if (p.sex !== 'female') out.push((find(BEARDS, p.beard) || find(BEARDS, 'aucune'))[2]);
  return out.join(', ');
}

export function outfitWords(m) {
  const p = Object.assign({}, DEFAULTS, m || {});
  let o = find(OUTFITS, p.outfit) || find(OUTFITS, DEFAULTS.outfit);
  if (!outfitFits(p.sex, o[0])) o = find(OUTFITS, 'debardeur');
  return o[2];
}

// Le style : manga d'action sombre et moderne, en couleur. Décrit sans nommer d'œuvre ni d'artiste ; l'image
// de référence, toujours la même, le montre (elle ne prête jamais son personnage). Pas le nom de l'app :
// un modèle d'image a tendance à écrire les noms qu'on lui donne.
export const STYLE = 'a contemporary dark-action manga illustration, in colour: bold black ink outlines with strong line-weight variation; '
  + 'sharp, confident strokes and angular contours; selective rough ink details and fine cross-hatching in the shadows; '
  + 'hard-edged two-tone cel shading with deep, near-black angular shadows and no soft airbrushed gradients; strong but controlled contrast; '
  + 'muted, slightly desaturated colours with natural skin tones, deep charcoal and black, cool indigo highlights and a subtle rim light; '
  + 'faithful human anatomy and natural proportions. It must feel like an original illustration: do not copy any existing artist’s '
  + 'signature style, characters or compositions.';

// La demande complète (le « prompt maître »). Sans photo, une seule image : la référence de style. Avec une
// photo, elle passe en premier (c'est de la première image que le modèle garde le plus de détails) : elle dit
// QUI est le personnage, la référence dit seulement COMMENT le dessiner. Le corps est la priorité, au même
// rang que le visage : la ligne « Body » vient du profil et des pesées ; avec une photo, le serveur la
// remplace par ce que la photo montre quand elle montre le corps (supabase/functions/avatar/handler.js).
// look : décrire aussi le teint, les cheveux et la barbe (avec une photo, on la laisse parler)
export function buildPrompt(m, { photo = false, look = !photo } = {}) {
  const p = Object.assign({}, DEFAULTS, m || {});
  const who = p.sex === 'female' ? 'woman' : 'man';
  const lines = ['Create one full-body character illustration for a fitness app with a dark-action manga look.'];
  if (photo) {
    lines.push(
      'IMAGES: the first image is the user’s photo; it decides WHO the character is (face, hair, skin tone and body). '
        + 'The second image is the app’s style reference; it decides only HOW the character is drawn (ink, shading, colours, finish). '
        + 'Never transfer anything of the person in the second image (face, hairstyle, body or build) to the character.',
      'IDENTITY: the character is an adult ' + who + ' and must be recognisably the same person as in the photo: face shape and proportions, '
        + 'eyes and eye spacing, eyebrows, nose, lips, jawline and chin, hairline, hairstyle, hair texture and volume, facial hair, '
        + 'skin tone and undertone, glasses if worn, any distinctive facial feature. Translate them into manga without changing who they are: '
        + 'do not beautify, idealise or replace the face, and never draw a generic anime character.'
        + (look ? ' For skin, hair and facial hair, follow this description: ' + lookWords(p) + '.' : ''),
    );
  } else {
    lines.push(
      'IMAGE: the reference image is the app’s style reference; it decides only HOW the character is drawn (ink, shading, colours, finish). '
        + 'Never reuse its character: not its face, hairstyle, skin tone, body or build.',
      'CHARACTER: an adult ' + who + ', ' + lookWords(p) + '.',
    );
  }
  lines.push(
    'BODY (critical, as important as the face). ' + bodyLine(bodyParams(p)),
    'Reproduce this same amount of muscle, this same amount of body fat and the same proportions: shoulders, chest, arms, waist, belly, hips and legs. '
      + (photo ? 'If the photo shows the body, it is the best guide; whatever it does not show, reconstruct conservatively from this description. ' : '')
      + 'Never make the person more muscular, slimmer or leaner; no added abs, veins or muscle definition; no exaggerated shoulders, arms or chest; '
      + 'no generic athletic template. Every body is drawn with the same quality and respect.',
    'STYLE: ' + STYLE,
    'OUTFIT: ' + outfitWords(p) + ', fitting naturally so the real shape of the body shows. Wholesome, non-suggestive sports look. '
      + 'No logos, brand names or text, no tattoos or accessories ' + (photo ? 'that are not in the photo.' : 'beyond this description.'),
    'POSE: standing upright, facing the viewer, relaxed and natural, not flexing, arms by the sides, hands visible, '
      + 'the whole body visible from the top of the head to the shoes, centred with a small margin around.',
    'BACKGROUND: fully transparent. No floor, ground shadow, frame, text, watermark or logo.',
    'NEVER: a photorealistic portrait, a CGI or glossy render, soft or cute anime, chibi or cartoonish proportions, a generic muscular body, artificial abs.',
  );
  return lines.join('\n');
}

// Retouches en un geste, sur le dessin choisi : [id, libellé, consigne] (« tenue » : la tenue suivante)
export const EDITS = [
  ['muscle', 'Plus musclé', 'Make the character noticeably more muscular: broader shoulders, bigger arms and a more defined chest.'],
  ['mince', 'Plus mince', 'Make the character noticeably slimmer and leaner, with a flatter stomach.'],
  ['court', 'Cheveux plus courts', 'Give the character a shorter version of the same hairstyle.'],
  ['long', 'Cheveux plus longs', 'Give the character a longer version of the same hairstyle.'],
  ['barbe', 'Avec barbe', 'Give the character a short, neatly trimmed beard.'],
  ['rase', 'Sans barbe', 'Make the character clean-shaven.'],
  ['lunettes', 'Sans lunettes', 'Remove any glasses.'],
  ['sourire', 'Plus souriant', 'Give the character a warm, confident smile.'],
  ['tenue', 'Autre tenue', null],
];
export function nextOutfit(m) {
  const list = OUTFITS.filter((o) => outfitFits(m.sex, o[0])).map((o) => o[0]);
  return list[(list.indexOf(m.outfit) + 1) % list.length];
}
export function buildEditPrompt(action, m, { photo = false } = {}) {
  const p = Object.assign({}, DEFAULTS, m || {});
  const e = find(EDITS, action);
  const what = !e ? '' : e[2] || ('Change only the outfit to ' + outfitWords(p) + '. Modest, wholesome sportswear. No logos, brand marks or text.');
  const body = action === 'muscle' || action === 'mince';
  return [
    'Edit the first image, a full-body manga character illustration for a fitness app.',
    what,
    'Keep everything else exactly the same: the same person and face, ' + (body ? '' : 'the same body (shape, proportions, muscle and body fat), ')
      + 'art style, line work, colours, pose and framing.'
      + (photo ? ' The second image is a photo of this person, only as a reference for their face.' : ''),
    'Background: fully transparent. No floor, no shadow, no frame, no text.',
  ].join('\n');
}

// Âge d'après l'année de naissance (pas de photo avant 18 ans)
export function ageFrom(birthYear, now = new Date()) {
  const y = +birthYear; return y > 1900 && y <= now.getFullYear() ? now.getFullYear() - y : null;
}
export function photoAllowed(birthYear, now = new Date()) {
  const a = ageFrom(birthYear, now); return a == null ? false : a >= 18;
}
