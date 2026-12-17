// Lancement de l'app : quelle arrivée jouer, et ce qui a déjà été vu sur ce téléphone.
//
// États :
//   - première ouverture        → la cinématique (environ 8,7 s, « Passer » à tout moment)
//   - ouverture habituelle      → l'arrivée rapide : l'entrée de l'accueil pendant que l'écran de lancement s'efface
//   - cinématique passée        → retenue comme vue : elle ne revient pas (sauf Profil → Revoir l'introduction)
//   - mouvement réduit (réglage du téléphone) → mêmes étapes, en fondus seulement
// Les moments de progression (séance, record, rang, niveau, semaine) sont dans moments.js.
//
// L'état est gardé dans localStorage, sur ce téléphone seulement (comme le thème, « grind:theme ») :
// lu avant le premier affichage, jamais synchronisé ni exporté.

export const INTRO_KEY = 'grind:intro';
// Une nouvelle cinématique (nouvelle version) : augmenter ce numéro la rejoue une fois pour tout le monde
export const INTRO_VERSION = 1;

function store() { try { return window.localStorage; } catch (e) { return null; } }

export function readIntro(ls = store()) {
  try {
    const v = ls && ls.getItem(INTRO_KEY);
    if (!v) return null;
    const o = JSON.parse(v);
    return o && typeof o === 'object' ? o : null;
  } catch (e) { return null; }
}

// La cinématique est due tant qu'elle n'a été ni vue ni passée dans sa version actuelle
export function introDue(s = readIntro()) {
  if (!s) return true;
  if (s.etat !== 'vue' && s.etat !== 'passee') return true;
  return !(Number(s.v) >= INTRO_VERSION);
}

// etat : 'vue' (jouée jusqu'au bout) ou 'passee' (bouton Passer). Un échec (images indisponibles) n'est pas
// retenu : la cinématique sera proposée au lancement suivant.
export function saveIntro(etat, ls = store(), now = Date.now()) {
  if (etat !== 'vue' && etat !== 'passee') return false;
  try { ls.setItem(INTRO_KEY, JSON.stringify({ etat, v: INTRO_VERSION, t: now })); return true; } catch (e) { return false; }
}

export function reducedMotion() {
  try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
}

// Le mode du lancement : 'cinematique', 'cinematique-reduite', 'arrivee' ou 'arrivee-reduite'
export function launchMode({ due = introDue(), reduced = reducedMotion() } = {}) {
  return (due ? 'cinematique' : 'arrivee') + (reduced ? '-reduite' : '');
}
