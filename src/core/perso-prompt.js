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

// ---- Le prompt de Grind (« one-shot ») ----
// Le texte de Sabri, tel quel, avec deux ajouts : la ligne du corps (BODY READING, d'après le profil puis,
// côté serveur, d'après la photo quand elle montre le corps) et une variante sans photo. Avec une photo,
// la photo dit QUI (visage, corps, tenue), l'image de référence dit COMMENT (le style) ; la tenue est celle
// de la photo. Sans photo, la description (teint, cheveux, barbe, carrure, tenue choisis) remplace la photo.
// Les chiffres du gabarit (« IMAGE 1 », « 2:3 », numéros de parties) sont fixes : aucune mesure ne part.
const SEP = '⸻';
const bullets = (a) => a.map((x) => '* ' + x).join('\n');
const STYLE_USES = bullets(['Linework.', 'Shading technique.', 'Colour treatment.', 'Lighting.', 'Visual rendering.', 'Overall artistic finish.']);

const MUSCLE_FAT_TEXT = [
  'MUSCLE MASS AND BODY FAT',
  'Distinguish clearly between:',
  bullets(['Overall body size.', 'Actual muscle mass.', 'Subcutaneous body fat.', 'Individual anatomical proportions.']),
  'Do not confuse body volume with muscular development.',
  'A person can have relatively large arms without significant muscle definition.',
  'A person can have broad shoulders without developed deltoids.',
  'A person can have a soft chest and a rounded lower abdomen while having relatively developed muscles elsewhere.',
  'Preserve these individual characteristics.',
].join('\n\n');

const PROPORTIONS_TEXT = [
  'INDIVIDUAL ANATOMICAL PROPORTIONS',
  'Analyse each body region independently.',
  'Pay particular attention to relative differences between:',
  bullets(['Shoulders and upper arms.', 'Upper arms and forearms.', 'Forearms and wrists.', 'Chest and abdomen.', 'Upper torso and waist.', 'Thighs and calves.']),
  'Do not automatically balance or correct anatomical proportions.',
  'If a body part is naturally less developed than another, preserve that difference.',
  'Preserve natural asymmetries whenever visible.',
].join('\n\n');

const RESTRICTIONS_TEXT = [
  'STRICT RESTRICTIONS',
  bullets(['Never increase muscle mass.', 'Never decrease visible body fat.', 'Never artificially enlarge or reduce body regions.',
    'Never create an artificial V-shaped torso.', 'Never exaggerate shoulder width.', 'Never enlarge the forearms.',
    'Never add artificial pectoral definition.', 'Never create visible abdominal muscles unless genuinely present.',
    'Never add veins or artificial muscle separation.', 'Never make the person slimmer or leaner.',
    'Never apply a generic athletic or bodybuilding template.']),
  'The person’s actual physique must always take priority over conventional fitness aesthetics.',
  'The objective is to draw the actual person, not the person they might become after months of training.',
].join('\n\n');

