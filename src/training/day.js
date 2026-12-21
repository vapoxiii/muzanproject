// Le jour d'entraînement, lu une seule fois pour toute l'app : la phrase du coach et la carte du jour
// (accueil), l'entrée de Training (la salle) et la course s'en servent. Calcul pur : la semaine en
// mémoire et la date entrent, l'état du jour sort. Aucune règle nouvelle : le planning du programme
// (planOf), la validation d'une séance (80 % de ses exercices, isValidated), le jour d'une séance
// (la date de ses séries notées) et la proposition de la salle, réunis au même endroit.
//
// Trois notions restent distinctes :
//   - prévue : ce que le programme place aujourd'hui (une séance, un sport, ou rien) ;
//   - recommandée : la séance proposée aujourd'hui (proposal), selon ce qui est déjà fait ;
//   - effectuée : les séances validées aujourd'hui (séries notées aujourd'hui), la coche du sport du jour.

import { planOf } from './program.js';
import { isValidated, doneCount, snapSports } from './week.js';

// Jour de la semaine d'une date 'AAAA-MM-JJ' (lundi = 0), en heure locale comme le reste de l'app
export function weekdayOf(date) {
  const p = String(date).split('-');
  return (new Date(+p[0], +p[1] - 1, +p[2]).getDay() + 6) % 7;
}

// Le jour d'une séance : la date de ses séries notées cette semaine (la plus récente) ; '' sans séries
export function sessionDate(st, s) {
  let d = '';
  for (const ex of s.ex) { const e = st.log && st.log[ex.id]; if (e && typeof e.d === 'string' && e.d > d) d = e.d; }
  return d;
}

// La prochaine séance à faire : la plus proche à partir de ce jour, sinon la dernière ratée, sinon une sans jour
function nextOf(remaining, day) {
  if (!remaining.length) return null;
  const days = (s) => s.days || [], from = (s) => Math.min(...days(s).filter((x) => x >= day));
  const up = remaining.filter((s) => days(s).some((x) => x >= day)).sort((a, b) => from(a) - from(b));
  if (up.length) return up[0];
  const late = remaining.filter((s) => days(s).length).sort((a, b) => Math.max(...days(b)) - Math.max(...days(a)));
  return late[0] || remaining[0];
}

// L'état du jour. st : semaine ({ training, sport, prog, log }) ; date : 'AAAA-MM-JJ'.
//   plan      : ce que le programme place ce jour-là ({ t: 'm', id } séance, { t: 's', sp, i } sport, { t: 'r' })
//   planned   : la séance prévue ce jour-là (séance principale ou en option), ou null
//   sport     : le sport prévu ce jour-là et sa coche dans la semaine ({ id, i, done }), ou null
//   doneToday : les séances validées ce jour-là (séries notées ce jour-là), dans l'ordre du programme
//   proposal  : la séance recommandée, avec la raison (st) :
//               vide (aucune séance au programme), fait (une séance faite ce jour-là), jour (la séance
//               prévue), bonus (que des séances en option), boucle (toutes les séances de la semaine
//               faites), deja (la séance prévue est déjà faite : la suivante), repos (rien de prévu :
//               la suivante, si on s'entraîne quand même)
//   next      : la prochaine séance à faire cette semaine, ou null
//   empty     : programme sans séance ni sport placé dans la semaine
//   kind      : la situation du jour, la même pour la phrase, la carte et la salle :
//               vide, fait, muscu (séance à faire : prévue, ou recommandée si la prévue est déjà faite),
//               sport (sport prévu, fait ou non), boucle (semaine bouclée, rien d'autre de prévu), repos
//   id        : la séance de la situation (fait, muscu), sinon null
export function dayState(st, date) {
  const day = weekdayOf(date);
  const all = st.prog.s, live = all.filter((s) => !s.gone);
  const main = live.filter((s) => !s.opt), opts = live.filter((s) => s.opt);
  const cards = all.filter((s) => !s.gone || doneCount(st, s.id) > 0);
  const sports = snapSports(st.prog);
  const plan = planOf({ sessions: live, sports })[day];
  const done = (s) => isValidated(st, s);
  const planned = plan.t === 'm' ? live.find((s) => s.id === plan.id) || null : null;
  const sport = plan.t === 's' ? { id: plan.sp, i: plan.i, done: !!((st.sport && st.sport[plan.sp]) || [])[plan.i] } : null;
  const doneToday = cards.filter((s) => done(s) && sessionDate(st, s) === date).map((s) => s.id);
  const remaining = main.filter((s) => !done(s));
  const nx = nextOf(remaining, day);

  let proposal;
  if (!main.length && !opts.length) proposal = { st: 'vide', id: null };
  else if (doneToday.length) proposal = { st: 'fait', id: doneToday[0] };
  else if (planned && !done(planned)) proposal = { st: 'jour', id: planned.id };
  else if (!main.length) proposal = { st: 'bonus', id: opts[0].id };
  else if (!remaining.length) proposal = { st: 'boucle', id: (opts[0] || main[0]).id };
  else proposal = planned ? { st: 'deja', id: nx.id, planned: planned.id } : { st: 'repos', id: nx.id };

  const empty = !live.length && !sports.some((e) => !e.gone && (e.days || []).length);
  let kind, id = null;
  if (empty) kind = 'vide';
  else if (proposal.st === 'fait') { kind = 'fait'; id = proposal.id; }
  else if (proposal.st === 'jour' || proposal.st === 'deja') { kind = 'muscu'; id = proposal.id; }
  else if (sport) kind = 'sport';
  else if (proposal.st === 'boucle') kind = 'boucle';
  else kind = 'repos';

  return { date, day, plan, planned: planned ? planned.id : null, sport, doneToday, proposal, next: nx ? nx.id : null, empty, kind, id };
}
