// Le plan du frigo : compartiments, emplacements, calques et portes, en pixels de l'image du fond
// (src/assets/img/frigo/fond.webp, 1199 × 1312). Tout est mesuré sur ce fond : s'il change, seules
// ces valeurs changent (scripts/frigo.py découpe les calques aux mêmes coordonnées).
//
// Un emplacement { id, x, y, w, h } : x le centre, y la base (là où le produit est posé), w et h la
// largeur et la hauteur qu'un produit ne dépasse jamais (rien ne déborde de l'étagère).
// Le fond a quatre étagères, deux bacs et trois balconnets par porte.
import CALQUES_DATA from './calques.json';
import { cadrer } from '../scene.js';

export const FOND = { w: 1199, h: 1312 };
// cadrage : la façade du frigo, portes comprises
export const VUE = { x: 336, y: 92, w: 824, h: 996 };
// l'intérieur (éclairé quand la porte s'ouvre)
export const INTERIEUR = { x: 486, y: 170, w: 526, h: 866 };
// les portes fermées, sur la façade (animation d'ouverture) ; charnières à l'extérieur
export const PORTES = { g: { x: 330, y: 104, w: 419, h: 976 }, d: { x: 749, y: 104, w: 419, h: 976 } };

const etagere = (n, base, h) => [0, 1, 2, 3].map((i) => ({ id: `${n}.${i + 1}`, x: 571.5 + 119 * i, y: base, w: 111, h }));
// dans un bac, le produit peut dépasser un peu le rebord (qui repasse devant lui)
const bac = (p, xs) => xs.map((x, i) => ({ id: `${p}.${i + 1}`, x, y: 1001, w: 92, h: 135 }));
const balconnet = (p, xs, w, bases) => bases.flatMap((y, r) => xs.map((x, i) => ({ id: `${p}${r + 1}${'ab'[i]}`, x, y, w, h: 150 })));

// Compartiments, de l'arrière vers l'avant (ordre d'affichage). zone : ce que les catégories visent
// (bibliotheque.js) ; les deux portes forment une seule zone.
export const COMPARTIMENTS = [
  { id: 'e1', zone: 'e1', nom: 'Compléments et en-cas', z: 10, calques: ['rebord-1'], slots: etagere(1, 378, 150) },
  { id: 'e2', zone: 'e2', nom: 'Produits laitiers', z: 20, calques: ['rebord-2'], slots: etagere(2, 527, 118) },
  { id: 'e3', zone: 'e3', nom: 'Viandes et poissons', z: 30, calques: ['rebord-3'], slots: etagere(3, 684, 128) },
  { id: 'e4', zone: 'e4', nom: 'Féculents et autres', z: 40, calques: ['rebord-4'], slots: etagere(4, 829, 118) },
  { id: 'bf', zone: 'fruits', nom: 'Fruits', z: 50, calques: ['bac-g', 'bac-g-bord'], slots: bac('6.1', [554, 627, 700]) },
  { id: 'bl', zone: 'legumes', nom: 'Légumes', z: 50, calques: ['bac-d', 'bac-d-bord'], slots: bac('6.2', [806, 878, 950]) },
  { id: 'pg', zone: 'portes', nom: 'Boissons et sauces', z: 60, calques: ['porte-g1', 'porte-g2', 'porte-g3'], slots: balconnet('G', [388, 458], 66, [362, 603, 852]) },
  { id: 'pd', zone: 'portes', nom: 'Boissons et sauces', z: 60, calques: ['porte-d1', 'porte-d2', 'porte-d3'], slots: balconnet('D', [1031, 1091], 58, [364, 605, 856]) },
];

export const ZONES = {
  e1: 'Étagère du haut', e2: 'Deuxième étagère', e3: 'Troisième étagère', e4: 'Étagère du bas',
  fruits: 'Bac à fruits', legumes: 'Bac à légumes', portes: 'Portes',
};

// Opacité des calques posés par-dessus les produits : bords d'étagère pleins, façades transparentes
export const CALQUE_OPACITE = { 'bac-g': 0.34, 'bac-d': 0.34, 'porte-g1': 0.5, 'porte-g2': 0.5, 'porte-g3': 0.5, 'porte-d1': 0.5, 'porte-d2': 0.5, 'porte-d3': 0.5 };
export const CALQUES = CALQUES_DATA;   // { w, h, c: { calque: [x, y, largeur, hauteur, position dans l'image] } }

const SLOTS = new Map();
for (const c of COMPARTIMENTS) for (const s of c.slots) SLOTS.set(s.id, { ...s, comp: c.id, zone: c.zone, z: c.z });

// Ordre de remplissage d'un compartiment : une étagère ou un bac se remplit du milieu vers les bords
// (à moitié plein, il reste équilibré) ; une porte, de haut en bas.
const REMPLISSAGE = new Map(COMPARTIMENTS.map((c) => {
  if (c.zone === 'portes') return [c.id, c.slots.map((s) => s.id)];
  const xs = c.slots.map((s) => s.x), m = (Math.min(...xs) + Math.max(...xs)) / 2;
  return [c.id, c.slots.slice().sort((a, b) => Math.abs(a.x - m) - Math.abs(b.x - m) || a.x - b.x).map((s) => s.id)];
}));

export function slot(id) { return SLOTS.get(id) || null; }
export function slotsDeZone(zone) { return COMPARTIMENTS.filter((c) => c.zone === zone).flatMap((c) => REMPLISSAGE.get(c.id).map((id) => SLOTS.get(id))); }
export function tousLesSlots() { return [...SLOTS.values()]; }
export function capacite() { return SLOTS.size; }

// Cadrage à l'écran (scene.js) : sur un téléphone, la hauteur décide (produits plus grands) et
// l'intérieur reste entier au centre ; les portes se découvrent en glissant de côté.
export function cadrage(w, h, opts) { return cadrer({ vue: VUE, coeur: INTERIEUR, image: FOND }, w, h, opts); }
