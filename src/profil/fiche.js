// Fiche « Mon profil » : la logique, sans écran (chantier 2, lot 2).
//
// Les questions, leurs options et leurs plages viennent de l'onboarding (OQ) ; les calculs et les contrôles,
// des fonctions existantes (computeTargets, profileValid), passées par un contexte : rien n'est recopié ici.
// Seule exception : le seuil de 18 ans de l'objectif « Perte de gras », écrit tel quel dans l'onboarding
// (15-onboarding.js) et dans computeTargets (pas de déficit avant 18 ans).

export const ADULT = 18;

// Les groupes de la fiche, dans l'ordre
export const GROUPS = [
  { id: 'toi', title: 'Toi', rows: ['firstName', 'sex', 'birthYear'] },
  { id: 'corps', title: 'Corps', rows: ['height', 'weight'] },
  { id: 'quotidien', title: 'Au quotidien', rows: ['job', 'sportDays'] },
  { id: 'objectif', title: 'Objectif', rows: ['goal'] },
  { id: 'entrainement', title: 'Entraînement', rows: ['experience', 'sessions', 'zones'] },
  { id: 'coach', title: 'Coach', rows: ['coach', 'tone'] },
];

// Chaque ligne : libellé, fenêtre (kind), titre de la fenêtre, message après l'enregistrement.
// targets : entre dans le calcul des objectifs ; prog : le programme en tient compte quand on le construit ;
// store 'coach' : enregistré dans la clé « coach » (sinon « profile », et la pesée du jour pour le poids).
export const FIELDS = {
  firstName: { label: 'Prénom', kind: 'text', max: 24, title: 'Ton prénom', done: 'Prénom enregistré' },
  sex: { label: 'Sexe pour les calculs', kind: 'choice', targets: true, title: 'Sexe pour les calculs', text: 'Les besoins ne sont pas les mêmes.', done: 'Enregistré' },
  birthYear: { label: 'Année de naissance', kind: 'number', targets: true, title: 'Année de naissance', done: 'Année enregistrée' },
  height: { label: 'Taille', kind: 'number', targets: true, title: 'Ta taille', done: 'Taille enregistrée' },
  weight: { label: 'Poids', kind: 'number', targets: true, step: 0.1, title: 'Ton poids', text: 'Enregistré comme la pesée du jour, comme dans Corps → Mesures.', done: 'Poids enregistré' },
  job: { label: 'Travail', kind: 'choice', targets: true, title: 'Au travail, tu es plutôt…', done: 'Enregistré' },
  sportDays: { label: 'Jours de sport', kind: 'number', targets: true, title: 'Jours de sport par semaine', text: 'Tous sports confondus, natation comprise.', done: 'Enregistré' },
  goal: { label: 'Objectif', kind: 'choice', targets: true, title: 'Ton objectif', done: 'Objectif enregistré' },
  experience: { label: 'Niveau', kind: 'choice', prog: true, title: 'Ton niveau en musculation', done: 'Niveau enregistré' },
  sessions: { label: 'Séances de muscu', kind: 'number', targets: true, prog: true, title: 'Séances de muscu par semaine', done: 'Enregistré' },
  zones: { label: 'Zones prioritaires', kind: 'multi', prog: true, title: 'Zones à travailler en priorité', text: 'Plusieurs choix possibles.', done: 'Zones enregistrées' },
  coach: { label: 'Coach', kind: 'choice', store: 'coach', title: 'Ton coach', done: 'Coach choisi' },
  tone: { label: 'Ton', kind: 'choice', store: 'coach', title: 'Le ton de ton coach', done: 'Ton enregistré' },
};

const has = (v) => v !== undefined && v !== null && v !== '';
const num = (v) => (has(v) && Number.isFinite(Number(v)) ? Number(v) : null);
const nf = (n, d = 0) => Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

export function questionOf(questions, id) { return (questions || []).find((q) => q.id === id) || null; }
// « Un homme » → « Homme » : la valeur se lit seule dans la fiche
export const shortLabel = (label) => { const t = String(label || '').replace(/^(Un|Une) /, ''); return t.charAt(0).toUpperCase() + t.slice(1); };

// Les options d'une ligne à choix : celles de la question de l'onboarding (coach : la liste des coachs)
export function optionsOf(id, { questions, coaches = {}, portrait = null, year = null, profile = null } = {}) {
  if (id === 'coach') return Object.entries(coaches).map(([value, c]) => ({ value, label: c.name, img: portrait ? portrait(value) || '' : '' }));
  const q = questionOf(questions, id);
  if (!q || !Array.isArray(q.opts)) return [];
  return q.opts.map((o) => {
    const [value, label, desc] = Array.isArray(o) ? o : [o, String(o)];
    const out = { value, label: id === 'sex' ? shortLabel(label) : label };
    if (desc) out.desc = desc;
    if (id === 'goal' && value === 'perte' && !perteAllowed(profile, year)) { out.disabled = true; out.note = 'Non proposé avant 18 ans'; }
    return out;
  });
}

// « Perte de gras » : pas avant 18 ans (comme dans l'onboarding)
export function perteAllowed(profile, year) {
  const b = num(profile && profile.birthYear);
  return !(b != null && year != null && year - b < ADULT);
}

