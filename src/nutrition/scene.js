// Scènes immersives de la Nutrition : une grande illustration (le frigo, plus tard le livre de
// recettes) qu'on regarde comme à travers une caméra. Ici, le calcul du cadrage, sans interface ;
// l'interface commune (ouverture, caméra, retour) est dans 22-frigo.js (SCENE).
//
// Une scène décrit, en pixels de son image : vue (ce qu'on montre) et coeur (ce qui doit rester
// entier à l'écran, au centre). Sur un écran large, toute la vue tient ; sur un téléphone, la hauteur
// décide tant que le cœur tient en largeur, et le reste de la vue se découvre en glissant de côté.
//
// Rend { s, scrollW, h, ox, oy, centre } : échelle, largeur de la piste défilante, hauteur de la
// scène, décalage de l'image dans la piste, position de défilement qui centre le cœur.

// image (facultatif) : la taille de l'image entière ; sur un écran large, on évite de montrer du vide d'un
// côté tant que l'image peut remplir la largeur.
export function cadrer({ vue, coeur, image }, w, h, { marge = 20, min = 0.3, max = 1 } = {}) {
  const sH = h / vue.h, sW = w / vue.w;
  const sCoeur = w / (coeur.w + 2 * marge);
  let s = sW >= sH ? sH : Math.min(sH, sCoeur);
  s = Math.max(min, Math.min(max, s));
  const cx = coeur.x + coeur.w / 2;
  if (vue.w * s <= w) {
    // tout tient : le cœur au centre de l'écran (sans laisser de vide d'un côté si l'image peut l'éviter)
    let ox = w / 2 - cx * s;
    if (image && image.w * s >= w) ox = Math.min(0, Math.max(w - image.w * s, ox));
    return { s, scrollW: w, h: vue.h * s, ox, oy: -vue.y * s, centre: 0 };
  }
  // trop large : la vue remplit une piste qu'on fait glisser, ouverte sur le cœur
  const scrollW = vue.w * s;
  const centre = Math.max(0, Math.min(scrollW - w, (cx - vue.x) * s - w / 2));
  return { s, scrollW, h: vue.h * s, ox: -vue.x * s, oy: -vue.y * s, centre };
}
