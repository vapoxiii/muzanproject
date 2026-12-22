// La pile des écrans (chantier 2, lot 4, étape 1). Sans navigateur : le code d'origine
// (src/legacy/30-navigation.js) lit l'écran affiché avant et après chaque navigation, puis applique ce
// que rend applyNav.
//
// Un écran : { v, sub, y } — v la partie ; sub sa rubrique (Training, Nutrition : '' pour l'entrée en
// tuiles) ou son onglet (Progression, Corps, Social) ; y la position de défilement quand on l'a quitté.
// L'accueil est toujours en bas de la pile : y revenir par la barre vide la pile, et le retour du
// téléphone, depuis l'accueil sans rien d'ouvert, quitte l'app.

export const ROOT = 'home';
export const screenKey = (s) => s.v + '/' + (s.sub || '');
export const sameScreen = (a, b) => !!a && !!b && a.v === b.v && (a.sub || '') === (b.sub || '');
const entry = (s, y = 0) => ({ v: s.v, sub: s.sub || '', y: y > 0 ? Math.round(y) : 0 });

// Après une navigation, de `from` à `to` (les écrans affichés avant et après).
// how :
//   'auto'    — un lien, une tuile, la roue : une autre partie s'empile ; dans une partie à rubriques
//               (hub), une rubrique s'empile et revenir à l'entrée remonte (dépile si l'entrée est juste
//               en dessous, remplace sinon) ; un onglet remplace.
//   'tab'     — la barre du bas : l'accueil, puis la partie choisie (ce qu'il y avait entre les deux part).
//   'root'    — l'accueil, la pile vidée.
//   'replace' — l'écran du dessus change, la pile garde sa hauteur.
//   'push'    — un écran de plus (sauf s'il est déjà affiché).
// Options : hub (la partie d'arrivée a une entrée en tuiles), y (la position de défilement au départ),
// memo (dernière position de chaque écran, par screenKey).
// Rend { stack, op, restore } — op : 'none', 'push', 'replace', 'reset', 'pop' ; restore : la position à
// retrouver (null : celle de l'écran d'arrivée, en haut le plus souvent).
export function applyNav(stack, how, from, to, { hub = false, y = 0, memo = null } = {}) {
  const s = (stack && stack.length ? stack : [entry({ v: ROOT })]).map((e) => entry(e, e.y));
  s[s.length - 1] = entry(from, y);                 // l'écran quitté, tel qu'il était affiché
  if (s[0].v !== ROOT) s.unshift(entry({ v: ROOT }));
  const same = sameScreen(from, to);
  const remembered = () => (memo && memo[screenKey(to)] > 0 ? memo[screenKey(to)] : null);

  if (to.v === ROOT) {
    const root = s[0];
    if (s.length === 1 && same) return { stack: s, op: 'none', restore: null };
    return { stack: [root], op: 'reset', restore: null };          // l'accueil s'ouvre en haut, comme avant
  }
  if (how === 'root') return { stack: [s[0]], op: 'reset', restore: null };
  if (how === 'tab') {
    if (same) return { stack: s.length === 2 ? s : [s[0], s[s.length - 1]], op: s.length === 2 ? 'none' : 'reset', restore: null };
    return { stack: [s[0], entry(to)], op: 'reset', restore: remembered() };
  }
  if (same) return { stack: s, op: 'none', restore: null };
  if (how === 'replace') { s[s.length - 1] = entry(to); return { stack: s, op: 'replace', restore: null }; }
  if (how === 'push' || to.v !== from.v) { s.push(entry(to)); return { stack: s, op: 'push', restore: null }; }
  // même partie
  if (hub) {
    if (!to.sub) {                                  // retour à l'entrée
      const below = s[s.length - 2];
      if (s.length > 1 && sameScreen(below, to)) { s.pop(); return { stack: s, op: 'pop', restore: below.y || null }; }
      s[s.length - 1] = entry(to);
      return { stack: s, op: 'replace', restore: null };
    }
    s.push(entry(to));                              // une rubrique, depuis l'entrée ou une autre rubrique
    return { stack: s, op: 'push', restore: null };
  }
  s[s.length - 1] = entry(to);                      // un onglet de la partie
  return { stack: s, op: 'replace', restore: null };
}

// Un écran en arrière : rend { stack, to, restore }, ou null sur l'accueil (rien en dessous).
export function popScreen(stack, y = 0) {
  if (!stack || stack.length < 2) return null;
  const s = stack.map((e) => entry(e, e.y));
  s[s.length - 1].y = y > 0 ? Math.round(y) : 0;
  s.pop();
  const to = s[s.length - 1];
  return { stack: s, to: { v: to.v, sub: to.sub }, restore: to.y || null };
}

// Les fenêtres ouvertes, de la plus basse à celle du dessus : par z-index, puis par ordre dans la page
// (à z-index égal, la dernière ajoutée passe devant). Chaque fenêtre : { z, order, ... }.
export function stackWindows(list) {
  return list.slice().sort((a, b) => (a.z || 0) - (b.z || 0) || (a.order || 0) - (b.order || 0));
}
