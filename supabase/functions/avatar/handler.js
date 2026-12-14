// Fonction « avatar » : dessine le personnage de l'utilisateur.
// Deux sortes de demandes :
//  - « drafts » (par défaut) : quelques propositions (3) à partir de l'image de style (Ren) et, si
//    l'utilisateur l'a choisie, de sa photo ;
//  - « edit » : une retouche d'un dessin choisi (« base »), avec la photo en référence si elle est là.
// Une demande compte pour un dessin, quel que soit le nombre de propositions. L'app envoie le texte
// de la demande (déjà rédigé, sans chiffres bruts). Le serveur vérifie le compte, réserve un dessin sur le quota
// du mois, demande l'image à OpenAI avec la clé du serveur et la renvoie. Si OpenAI ne dessine pas,
// le dessin est rendu. Ni la demande ni la photo ne sont gardées ou journalisées.
// Avec une photo, les propositions passent d'abord par une lecture de la carrure (modèle de vision, API
// Responses, réponse au format imposé, rien de gardé chez OpenAI) : si la photo montre le corps, la ligne
// « BODY READING » écrite d'après le profil est remplacée par celle de la photo. Si la lecture échoue ou que
// le corps n'est pas visible, la demande part telle quelle : la lecture ne bloque jamais un dessin.
//
// Indépendant de l'environnement : index.ts le branche sur Deno et Supabase, les tests sur Node.

import { corsHeaders, json, bearer, originAllowed } from '../_shared/http.js';
import { cleanBody, bodyLine, readAnalysis, ANALYSIS_INSTRUCTIONS, ANALYSIS_SCHEMA } from '../_shared/perso-corps.js';

export const DEFAULTS = {
  model: 'gpt-image-2.6-sunburst', draftModel: 'gpt-image-2.6-flare', quality: 'medium', size: '1024x1536',
  maxPromptChars: 14000, maxStyleChars: 1500000, maxPhotoChars: 4200000, maxBaseChars: 4200000, maxDrafts: 4,
  analysisModel: 'gpt-6.2-sol', analysisTimeoutMs: 25000,
};
// modèles de secours pour lire la carrure (vision et sortie JSON imposée)
export const ANALYSIS_FALLBACK_MODELS = ['gpt-6.2-sol', 'gpt-6-luna', 'gpt-5.6-terra', 'gpt-5.5'];
const modelMissing = (r) => (r.status === 400 || r.status === 404) && /model/i.test(r.message || '') && /exist|not found|access/i.test(r.message || '');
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
  return async ({ model, prompt, images, size, quality, fidelity, n = 1 }) => {
    const form = new FormData();
    form.append('model', model);
    form.append('prompt', prompt);
    images.forEach((img, i) => form.append('image[]', b64ToBlob(img), 'image-' + (i + 1) + '.' + EXT[img.media_type]));
    form.append('size', size);
    form.append('quality', quality);
    form.append('background', 'transparent');
    form.append('output_format', 'webp');
    form.append('output_compression', '90');
    form.append('n', String(n));
    if (fidelity) form.append('input_fidelity', 'high');
    const r = await fetchImpl(baseUrl.replace(/\/+$/, '') + '/v1/images/edits', {
      method: 'POST', headers: { Authorization: 'Bearer ' + apiKey }, body: form,
    });
    let data = null; try { data = await r.json(); } catch (e) { /* vide */ }
    const err = (data && data.error) || {};
    return { ok: r.ok, status: r.status, data, message: err.message || '', code: err.code || '' };
  };
}

// Lecture de la carrure sur la photo (API Responses). store: false : OpenAI ne garde pas la réponse.
// Renvoie { ok, status, data (l'objet JSON lu), message, code }.
export function openaiAnalysisCaller(apiKey, baseUrl = 'https://api.openai.com', fetchImpl = fetch) {
  return async ({ model, photo, signal }) => {
    const r = await fetchImpl(baseUrl.replace(/\/+$/, '') + '/v1/responses', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model, store: false,
        input: [{ role: 'user', content: [
          { type: 'input_text', text: ANALYSIS_INSTRUCTIONS },
          { type: 'input_image', image_url: 'data:' + photo.media_type + ';base64,' + photo.data, detail: 'low' },
        ] }],
        text: { format: { type: 'json_schema', name: 'body_shape', strict: true, schema: ANALYSIS_SCHEMA } },
      }),
      signal,
    });
    let data = null; try { data = await r.json(); } catch (e) { /* vide */ }
    const err = (data && data.error) || {};
    if (!r.ok) return { ok: false, status: r.status, data: null, message: err.message || '', code: err.code || '' };
    let out = null; try { out = JSON.parse(outputText(data)); } catch (e) { /* refus ou réponse incomplète */ }
    return { ok: !!out, status: r.status, data: out, message: '', code: '' };
  };
}
// le texte produit, dans la réponse brute de l'API Responses
function outputText(d) {
  if (!d) return '';
  if (typeof d.output_text === 'string') return d.output_text;
  for (const item of Array.isArray(d.output) ? d.output : []) {
    for (const c of (item && Array.isArray(item.content)) ? item.content : []) if (c && c.type === 'output_text' && typeof c.text === 'string') return c.text;
  }
  return '';
}

