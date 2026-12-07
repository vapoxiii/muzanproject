// Le frigo : chaque aliment a une image, exacte ou du même thème.
import { describe, it, expect } from 'vitest';
import { ALIMENTS, image, reconnaitre } from '../../src/nutrition/frigo/bibliotheque.js';
import { FAMILLES, familleDe, voisins } from '../../src/nutrition/frigo/familles.js';
import { imageApprochante } from '../../src/nutrition/frigo/approchante.js';
import { illustrationDe, approchee, dedoublonner, etatVide } from '../../src/nutrition/frigo/inventaire.js';
import IMAGES from '../../src/nutrition/frigo/images.json';
import { NOMS_COURANTS } from './fixtures/aliments-courants.js';

const FITNESS = ['barre-proteinee', 'cookies-proteines', 'pudding-proteine', 'mousse-proteinee', 'glace-proteinee', 'grind-energy',
  'whey', 'creatine', 'boisson-proteinee', 'creme-de-riz', 'pre-workout', 'vitamines'];
const c = (fid, img, extra = {}) => ({ fid, img, f: { id: fid, n: fid }, score: 1, approx: false, ...extra });

describe('frigo — une image pour chaque aliment', () => {
  it('les noms courants trouvent leur image par leur nom (produit, marque ou plat)', () => {
    const sans = NOMS_COURANTS.filter((n) => !reconnaitre(n));
    expect(sans).toEqual([]);
    expect(NOMS_COURANTS.length).toBeGreaterThan(400);
  });

  it('un nom inconnu prend toujours une image du même rayon, devinée d’après ses valeurs', () => {
    const cas = [
      // [valeurs, image attendue]
      [{ k: 140, p: 1.5, g: 11, l: 0, u: '33 cl' }, 'biere'],                 // de l'alcool : des calories sans macros
      [{ k: 85, p: 0.1, g: 2.6, l: 0, u: '100 ml' }, 'vin'],
      [{ k: 0, p: 0, g: 0, l: 0, u: '50 cl' }, 'eau'],
      [{ k: 90, p: 1, g: 20, l: 0, u: '20 cl' }, 'jus-orange'],
      [{ k: 92, p: 6.4, g: 9.6, l: 3.2, u: '200 ml' }, 'lait-brique'],
      [{ k: 150, p: 25, g: 8, l: 2, u: '330 ml' }, 'boisson-proteinee'],
      [{ k: 165, p: 31, g: 0, l: 3.6, u: '100 g' }, 'poulet'],
      [{ k: 215, p: 18, g: 0, l: 15, u: '100 g' }, 'viande-hachee'],
      [{ k: 120, p: 24, g: 3, l: 1.5, u: 'dose 30g' }, 'whey'],
      [{ k: 63, p: 10, g: 4, l: 0.2, u: '100 g' }, 'fromage-blanc'],
      [{ k: 200, p: 20, g: 18, l: 7, u: '1 barre (55 g)' }, 'barre-proteinee'],
      [{ k: 380, p: 28, g: 0, l: 30, u: '100 g' }, 'emmental'],
      [{ k: 300, p: 2, g: 3, l: 30, u: '100 g' }, 'creme-fraiche'],
      [{ k: 600, p: 21, g: 9, l: 50, u: '100 g' }, 'amandes'],
      [{ k: 580, p: 9, g: 30, l: 42, u: '100 g' }, 'chocolat-noir'],
      [{ k: 130, p: 2.7, g: 28, l: 0.3, u: '100 g' }, 'riz'],
      [{ k: 250, p: 9, g: 48, l: 2, u: '100 g' }, 'pain-complet'],
      [{ k: 390, p: 0, g: 97, l: 0.2, u: '100 g' }, 'bonbons'],
      [{ k: 350, p: 7, g: 78, l: 0.9, u: '100 g' }, 'pates'],              // céréale sèche (riz cru, pâtes crues)
      [{ k: 480, p: 6, g: 65, l: 22, u: '100 g' }, 'biscuits-chocolat'],
      [{ k: 52, p: 0.3, g: 14, l: 0.2, u: '100 g' }, 'pommes'],
      [{ k: 34, p: 2.8, g: 7, l: 0.4, u: '100 g' }, 'poelee-legumes'],
      [{ k: 95, p: 0.5, g: 23, l: 0.3, u: '1 unité' }, 'pommes'],
      [{ k: 550, p: 35, g: 60, l: 18, u: '1 assiette' }, 'boite-repas'],
    ];
    for (const [v, attendu] of cas) {
      expect(imageApprochante(v), JSON.stringify(v)).toBe(attendu);
      expect(image(attendu)).toBeTruthy();
    }
    // jamais rien : même sans valeurs, même avec des valeurs absurdes
    for (const v of [{}, { k: -5 }, { k: 'abc', p: null }, { k: 100, p: 0, g: 0, l: 0, u: '' }]) expect(image(imageApprochante(v))).toBeTruthy();
    const f = { id: 'x', n: 'Truc du marché', k: 200, p: 10, g: 20, l: 8, u: '1 portion' };
    expect(illustrationDe(f, etatVide())).toBe('boite-repas');
    expect(approchee(f, etatVide())).toBe(true);
    expect(approchee({ id: 'y', n: 'Skyr', k: 63 }, etatVide())).toBe(false);
    // une image choisie à la main n'est plus approchante
    expect(approchee(f, { ...etatVide(), img: { x: 'pizza' } })).toBe(false);
  });

  it('les familles couvrent toutes les images, sans mêler le noir et violet du fitness au quotidien', () => {
    const ids = new Set(ALIMENTS.map((a) => a.id));
    for (const membres of Object.values(FAMILLES)) for (const id of membres) expect(ids.has(id), id).toBe(true);
    for (const id of Object.keys(IMAGES)) expect(familleDe(id), id).toBeTruthy();
    for (const [nom, membres] of Object.entries(FAMILLES)) {
      if (nom === 'fitness' || nom === 'complements') continue;
      expect(membres.filter((id) => FITNESS.includes(id)), nom).toEqual([]);
    }
    expect(voisins('skyr').slice(0, 2)).toEqual(['skyr-pot', 'yaourt-grec']);
    expect(voisins('vin')).toEqual(['biere']);
    expect(voisins('inconnu')).toEqual([]);
  });

  it('un produit du quotidien ne prend jamais l’image d’un produit fitness', () => {
    for (const n of ['Glace vanille', 'Crème glacée', 'Mousse au chocolat', 'Cookies', 'Pudding', 'Barre de céréales', 'Chocolat', 'Gâteau au chocolat', 'Yaourt nature', 'Lait']) {
      expect(FITNESS, n).not.toContain(reconnaitre(n));
    }
  });

  it('image déjà prise : une variante du produit, sinon la plus proche de sa famille, sinon l’attente', () => {
    const r = dedoublonner([c('a', 'skyr'), c('b', 'skyr'), c('d', 'skyr')]);
    expect(r.ok.map((x) => [x.fid, x.img, x.approx])).toEqual([['a', 'skyr', false], ['b', 'skyr-pot', false], ['d', 'yaourt-grec', true]]);
    expect(r.doublons).toEqual([]);
    const a = dedoublonner([c('a', 'biere'), c('b', 'biere'), c('d', 'biere')]);
    expect(a.ok.map((x) => x.img)).toEqual(['biere', 'vin']);
    expect(a.doublons.map((x) => [x.fid, x.raison])).toEqual([['d', 'doublon']]);
  });
});
