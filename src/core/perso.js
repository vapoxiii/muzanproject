// Personnage dessiné par l'IA : réseau et images (le créateur lui-même : src/legacy/24-perso.js).
//
// Le dessin passe par la fonction serveur « avatar » (clé OpenAI du serveur, quota par mois).
// On y envoie une description en mots (jamais les mesures en chiffres, ni le prénom), l'image de
// référence de style (perso-style.webp : un personnage inventé, de carrure ordinaire, dans le style
// anime d'action sombre de l'app, encre marquée ; elle ne prête jamais son corps ni son visage), et la photo si
// l'utilisateur en a ajouté une : réduite à 1024 px et
// réencodée, ce qui retire ses métadonnées (lieu, appareil). Rien n'est gardé sur le serveur ;
// le dessin reste sur ce téléphone.

import { CLOUD_ENABLED, SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { auth, accessToken, setAvatarQuota, refreshAccount } from './auth.js';
import * as P from './perso-prompt.js';
import styleUrl from '../assets/img/perso-style.webp';

function fail(code, msg, extra) { const e = new Error(msg || code); e.code = code; return Object.assign(e, extra || {}); }

export const persoOptions = P;
export const persoReady = () => CLOUD_ENABLED && !!auth.user;

// Dessins restants ce mois-ci : { used, limit } (limit null : illimité), ou null si inconnu
export function persoQuota() {
  const a = auth.account;
  return a && a.avatar_used != null ? { used: a.avatar_used, limit: a.avatar_limit ?? null } : null;
}
export async function persoRefreshQuota() {
  if (!persoReady()) return null;
  try { await refreshAccount(); } catch (e) { /* hors ligne : on garde ce qu'on sait */ }
  return persoQuota();
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

let styleP = null;
function styleImage() {
  if (!styleP) {
    styleP = fetch(styleUrl).then((r) => { if (!r.ok) throw new Error('style ' + r.status); return r.blob(); })
      .then(blobToBase64).then((data) => ({ media_type: 'image/webp', data }))
      .catch((e) => { styleP = null; throw e; });
  }
  return styleP;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(fail('photo', 'image illisible'));
    im.src = src;
  });
}

// Photo choisie → { media_type, data, url } : 1024 px au plus, en JPEG, sans métadonnées.
// L'orientation de l'appareil photo est appliquée par le navigateur au dessin dans le canevas.
export async function preparePhoto(file, max = 1024) {
  if (!file || !/^image\//.test(file.type || 'image/')) throw fail('photo', 'pas une image');
  const src = URL.createObjectURL(file);
  try {
    const im = await loadImage(src);
    const k = Math.min(1, max / Math.max(im.naturalWidth || 1, im.naturalHeight || 1));
    const w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h);
    const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.86));
    if (!blob) throw fail('photo', 'conversion impossible');
    const data = await blobToBase64(blob);
    return { media_type: 'image/jpeg', data, url: 'data:image/jpeg;base64,' + data };
  } finally { URL.revokeObjectURL(src); }
}

async function callAvatar(body, signal) {
  if (!CLOUD_ENABLED) throw fail('off');
  if (!auth.user) throw fail('session');
  const token = await accessToken().catch(() => null);
  if (!token) throw fail('session');
  let r;
  try {
    r = await fetch(SUPABASE_URL + '/functions/v1/avatar', {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify(body),
    });
  } catch (e) { throw fail(e && e.name === 'AbortError' ? 'abort' : 'network'); }
  let d = null; try { d = await r.json(); } catch (e) { /* réponse vide */ }
  if (d && d.quota) setAvatarQuota(d.quota);
  if (!r.ok) {
    const err = d && d.error;
    if (r.status === 401) throw fail('session', 'session', { status: 401 });
    if (r.status === 429 && err === 'quota') throw fail('quota', 'quota', { status: 429, quota: d.quota });
    if (r.status === 429) throw fail('rate', 'rate', { status: 429 });
    if (err === 'refused') throw fail('refused', (d && d.message) || 'refused', { status: r.status });
    if (err === 'credit' || err === 'verify' || err === 'config') throw fail(err, err, { status: r.status });
    if (r.status >= 500) throw fail('busy', (d && d.message) || 'busy', { status: r.status });
    throw fail('http', (d && d.message) || ('HTTP ' + r.status), { status: r.status });
  }
  const list = (d && Array.isArray(d.images) ? d.images : d && d.image ? [d.image] : []).filter((x) => x && x.data);
  if (!list.length) throw fail('busy', 'pas d’image');
  return { images: list.map((x) => 'data:' + (x.media_type || 'image/webp') + ';base64,' + x.data), quota: d.quota || null };
}
const strip = (dataUrl) => { const m = /^data:([^;]+);base64,(.*)$/.exec(dataUrl || ''); return m ? { media_type: m[1], data: m[2] } : null; };