export const STYLE = [
  '4. OFFICIAL GRIND ART DIRECTION',
  'MODERN DARK SEMI-REALISTIC ANIME',
  'Create a premium contemporary Japanese anime illustration with a sophisticated Korean manhwa-inspired finish.',
  'The visual identity should combine realistic human anatomy, refined anime facial design, elegant linework and cinematic lighting.',
  'The result must look like a beautifully illustrated frame from a premium contemporary dark-action anime or high-end manhwa.',
  'LINEWORK',
  bullets(['Clean, precise and elegant outlines.', 'Thin-to-medium line weight.', 'Subtle variations in line thickness.', 'Controlled, refined contours.',
    'Natural and individually defined hair strands.', 'Fine facial details.', 'Carefully drawn anatomical transitions.']),
  'Avoid excessively thick black outlines.',
  'The linework should feel sophisticated, deliberate and professional rather than rough or overly graphic.',
  'FACIAL RENDERING',
  bullets(['Mature and natural facial proportions.', 'Defined but realistic facial structures.', 'Expressive, slightly narrow eyes.', 'Carefully rendered eyebrows.',
    'Natural nose and lip structures.', 'Subtle facial shadows.', 'Refined jawline and cheekbone shading.']),
  'Avoid oversized anime eyes, exaggerated expressions and generic anime facial features.',
  'ANATOMICAL RENDERING',
  bullets(['Faithful human anatomy.', 'Natural body proportions.', 'Realistic anatomical volumes.', 'Subtle muscle definition only where naturally present.',
    'Natural transitions between muscles and body fat.', 'No exaggerated anatomical separation.']),
  'The body should look convincingly human while remaining clearly illustrated.',
  'SHADING AND LIGHTING',
  'Use refined semi-realistic cel shading combined with subtle tonal gradients.',
  bullets(['Smooth transitions between light and shadow.', 'Carefully controlled highlights.', 'Natural ambient occlusion.', 'Deep but soft-edged shadows.',
    'Directional cinematic lighting.', 'Subtle rim lighting.', 'Natural skin shading.', 'Gentle highlights on hair and clothing.']),
  'Avoid harsh two-tone comic-book shading.',
  'Avoid large, angular, near-black shadow blocks.',
  'Avoid excessive cross-hatching.',
  'The shading should create depth and volume without artificially changing the person’s anatomy.',
  'COLOUR PALETTE',
  'Use a sophisticated, slightly desaturated colour palette.',
  bullets(['Natural and nuanced skin tones.', 'Deep charcoal and soft black.', 'Muted off-white.', 'Deep indigo and cool blue-grey accents.',
    'Restrained warm highlights.', 'Subtle cool rim lighting.']),
  'Maintain rich tonal depth without excessive saturation.',
  'OVERALL FINISH',
  'The final illustration must have:',
  bullets(['Premium anime production quality.', 'Refined manhwa-inspired rendering.', 'Natural anatomical proportions.', 'Elegant linework.',
    'Sophisticated lighting.', 'Subtle texture.', 'Consistent visual polish.']),
  'The result should feel like an original premium anime character illustration, not a photorealistic image, not a 3D render and not a traditional Western comic-book drawing.',
  'Do not copy any existing artist’s exact signature style, characters or compositions.',
].join('\n\n');

const POSE_TEXT = [
  '5. POSE AND COMPOSITION',
  'Create one complete full-body character illustration.',
  'Default pose:',
  bullets(['Standing upright.', 'Facing the viewer.', 'Relaxed and natural posture.', 'Not flexing.', 'Arms naturally positioned by the sides.',
    'Hands visible.', 'Both legs visible.', 'Both feet visible.']),
  'The entire character must fit inside the image, from the top of the head to the feet.',
  'Keep the character centred with a small, consistent margin around the silhouette.',
  'Use a portrait 2:3 composition.',
  'Do not crop the head, hands, legs or feet.',
  'Do not exaggerate the body proportions to improve the composition.',
].join('\n\n');

const OUTPUT_TEXT = [
  '6. BACKGROUND AND OUTPUT',
  bullets(['Fully transparent background (RGBA).', 'No environment.', 'No floor.', 'No ground shadow.', 'No decorative elements.', 'No frame.',
    'No text.', 'No watermark.', 'No logo.']),
  'The character must be cleanly isolated and ready for integration into the GRIND mobile application.',
  'Ensure that the background is genuinely transparent rather than black, white or simulated transparency.',
].join('\n\n');

