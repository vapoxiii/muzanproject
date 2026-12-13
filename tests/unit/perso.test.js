import { describe, it, expect } from 'vitest';
import * as P from '../../src/core/perso-prompt.js';
import { bodyLine } from '../../supabase/functions/_shared/perso-corps.js';

describe('personnage : ce qu’on demande au dessinateur', () => {
  it('la taille en mots, selon le sexe', () => {
    expect(P.heightWords('male', 185)).toBe('very tall');
    expect(P.heightWords('male', 178)).toBe('tall');
    expect(P.heightWords('female', 178)).toBe('very tall');
    expect(P.heightWords('female', 160)).toBe('average height');
  });

  it('la masse grasse : RFM avec le tour de taille, sinon IMC, âge et sexe, corrigés par l’ancienneté', () => {
    expect(P.bodyFat({ sex: 'male', height: 178, waist: 98 })).toBeCloseTo(64 - 20 * 178 / 98, 5);
    expect(P.bodyFat({ sex: 'female', height: 165, waist: 68 })).toBeCloseTo(76 - 20 * 165 / 68, 5);
    const b = 95 / (1.78 * 1.78);
    expect(P.bodyFat({ sex: 'male', height: 178, weight: 95, age: 28 })).toBeCloseTo(1.2 * b + 0.23 * 28 - 10.8 - 5.4, 5);
    expect(P.bodyFat({ sex: 'male', height: 178, weight: 95, age: 28, experience: 'avance' })).toBeCloseTo(1.2 * b + 0.23 * 28 - 10.8 - 5.4 - 4, 5);
    expect(P.bodyFat({ sex: 'male', height: null, weight: null })).toBeNull();
    expect(P.bodyFat({ sex: 'male', height: 180, waist: 300, weight: 80 })).toBeGreaterThan(5);   // tour aberrant : ignoré
  });

  it('la morphologie en deux niveaux : gras et muscle, ni plus ni moins que la personne', () => {
    // « skinny fat » : du ventre, peu de muscle
    expect(P.bodyLevels({ sex: 'male', height: 175, weight: 82, waist: 92, age: 28, experience: 'intermediaire' })).toEqual({ fat: 4, muscle: 1 });
    // pratiquant avancé, taille fine : musclé, pas sec
    expect(P.bodyLevels({ sex: 'male', height: 180, weight: 88, waist: 80, age: 30, experience: 'avance' })).toEqual({ fat: 3, muscle: 3 });
    // corps lourd, débutant : beaucoup de gras, carrure solide mais pas de muscles dessinés
    expect(P.bodyLevels({ sex: 'male', height: 175, weight: 120, waist: 120, age: 40, experience: 'debutant' })).toEqual({ fat: 5, muscle: 2 });
    // un débutant n'est jamais bodybuildé, un avancé jamais « non entraîné »
    expect(P.bodyLevels({ sex: 'male', height: 180, weight: 105, waist: 84, experience: 'debutant' }).muscle).toBeLessThanOrEqual(2);
    expect(P.bodyLevels({ sex: 'male', height: 180, weight: 68, experience: 'avance' }).muscle).toBeGreaterThanOrEqual(2);
    // une silhouette choisie (sans photo) impose ses niveaux
    expect(P.bodyLevels({ sex: 'male', height: 175, weight: 120, build: 'athletique' })).toEqual({ fat: 1, muscle: 3 });
    expect(P.bodyLevels({ sex: 'female', build: 'rond' })).toEqual({ fat: 5, muscle: 1 });
  });

  it('le corps en mots, que le dessinateur sait voir', () => {
    const sf = P.bodyWords({ sex: 'male', height: 175, weight: 82, waist: 92, age: 28, experience: 'intermediaire' });
    expect(sf).toMatch(/^tall, an average frame/);
    expect(sf).toMatch(/a soft chest, a soft, slightly rounded lower belly and a thicker waist, no visible muscle definition/);
    expect(sf).not.toMatch(/muscular|visible abs/);
    expect(P.bodyWords({ sex: 'male', height: 180, weight: 88, waist: 80, experience: 'avance' })).toMatch(/a muscular frame: broad shoulders.*a flat but soft stomach, no visible abs/);
    expect(P.bodyWords({ sex: 'female', height: 162, weight: 85, waist: 96, experience: 'debutant' })).toMatch(/a rounded belly, wide hips, thick thighs/);
    expect(P.bodyWords({ sex: 'male', build: 'costaud' })).toMatch(/a muscular frame: broad shoulders/);
  });

  it('aucun chiffre ne part : ni taille, ni poids, ni tour, ni estimation', () => {
    for (const m of [
      { sex: 'male', height: 185, weight: 94, waist: 98, chest: 104, arm: 36, thigh: 58, age: 41, experience: 'avance' },
      { sex: 'female', height: 158, weight: 112, waist: 121, age: 19, experience: 'debutant', build: 'auto' },
      { sex: 'male', build: 'fin' },
    ]) {
      expect(P.buildPrompt(m, { photo: true })).not.toMatch(/\d/);
      expect(P.buildPrompt(m)).not.toMatch(/\d/);
    }
  });

  it('le style : teint, cheveux, barbe (pas de barbe chez une femme)', () => {
    expect(P.lookWords({ sex: 'male', skin: 's5', hair: 'boucles', hairColor: 'noir', beard: 'courte' })).toBe('tan skin, short, tight black curls, a short trimmed beard');
    expect(P.lookWords({ sex: 'female', hair: 'queue', hairColor: 'violet', beard: 'longue' })).toBe('olive skin, dyed purple hair tied in a high ponytail');
    expect(P.lookWords({ sex: 'male', hair: 'chauve', hairColor: 'blond', beard: 'aucune' })).toBe('olive skin, a bald head, clean-shaven');
  });

  it('la tenue ; la brassière seulement pour une femme, le torse nu seulement pour un homme', () => {
    expect(P.outfitWords({ outfit: 'sweat' })).toMatch(/purple hoodie/);
    expect(P.outfitWords({ sex: 'male', outfit: 'brassiere' })).toMatch(/black tank top/);
    expect(P.outfitWords({ sex: 'female', outfit: 'brassiere' })).toMatch(/sports bra/);
    expect(P.outfitWords({ sex: 'male', outfit: 'torse' })).toMatch(/no top \(bare-chested\)/);
    expect(P.outfitWords({ sex: 'female', outfit: 'torse' })).toMatch(/black tank top/);
    expect(P.outfitFits('female', 'torse')).toBe(false);
    expect(P.outfitFits('male', 'brassiere')).toBe(false);
    expect(P.DEFAULTS.outfit).toBe('debardeur');
  });

  it('le prompt maître : la photo dit QUI, la référence dit seulement COMMENT ; le style décrit sans nommer d’œuvre', () => {
    const sans = P.buildPrompt({ sex: 'female' });
    expect(sans).toMatch(/dark-action manga illustration, in colour/);
    expect(sans).toMatch(/IMAGE: the reference image is the app’s style reference; it decides only HOW/);
    expect(sans).toMatch(/Never reuse its character: not its face, hairstyle, skin tone, body or build/);
    expect(sans).toMatch(/CHARACTER: an adult woman, /);
    expect(sans).not.toMatch(/second image|first image|the photo|user’s photo/);
    expect(sans).toMatch(/BACKGROUND: fully transparent/);
    expect(sans).toMatch(/No logos, brand names or text/);
    expect(sans).toMatch(/do not copy any existing artist’s signature style, characters or compositions/);
    expect(sans).not.toMatch(/flatter|Jujutsu|JJK|Toji|GRIND|Grind/i);
    const avec = P.buildPrompt({}, { photo: true });
    expect(avec).toMatch(/IMAGES: the first image is the user’s photo; it decides WHO the character is/);
    expect(avec).toMatch(/The second image is the app’s style reference; it decides only HOW/);
    expect(avec).toMatch(/Never transfer anything of the person in the second image/);
    expect(avec).toMatch(/IDENTITY: the character is an adult man and must be recognisably the same person/);
    expect(avec).toMatch(/never draw a generic anime character/);
    expect(avec).toMatch(/If the photo shows the body, it is the best guide; whatever it does not show, reconstruct conservatively/);
    expect(avec).not.toMatch(/CHARACTER:/);
  });

  it('le vrai corps : même masse musculaire, même masse grasse, rien d’idéalisé, sans poser', () => {
    const m = { sex: 'male', height: 175, weight: 82, waist: 92, experience: 'intermediaire' };
    const p = P.buildPrompt(m, { photo: true });
    expect(p).toContain('BODY (critical, as important as the face). Body: tall, an average frame');
    expect(p).toMatch(/Reproduce this same amount of muscle, this same amount of body fat and the same proportions/);
    expect(p).toMatch(/Never make the person more muscular, slimmer or leaner; no added abs, veins or muscle definition/);
    expect(p).toMatch(/fitting naturally so the real shape of the body shows/);
    expect(p).toMatch(/not flexing, arms by the sides, hands visible/);
    expect(p).toMatch(/NEVER: .*a generic muscular body, artificial abs/);
    expect(p.length).toBeLessThan(4000);
    // le serveur retrouve la ligne « Body » grâce aux niveaux envoyés avec la photo
    expect(P.bodyParams(m)).toEqual({ sex: 'male', height: 'tall', fat: 4, muscle: 1 });
    expect(p).toContain(bodyLine(P.bodyParams(m)));
  });

  it('avec une photo, la photo parle pour le teint et les cheveux ; retouches', () => {
    const avec = P.buildPrompt({ skin: 's8', hair: 'afro' }, { photo: true });
    expect(avec).not.toMatch(/afro|very dark skin/);
    expect(P.buildPrompt({ skin: 's8', hair: 'afro' }, { photo: true, look: true })).toMatch(/afro/);
    expect(P.buildEditPrompt('muscle', {})).toMatch(/more muscular/);
    expect(P.buildEditPrompt('muscle', {})).toMatch(/Keep everything else exactly the same/);
    expect(P.buildEditPrompt('muscle', {})).not.toMatch(/the same body/);
    expect(P.buildEditPrompt('barbe', {})).toMatch(/the same body \(shape, proportions, muscle and body fat\)/);
    expect(P.buildEditPrompt('sourire', {}, { photo: true })).toMatch(/second image is a photo/);
    expect(P.nextOutfit({ sex: 'male', outfit: 'short' })).toBe('torse');
    expect(P.nextOutfit({ sex: 'male', outfit: 'torse' })).toBe('debardeur');
    expect(P.nextOutfit({ sex: 'female', outfit: 'short' })).toBe('brassiere');
    expect(P.nextOutfit({ sex: 'female', outfit: 'brassiere' })).toBe('debardeur');
    expect(P.buildEditPrompt('tenue', { outfit: 'sweat' })).toMatch(/purple hoodie/);
  });

  it('pas de photo avant 18 ans, ni sans année de naissance', () => {
    const now = new Date(2026, 11, 10);
    expect(P.photoAllowed(1998, now)).toBe(true);
    expect(P.photoAllowed(2008, now)).toBe(true);
    expect(P.photoAllowed(2009, now)).toBe(false);
    expect(P.photoAllowed(null, now)).toBe(false);
    expect(P.photoAllowed('abc', now)).toBe(false);
  });
});