// Propositions : m = réglages (corps tiré du profil, style s'il n'y a pas de photo), photo facultative.
// Renvoie { images: ['data:image/webp;base64,…', …], quota }. Erreurs (e.code) : session, quota, rate,
// refused (filtre de sécurité d'OpenAI), credit (crédit du serveur épuisé), verify (modèle d'image
// inaccessible au compte OpenAI), config (clé du serveur refusée), busy, network, abort, http.
export async function persoGenerate(m, { photo = null, n = 3, signal } = {}) {
  let style;
  try { style = await styleImage(); } catch (e) { throw fail('network'); }
  const body = { prompt: P.buildPrompt(m, { photo: !!photo }), style, n };
  // avec une photo, le serveur la fait d'abord lire (carrure, gras, muscle) et réécrit la ligne « Body »
  // si elle montre le corps : il reçoit les niveaux d'après le profil pour retrouver cette ligne
  if (photo) { body.photo = { media_type: photo.media_type, data: photo.data }; body.body = P.bodyParams(m); }
  return callAvatar(body, signal);
}
// Retouche d'un dessin choisi (action : voir P.EDITS)
export async function persoEdit(base, action, m, { photo = null, signal } = {}) {
  const b = strip(base);
  if (!b) throw fail('http', 'dessin illisible');
  const body = { mode: 'edit', prompt: P.buildEditPrompt(action, m, { photo: !!photo }), base: b };
  if (photo) body.photo = { media_type: photo.media_type, data: photo.data };
  return callAvatar(body, signal);
}

// Portrait carré pour le Profil : la tête, trouvée d'après les pixels visibles du haut du dessin.
export async function faceCrop(dataUrl, out = 256) {
  const im = await loadImage(dataUrl);
  const W = im.naturalWidth, H = im.naturalHeight;
  // repérage sur une copie réduite
  const sw = 160, sh = Math.max(1, Math.round(H * sw / W));
  const c0 = document.createElement('canvas'); c0.width = sw; c0.height = sh;
  const g0 = c0.getContext('2d', { willReadFrequently: true }); g0.drawImage(im, 0, 0, sw, sh);
  const px = g0.getImageData(0, 0, sw, sh).data;
  const solid = (x, y) => px[(y * sw + x) * 4 + 3] > 40;
  let top = -1, bottom = -1;
  for (let y = 0; y < sh && top < 0; y++) for (let x = 0; x < sw; x++) if (solid(x, y)) { top = y; break; }
  for (let y = sh - 1; y >= 0 && bottom < 0; y--) for (let x = 0; x < sw; x++) if (solid(x, y)) { bottom = y; break; }
  let cx = sw / 2, side = sh * 0.2;
  if (top >= 0 && bottom > top) {
    const tall = bottom - top;
    side = tall * 0.2;   // la tête et le haut des épaules
    let sum = 0, n = 0;
    for (let y = top; y < Math.min(sh, top + tall * 0.11); y++) for (let x = 0; x < sw; x++) if (solid(x, y)) { sum += x; n++; }
    if (n) cx = sum / n;
  }
  const k = W / sw, y0 = Math.max(0, (top < 0 ? 0 : top) - side * 0.08);
  const sx = (cx - side / 2) * k, sy = y0 * k, sS = side * k;
  const cv = document.createElement('canvas'); cv.width = out; cv.height = out;
  cv.getContext('2d').drawImage(im, sx, sy, sS, sS, 0, 0, out, out);
  return cv.toDataURL('image/webp', 0.9);
}
