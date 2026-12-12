// Le personnage dessiné par l'IA : ce qu'on demande au dessinateur.
//
// Les réglages de l'utilisateur (morphologie, style) deviennent une description en anglais,
// la langue que les modèles d'image suivent le mieux. Aucun chiffre brut ne part : la taille,
// le poids, le tour de taille et les estimations de masse grasse et musculaire sont traduits en
// mots (« a soft, slightly rounded lower belly »), ce qui suffit pour dessiner et en dit moins
// sur la personne.
//
// Module pur (pas de réseau, pas de DOM) : testé dans tests/unit/perso.test.js.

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
];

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
const FAT_WORDS = {
  male: [
    'very lean: clearly visible abs, visible veins and sharp muscle separation, a narrow waist',
    'lean: a flat stomach with visible abs and a defined waist',
    'fit: a flat stomach with only a faint outline of abs',
    'average: a flat but soft stomach, no visible abs, a little softness at the waist',
    'some extra body fat: a soft chest, a soft, slightly rounded lower belly and a thicker waist, no visible muscle definition',
    'a heavier body: a rounded belly, love handles, a soft chest, fuller arms and a fuller face and neck',
    'a big, heavy body: a large round belly, a thick waist, a soft chest, full arms and a full face',
  ],
  female: [
    'very lean: visible abs and muscle definition, a narrow waist and slim hips',
    'lean: a flat, toned stomach and a defined waist',
    'fit: a flat stomach and toned arms and legs',
    'average: a soft, flat stomach and natural curves at the hips and thighs',
    'some extra body fat: a soft stomach, fuller hips and thighs and soft upper arms',
    'a heavier body: a rounded belly, wide hips, thick thighs, full upper arms and a fuller face',
    'a big, heavy body: a large belly, wide hips, thick arms and thighs and a full face',
  ],
};
// [muscle visible (peu de gras), muscle couvert (niveau de gras 4 et plus)]
const MUSCLE_WORDS = {
  male: [
    ['a slight frame: narrow shoulders, thin arms and legs, very little muscle', 'a slight frame: narrow shoulders and thin arms'],
    ['an average, untrained frame: average shoulders, arms and legs, little visible muscle', 'an average frame: average shoulders, no visible muscle'],
    ['a solid frame with some muscle: fuller shoulders, chest and arms', 'a solid, broad frame: wide shoulders and sturdy arms and legs'],
    ['a muscular frame: broad shoulders, a thick chest, big arms and strong legs', 'a big, strong frame: broad shoulders, a thick chest, big arms and legs'],
    ['a very muscular, bodybuilder-like frame: very broad shoulders, a big chest, very big arms and thick legs', 'a very big, powerful frame: very broad shoulders, a huge chest and very thick arms and legs'],
  ],
  female: [
    ['a slight, delicate frame: narrow shoulders, thin arms and legs', 'a slight frame: narrow shoulders and thin arms'],
    ['an average frame: average shoulders, arms and legs, little visible muscle', 'an average frame: average shoulders, no visible muscle'],
    ['a toned frame: some visible muscle in the shoulders, arms and legs', 'a solid frame: strong shoulders, arms and legs'],
    ['a muscular frame: defined shoulders, strong arms and powerful legs', 'a strong, sturdy frame: broad shoulders, strong arms and legs'],
    ['a very muscular, athletic frame: broad, defined shoulders, very strong arms and powerful legs', 'a big, powerful frame: broad shoulders, very strong arms and legs'],
  ],
};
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

// le corps en mots : taille, carrure (muscle), masse grasse
export function bodyWords(m) {
  const p = Object.assign({}, DEFAULTS, m || {});
  const sx = sexKey(p.sex), { fat, muscle } = bodyLevels(p);
  return heightWords(p.sex, p.height) + ', ' + MUSCLE_WORDS[sx][muscle][fat >= 4 ? 1 : 0] + '; ' + FAT_WORDS[sx][fat];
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

// Le style : manga d'action moderne, en couleur. Décrit sans nommer d'œuvre ni de personnage ; l'image de
// référence montre ce style (elle ne prête jamais son personnage).
export const STYLE = 'a modern dark action anime look, in colour: bold black ink outlines with strong line-weight variation; '
  + 'sharp, angular facial features; an intense, focused gaze; hard-edged two-tone cel shading with deep, near-black shadows '
  + 'and no soft airbrushed gradients; high contrast; a muted, desaturated palette of charcoal, off-white and deep indigo '
  + 'with a cool rim light; realistic, faithful anatomy drawn with a few strong lines. It must look like a frame from a modern '
  + 'action anime, not a CGI render and not a soft or cute illustration.';

// La demande complète. Sans photo, une seule image : la référence de style. Avec une photo, elle passe
// en premier (c'est de la première image que le modèle garde le plus de détails) et la référence en second.
// Le corps vient des mots (profil, pesées) et, si la photo le montre, de la photo : même masse musculaire,
// même masse grasse, sans idéaliser.
// look : décrire aussi le teint, les cheveux et la barbe (avec une photo, on la laisse parler)
export function buildPrompt(m, { photo = false, look = !photo } = {}) {
  const p = Object.assign({}, DEFAULTS, m || {});
  const who = p.sex === 'female' ? 'woman' : 'man';
  const lines = [
    'Create a full-body character illustration for a fitness app.',
    'Style: ' + STYLE,
    (photo ? 'The second image' : 'The reference image') + ' only shows this art style: follow its line work, shading and colours, '
      + 'never its character: not its face, hair, skin tone, body, build or identity.',
  ];
  if (photo) {
    lines.push('The first image is a photo of the user. Draw this person: keep their face recognisable (face shape, eyes, nose, eyebrows, '
      + 'hairline, skin tone, facial hair, and glasses if they wear them), stylised but faithful, not a realistic portrait. '
      + 'If the photo shows their body, it is the best guide to their build: match its shape and proportions. '
      + 'Ignore the background, the clothes and the lighting of the photo.'
      + (look ? ' For skin, hair and facial hair, follow the description below.' : ''));
  }
  lines.push(
    'Character: an adult ' + who + (look ? ', ' + lookWords(p) : '') + '.',
    'Body: ' + bodyWords(p) + '.',
    'The body matters as much as the face: draw this person’s real body, with the same amount of muscle and the same amount of body fat. '
      + 'Do not idealise it: no extra muscle, no less fat, no slimmer waist, no added abs, veins or muscle definition. '
      + 'Keep any belly, soft chest, love handles, thin arms or wide hips that are there. Every body is drawn with the same respect and in the same style.',
    'Outfit: ' + outfitWords(p) + ', worn naturally so the real shape of the body shows. Modest, wholesome sportswear. No logos, brand marks or text on the clothes or shoes.',
    'Pose: standing naturally, facing the viewer, relaxed, not flexing, arms by the sides, the whole body visible from the top of the head to the shoes, centred, with a small margin around.',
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
