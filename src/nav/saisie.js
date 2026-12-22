// Saisie en cours (chantier 2, lot 4, étape 1) : un champ de texte libre que l'utilisateur a modifié
// depuis l'ouverture de la fenêtre, et qui ne s'enregistre qu'à la validation (un message, un pseudo, un
// aliment à ranger…). Une fenêtre qui en a une demande avant de se fermer au retour, à Échap ou au
// toucher à côté (src/training/ui/dom.js).
// Ne comptent pas : les recherches, les cases, les curseurs, et les champs marqués data-noguard, qui
// s'enregistrent d'eux-mêmes (nom d'une séance, d'un exercice, d'un sport, d'une course).

const TEXT_TYPES = new Set(['', 'text', 'email', 'number', 'tel', 'url', 'password']);

export function isTypingField(f) {
  if (!f || f.disabled || f.readOnly) return false;
  const tag = String(f.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA') { /* texte libre */ }
  else if (tag === 'INPUT') { if (!TEXT_TYPES.has(String(f.getAttribute ? f.getAttribute('type') || '' : f.type || '').toLowerCase())) return false; }
  else return false;
  if (f.getAttribute && f.getAttribute('role') === 'searchbox') return false;
  return !(f.closest && f.closest('[data-noguard]'));
}

export const sameText = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();

// Suit les champs modifiés sous `root` : la valeur d'avant la première modification de chacun
// (beforeinput ; à défaut, la valeur d'origine du champ). dirty() : un champ encore dans la page
// diffère de sa valeur d'avant. reset() : on repart de zéro (une ancienne fenêtre qui se rouvre).
export function watchTyping(root) {
  let before = new Map();
  const take = (e) => {
    const f = e.target;
    if (!before.has(f) && isTypingField(f)) before.set(f, e.type === 'beforeinput' ? f.value : f.defaultValue);
  };
  root.addEventListener('beforeinput', take, true);
  root.addEventListener('input', take, true);       // navigateurs sans beforeinput
  return {
    dirty() {
      for (const [f, v] of before) if (f.isConnected && !f.disabled && !sameText(f.value, v)) return true;
      return false;
    },
    reset() { before = new Map(); },
  };
}
