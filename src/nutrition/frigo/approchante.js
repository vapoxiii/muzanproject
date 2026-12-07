// L'image approchante d'un aliment que son nom ne suffit pas à reconnaître (une marque inconnue, un nom
// inventé) : on en devine le rayon à partir de ses propres valeurs — la part des calories qui vient des
// protéines, des glucides et des lipides, sa densité quand la portion la donne (« 150 g », « 33 cl »), et
// s'il se boit. Ce n'est jamais l'image exacte, toujours une image du même thème ; l'utilisateur peut en
// choisir une plus juste.
import { unitAmount } from '../recettes.js';
import { normalise } from './bibliotheque.js';

const BOISSON = /(^|\s)(\d+\s*)?(ml|cl|l|litres?|verres?|tasses?|bouteilles?|canettes?|briques?|shots?|gorgees?)(\s|$)/;

export function imageApprochante(f) {
  const k = Math.max(0, +f.k || 0), p = Math.max(0, +f.p || 0), g = Math.max(0, +f.g || 0), l = Math.max(0, +f.l || 0);
  const e = 4 * p + 4 * g + 9 * l;                         // les calories qu'expliquent les macros
  const am = unitAmount(f.u || '');
  const liquide = (am && am.unit === 'ml') || BOISSON.test(normalise(f.u || ''));
  const dens = am && am.per > 0 ? (k * 100) / am.per : null;   // kcal pour 100 g (ou 100 ml)
  const P = e > 0 ? (4 * p) / e : 0, G = e > 0 ? (4 * g) / e : 0, L = e > 0 ? (9 * l) / e : 0;

  if (liquide) {
    if (k > 0 && (k - e) / k > 0.4) return dens != null && dens >= 60 ? 'vin' : 'biere';   // l'alcool : des calories sans macros
    if (k < 5 || (dens != null && dens < 5)) return 'eau';
    if (P >= 0.4) return 'boisson-proteinee';
    if (L >= 0.3) return 'lait-brique';
    if (dens != null && dens < 30) return 'the-glace';
    return 'jus-orange';
  }
  if (e <= 0) return 'sucre';                                                   // épices, édulcorant
  if (P >= 0.6 && dens != null && dens >= 300) return 'whey';                   // protéine en poudre
  if (P >= 0.33 && G < 0.12) return L < 0.35 ? 'poulet' : 'viande-hachee';     // viande, poisson
  if (P >= 0.3 && G >= 0.12) return dens != null && dens >= 250 ? 'barre-proteinee' : 'fromage-blanc';
  if (L >= 0.6) {
    if (G >= 0.2) return 'chocolat-noir';                                      // chocolat
    if (P < 0.06) return dens != null && dens < 450 ? 'creme-fraiche' : 'beurre';   // crème ; matières grasses
    return P >= 0.18 ? 'emmental' : 'amandes';                                 // fromage, charcuterie ; fruits à coque
  }
  if (G >= 0.6) {
    if (dens == null) {
      if (L >= 0.15) return 'biscuits-chocolat';
      if (P < 0.06) return k <= 120 ? 'pommes' : 'bonbons';
      return 'cereales';
    }
    if (dens < 40) return P >= 0.12 ? 'poelee-legumes' : 'pommes';            // légumes ; fruits
    if (dens < 90) return L >= 0.15 ? 'creme-dessert' : P >= 0.1 ? 'pommes-de-terre' : 'pommes';
    if (dens < 200) return L >= 0.15 ? 'creme-dessert' : 'riz';               // féculent cuit ; dessert
    if (dens < 320) return L >= 0.15 ? 'madeleines' : 'pain-complet';         // pain ; gâteau
    if (L >= 0.25) return 'biscuits-chocolat';                                 // biscuits
    if (P < 0.06) return 'bonbons';                                            // sucreries
    return L >= 0.1 ? 'flocons-avoine' : 'pates';                              // céréales ; féculents secs
  }
  if (G >= 0.35 && L >= 0.3 && P < 0.15) return 'biscuits-chocolat';          // biscuits, chips, viennoiseries
  return 'boite-repas';                                                       // un repas : un peu de tout
}
