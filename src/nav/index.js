// Socle de navigation (chantier 2, lot 4, étape 1). Importé par le code d'origine sous le nom NAV
// (voir vite.config.js) ; branchement dans src/legacy/30-navigation.js.
export { ROOT, screenKey, sameScreen, applyNav, popScreen, stackWindows } from './pile.js';
export { KEY, isActivation, createHistoryLink, reloadApp } from './historique.js';
export { isTypingField, sameText, watchTyping } from './saisie.js';
