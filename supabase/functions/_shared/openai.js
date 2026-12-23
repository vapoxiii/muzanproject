// L'API Responses d'OpenAI pour les fonctions serveur : un appel borné dans le temps, puis la lecture de la
// réponse (texte, refus, appels d'outils, jetons). Indépendant de l'environnement (Deno sur Supabase, Node pour
// les tests). La clé reste sur le serveur ; rien n'est journalisé ici.

// Appel à POST /v1/responses. Rend { ok, status, data, message, code } ; code vaut 'timeout' ou 'network' quand
// la réponse n'est pas arrivée, sinon le code d'erreur d'OpenAI (insufficient_quota, project_spend_limit_exceeded…).
export function responsesCaller(apiKey, baseUrl = 'https://api.openai.com', fetchImpl = fetch) {
  return async (body, { timeoutMs = 40000 } = {}) => {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
    let r = null, data = null;
    try {
      r = await fetchImpl(baseUrl.replace(/\/+$/, '') + '/v1/responses', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctl ? ctl.signal : undefined,
      });
      try { data = await r.json(); } catch (e) { data = null; }
    } catch (e) {
      return { ok: false, status: 0, data: null, message: '', code: ctl && ctl.signal.aborted ? 'timeout' : 'network' };
    } finally {
      if (timer) clearTimeout(timer);
    }
    const err = (data && data.error) || {};
    return { ok: r.ok, status: r.status, data: r.ok ? data : null, message: String(err.message || ''), code: String(err.code || err.type || '') };
  };
}

// Ce que contient une réponse : le texte, un refus éventuel, les appels d'outils, l'état (completed,
// incomplete…) et les jetons comptés.
export function readResponse(data) {
  const out = (data && Array.isArray(data.output)) ? data.output : [];
  const parts = out.filter((i) => i && i.type === 'message').flatMap((i) => (Array.isArray(i.content) ? i.content : []));
  const texte = parts.filter((c) => c && c.type === 'output_text' && typeof c.text === 'string').map((c) => c.text).join('\n').trim();
  const refus = parts.filter((c) => c && c.type === 'refusal' && typeof c.refusal === 'string').map((c) => c.refusal).join(' ').trim();
  const appels = out.filter((i) => i && i.type === 'function_call' && typeof i.call_id === 'string' && typeof i.name === 'string')
    .map((i) => ({ id: i.call_id, nom: i.name, arguments: typeof i.arguments === 'string' ? i.arguments : '' }));
  const u = (data && data.usage) || {};
  const num = (x) => (Number.isFinite(Number(x)) ? Math.max(0, Math.round(Number(x))) : 0);
  return {
    status: (data && data.status) || 'completed',
    raison: (data && data.incomplete_details && data.incomplete_details.reason) || null,
    texte, refus, appels,
    usage: { in: num(u.input_tokens), cached: num(u.input_tokens_details && u.input_tokens_details.cached_tokens), out: num(u.output_tokens),
      reasoning: num(u.output_tokens_details && u.output_tokens_details.reasoning_tokens) },
  };
}

// Les éléments d'une réponse à renvoyer au tour suivant, quand rien n'est gardé chez OpenAI (store: false) :
// le raisonnement chiffré, les appels d'outils (sans leurs identifiants internes) et le texte déjà écrit.
export function suiteDe(data) {
  const out = (data && Array.isArray(data.output)) ? data.output : [];
  const items = [];
  for (const i of out) {
    if (!i) continue;
    if (i.type === 'reasoning' && typeof i.id === 'string') {
      items.push({ type: 'reasoning', id: i.id, summary: Array.isArray(i.summary) ? i.summary.filter((s) => s && typeof s.text === 'string').map((s) => ({ type: 'summary_text', text: s.text })) : [],
        encrypted_content: typeof i.encrypted_content === 'string' ? i.encrypted_content : null });
    } else if (i.type === 'function_call' && typeof i.call_id === 'string') {
      items.push({ type: 'function_call', call_id: i.call_id, name: String(i.name || ''), arguments: typeof i.arguments === 'string' ? i.arguments : '' });
    } else if (i.type === 'message') {
      const t = (Array.isArray(i.content) ? i.content : []).filter((c) => c && c.type === 'output_text').map((c) => c.text).join('\n').trim();
      if (t) items.push({ role: 'assistant', content: t });
    }
  }
  return items;
}

// Le genre d'erreur d'OpenAI, pour l'app : crédit épuisé, limite de dépense atteinte, surcharge, délai, refus.
export function erreurDe(r) {
  const code = String((r && r.code) || ''), msg = String((r && r.message) || '');
  if (code === 'timeout') return 'timeout';
  if (code === 'network' || !r || !r.status || r.status >= 500) return 'busy';
  if (/spend_limit/.test(code)) return 'spend';
  if (code === 'insufficient_quota' || (r.status === 429 && /credit|balance|quota/i.test(msg))) return 'credit';
  if (r.status === 429) return 'rate';
  return 'upstream';
}
