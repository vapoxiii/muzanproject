// Placement d'un produit dans son emplacement : taille, position, profondeur.
//
// La taille suit la taille réelle du produit (fiche de la bibliothèque, en cm), un peu compressée
// pour qu'un yaourt reste lisible à côté d'une bouteille : hauteur affichée = A × hauteur^B (px du
// fond). Puis le produit est réduit, jamais agrandi, pour tenir dans l'emplacement : il ne déborde
// jamais de l'étagère, du bac ou du balconnet. Il est posé sur la base, centré.
import { slot as slotById } from './plan.js';

export const A = 19.6, B = 0.612;

const r1 = (x) => Math.round(x * 10) / 10;

// Taille naturelle (px du fond) d'un produit de fiche `t` dont l'image fait w × h
export function tailleNaturelle(t, w, h) {
  const ratio = w > 0 && h > 0 ? w / h : 1;
  if (t && typeof t === 'object' && t.w > 0) { const W = A * Math.pow(t.w, B); return { w: W, h: W / ratio }; }
  const H = A * Math.pow(typeof t === 'number' && t > 0 ? t : 12, B);
  return { w: H * ratio, h: H };
}

// Boîte d'affichage { x, y, w, h, z } d'un produit dans un emplacement (objet de plan.js, ou son id)
export function boite(t, dims, s) {
  const sl = typeof s === 'string' ? slotById(s) : s;
  if (!sl) return null;
  const n = tailleNaturelle(t, dims && dims.w, dims && dims.h);
  const k = Math.min(1, sl.w / n.w, sl.h / n.h);
  const w = n.w * k, h = n.h * k;
  // dans un bac, celui du milieu passe devant ses voisins (ils se chevauchent un peu, comme en vrai)
  const milieu = /^6\.[12]\.2$/.test(sl.id) ? 2 : 0;
  return { x: r1(sl.x - w / 2), y: r1(sl.y - h), w: r1(w), h: r1(h), z: (sl.z || 0) + milieu };
}

// Vrai si la boîte tient dans l'emplacement (tests)
export function tient(b, sl) {
  return b.w <= sl.w + 0.11 && b.h <= sl.h + 0.11 && Math.abs(b.x + b.w / 2 - sl.x) < 0.2 && Math.abs(b.y + b.h - sl.y) < 0.2;
}
