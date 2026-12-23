// Inventaire du frigo : quels aliments y entrent, dans quel ordre de priorité, à quelle place.
// Sans interface : 22-frigo.js l'affiche.
//
// Chaque aliment a une illustration : la sienne (reconnue par son nom ou choisie à la main), sinon une image
// approchante du même rayon, devinée d'après ses valeurs (approchante.js).
// Un aliment de l'utilisateur (« Mes aliments ») entre dans le frigo s'il est :
//   ajouté à la main (toujours), favori, souvent utilisé (3 portions ou plus sur 30 jours), utilisé ces 7 derniers
//   jours, ou dit chez soi à Ren (mémoire alimentaire, src/nutrition/memoire.js : déclaré et pas encore périmé ni
//   épuisé). Retiré des favoris, il reste s'il sert souvent.
// Retiré à la main, il n'y revient plus tout seul (jusqu'à ce qu'on l'y remette).
// Jamais deux fois le même aliment, ni deux fois la même illustration : une variante prend le relais, sinon
// l'image la plus proche de la même famille (familles.js).
// Quand la place manque, la priorité décide : ajouté à la main, puis favori, puis fréquence et récence.
// Les places restent stables : un aliment garde la sienne tant qu'il est là ; celles choisies à la main
// ne bougent jamais d'elles-mêmes.
//
// État enregistré (clé « frigo », synchronisée) :
//   { v: 1, pos: { fid: emplacement }, man: { fid: 1 }, pin: { fid: 1 }, hide: { fid: 1 },
//     img: { fid: illustration }, vu: { fid: 1 } }
//   pos  place de chaque aliment affiché          man  places choisies à la main
//   pin  ajoutés à la main                        hide retirés à la main
//   img  illustration choisie à la main           vu   déjà montrés (un nouveau arrive avec une animation)
import { aliment, image, reconnaitre, zones } from './bibliotheque.js';
import { voisins } from './familles.js';
import { imageApprochante } from './approchante.js';
import { slot, slotsDeZone } from './plan.js';

export const SEUIL_FREQUENT = 3;    // portions sur 30 jours
export const SEUIL_RECENT = 7;      // jours

const MAPS = ['pos', 'man', 'pin', 'hide', 'img', 'vu'];

export function etatVide() { return { v: 1, pos: {}, man: {}, pin: {}, hide: {}, img: {}, vu: {} }; }

// État lu (texte JSON ou objet) : tout ce qui est mal formé est ignoré
export function normaliser(raw) {
  let o = raw;
  if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch (e) { o = null; } }
  const e = etatVide();
  if (!o || typeof o !== 'object') return e;
  for (const k of MAPS) {
    const m = o[k];
    if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
    for (const [fid, v] of Object.entries(m)) {
      if (!fid) continue;
      if (k === 'pos') { if (typeof v === 'string' && slot(v)) e.pos[fid] = v; }
      else if (k === 'img') { if (typeof v === 'string' && aliment(v)) e.img[fid] = v; }
      else if (v) e[k][fid] = 1;
    }
  }
  return e;
}

function bonusRecence(j) {
  if (!isFinite(j)) return 0;
  if (j <= 0) return 60;
  if (j <= 2) return 45;
  if (j <= SEUIL_RECENT) return 25;
  if (j <= 14) return 10;
  return 0;
}

// Illustration d'un aliment : choisie à la main, sinon reconnue d'après son nom
export function illustrationDe(f, etat) {
  if (!f) return null;
  const choisie = etat && etat.img[f.id];
  if (choisie && aliment(choisie) && image(choisie)) return choisie;
  const r = reconnaitre(f.n);
  if (r && image(r)) return r;
  const a = imageApprochante(f);
  return a && image(a) ? a : null;
}
// Vrai quand l'illustration n'est qu'approchante : ni reconnue par le nom, ni choisie à la main
export function approchee(f, etat) {
  if (!f) return false;
  const choisie = etat && etat.img[f.id];
  if (choisie && aliment(choisie) && image(choisie)) return false;
  const r = reconnaitre(f.n);
  return !(r && image(r));
}

// Les candidats au frigo, du plus prioritaire au moins prioritaire.
//   foods : « Mes aliments » ; use : usages() (usage.js) ; etat : normaliser() ; chez : les aliments dits chez soi
//   (un Set d'identifiants, facultatif)
// Rend { liste, sansImage } : sansImage = ceux qui y entreraient mais n'ont pas d'illustration.
export function candidats(foods, use, etat, chez = null) {
  const liste = [], sansImage = [];
  for (const f of Array.isArray(foods) ? foods : []) {
    if (!f || !f.id || f.old || f.rec || etat.hide[f.id]) continue;
    const u = (use && use[f.id]) || { n30: 0, n7: 0, total: 0, jours: Infinity };
    const pin = !!etat.pin[f.id], fav = !!f.fav;
    const frequent = u.n30 >= SEUIL_FREQUENT, recent = u.total > 0 && u.jours <= SEUIL_RECENT, dit = !!(chez && chez.has(f.id));
    if (!(pin || fav || frequent || recent || dit)) continue;
    const score = (pin ? 1000 : 0) + (dit ? 400 : 0) + (fav ? 300 : 0) + Math.min(u.n30, 20) * 10 + bonusRecence(u.jours) + Math.min(u.total, 40) * 0.5;
    const c = { fid: f.id, f, img: illustrationDe(f, etat), approx: approchee(f, etat), score, pin, fav, frequent, recent, n30: u.n30, jours: u.jours, chez: dit };
    (c.img ? liste : sansImage).push(c);
  }
  const ordre = (a, b) => b.score - a.score || (a.fid < b.fid ? -1 : a.fid > b.fid ? 1 : 0);
  liste.sort(ordre);
  sansImage.sort(ordre);
  return { liste, sansImage };
}