// Plage d'une ligne à curseur : celle de la question de l'onboarding, élargie à la valeur actuelle
// (un profil plus ancien a pu être saisi plus large : elle n'est jamais rognée)
export function numberSpec(id, questions, current) {
  const q = questionOf(questions, id) || {};
  const step = (FIELDS[id] && FIELDS[id].step) || q.inc || 1;
  let min, max, def;
  if (Array.isArray(q.opts)) { const o = q.opts.map(Number); min = Math.min(...o); max = Math.max(...o); def = min; } else { min = q.min; max = q.max; def = q.def; }
  const cur = num(current);
  if (cur != null) { min = Math.min(min, cur); max = Math.max(max, cur); }
  const value = cur != null ? cur : def != null ? def : min;
  return { min, max, step, value };
}

// Date d'une pesée, comme on la lit : « aujourd'hui », « hier », « 21 oct. »
export function dayText(d, today) {
  if (!d) return '';
  if (d === today) return 'aujourd’hui';
  const t = new Date(today + 'T12:00:00'), x = new Date(d + 'T12:00:00');
  if (Math.round((t - x) / 864e5) === 1) return 'hier';
  return x.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

// Texte d'une valeur dans la fiche, null si elle manque (« À renseigner »)
export function valueText(id, ctx) {
  const p = ctx.profile || {}, coach = ctx.coach || {};
  switch (id) {
    case 'firstName': return has(p.firstName) && String(p.firstName).trim() ? String(p.firstName).trim() : null;
    case 'birthYear': { const y = num(p.birthYear); return y == null ? null : `${y} · ${ctx.year - y} ans`; }
    case 'height': { const h = num(p.height); return h == null ? null : nf(h / 100, 2) + ' m'; }
    case 'weight': {
      const w = ctx.weigh && ctx.weigh.w > 0 ? ctx.weigh : num(p.weight) != null ? { w: num(p.weight) } : null;
      if (!w) return null;
      const when = w.d ? dayText(w.d, ctx.today) : '';
      return nf(w.w, 1) + ' kg' + (when ? ' · ' + when : '');
    }
    case 'sportDays': { const n = num(p.sportDays); return n == null ? null : n === 0 ? 'Aucun' : `${n} par semaine`; }
    case 'sessions': { const n = num(p.sessions); return n == null ? null : `${n} par semaine`; }
    case 'zones': {
      if (!Array.isArray(p.zones)) return null;
      const o = optionsOf('zones', ctx);
      return p.zones.length ? p.zones.map((z) => (o.find((x) => x.value === z) || { label: z }).label).join(', ') : 'Aucune';
    }
    case 'coach': return ctx.coaches && ctx.coaches[coach.id] ? ctx.coaches[coach.id].name : null;
    case 'tone': { const o = optionsOf('tone', ctx).find((x) => x.value === coach.tone); return o ? o.label : null; }
    default: { const o = optionsOf(id, ctx).find((x) => x.value === p[id]); return o ? o.label : null; }
  }
}

// Résumé d'une ligne : « Recomposition · 4 séances par semaine »
export function summaryText(ctx) {
  const g = valueText('goal', ctx), s = num(ctx.profile && ctx.profile.sessions);
  return [g, s != null ? `${s} séances par semaine` : null].filter(Boolean).join(' · ');
}

// Résumé court, pour la ligne « Mon profil » du Profil : « Alex · Recomposition »
export function shortSummary(ctx) { return [valueText('firstName', ctx), valueText('goal', ctx)].filter(Boolean).join(' · '); }

// Une nouvelle année de naissance : accord d'un parent avant 15 ans (contrôle existant, profileValid),
// « Perte de gras » remplacée par « Forme » avant 18 ans (règle de l'onboarding)
export function birthYearEffects(profile, birthYear, year, valid) {
  const after = { ...(profile || {}), birthYear };
  const goalToForme = year - birthYear < ADULT && after.goal === 'perte';
  if (goalToForme) after.goal = 'forme';
  const needsParent = !after.parentOk && valid(after).some((e) => /parent/.test(e));
  return { after, goalToForme, needsParent };
}

// Erreur de contrôle qui concerne la ligne qu'on vient de modifier (les autres champs, absents d'un profil
// incomplet, ne bloquent pas) : messages de profileValid
const ERR_OF = { birthYear: 'année', height: 'taille', weight: 'poids' };
export function fieldError(id, errors) {
  const k = ERR_OF[id];
  return k ? (errors || []).find((e) => e.startsWith(k)) || null : null;
}

// Ce que la modification change aux objectifs : on compare le calcul du profil avant et après (mêmes
// formules), et on propose seulement ce que la modification fait bouger. L'avant affiché est la valeur
// actuelle (une base ajustée chaque semaine reste visible comme telle). null : rien à proposer.
export function targetChanges({ before, after, current, targets, valid }) {
  if (!after || valid(after).length) return null;
  const t1 = targets(after), t0 = before && !valid(before).length ? targets(before) : null;
  const out = {};
  if ((!t0 || t1.protein !== t0.protein) && t1.protein !== current.protein) out.protein = { from: current.protein, to: t1.protein };
  if ((!t0 || t1.base !== t0.base) && t1.base !== current.base) out.base = { from: current.base, to: t1.base };
  return Object.keys(out).length ? out : null;
}

// « Recalculer depuis mon profil » : les objectifs actuels contre le calcul du profil
export function recalcChanges({ profile, current, targets, valid }) {
  if (!profile || valid(profile).length) return null;
  const t = targets(profile), out = {};
  if (t.protein !== current.protein) out.protein = { from: current.protein, to: t.protein };
  if (t.base !== current.base) out.base = { from: current.base, to: t.base };
  return Object.keys(out).length ? out : null;
}