function checkImage(img, max) {
  if (!img || typeof img !== 'object' || !IMAGE_TYPES.includes(img.media_type) || typeof img.data !== 'string' || !img.data) return 'invalide';
  if (img.data.length > max) return 'lourde';
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(img.data)) return 'invalide';
  return '';
}

export function createAvatarHandler({ getUser, consume, refund, callImage, callAnalysis = null, allowedOrigins = ['*'], model = DEFAULTS.model,
  draftModel = DEFAULTS.draftModel, quality = DEFAULTS.quality, size = DEFAULTS.size, maxPromptChars = DEFAULTS.maxPromptChars,
  maxStyleChars = DEFAULTS.maxStyleChars, maxPhotoChars = DEFAULTS.maxPhotoChars, maxBaseChars = DEFAULTS.maxBaseChars,
  analysisModel = DEFAULTS.analysisModel, analysisTimeoutMs = DEFAULTS.analysisTimeoutMs, log = () => {} }) {
  // la carrure lue sur la photo : { fat, muscle, seen } si le corps est visible, sinon null ; jamais d'exception
  const analyse = async (photo) => {
    for (const m of [analysisModel].concat(ANALYSIS_FALLBACK_MODELS.filter((x) => x !== analysisModel))) {
      const ctl = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = setTimeout(() => { if (ctl) ctl.abort(); }, analysisTimeoutMs);
      let r;
      try { r = await callAnalysis({ model: m, photo, signal: ctl ? ctl.signal : undefined }); } catch (e) { return null; } finally { clearTimeout(timer); }
      if (r && r.ok) return readAnalysis(r.data);
      if (!r || !modelMissing(r)) return null;
      log('modèle de lecture indisponible', m);
    }
    return null;
  };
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
    const edit = body.mode === 'edit';
    const fail = (what, bad) => json({ error: bad === 'lourde' ? 'too_long' : 'bad_request', message: what + ' ' + bad }, bad === 'lourde' ? 413 : 400, cors);
    let photo = null;
    if (body.photo != null) {
      const badP = checkImage(body.photo, maxPhotoChars);
      if (badP) return fail('photo', badP);
      photo = { media_type: body.photo.media_type, data: body.photo.data };
    }
    let images, n, useModel;
    if (edit) {
      // retouche : le dessin à modifier d'abord, la photo ensuite pour garder le visage
      const badB = checkImage(body.base, maxBaseChars);
      if (badB) return fail('dessin', badB);
      images = [{ media_type: body.base.media_type, data: body.base.data }].concat(photo ? [photo] : []);
      n = 1; useModel = model;
    } else {
      const bad = checkImage(body.style, maxStyleChars);
      if (bad) return fail('image de style', bad);
      // la photo d'abord : c'est la première image dont le modèle garde le plus de détails
      images = (photo ? [photo] : []).concat([{ media_type: body.style.media_type, data: body.style.data }]);
      n = Math.max(1, Math.min(DEFAULTS.maxDrafts, Math.floor(Number(body.n)) || 1));
      useModel = n > 1 ? draftModel : model;
    }

    let q;
    try { q = await consume(user.id); } catch (e) { log('quota indisponible', e && e.message); return json({ error: 'busy' }, 503, cors); }
    const quota = { plan: q.plan || 'free', limit: q.limit ?? null, used: q.used ?? 0 };
    if (!q.ok) return json({ error: 'quota', quota }, 429, cors);

    const giveBack = async () => {
      try { await refund(user.id, q.month); quota.used = Math.max(0, quota.used - 1); } catch (e) { log('remboursement impossible', e && e.message); }
    };
    // avec une photo : la carrure de la photo remplace celle du profil, si la photo montre le corps
    let ask = prompt;
    const cb = !edit && photo && callAnalysis ? cleanBody(body.body) : null;
    const dataLine = cb ? bodyLine(cb) : '';
    if (dataLine && prompt.includes(dataLine)) {
      const seen = await analyse(photo);
      if (seen) ask = prompt.replace(dataLine, bodyLine({ ...cb, fat: seen.fat, muscle: seen.muscle }, seen.seen, 'photo'));
      log(seen ? 'carrure lue sur la photo' : 'carrure d’après le profil');
    }
    let r;
    try {
      // modèle inconnu pour ce compte OpenAI : on essaie le suivant de la liste
      for (const m of [useModel].concat(FALLBACK_MODELS.filter((x) => x !== useModel))) {
        r = await callImage({ model: m, prompt: ask, images, size, quality, n, fidelity: !!photo && keepsFaces(m) });
        if (r.ok || !modelMissing(r)) break;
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
    const out = (r.data && Array.isArray(r.data.data) ? r.data.data : []).filter((x) => x && typeof x.b64_json === 'string' && x.b64_json)
      .map((x) => ({ media_type: 'image/webp', data: x.b64_json }));
    if (!out.length) {
      await giveBack();
      log('OpenAI sans image');
      return json({ error: 'busy', quota }, 503, cors);
    }
    log('ok', user.id, edit ? 'retouche' : out.length + ' propositions', quota.used + '/' + (quota.limit ?? '∞'));
    return json({ images: out, image: out[0], quota }, 200, cors);
  };
}
