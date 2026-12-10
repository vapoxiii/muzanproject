import { describe, it, expect } from 'vitest';
import { createAvatarHandler, openaiImageCaller, keepsFaces } from '../../supabase/functions/avatar/handler.js';

const USER = { id: 'u-1' };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const STYLE = { media_type: 'image/webp', data: 'UklGRg==' };
const PHOTO = { media_type: 'image/jpeg', data: '/9j/4AAQ' };
function req(body, { token = 'jeton', method = 'POST', origin = 'https://moi.github.io' } = {}) {
  const headers = { 'Content-Type': 'application/json', Origin: origin };
  if (token) headers.Authorization = 'Bearer ' + token;
  return new Request('http://x/functions/v1/avatar', { method, headers, body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });
}
function setup(over = {}) {
  const calls = { consume: 0, refund: [], image: [] };
  const deps = {
    getUser: async (t) => (t === 'jeton' ? USER : null),
    consume: async () => { calls.consume++; return { ok: true, plan: 'free', limit: 3, used: calls.consume, month: '2026-12-01' }; },
    refund: async (id, month) => { calls.refund.push([id, month]); },
    callImage: async (b) => { calls.image.push(b); return { ok: true, status: 200, data: { data: [{ b64_json: PNG }] } }; },
    allowedOrigins: ['https://moi.github.io'],
    ...over,
  };
  return { handler: createAvatarHandler(deps), calls };
}
const body = (extra = {}) => ({ prompt: 'Create a full-body character', style: STYLE, ...extra });

