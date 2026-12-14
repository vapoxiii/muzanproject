// Le corps du personnage, en mots. Partagé par l'app (src/core/perso-prompt.js, qui l'écrit d'après le
// profil et les pesées) et par la fonction « avatar » (qui le réécrit d'après la photo quand elle montre
// le corps). Deux niveaux, la masse grasse (0 très sec à 6) et la masse musculaire (0 frêle à 4), plus la
// taille en mots : aucun chiffre ne part chez OpenAI.

export const FAT_KEYS = ['very_lean', 'lean', 'fit', 'average', 'some_extra_fat', 'heavier', 'heavy'];
export const MUSCLE_KEYS = ['slight', 'average', 'solid', 'muscular', 'very_muscular'];
export const HEIGHT_WORDS = ['short', 'average height', 'tall', 'very tall'];

export const FAT_WORDS = {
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
// [muscle visible (peu de gras), muscle couvert (masse grasse de niveau 4 et plus)]
export const MUSCLE_WORDS = {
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

const level = (v, max) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : null; };

// Paramètres du corps valides, ou null : { sex, height (mot), fat (0 à 6), muscle (0 à 4) }
export function cleanBody(b) {
  if (!b || typeof b !== 'object') return null;
  const fat = level(b.fat, 6), muscle = level(b.muscle, 4);
  if (fat == null || muscle == null || !HEIGHT_WORDS.includes(b.height)) return null;
  return { sex: b.sex === 'female' ? 'female' : 'male', height: b.height, fat, muscle };
}

// Le corps en mots (sans « Body: ») : taille, carrure, masse grasse
export function bodyText(b) {
  const c = cleanBody(b); if (!c) return '';
  const sx = c.sex;
  return c.height + ', ' + MUSCLE_WORDS[sx][c.muscle][c.fat >= 4 ? 1 : 0] + '; ' + FAT_WORDS[sx][c.fat];
}

// La ligne du corps dans la demande. source :
//  - 'profile' (avec photo) : d'après le profil, seulement pour ce que la photo ne montre pas ; la fonction
//    « avatar » la remplace par la ligne 'photo' quand la photo montre le corps ;
//  - 'photo' : lue sur la photo ; seen : les détails visibles (déjà nettoyés) ;
//  - 'drawn' (sans photo) : le corps à dessiner.
export const BODY_HEADS = {
  profile: 'BODY READING (from the user’s profile, only for what the photograph does not show): ',
  photo: 'BODY READING (from this photograph): ',
  drawn: 'BODY TO DRAW: ',
};
export function bodyLine(b, seen = '', source = 'profile') {
  const t = bodyText(b); if (!t) return '';
  return (BODY_HEADS[source] || BODY_HEADS.profile) + t + '.' + (seen ? ' Visible details: ' + seen + '.' : '');
}

// ---- L'analyse de la photo (fonction « avatar ») ----
// Un modèle de vision lit la carrure sur la photo et répond dans ce format ; si la photo ne montre pas
// assez le corps (selfie du visage, vêtements amples), il le dit et on garde le corps d'après le profil.
export const ANALYSIS_INSTRUCTIONS = [
  'You help an illustrator draw a faithful full-body manga character of the person in this photo, for a fitness app.',
  'Look only at the shape of their body as it appears, neutrally and without judgement.',
  'If the photo does not show enough of the torso and arms to judge (a face-only selfie, very loose clothes, a heavy crop), set body_visible to false.',
  'Otherwise rate what you see.',
  'body_fat: very_lean (clearly visible abs and veins), lean (visible abs, defined waist), fit (flat stomach, faint abs), average (flat but soft stomach, no abs),'
    + ' some_extra_fat (soft chest, slightly rounded lower belly, thicker waist), heavier (rounded belly, love handles, fuller face), heavy (large round belly, thick waist, full face).',
  'muscle: slight (narrow shoulders, thin arms), average (untrained look), solid (some muscle, fuller shoulders and arms), muscular (broad shoulders, thick chest, big arms), very_muscular (bodybuilder-like).',
  'features: up to three short, purely visual details of their build that the drawing must keep, separated by commas (for example: narrow shoulders, belly mostly low, thin forearms).'
    + ' English, no numbers, no judgement, nothing about the face, identity, health or clothes. Leave it empty if nothing stands out.',
  'Never guess what is not visible.',
].join('\n');
export const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    body_visible: { type: 'boolean' },
    body_fat: { type: 'string', enum: FAT_KEYS },
    muscle: { type: 'string', enum: MUSCLE_KEYS },
    features: { type: 'string' },
  },
  required: ['body_visible', 'body_fat', 'muscle', 'features'],
  additionalProperties: false,
};

// Les détails vus sur la photo, réduits à des mots simples : lettres, espaces, virgules, tirets ;
// trois au plus, courts ; aucun chiffre.
export function cleanSeen(s) {
  if (typeof s !== 'string') return '';
  return s.toLowerCase().replace(/[^a-z ,'-]+/g, ' ').split(',')
    .map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => x.length > 2 && x.length <= 48)
    .slice(0, 3).join(', ');
}

// Réponse du modèle de vision → { fat, muscle, seen } si le corps est visible, sinon null
export function readAnalysis(a) {
  if (!a || typeof a !== 'object' || a.body_visible !== true) return null;
  const fat = FAT_KEYS.indexOf(a.body_fat), muscle = MUSCLE_KEYS.indexOf(a.muscle);
  if (fat < 0 || muscle < 0) return null;
  return { fat, muscle, seen: cleanSeen(a.features) };
}
