// Lancement de l'app et moments de progression (importé par le code d'origine sous le nom LCH, voir vite.config.js).
//   etat.js        quelle arrivée jouer (cinématique de la première ouverture, ou arrivée rapide), ce qui a été vu
//   cinematique.js la cinématique (route de nuit, salle, Ren), « Passer », mouvement réduit
//   moments.js     événements de progression (niveau, rang, semaine validée, records) et déjà-vus
//   banniere.js    le bandeau des moments hors séance
// Branchements dans l'app : src/legacy/28-lancement.js ; styles : src/styles/lancement.css.
export * from './etat.js';
export * from './cinematique.js';
export * from './moments.js';
export * from './banniere.js';
