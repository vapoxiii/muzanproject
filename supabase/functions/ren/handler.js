// Fonction « ren » : la conversation avec Ren IA (chantier 6, lot 6.1).
// L'app envoie le message, le contexte compact de la journée et l'historique récent ; le serveur vérifie le
// compte et le consentement, réserve un message sur le quota du jour (10, 50 ou 150 selon l'offre), ajoute les
// consignes et les outils de Ren (écrits ici, jamais par l'app) et appelle le modèle d'OpenAI.
// Le modèle répond par du texte et, au besoin, des appels d'outils : l'app exécute les outils de lecture sur ses
// propres données et renvoie les résultats dans le même tour (3 allers-retours au plus, sans nouveau décompte) ;
// les propositions (un repas, ce qu'il faut retenir) deviennent des cartes que l'utilisateur confirme ou non.
// Rien n'est gardé chez OpenAI (store: false) ni ici : seuls les compteurs de messages et de jetons le sont.
// Le contenu des messages n'est jamais journalisé.
//
// Indépendant de l'environnement : index.ts le branche sur Deno et Supabase, les tests sur Node.

import { corsHeaders, json, bearer, originAllowed } from '../_shared/http.js';
import { readResponse, suiteDe, erreurDe } from '../_shared/openai.js';
import { consignes } from './consignes.js';
import { OUTILS, NOMS } from './outils.js';

// La version du consentement montré dans l'app (src/core/ren-ia.js) : sans lui, pas d'appel.
export const CONSENTEMENT = '2026-12-23';
export const DEFAULTS = {
  model: 'gpt-6-luna', effort: 'low', verbosity: 'low', maxOutputTokens: 2500, timeoutMs: 40000, retryWithinMs: 20000,
  maxRounds: 3, refundCap: 3,
  maxMessage: 1500, maxContext: 12000, maxHistory: 20, maxHistoryChars: 14000, maxHistoryItem: 2400,
  maxEtapes: 60, maxEtapesChars: 150000, maxOutput: 9000,
};