// La demande complète. look : avec une photo, décrire aussi le teint, les cheveux et la barbe (l'app ne
// s'en sert pas : la photo parle).
export function buildPrompt(m, { photo = false, look = !photo } = {}) {
  const p = Object.assign({}, DEFAULTS, m || {});
  const who = p.sex === 'female' ? 'woman' : 'man';
  const b = bodyParams(p);
  if (photo) {
    return [
      'GRIND — ONE-SHOT PERSONALIZED CHARACTER GENERATION',
      'ROLE',
      'Create one full-body personalized character illustration for the GRIND fitness application.',
      'This is a ONE-SHOT generation process using the user’s original photograph as the sole reference for their identity, appearance and physical characteristics.',
      'IMAGE REFERENCES — STRICT SEPARATION OF ROLES',
      'IMAGE 1 — USER PHOTOGRAPH',
      'This image determines WHO the character is.',
      'Use it as the exclusive reference for:',
      bullets(['Facial identity.', 'Hair and hairstyle.', 'Skin tone and undertone.', 'Facial hair.', 'Body shape and proportions.', 'Muscle development.',
        'Body fat distribution.', 'Clothing and visible accessories.']),
      'IMAGE 2 — GRIND ART DIRECTION REFERENCE',
      'This image determines HOW the character is illustrated.',
      'Use it exclusively for:',
      STYLE_USES,
      'Never transfer the second image’s face, hairstyle, identity, skin tone, body proportions, physique or clothing to the generated character.',
      'The two references have completely separate purposes.',
      SEP,
      '1. IDENTITY PRESERVATION',
      'The character must be recognisably the same person as in the original photograph.',
      'Preserve:',
      bullets(['Face shape and proportions.', 'Eye shape and spacing.', 'Eyebrows.', 'Nose.', 'Lips.', 'Jawline and chin.', 'Hairline.',
        'Hairstyle, texture and volume.', 'Facial hair.', 'Skin tone and undertone.', 'Glasses, if worn.', 'Distinctive facial characteristics.']),
      'Translate these features into the GRIND illustration style without changing the person’s identity.'
        + (look ? ' For skin, hair and facial hair, follow this description: ' + lookWords(p) + '.' : ''),
      'Do not beautify, idealise, redesign or replace the face.',
      'Never generate a generic anime character.',
      SEP,
      '2. BODY REPRODUCTION — ABSOLUTE PRIORITY',
      'The body is just as important as the face.',
      'The user’s photograph is the primary reference for their actual physical appearance.',
      bodyLine(b),
      'Reproduce the person’s real:',
      bullets(['Overall body frame.', 'Shoulder width.', 'Chest volume.', 'Arm thickness.', 'Biceps and triceps development.', 'Forearm thickness.',
        'Wrist proportions.', 'Waist width.', 'Abdominal shape.', 'Hip proportions.', 'Thigh volume.', 'Calf development.', 'Overall body fat distribution.']),
      MUSCLE_FAT_TEXT,
      PROPORTIONS_TEXT,
      RESTRICTIONS_TEXT,
      SEP,
      '3. CLOTHING AND ACCESSORIES',
      'The user’s original photograph determines the character’s clothing.',
      'Reproduce the visible outfit faithfully.',
      bullets(['If the person is shirtless, keep them shirtless.', 'If they wear a tank top, reproduce the tank top.', 'If they wear a T-shirt, reproduce the T-shirt.',
        'If they wear a hoodie, reproduce the hoodie.', 'If they wear shorts, reproduce the shorts.', 'If they wear joggers, reproduce the joggers.',
        'If they wear jeans, reproduce the jeans.']),
      'Preserve the garment type, colour, fit, silhouette and visible details.',
      'Preserve visible accessories such as watches, bracelets, glasses, necklaces and earrings.',
      'Do not invent accessories, tattoos, logos or clothing elements.',
      'Clothing must naturally follow the person’s actual body shape without changing their anatomy.',
      'Do not remove clothing or add clothing for aesthetic reasons.',
      SEP,
      STYLE,
      SEP,
      POSE_TEXT,
      SEP,
      OUTPUT_TEXT,
      SEP,
      '7. FINAL QUALITY CONTROL',
      'Before producing the final illustration, internally verify:',
      'IDENTITY',
      bullets(['Is the face recognisably the same person?', 'Are the hair, facial hair and skin tone faithful?']),
      'BODY',
      bullets(['Are the actual body proportions preserved?', 'Is the muscle mass accurate?', 'Is the body fat distribution accurate?',
        'Are relatively underdeveloped areas preserved?', 'Have any artificial muscles been introduced?', 'Has the waist been artificially narrowed?']),
      'CLOTHING',
      bullets(['Is the original outfit faithfully reproduced?', 'Have visible accessories been preserved?', 'Has anything been unnecessarily added or removed?']),
      'ART DIRECTION',
      bullets(['Is the rendering semi-realistic?', 'Are the outlines refined rather than excessively thick?', 'Is the shading smooth and sophisticated?',
        'Is the lighting cinematic?', 'Does the result match the GRIND visual identity?']),
      'OUTPUT',
      bullets(['Is the entire character visible?', 'Is the background genuinely transparent?', 'Is the composition clean and centred?']),
      'Correct any discrepancies before generating the final result.',
      SEP,
      'FINAL DIRECTIVE',
      'Generate ONE complete personalized character illustration.',
      'The user must recognise their actual face, their actual physique and their original clothing.',
      'The art style must remain consistent across all users, regardless of gender, age, body type or physical condition.',
      'Never make different users converge towards the same generic anime physique.',
      'The illustration must transform the person’s appearance into the GRIND visual universe without transforming the person themselves.',
      'SAME IDENTITY. SAME PHYSIQUE. SAME CLOTHING. CONSISTENT GRIND ART DIRECTION.',
    ].join('\n\n');
  }
  // sans photo : la description remplace la photo, la tenue est celle choisie
  return [
    'GRIND — PERSONALIZED CHARACTER GENERATION (NO PHOTOGRAPH)',
    'ROLE',
    'Create one full-body personalized character illustration for the GRIND fitness application.',
    'There is no photograph: the description below determines WHO the character is.',
    'IMAGE — GRIND ART DIRECTION REFERENCE',
    'This image determines HOW the character is illustrated.',
    'Use it exclusively for:',
    STYLE_USES,
    'Never transfer this image’s face, hairstyle, identity, skin tone, body proportions, physique or clothing to the generated character.',
    SEP,
    '1. CHARACTER',
    'An adult ' + who + ', ' + lookWords(p) + '.',
    'Give them an individual, believable face with mature, natural proportions. Do not beautify or idealise. Never generate a generic anime character.',
    SEP,
    '2. BODY REPRODUCTION — ABSOLUTE PRIORITY',
    'The body is just as important as the face.',
    bodyLine(b, '', 'drawn'),
    MUSCLE_FAT_TEXT,
    RESTRICTIONS_TEXT,
    SEP,
    '3. CLOTHING',
    'Outfit: ' + outfitWords(p) + '.',
    'Clothing must naturally follow the body shape without changing the anatomy.',
    'Do not invent accessories, tattoos, logos or clothing elements.',
    SEP,
    STYLE,
    SEP,
    POSE_TEXT,
    SEP,
    OUTPUT_TEXT,
    SEP,
    '7. FINAL QUALITY CONTROL',
    'Before producing the final illustration, internally verify:',
    bullets(['Does the character match the description (face, hair, skin tone, facial hair)?', 'Are the described body proportions, muscle mass and body fat accurate?',
      'Have any artificial muscles been introduced? Has the waist been artificially narrowed?', 'Is the outfit as described, with nothing added?',
      'Is the rendering semi-realistic, with refined outlines, smooth shading and cinematic lighting?', 'Is the entire character visible, centred, on a genuinely transparent background?']),
    'Correct any discrepancies before generating the final result.',
    SEP,
    'FINAL DIRECTIVE',
    'Generate ONE complete personalized character illustration.',
    'The art style must remain consistent across all users, regardless of gender, age, body type or physical condition.',
    'Never make different users converge towards the same generic anime physique.',
    'SAME DESCRIBED LOOK. SAME DESCRIBED PHYSIQUE. SAME OUTFIT. CONSISTENT GRIND ART DIRECTION.',
  ].join('\n\n');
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
  const what = !e ? '' : e[2] || ('Change only the outfit to ' + outfitWords(p) + '. Wholesome, non-suggestive sports look. No logos, brand marks or text.');
  const body = action === 'muscle' || action === 'mince';
  return [
    'Edit the first image, a full-body character illustration for a fitness app.',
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
