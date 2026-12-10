// Fonction « avatar » : dessine le personnage de l'utilisateur.
// L'app envoie la demande (déjà rédigée, sans chiffres bruts), l'image de style (Ren) et, si
// l'utilisateur l'a choisie, sa photo. Le serveur vérifie le compte, réserve un dessin sur le quota
// du mois, demande l'image à OpenAI avec la clé du serveur et la renvoie. Si OpenAI ne dessine pas,
// le dessin est rendu. Ni la demande ni la photo ne sont gardées ou journalisées.
//
// Indépendant de l'environnement : index.ts le branche sur Deno et Supabase, les tests sur Node.

import { corsHeaders, json, bearer, originAllowed } from '../_shared/http.js';

export const DEFAULTS = {
  model: 'gpt-image-2.6-sunburst', quality: 'medium', size: '1024x1536',
  maxPromptChars: 4000, maxStyleChars: 1500000, maxPhotoChars: 4200000,
};
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
// modèles de secours qui savent rendre un fond transparent (gpt-image-1 et 1.5 sont arrêtés depuis fin 2026)
export const FALLBACK_MODELS = ['gpt-image-2.6-sunburst', 'gpt-image-2.6-flare', 'gpt-image-2.5-sunburst'];
// « input_fidelity » n'existe que sur les modèles 1.x (hors « mini ») ; les 2.x gardent les traits d'office et le refusent
export function keepsFaces(model) { return /^gpt-image-1(\.|$)/.test(model) && !/mini/.test(model); }

function b64ToBlob(img) {
  const bin = typeof atob === 'function' ? atob(img.data) : Buffer.from(img.data, 'base64').toString('binary');
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type: img.media_type });
}
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// Appel à l'API d'images d'OpenAI (modification à partir d'images). Renvoie { ok, status, data, message, code }.
export function openaiImageCaller(apiKey, baseUrl = 'https://api.openai.com', fetchImpl = fetch) {
  return async ({ model, prompt, images, size, quality, fidelity }) => {
    const form = new FormData();
    form.append('model', model);
    form.append('prompt', prompt);
    images.forEach((img, i) => form.append('image[]', b64ToBlob(img), 'image-' + (i + 1) + '.' + EXT[img.media_type]));
    form.append('size', size);
    form.append('quality', quality);
    form.append('background', 'transparent');
    form.append('output_format', 'webp');
    form.append('output_compression', '90');
    form.append('n', '1');
    if (fidelity) form.append('input_fidelity', 'high');
    const r = await fetchImpl(baseUrl.replace(/\/+$/, '') + '/v1/images/edits', {
      method: 'POST', headers: { Authorization: 'Bearer ' + apiKey }, body: form,
    });
    let data = null; try { data = await r.json(); } catch (e) { /* vide */ }
    const err = (data && data.error) || {};
    return { ok: r.ok, status: r.status, data, message: err.message || '', code: err.code || '' };
  };
}

function checkImage(img, max) {
  if (!img || typeof img !== 'object' || !IMAGE_TYPES.includes(img.media_type) || typeof img.data !== 'string' || !img.data) return 'invalide';
  if (img.data.length > max) return 'lourde';
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(img.data)) return 'invalide';
  return '';
}

export function createAvatarHandler({ getUser, consume, refund, callImage, allowedOrigins = ['*'], model = DEFAULTS.model,
  quality = DEFAULTS.quality, size = DEFAULTS.size, maxPromptChars = DEFAULTS.maxPromptChars,
  maxStyleChars = DEFAULTS.maxStyleChars, maxPhotoChars = DEFAULTS.maxPhotoChars, log = () => {} }) {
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
    const prompt = body && typeof body.prompt === 'string' ? body.prompt : '';
    if (!prompt.trim()) return json({ error: 'bad_request', message: 'demande vide' }, 400, cors);
    if (prompt.length > maxPromptChars) return json({ error: 'too_long', message: 'demande trop longue' }, 413, cors);
    const bad = checkImage(body.style, maxStyleChars);
    if (bad) return json({ error: bad === 'lourde' ? 'too_long' : 'bad_request', message: 'image de style ' + bad }, bad === 'lourde' ? 413 : 400, cors);
    const images = [{ media_type: body.style.media_type, data: body.style.data }];
    if (body.photo != null) {
      const badP = checkImage(body.photo, maxPhotoChars);
      if (badP) return json({ error: badP === 'lourde' ? 'too_long' : 'bad_request', message: 'photo ' + badP }, badP === 'lourde' ? 413 : 400, cors);
      // la photo d'abord : c'est la première image dont le modèle garde le plus de détails
      images.unshift({ media_type: body.photo.media_type, data: body.photo.data });
    }

    let q;
    try { q = await consume(user.id); } catch (e) { log('quota indisponible', e && e.message); return json({ error: 'busy' }, 503, cors); }
    const quota = { plan: q.plan || 'free', limit: q.limit ?? null, used: q.used ?? 0 };
    if (!q.ok) return json({ error: 'quota', quota }, 429, cors);

    const giveBack = async () => {
      try { await refund(user.id, q.month); quota.used = Math.max(0, quota.used - 1); } catch (e) { log('remboursement impossible', e && e.message); }
    };
    let r;
    try {
      // modèle inconnu pour ce compte OpenAI : on essaie le suivant de la liste
      for (const m of [model].concat(FALLBACK_MODELS.filter((x) => x !== model))) {
        r = await callImage({ model: m, prompt, images, size, quality, fidelity: images.length > 1 && keepsFaces(m) });
        if (r.ok || !(r.status === 400 || r.status === 404) || !/model/i.test(r.message || '') || !/exist|not found|access/i.test(r.message || '')) break;
        log('modèle indisponible', m);
      }
    } catch (e) {
      await giveBack();
      log('OpenAI injoignable', e && e.message);
      return json({ error: 'busy', quota }, 503, cors);
    }
    if (!r.ok) {
      await giveBack();
      log('OpenAI en erreur', r.status, r.code, String(r.message || '').slice(0, 200));
      if (r.code === 'moderation_blocked' || /safety|moderation/i.test(r.message || '')) return json({ error: 'refused', quota }, 422, cors);
      // réglages du serveur : organisation OpenAI pas encore vérifiée, clé absente ou refusée
      if ((r.status === 403 && /verif/i.test(r.message || '')) || (/model/i.test(r.message || '') && /exist|not found|access/i.test(r.message || ''))) return json({ error: 'verify', quota }, 503, cors);
      if (r.status === 401 || r.status === 403) return json({ error: 'config', quota }, 503, cors);
      if (/billing|quota|credit/i.test(r.code || '') || /billing|quota|credit/i.test(r.message || '')) return json({ error: 'credit', quota }, 503, cors);
      if (r.status === 429) return json({ error: 'rate', quota }, 429, cors);
      if (r.status >= 500) return json({ error: 'busy', quota }, 503, cors);
      return json({ error: 'upstream', message: 'dessin refusé par OpenAI', quota }, 502, cors);
    }
    const item = r.data && Array.isArray(r.data.data) && r.data.data[0];
    if (!item || typeof item.b64_json !== 'string' || !item.b64_json) {
      await giveBack();
      log('OpenAI sans image');
      return json({ error: 'busy', quota }, 503, cors);
    }
    log('ok', user.id, quota.used + '/' + (quota.limit ?? '∞'));
    return json({ image: { media_type: 'image/webp', data: item.b64_json }, quota }, 200, cors);
  };
}
