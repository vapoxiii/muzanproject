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

  it('aucune mesure ne part : ni taille, ni poids, ni tour, ni âge, ni estimation', () => {
    for (const m of [
      { sex: 'male', height: 187, weight: 94, waist: 99, chest: 104, arm: 36, thigh: 58, age: 41, experience: 'avance' },
      { sex: 'female', height: 158, weight: 112, waist: 121, age: 19, experience: 'debutant', build: 'auto' },
    ]) {
      for (const p of [P.buildPrompt(m, { photo: true }), P.buildPrompt(m)]) {
        for (const v of [m.height, m.weight, m.waist, m.chest, m.arm, m.thigh, m.age]) if (v != null) expect(p).not.toContain(String(v));
        // les seuls chiffres sont ceux du gabarit : numéros de parties, « IMAGE 1 / 2 », format 2:3
        expect(p.replace(/^[1-7]\. /gm, '').replace(/IMAGE [12]/g, '').replace(/2:3/g, '').replace(/\(RGBA\)/g, '').replace(/3D render/g, '')).not.toMatch(/\d/);
      }
      expect(P.bodyWords(m)).not.toMatch(/\d/);
    }
  });

  it('le prompt de Grind, avec photo : tel quel, la photo dit QUI (visage, corps, tenue), la référence dit COMMENT', () => {
    const p = P.buildPrompt({ sex: 'male', outfit: 'sweat' }, { photo: true });
    expect(p).toMatch(/^GRIND — ONE-SHOT PERSONALIZED CHARACTER GENERATION\n/);
    expect(p).toMatch(/IMAGE 1 — USER PHOTOGRAPH\n\nThis image determines WHO the character is\./);
    expect(p).toMatch(/IMAGE 2 — GRIND ART DIRECTION REFERENCE\n\nThis image determines HOW the character is illustrated\./);
    expect(p).toMatch(/STYLE — DARK ACTION SHONEN ANIME\n/);
    expect(p).toMatch(/\* Korean webtoon or manhwa rendering\./);
    expect(p).toMatch(/Is the cel shading clearly defined, with deep, high-contrast shadows\?/);
    expect(p).not.toMatch(/semi-realistic\?|Is the shading smooth/);
    expect(p).toMatch(/The user’s original photograph determines the character’s clothing\./);
    expect(p).not.toMatch(/purple hoodie|Outfit:/);   // la tenue choisie ne compte pas : c'est celle de la photo
    expect(p).toMatch(/SAME IDENTITY\. SAME PHYSIQUE\. SAME CLOTHING\. CONSISTENT GRIND ART DIRECTION\.$/);
    expect(p).not.toMatch(/Jujutsu|Kaisen|JJK|Toji|flatter/i);
    expect(p.length).toBeLessThan(14000);
  });

  it('le corps : la ligne du profil pour ce que la photo ne montre pas ; sans photo, le corps à dessiner', () => {
    const m = { sex: 'male', height: 175, weight: 82, waist: 92, experience: 'intermediaire' };
    const p = P.buildPrompt(m, { photo: true });
    expect(P.bodyParams(m)).toEqual({ sex: 'male', height: 'tall', fat: 4, muscle: 1 });
    expect(p).toContain('The user’s photograph is the primary reference for their actual physical appearance.\n\n' + bodyLine(P.bodyParams(m)));
    expect(bodyLine(P.bodyParams(m))).toMatch(/^BODY READING \(from the user’s profile, only for what the photograph does not show\): tall, an average frame/);
    expect(p).toMatch(/Never create visible abdominal muscles unless genuinely present\./);
    expect(p).toMatch(/INDIVIDUAL ANATOMICAL PROPORTIONS/);
    const sans = P.buildPrompt({ ...m, hair: 'boucles', outfit: 'torse' });
    expect(sans).toMatch(/^GRIND — PERSONALIZED CHARACTER GENERATION \(NO PHOTOGRAPH\)/);
    expect(sans).toMatch(/1\. CHARACTER\n\nAn adult man, /);
    expect(sans).toContain(bodyLine(P.bodyParams(m), '', 'drawn'));
    expect(sans).toMatch(/Outfit: no top \(bare-chested\), loose black joggers and white sneakers\./);
    expect(sans).not.toMatch(/IMAGE 1|INDIVIDUAL ANATOMICAL PROPORTIONS|photograph is the primary/);
    expect(sans).toMatch(/STYLE — DARK ACTION SHONEN ANIME/);
    expect(sans.length).toBeLessThan(14000);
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
