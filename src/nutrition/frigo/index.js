// Le frigo de la Nutrition (« Mes aliments »), sans interface.
// Importé par le code d'origine sous le nom FRG (voir vite.config.js) ; l'interface est dans
// src/legacy/22-frigo.js.
//   bibliotheque.js  les aliments illustrés, leurs catégories, la reconnaissance par le nom
//   plan.js          le frigo : compartiments, emplacements, calques, portes, cadrage
//   placement.js     taille et position d'un produit dans son emplacement
//   usage.js         favoris, fréquence et dernière utilisation (journal des repas)
//   familles.js      les images d'un même thème, de la plus proche à la plus lointaine
//   approchante.js   l'image approchante d'un aliment inconnu, d'après ses valeurs
//   inventaire.js    qui entre, priorités, places stables, retouches à la main
import FOND from '../../assets/img/frigo/fond.webp';
import CALQUES_IMG from '../../assets/img/frigo/calques.webp';

export * from './bibliotheque.js';
export * from './plan.js';
export * from './placement.js';
export * from './usage.js';
export * from './familles.js';
export * from './approchante.js';
export * from './inventaire.js';
export const IMG = { fond: FOND, calques: CALQUES_IMG };