describe('fonction « avatar »', () => {
  it('répond aux vérifications CORS et refuse les autres sites', async () => {
    const { handler } = setup();
    const r = await handler(req(null, { method: 'OPTIONS' }));
    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBe('https://moi.github.io');
    expect((await handler(req(body(), { origin: 'https://ailleurs.fr' }))).status).toBe(403);
  });

  it('refuse sans compte valide, sans rien compter', async () => {
    const { handler, calls } = setup();
    expect((await handler(req(body(), { token: '' }))).status).toBe(401);
    expect((await handler(req(body(), { token: 'faux' }))).status).toBe(401);
    expect(calls.consume).toBe(0);
  });

  it('vérifie la demande et les images avant de compter un dessin', async () => {
    const { handler, calls } = setup();
    expect((await handler(req('pas du json'))).status).toBe(400);
    expect((await handler(req({ prompt: ' ', style: STYLE }))).status).toBe(400);
    expect((await handler(req({ prompt: 'x' }))).status).toBe(400);                                   // pas d'image de style
    expect((await handler(req(body({ photo: { media_type: 'image/gif', data: 'R0lG' } })))).status).toBe(400);
    expect((await handler(req(body({ photo: { media_type: 'image/jpeg', data: 'pas<du>base64' } })))).status).toBe(400);
    expect((await handler(req({ prompt: 'x'.repeat(5000), style: STYLE }))).status).toBe(413);
    const lourd = setup({ maxPhotoChars: 4 });
    expect((await lourd.handler(req(body({ photo: PHOTO })))).status).toBe(413);
    expect(calls.consume).toBe(0);
  });

  it('dessine : la photo d’abord puis Ren en style, fidélité aux traits seulement avec une photo', async () => {
    const { handler, calls } = setup();
    const r = await handler(req(body({ photo: PHOTO })));
    expect(r.status).toBe(200);
    const d = await r.json();
    expect(d.image).toEqual({ media_type: 'image/webp', data: PNG });
    expect(d.quota).toEqual({ plan: 'free', limit: 3, used: 1 });
    expect(calls.image[0]).toMatchObject({ model: 'gpt-image-2.6-sunburst', size: '1024x1536', quality: 'medium', fidelity: false });
    expect(calls.image[0].images).toEqual([PHOTO, STYLE]);
    await handler(req(body()));
    expect(calls.image[1].images).toEqual([STYLE]);
    expect(calls.image[1].fidelity).toBe(false);
  });

  it('trois propositions d’un coup (modèle rapide, un seul dessin compté) et retouche d’un dessin choisi', async () => {
    const BASE = { media_type: 'image/webp', data: 'UklGRkJBU0U=' };
    const { handler, calls } = setup({ callImage: async (b) => { calls.image.push(b); return { ok: true, status: 200, data: { data: Array.from({ length: b.n }, () => ({ b64_json: PNG })) } }; } });
    const r = await handler(req(body({ n: 3 })));
    const d = await r.json();
    expect(d.images).toHaveLength(3);
    expect(calls.image[0]).toMatchObject({ model: 'gpt-image-2.6-flare', n: 3 });
    expect(calls.consume).toBe(1);
    expect((await handler(req(body({ n: 50 })))).status).toBe(200);
    expect(calls.image[1].n).toBe(4);                                   // plafonné
    // retouche : le dessin d'abord, la photo ensuite, le grand modèle, une image
    expect((await handler(req({ prompt: 'Make him smile', mode: 'edit' }))).status).toBe(400);   // pas de dessin
    const e = await handler(req({ prompt: 'Make him smile', mode: 'edit', base: BASE, photo: PHOTO }));
    expect(e.status).toBe(200);
    expect(calls.image[2]).toMatchObject({ model: 'gpt-image-2.6-sunburst', n: 1 });
    expect(calls.image[2].images).toEqual([BASE, PHOTO]);
    expect(calls.consume).toBe(3);
  });

  it('quota du mois atteint : rien n’est demandé à OpenAI', async () => {
    const { handler, calls } = setup({ consume: async () => ({ ok: false, plan: 'free', limit: 3, used: 3, month: '2026-12-01' }) });
    const r = await handler(req(body()));
    expect(r.status).toBe(429);
    expect((await r.json())).toEqual({ error: 'quota', quota: { plan: 'free', limit: 3, used: 3 } });
    expect(calls.image).toHaveLength(0);
  });

  it('OpenAI refuse, tombe ou ne rend rien : le dessin est rendu', async () => {
    const cas = [
      [{ ok: false, status: 400, code: 'moderation_blocked', message: 'Your request was rejected by the safety system.' }, 422, 'refused'],
      [{ ok: false, status: 429, code: 'insufficient_quota', message: 'You exceeded your current quota' }, 503, 'credit'],
      [{ ok: false, status: 429, code: 'credit_balance_exhausted', message: 'No credits remaining' }, 503, 'credit'],
      [{ ok: false, status: 403, message: 'Your organization must be verified to use the model gpt-image-1.5.' }, 503, 'verify'],
      [{ ok: false, status: 401, code: 'invalid_api_key', message: 'Incorrect API key provided' }, 503, 'config'],
      [{ ok: false, status: 429, code: 'rate_limit_exceeded', message: 'Rate limit reached' }, 429, 'rate'],
      [{ ok: false, status: 500, message: 'oops' }, 503, 'busy'],
      [{ ok: false, status: 400, message: 'Invalid size' }, 502, 'upstream'],
      [{ ok: true, status: 200, data: { data: [] } }, 503, 'busy'],
    ];
    for (const [rep, status, error] of cas) {
      const { handler, calls } = setup({ callImage: async () => rep });
      const r = await handler(req(body()));
      expect(r.status, error).toBe(status);
      expect((await r.json()).error).toBe(error);
      expect(calls.refund).toEqual([['u-1', '2026-12-01']]);
    }
    const panne = setup({ callImage: async () => { throw new Error('réseau'); } });
    expect((await panne.handler(req(body()))).status).toBe(503);
    expect(panne.calls.refund).toHaveLength(1);
  });

  it('la requête envoyée à OpenAI : images, fond transparent, webp, clé du serveur', async () => {
    let seen = null;
    const fake = async (url, init) => { seen = { url, init }; return new Response(JSON.stringify({ data: [{ b64_json: PNG }] }), { status: 200 }); };
    const call = openaiImageCaller('sk-serveur', 'https://api.openai.test/', fake);
    const r = await call({ model: 'gpt-image-1.5', prompt: 'p', images: [STYLE, PHOTO], size: '1024x1536', quality: 'medium', fidelity: true });
    expect(r.ok).toBe(true);
    expect(seen.url).toBe('https://api.openai.test/v1/images/edits');
    expect(seen.init.headers.Authorization).toBe('Bearer sk-serveur');
    const f = seen.init.body;
    expect(f.get('model')).toBe('gpt-image-1.5');
    expect(f.get('background')).toBe('transparent');
    expect(f.get('output_format')).toBe('webp');
    expect(f.get('size')).toBe('1024x1536');
    expect(f.get('input_fidelity')).toBe('high');
    const imgs = f.getAll('image[]');
    expect(imgs.map((b) => b.type)).toEqual(['image/webp', 'image/jpeg']);
    const sans = openaiImageCaller('k', undefined, fake);
    await sans({ model: 'gpt-image-1-mini', prompt: 'p', images: [STYLE], size: '1024x1536', quality: 'low', fidelity: false });
    expect(seen.url).toBe('https://api.openai.com/v1/images/edits');
    expect(seen.init.body.get('input_fidelity')).toBeNull();
    const err = openaiImageCaller('k', undefined, async () => new Response(JSON.stringify({ error: { message: 'blocked', code: 'moderation_blocked' } }), { status: 400 }));
    expect(await err({ model: 'm', prompt: 'p', images: [STYLE], size: 's', quality: 'q' })).toMatchObject({ ok: false, status: 400, code: 'moderation_blocked' });
  });

  it('modèle inconnu du compte OpenAI : essaie le suivant', async () => {
    const seen = [];
    const { handler } = setup({ callImage: async (b) => { seen.push(b.model); return b.model === 'gpt-image-2.6-sunburst' ? { ok: false, status: 400, code: 'invalid_value', message: "The model 'gpt-image-2.6-sunburst' does not exist." } : { ok: true, status: 200, data: { data: [{ b64_json: PNG }] } }; } });
    expect((await handler(req(body()))).status).toBe(200);
    expect(seen).toEqual(['gpt-image-2.6-sunburst', 'gpt-image-2.6-flare']);
  });

  it('seuls les grands modèles gardent les traits d’une photo', () => {
    expect(keepsFaces('gpt-image-1.5')).toBe(true);
    expect(keepsFaces('gpt-image-1')).toBe(true);
    expect(keepsFaces('gpt-image-1-mini')).toBe(false);
    expect(keepsFaces('gpt-image-2.6-sunburst')).toBe(false);
  });
});
