// Moments de progression : ce qui vient vraiment de se passer, mis en scène une seule fois.
//
//   séance validée      → l'écran « Séance validée » qui existe déjà (XP, niveau, nouveau rang), auquel
//                         s'ajoutent les records de la séance et la semaine validée quand elle l'est
//   record personnel    → pendant la séance, la bulle « Record » (existante) ; à la validation, dans l'écran ;
//                         pour une course, la ligne « Nouveau record » du bilan (animée)
//   nouveau rang, niveau supérieur, semaine validée hors séance (sport, protéines, créatine…)
//                       → un bandeau discret en haut de l'écran, qui s'efface seul (banniere.js)
//
// Rien n'est déclenché au démarrage ni au retour sur un écran : seulement quand une action de l'utilisateur
// change l'XP ou la semaine (les données d'un autre appareil arrivent par un rechargement). Chaque moment a une
// clé (niveau:10, rang:B, semaine:<semaine>) gardée sur ce téléphone : décocher puis recocher ne le rejoue pas.

export const WEEK_OK = 60;            // une semaine est validée à 60 % (la règle de la série, dans Progression)
export const SEEN_KEY = 'grind:moments';

// prev, cur : { xp, k (clé de la semaine en cours), sc (sa note, en %) }
// rank(xp) : { i (indice du rang), k (lettre) }
export function progressEvents(prev, cur, { lvlOf, rank, seen = null } = {}) {
  const out = [];
  if (!prev || !cur) return out;
  if (cur.xp > prev.xp && lvlOf) {
    const l0 = lvlOf(prev.xp), l1 = lvlOf(cur.xp);
    if (l1 > l0) out.push({ type: 'niveau', key: 'niveau:' + l1, to: l1 });
  }
  if (cur.xp > prev.xp && rank) {
    const r0 = rank(prev.xp), r1 = rank(cur.xp);
    if (r1.i > r0.i) out.push({ type: 'rang', key: 'rang:' + r1.k, to: r1.k });
  }
  if (cur.k && cur.k === prev.k && prev.sc < WEEK_OK && cur.sc >= WEEK_OK) out.push({ type: 'semaine', key: 'semaine:' + cur.k });
  return seen ? out.filter((e) => !seen.has(e.key)) : out;
}

const ORDER = { rang: 0, semaine: 1, niveau: 2 };
const plural = (n, one, many) => n + ' ' + (n > 1 ? many : one);

// Le bandeau d'un ou plusieurs événements arrivés ensemble : le plus fort en titre, les autres en dessous.
//   rankTitle(k) : nom du rang (B → « Aguerri ») ; rankTier(k) : sa couleur d'emblème
export function bannerFor(events, { gain = 0, streak = 0, rankTitle = (k) => k, rankTier = () => 'c' } = {}) {
  if (!events || !events.length) return null;
  const ev = events.slice().sort((a, b) => ORDER[a.type] - ORDER[b.type]);
  const top = ev[0], rest = ev.slice(1);
  const bits = [];
  let b;
  if (top.type === 'rang') b = { kind: 'rang', title: 'Rang ' + top.to + ' atteint', rank: top.to, tier: rankTier(top.to) };
  else if (top.type === 'semaine') b = { kind: 'semaine', title: 'Semaine validée' };
  else b = { kind: 'niveau', title: 'Niveau ' + top.to + ' atteint', level: top.to };
  if (top.type === 'rang') bits.push(rankTitle(top.to));
  if (top.type === 'semaine') bits.push(streak > 1 ? 'Série de ' + plural(streak, 'semaine', 'semaines') : 'Ta série commence');
  for (const e of rest) {
    if (e.type === 'semaine') bits.push('semaine validée');
    if (e.type === 'niveau') bits.push('niveau ' + e.to);
  }
  if (gain > 0) bits.push('+' + gain + ' XP');
  b.sub = bits.join(' · ');
  b.keys = ev.map((e) => e.key);
  return b;
}

// La ligne des records d'une séance validée, pour l'écran « Séance validée »
//   recs : [{ n (exercice), txt (la série, ex. « 30 kg × 10 ») }]
export function recordsLine(recs) {
  if (!recs || !recs.length) return null;
  if (recs.length === 1) return { title: 'Record', text: recs[0].n + ' · ' + recs[0].txt };
  const names = recs.slice(0, 2).map((r) => r.n).join(', ');
  return { title: plural(recs.length, 'record', 'records'), text: names + (recs.length > 2 ? '…' : '') };
}

// Combien de temps l'écran « Séance validée » reste affiché : le plus long de ce qu'il montre.
// 3,8 s de base ; 6,5 s quand Partager est proposé (src/legacy/21-social.js) ; 0,9 s de plus par ligne
// ajoutée (record, semaine validée). Il se ferme toujours d'un toucher avant.
export const MOMENT_MS = { base: 3800, share: 6500, line: 900 };
export function momentHold({ lines = 0, share = false } = {}) {
  return Math.max(MOMENT_MS.base + MOMENT_MS.line * Math.max(0, lines), share ? MOMENT_MS.share : MOMENT_MS.base);
}

export function weekLine(streak) {
  return { title: 'Semaine validée', text: streak > 1 ? 'Série de ' + plural(streak, 'semaine', 'semaines') : 'Ta série commence' };
}

// Les moments déjà montrés sur ce téléphone (les 120 derniers)
export function seenStore(ls = (() => { try { return window.localStorage; } catch (e) { return null; } })(), key = SEEN_KEY, max = 120) {
  let list = [];
  try { const v = ls && ls.getItem(key); const a = v ? JSON.parse(v) : []; if (Array.isArray(a)) list = a.filter((x) => typeof x === 'string'); } catch (e) { list = []; }
  return {
    has: (k) => list.includes(k),
    add(k) {
      if (!k || list.includes(k)) return;
      list.push(k);
      if (list.length > max) list = list.slice(list.length - max);
      try { ls && ls.setItem(key, JSON.stringify(list)); } catch (e) { /* plein ou privé : tant pis */ }
    },
    list: () => list.slice(),
  };
}