const str = (x, max) => typeof x === 'string' && x.length <= max;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// L'historique envoyé par l'app : des messages de l'utilisateur et de Ren, en texte, bornés
function historiqueDe(h, o) {
  if (h == null) return [];
  if (!Array.isArray(h) || h.length > o.maxHistory) return null;
  let total = 0;
  const out = [];
  for (const x of h) {
    if (!x || (x.role !== 'user' && x.role !== 'assistant') || !str(x.texte, o.maxHistoryItem) || !x.texte.trim()) return null;
    total += x.texte.length;
    out.push({ role: x.role, content: x.texte });
  }
  return total <= o.maxHistoryChars ? out : null;
}
// Les étapes d'un tour déjà commencé, renvoyées par l'app : seulement ce que ce serveur a rendu (raisonnement
// chiffré, appels d'outils, texte de Ren) et les résultats des outils. Chaque appel a son résultat.
function etapesDe(e, o) {
  if (e == null) return [];
  if (!Array.isArray(e) || !e.length || e.length > o.maxEtapes) return null;
  if (JSON.stringify(e).length > o.maxEtapesChars) return null;
  const out = [], appels = new Set(), resultats = new Set();
  for (const x of e) {
    if (!x || typeof x !== 'object') return null;
    if (x.type === 'reasoning') {
      if (!str(x.id, 200) || !Array.isArray(x.summary) || x.summary.length > 20) return null;
      if (x.encrypted_content != null && typeof x.encrypted_content !== 'string') return null;
      const summary = [];
      for (const s of x.summary) { if (!s || !str(s.text, 6000)) return null; summary.push({ type: 'summary_text', text: s.text }); }
      out.push({ type: 'reasoning', id: x.id, summary, ...(x.encrypted_content ? { encrypted_content: x.encrypted_content } : {}) });
    } else if (x.type === 'function_call') {
      if (!str(x.call_id, 120) || !NOMS.has(x.name) || !str(x.arguments, o.maxOutput)) return null;
      appels.add(x.call_id);
      out.push({ type: 'function_call', call_id: x.call_id, name: x.name, arguments: x.arguments });
    } else if (x.type === 'function_call_output') {
      if (!str(x.call_id, 120) || !appels.has(x.call_id) || resultats.has(x.call_id) || !str(x.output, o.maxOutput)) return null;
      resultats.add(x.call_id);
      out.push({ type: 'function_call_output', call_id: x.call_id, output: x.output });
    } else if (x.role === 'assistant') {
      if (!str(x.content, o.maxHistoryItem)) return null;
      out.push({ role: 'assistant', content: x.content });
    } else return null;
  }
  if (appels.size !== resultats.size) return null;
  return out;
}
// L'identifiant envoyé à OpenAI pour la détection d'abus : une empreinte du compte, jamais l'e-mail
async function empreinte(id) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('grind-ren:' + id));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
function argsDe(s) {
  try { const v = JSON.parse(s); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch (e) { return null; }
}

export function createRenHandler({ getUser, consume, cont, refund, refundCapped, tokens, callModel, allowedOrigins = ['*'],
  model = DEFAULTS.model, effort = DEFAULTS.effort, verbosity = DEFAULTS.verbosity, log = () => {}, now = () => Date.now(), ...opts }) {
  const o = { ...DEFAULTS, ...opts };
  return async function handle(req) {
    const origin = req.headers.get('origin') || '';
    const cors = corsHeaders(origin, allowedOrigins);
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    if (req.method !== 'POST') return json({ error: 'method' }, 405, cors);
    if (!originAllowed(origin, allowedOrigins)) return json({ error: 'origin' }, 403, cors);

    const token = bearer(req);
    const user = token ? await getUser(token).catch(() => null) : null;
    if (!user || !user.id) return json({ error: 'auth' }, 401, cors);

    let body;
    try { body = await req.json(); } catch (e) { return json({ error: 'bad_request', message: 'JSON attendu' }, 400, cors); }
    if (!body || typeof body !== 'object') return json({ error: 'bad_request' }, 400, cors);
    if (body.consentement !== CONSENTEMENT) return json({ error: 'consent' }, 403, cors);
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) return json({ error: 'bad_request', message: 'message vide' }, 400, cors);
    if (message.length > o.maxMessage) return json({ error: 'too_long', message: 'message trop long' }, 413, cors);
    if (typeof body.contexte !== 'string' || !body.contexte.trim()) return json({ error: 'bad_request', message: 'contexte manquant' }, 400, cors);
    if (body.contexte.length > o.maxContext) return json({ error: 'too_long', message: 'contexte trop long' }, 413, cors);
    const historique = historiqueDe(body.historique, o);
    if (!historique) return json({ error: 'bad_request', message: 'historique invalide' }, 400, cors);
    const suite = body.tour != null;
    const etapes = suite ? etapesDe(body.etapes, o) : [];
    if (!etapes || (suite && !(typeof body.tour === 'string' && UUID_RE.test(body.tour)))) return json({ error: 'bad_request', message: 'tour invalide' }, 400, cors);

    // un nouveau message est compté ; la suite d'un tour ne l'est pas, dans la limite de 3 allers-retours
    let day, turn, quota = null;
    try {
      if (!suite) {
        const q = await consume(user.id);
        quota = { plan: q.plan || 'free', limit: q.limit ?? null, used: q.used ?? 0 };
        if (!q.ok) return json({ error: q.reason === 'rate' ? 'rate' : q.reason === 'tokens' ? 'tokens' : 'quota', quota }, 429, cors);
        day = q.day; turn = q.turn;
      } else {
        const c = await cont(user.id, body.tour, o.maxRounds);
        if (!c || !c.ok) return json({ error: 'tour' }, 409, cors);
        day = c.day; turn = body.tour;
      }
    } catch (e) { log('quota indisponible', e && e.message); return json({ error: 'busy' }, 503, cors); }

    const input = [
      { role: 'developer', content: consignes(body.coach === 'Aya' ? 'Aya' : 'Ren') },
      { role: 'developer', content: 'Contexte Grind (les données de l’utilisateur, à jour) :\n' + body.contexte },
      ...historique,
      { role: 'user', content: message },
      ...etapes,
    ];
    const ask = {
      model, store: false, input, tools: OUTILS, tool_choice: 'auto', parallel_tool_calls: true,
      reasoning: { effort }, text: { verbosity }, max_output_tokens: o.maxOutputTokens,
      include: ['reasoning.encrypted_content'], safety_identifier: await empreinte(user.id),
    };
    // une seule nouvelle tentative, sur une panne passagère et s'il reste du temps
    const t0 = now();
    let r = await callModel(ask, { timeoutMs: o.timeoutMs });
    if (!r.ok && (r.code === 'network' || r.status >= 500 || (r.status === 429 && erreurDe(r) === 'rate')) && now() - t0 < o.retryWithinMs) {
      r = await callModel(ask, { timeoutMs: o.timeoutMs });
    }
    // le message est rendu quand l'IA n'a pas répondu (une seule fois par message)
    const giveBack = async () => {
      try { if (await refund(user.id, turn) && quota) quota.used = Math.max(0, quota.used - 1); } catch (e) { log('remboursement impossible', e && e.message); }
    };
    if (!r.ok) {
      await giveBack();
      const err = erreurDe(r);
      log('IA en erreur', err, r.status, r.code);
      return json({ error: err, quota }, err === 'upstream' ? 502 : 503, cors);
    }
    const lu = readResponse(r.data);
    try { await tokens(user.id, day, lu.usage.in, lu.usage.out); } catch (e) { log('jetons non comptés', e && e.message); }
    if (lu.status === 'incomplete' && !lu.appels.length) {
      // réponse coupée (trop longue) ou filtrée : inutilisable, rendue dans la limite du jour
      let back = false;
      try { back = await refundCapped(user.id, turn, o.refundCap); } catch (e) { log('remboursement impossible', e && e.message); }
      if (back && quota) quota.used = Math.max(0, quota.used - 1);
      log('incomplète', lu.raison, model, user.id);
      return json({ texte: '', appels: [], stop: lu.raison === 'content_filter' ? 'filtre' : 'trunc', refunded: back, tour: turn, quota }, 200, cors);
    }
    const appels = lu.appels.map((a) => ({ id: a.id, nom: a.nom, args: NOMS.has(a.nom) ? argsDe(a.arguments) : null }));
    log('ok', model, user.id, 'jetons', lu.usage.in + '/' + lu.usage.out, 'outils', appels.map((a) => a.nom).join(',') || '-', quota ? quota.used + '/' + (quota.limit ?? '∞') : 'suite');
    return json({
      texte: lu.texte || lu.refus, appels, suite: appels.length ? suiteDe(r.data) : [],
      stop: lu.refus && !lu.texte ? 'refus' : null, tour: turn, quota,
    }, 200, cors);
  };
}
