// Ren IA (chantier 6) : un message, de l'envoi à la réponse.
// L'app envoie le message, le contexte compact et l'historique ; le serveur répond par du texte et, au besoin, des
// appels d'outils. Les outils de lecture s'exécutent ici, sur les données de l'app, et leur résultat repart dans le
// même tour (3 allers-retours au plus) ; les propositions deviennent des cartes. Quand le modèle n'a proposé que
// des cartes, sans un mot, un aller-retour de plus lui donne les totaux de Grind pour les commenter.
//
// appel(body) → { ok, texte, appels, suite, tour, quota, stop } ou { ok: false, err } (src/core/ren-ia.js)
// Rend { ok: true, texte, repas: [options], memU } ou { ok: false, err } : l'écran repasse alors sur Ren sans IA.

import { renContexte } from './ren-contexte.js';
import { executer, proposerRepas, proposerMemoire, LECTURE } from './ren-outils.js';

export const TOURS = 3;
const CATALOGUE = new Set(['chercher_aliment', 'calculer', 'proposer_repas']);

// deux propositions de mémoire dans la même réponse : réunies sur une seule carte
function fusion(a, b) {
  if (!a) return b;
  if (!b) return a;
  return { faits: [...a.faits, ...b.faits], dispo: [...a.dispo, ...b.dispo], fini: [...a.fini, ...b.fini], oubli: [...a.oubli, ...b.oubli] };
}

export async function converser(message, ctx, { historique = [], appel, now = Date.now(), coach = 'Ren' } = {}) {
  const base = { message, contexte: renContexte(ctx, { now }), historique, coach };
  const repas = [], textes = [];
  let memU = null, body = base, etapes = [];
  for (let tour = 0; tour <= TOURS; tour++) {
    const r = await appel(body);
    if (!r || !r.ok) return { ok: false, err: (r && r.err) || 'busy', quota: r && r.quota };
    if (r.stop === 'trunc' || r.stop === 'filtre') return { ok: false, err: r.stop };
    if (r.texte) textes.push(r.texte);
    const appels = Array.isArray(r.appels) ? r.appels : [];
    if (!appels.length) break;
    // le catalogue Ciqual, lu avant les outils qui s'en servent (une fois ; sans lui, Mes aliments seulement)
    if (ctx.chargerCatalogue && appels.some((a) => CATALOGUE.has(a.nom))) { try { await ctx.chargerCatalogue(); } catch (e) { /* sans catalogue */ } }
    let lecture = false;
    const sorties = appels.map((a) => {
      let out;
      if (LECTURE.has(a.nom)) { lecture = true; out = executer(a.nom, a.args, ctx, { now }); }
      else if (a.nom === 'proposer_repas') { const p = proposerRepas(a.args, ctx, { now }); if (p.option) repas.push(p.option); out = JSON.stringify(p.sortie); }
      else if (a.nom === 'proposer_memoire') { const p = proposerMemoire(a.args, ctx, { now }); memU = fusion(memU, p.u); out = JSON.stringify(p.sortie); }
      else out = JSON.stringify({ erreur: 'outil inconnu' });
      return { type: 'function_call_output', call_id: a.id, output: out };
    });
    // la suite : un outil lu, ou des cartes sans un mot ; jamais plus de 3 allers-retours
    if (!(lecture || !r.texte) || tour >= TOURS || !r.tour || !Array.isArray(r.suite)) break;
    etapes = [...etapes, ...r.suite, ...sorties];
    body = { ...base, tour: r.tour, etapes };
  }
  const texte = textes.join('\n\n').trim();
  if (!texte && !repas.length && !memU) return { ok: false, err: 'vide' };
  return { ok: true, texte, repas, memU };
}
