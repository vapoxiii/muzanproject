// Le personnage dessiné par l'IA : ce qu'on demande au dessinateur.
//
// Les réglages de l'utilisateur (mensurations, style) deviennent une description en anglais,
// la langue que les modèles d'image suivent le mieux. Aucun chiffre brut ne part : la taille,
// le poids et les tours sont traduits en mots (« tall, solid build, slight belly »), ce qui suffit
// pour dessiner et en dit moins sur la personne.
//
// Module pur (pas de réseau, pas de DOM) : testé dans tests/unit/perso.test.js.

export const SEXES = [['male', 'Homme'], ['female', 'Femme']];

export const BUILDS = [
  ['auto', 'D’après mon poids', null],
  ['fin', 'Fin', 'lean, slim'],
  ['athletique', 'Athlétique', 'athletic, toned and muscular'],
  ['costaud', 'Costaud', 'strong, muscular and broad'],
  ['rond', 'Enrobé', 'heavy, soft and round'],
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
];

export const DEFAULTS = {
  sex: 'male', height: 175, weight: 75, build: 'auto', chest: null, waist: null, arm: null, thigh: null,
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

// la morphologie d'après l'IMC, quand on n'a pas choisi de gabarit
export function buildFromBmi(b) {
  if (b == null) return 'fit, average build';
  return b < 18.5 ? 'very slim and lean' : b < 21.5 ? 'slim' : b < 25 ? 'fit, average build'
    : b < 28 ? 'sturdy build' : b < 32 ? 'heavy build' : 'big, round build';
}

// le corps : taille, gabarit, et ce que disent les tours s'ils sont donnés
export function bodyWords(m) {
  const p = Object.assign({}, DEFAULTS, m || {});
  const female = p.sex === 'female';
  const b = bmi(p.height, p.weight);
  const chosen = find(BUILDS, p.build);
  const parts = [heightWords(p.sex, p.height), chosen && chosen[2] ? chosen[2] : buildFromBmi(b)];
  const h = num(p.height), waist = num(p.waist), chest = num(p.chest), arm = num(p.arm), thigh = num(p.thigh);
  if (waist && h) {
    const r = waist / h;
    if (r < 0.43) parts.push('a flat, defined stomach');
    else if (r >= 0.58) parts.push('a round belly');
    else if (r >= 0.52) parts.push('a slight belly');
  } else if (b != null && b >= 28 && (!chosen || !chosen[2])) parts.push('a soft belly');
  if (chest && waist && chest - waist >= (female ? 18 : 22)) parts.push(female ? 'a toned, defined upper body' : 'a V-shaped torso with broad shoulders');
  if (arm && arm >= (female ? 32 : 40)) parts.push('big, muscular arms');
  if (thigh && thigh >= (female ? 60 : 62)) parts.push('strong thighs');
  return parts.join(', ');
}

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
  if (o[0] === 'brassiere' && p.sex !== 'female') o = find(OUTFITS, 'debardeur');
  return o[2];
}

// La demande complète. Sans photo, une seule image : Ren, référence de style. Avec une photo,
// elle passe en premier (c'est de la première image que le modèle garde le plus de détails,
// donc les traits du visage) et Ren en second.
// look : décrire aussi le teint, les cheveux et la barbe (avec une photo, on la laisse parler)
export function buildPrompt(m, { photo = false, look = !photo } = {}) {
  const p = Object.assign({}, DEFAULTS, m || {});
  const who = p.sex === 'female' ? 'woman' : 'man';
  const ref = photo ? 'the second image' : 'the reference image';
  const lines = [
    'Create a full-body character illustration for a fitness app.',
    'Style: match the art style of ' + ref + ' exactly: clean anime / manga line art, soft cel shading, warm soft light, the same level of detail. '
      + (photo ? 'The second image' : 'The reference image') + ' is only a style reference: do not reuse that character’s face, hair, skin tone, body or identity.',
  ];
  if (photo) {
    lines.push('The first image is a photo of the user. Draw this person as a manga character in that style: keep their face shape and features recognisable, stylised and flattering, not a realistic portrait. Ignore the background, clothes and lighting of the photo. Where the description below differs from the photo, follow the description.');
  }
  lines.push(
    'Character: an adult ' + who + ', ' + bodyWords(p) + (look ? '; ' + lookWords(p) : '') + '.',
    'Outfit: ' + outfitWords(p) + '. Modest, wholesome sportswear. No logos, brand marks or text on the clothes or shoes.',
    'Pose: standing straight, facing the viewer, relaxed and confident, arms by the sides, the whole body visible from the top of the head to the shoes, centred, with a small margin around.',
    'Background: fully transparent. No floor, no shadow, no frame, no text.',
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
  const list = OUTFITS.filter((o) => m.sex === 'female' || o[0] !== 'brassiere').map((o) => o[0]);
  return list[(list.indexOf(m.outfit) + 1) % list.length];
}
export function buildEditPrompt(action, m, { photo = false } = {}) {
  const p = Object.assign({}, DEFAULTS, m || {});
  const e = find(EDITS, action);
  const what = !e ? '' : e[2] || ('Change only the outfit to ' + outfitWords(p) + '. Modest, wholesome sportswear. No logos, brand marks or text.');
  return [
    'Edit the first image, a full-body manga character illustration for a fitness app.',
    what,
    'Keep everything else exactly the same: the same person and face, art style, line work, colours, pose, framing and proportions.'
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
