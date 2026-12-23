// Ren IA (chantier 6) : l'appel à la fonction serveur « ren ». La clé d'OpenAI reste sur le serveur ; l'app envoie
// le message, le contexte compact de la journée, l'historique récent et, pendant un tour, les résultats des outils.
// Sans compte connecté ou sans consentement, rien ne part : Ren répond sans IA (src/nutrition/parler.js).
//
// renCall(body) → { ok: true, texte, appels, suite, tour, quota, stop } ou { ok: false, err, quota? }, err parmi :
//   compte (pas connecté) · session (à reconnecter) · consent · quota · rate (trop vite) · tokens (plafond du jour)
//   offline · timeout · busy · credit · spend (limite de dépense) · tour · upstream · http

import { CLOUD_ENABLED, SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { auth, accessToken, setRenQuota } from './auth.js';

// La version du texte de consentement montré dans l'app (la fonction serveur la vérifie)
export const REN_CONSENT = '2026-12-23';
export const REN_TIMEOUT_MS = 45000;

export function renIaReady() { return CLOUD_ENABLED && !!auth.user; }

export async function renCall(body, { timeoutMs = REN_TIMEOUT_MS, fetchImpl = (...a) => fetch(...a) } = {}) {
  if (!renIaReady()) return { ok: false, err: 'compte' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, err: 'offline' };
  const token = await accessToken().catch(() => null);
  if (!token) return { ok: false, err: 'session' };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  let r = null, d = null;
  try {
    r = await fetchImpl(SUPABASE_URL + '/functions/v1/ren', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify({ ...body, consentement: REN_CONSENT }),
      signal: ctl.signal,
    });
    try { d = await r.json(); } catch (e) { d = null; }
  } catch (e) {
    return { ok: false, err: ctl.signal.aborted ? 'timeout' : 'offline' };
  } finally {
    clearTimeout(timer);
  }
  if (d && d.quota) setRenQuota(d.quota);
  if (!r.ok) {
    if (r.status === 401) return { ok: false, err: 'session' };
    const e = d && typeof d.error === 'string' ? d.error : (r.status >= 500 ? 'busy' : 'http');
    return { ok: false, err: e, quota: d && d.quota };
  }
  return { ok: true, texte: String((d && d.texte) || ''), appels: Array.isArray(d && d.appels) ? d.appels : [], suite: Array.isArray(d && d.suite) ? d.suite : [],
    tour: (d && d.tour) || null, quota: (d && d.quota) || null, stop: (d && d.stop) || null, refunded: !!(d && d.refunded) };
}
