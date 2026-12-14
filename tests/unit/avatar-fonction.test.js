import { describe, it, expect } from 'vitest';
import { createAvatarHandler, openaiImageCaller, openaiAnalysisCaller, keepsFaces } from '../../supabase/functions/avatar/handler.js';
import { bodyLine, cleanSeen, readAnalysis } from '../../supabase/functions/_shared/perso-corps.js';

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
    expect((await handler(req({ prompt: 'x'.repeat(15000), style: STYLE }))).status).toBe(413);
    const lourd = setup({ maxPhotoChars: 4 });
    expect((await lourd.handler(req(body({ photo: PHOTO })))).status).toBe(413);
    expect(calls.consume).toBe(0);
  });

  it('dessine : la photo d’abord puis la référence de style, fidélité aux traits seulement avec une photo', async () => {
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
  // ---- la carrure lue sur la photo ----
  const BODY = { sex: 'male', height: 'tall', fat: 2, muscle: 3 };
  const withBody = (extra = {}) => body({ prompt: 'Create a full-body character.\nBODY (critical). ' + bodyLine(BODY) + '\nSTYLE: ink.', photo: PHOTO, body: BODY, ...extra });
  const seenOk = { ok: true, status: 200, data: { body_visible: true, body_fat: 'some_extra_fat', muscle: 'average', features: 'Narrow shoulders, belly mostly low, 2 thin forearms' } };

  it('avec une photo : la carrure de la photo remplace celle du profil, avant le dessin', async () => {
    const asked = [];
    const { handler, calls } = setup({ callAnalysis: async (a) => { asked.push(a); return seenOk; } });
    expect((await handler(req(withBody()))).status).toBe(200);
    expect(asked).toHaveLength(1);
    expect(asked[0].model).toBe('gpt-6.2-sol');
    expect(asked[0].photo).toEqual(PHOTO);
    const p = calls.image[0].prompt;
    expect(p).not.toContain(bodyLine(BODY));
    expect(p).toContain(bodyLine({ ...BODY, fat: 4, muscle: 1 }, 'narrow shoulders, belly mostly low, thin forearms', 'photo'));
    expect(p).toMatch(/BODY READING \(from this photograph\): tall, .*Visible details: narrow shoulders, belly mostly low, thin forearms\./);
    expect(p).not.toMatch(/\d/);
    expect(calls.consume).toBe(1);
  });

  it('la lecture ne bloque jamais : corps invisible, erreur, délai ou réponse illisible → la demande part telle quelle', async () => {
    const cases = [
      async () => ({ ok: true, status: 200, data: { body_visible: false, body_fat: 'average', muscle: 'average', features: '' } }),
      async () => ({ ok: false, status: 500, message: 'oops' }),
      async () => { throw new Error('réseau'); },
      async () => ({ ok: true, status: 200, data: { body_visible: true, body_fat: 'énorme', muscle: 'average', features: '' } }),
      ({ signal }) => new Promise((res, rej) => signal.addEventListener('abort', () => rej(new Error('abort')))),
    ];
    for (const callAnalysis of cases) {
      const { handler, calls } = setup({ callAnalysis, analysisTimeoutMs: 20 });
      expect((await handler(req(withBody()))).status).toBe(200);
      expect(calls.image[0].prompt).toContain(bodyLine(BODY));
    }
  });

  it('pas de lecture sans photo, en retouche, sans niveaux valides ou si la ligne du profil n’est pas dans la demande', async () => {
    let n = 0;
    const callAnalysis = async () => { n++; return seenOk; };
    const { handler } = setup({ callAnalysis });
    await handler(req(withBody({ photo: undefined })));
    await handler(req({ mode: 'edit', prompt: 'Edit. ' + bodyLine(BODY), base: { media_type: 'image/webp', data: PNG }, photo: PHOTO, body: BODY }));
    await handler(req(withBody({ body: { ...BODY, fat: 'beaucoup' } })));
    await handler(req(withBody({ body: { ...BODY, height: '1,80 m' } })));
    await handler(req(withBody({ body: { ...BODY, fat: 5 } })));          // la ligne envoyée ne correspond pas
    expect(n).toBe(0);
    const sans = setup();                                                   // serveur sans lecture
    expect((await sans.handler(req(withBody()))).status).toBe(200);
    expect(sans.calls.image[0].prompt).toContain(bodyLine(BODY));
  });

  it('modèle de lecture inconnu : essaie le suivant', async () => {
    const seen = [];
    const { handler, calls } = setup({ callAnalysis: async (a) => { seen.push(a.model); return a.model === 'gpt-6.2-sol' ? { ok: false, status: 404, message: 'The model gpt-6.2-sol does not exist' } : seenOk; } });
    expect((await handler(req(withBody()))).status).toBe(200);
    expect(seen).toEqual(['gpt-6.2-sol', 'gpt-6-luna']);
    expect(calls.image[0].prompt).toMatch(/BODY READING \(from this photograph\)/);
  });

  it('la requête de lecture : API Responses, rien de gardé, sortie JSON imposée, image en basse définition', async () => {
    let seen = null;
    const out = { body_visible: true, body_fat: 'fit', muscle: 'solid', features: 'broad shoulders' };
    const fake = async (url, init) => { seen = { url, init, body: JSON.parse(init.body) }; return new Response(JSON.stringify({ output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(out) }] }] }), { status: 200 }); };
    const call = openaiAnalysisCaller('sk-serveur', 'https://api.openai.test/', fake);
    const r = await call({ model: 'gpt-6.2-sol', photo: PHOTO });
    expect(r).toMatchObject({ ok: true, data: out });
    expect(seen.url).toBe('https://api.openai.test/v1/responses');
    expect(seen.init.headers.Authorization).toBe('Bearer sk-serveur');
    expect(seen.body.store).toBe(false);
    expect(seen.body.text.format).toMatchObject({ type: 'json_schema', strict: true, name: 'body_shape' });
    const parts = seen.body.input[0].content;
    expect(parts[1]).toEqual({ type: 'input_image', image_url: 'data:image/jpeg;base64,' + PHOTO.data, detail: 'low' });
    const refus = openaiAnalysisCaller('k', undefined, async () => new Response(JSON.stringify({ output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'non' }] }] }), { status: 200 }));
    expect(await refus({ model: 'm', photo: PHOTO })).toMatchObject({ ok: false });
    const err = openaiAnalysisCaller('k', undefined, async () => new Response(JSON.stringify({ error: { message: 'bad' } }), { status: 400 }));
    expect(await err({ model: 'm', photo: PHOTO })).toMatchObject({ ok: false, status: 400, message: 'bad' });
  });

  it('ce que la photo montre : des mots simples, trois au plus, sans chiffres ; rien si le corps n’est pas visible', () => {
    expect(cleanSeen('Narrow shoulders, belly mostly LOW, 2 thin forearms, wide hips')).toBe('narrow shoulders, belly mostly low, thin forearms');
    expect(cleanSeen('x, ' + 'a'.repeat(60))).toBe('');
    expect(cleanSeen(null)).toBe('');
    expect(readAnalysis({ body_visible: true, body_fat: 'heavy', muscle: 'very_muscular', features: '' })).toEqual({ fat: 6, muscle: 4, seen: '' });
    expect(readAnalysis({ body_visible: false, body_fat: 'heavy', muscle: 'average', features: '' })).toBeNull();
    expect(readAnalysis(null)).toBeNull();
  });
});