// Une illustration par aliment, jamais la même deux fois : le moins prioritaire prend une variante libre
// de la même illustration, sinon la plus proche de sa famille (une image « voisine », donc approchante) ;
// il n'attend (raison « doublon ») que si toute sa famille est déjà dans le frigo.
export function dedoublonner(liste) {
  const prises = new Set(), ok = [], doublons = [];
  for (const c of liste) {
    let img = c.img;
    let variante = false;
    if (prises.has(img)) {
      const a = aliment(img), vars = (a && a.var) || [];
      img = [...vars, ...voisins(img)].find((v) => !prises.has(v) && image(v)) || null;
      variante = vars.includes(img);       // une autre image du même produit : pas une approximation
    }
    if (!img) { doublons.push({ ...c, raison: 'doublon' }); continue; }
    prises.add(img);
    ok.push(img === c.img ? c : { ...c, img, approx: c.approx || !variante });
  }
  return { ok, doublons };
}

function zonesDe(c) { return zones(aliment(c.img)); }

// Places : { places: [{ ...candidat, slot }], debord: [{ ...candidat, raison }], pos }
// 1. chacun garde sa place si elle existe encore et convient (place choisie à la main : toujours) ;
// 2. les nouveaux prennent une place libre dans leur compartiment, puis dans leurs replis ;
// 3. sinon, dans leur compartiment, ils prennent la place du moins prioritaire (jamais d'un aliment
//    ajouté ou placé à la main), qui cherche alors une place libre ailleurs ou attend.
export function ranger(liste, etat) {
  const { ok, doublons } = dedoublonner(liste);
  const prise = new Map();          // emplacement -> candidat
  const place = new Map();          // fid -> emplacement
  const libre = (z) => slotsDeZone(z).find((s) => !prise.has(s.id)) || null;
  const poser = (c, sid) => { prise.set(sid, c); place.set(c.fid, sid); };
  for (const c of ok) {
    const sid = etat.pos[c.fid], s = sid && slot(sid);
    if (!s || prise.has(sid)) continue;
    if (etat.man[c.fid] || zonesDe(c).includes(s.zone)) poser(c, sid);
  }
  const debord = [];
  const chercher = (c, permis) => {
    const zs = zonesDe(c);
    const s0 = libre(zs[0]);
    if (s0) { poser(c, s0.id); return true; }
    if (permis) {
      const v = slotsDeZone(zs[0]).map((s) => prise.get(s.id))
        .filter((x) => x && !x.pin && !etat.man[x.fid] && x.score < c.score)
        .sort((a, b) => a.score - b.score)[0];
      if (v) {
        const sid = place.get(v.fid);
        prise.delete(sid); place.delete(v.fid);
        poser(c, sid);
        if (!chercher(v, false)) debord.push({ ...v, raison: 'place' });
        return true;
      }
    }
    for (const z of zs.slice(1)) { const s = libre(z); if (s) { poser(c, s.id); return true; } }
    return false;
  };
  for (const c of ok) {
    if (place.has(c.fid)) continue;
    if (!chercher(c, true)) debord.push({ ...c, raison: 'place' });
  }
  const places = ok.filter((c) => place.has(c.fid)).map((c) => ({ ...c, slot: place.get(c.fid) }));
  const pos = {};
  for (const c of places) pos[c.fid] = c.slot;
  return { places, debord: debord.concat(doublons), pos };
}

// ---- Retouches à la main (rendent un nouvel état, sans modifier l'ancien) ----
function copie(etat) { const e = etatVide(); for (const k of MAPS) e[k] = { ...etat[k] }; return e; }

export function ajouter(etat, fid, img) {
  const e = copie(etat);
  e.pin[fid] = 1; delete e.hide[fid];
  if (img && aliment(img)) e.img[fid] = img;
  return e;
}
export function retirer(etat, fid) {
  const e = copie(etat);
  e.hide[fid] = 1; delete e.pin[fid]; delete e.pos[fid]; delete e.man[fid];
  return e;
}
// Déplacer vers un emplacement ; s'il est occupé par un autre aliment, les deux échangent leur place
export function deplacer(etat, fid, sid, occupant) {
  if (!slot(sid)) return etat;
  const e = copie(etat);
  const avant = e.pos[fid];
  if (occupant && occupant !== fid) {
    if (avant) { e.pos[occupant] = avant; e.man[occupant] = 1; } else { delete e.pos[occupant]; delete e.man[occupant]; }
  }
  e.pos[fid] = sid; e.man[fid] = 1;
  return e;
}
export function illustrer(etat, fid, img) {
  if (!aliment(img)) return etat;
  const e = copie(etat);
  e.img[fid] = img;
  return e;
}
export function marquerVus(etat, fids) {
  const e = copie(etat);
  for (const fid of fids) e.vu[fid] = 1;
  return e;
}
// Ménage : on oublie les aliments qui n'existent plus dans « Mes aliments »
export function nettoyer(etat, foods) {
  const ids = new Set((foods || []).map((f) => f && f.id));
  const e = copie(etat);
  let ch = false;
  for (const k of MAPS) for (const fid of Object.keys(e[k])) if (!ids.has(fid)) { delete e[k][fid]; ch = true; }
  return ch ? e : etat;
}
