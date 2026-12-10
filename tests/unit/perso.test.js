import { describe, it, expect } from 'vitest';
import * as P from '../../src/core/perso-prompt.js';

describe('personnage : ce qu’on demande au dessinateur', () => {
  it('la taille et le gabarit en mots, selon le sexe', () => {
    expect(P.heightWords('male', 185)).toBe('very tall');
    expect(P.heightWords('male', 178)).toBe('tall');
    expect(P.heightWords('female', 178)).toBe('very tall');
    expect(P.heightWords('female', 160)).toBe('average height');
    expect(P.buildFromBmi(P.bmi(185, 94))).toBe('sturdy build');
    expect(P.buildFromBmi(P.bmi(175, 62))).toBe('slim');
    expect(P.buildFromBmi(P.bmi(175, 55))).toBe('very slim and lean');
    expect(P.buildFromBmi(P.bmi(170, 100))).toBe('big, round build');
  });

  it('le ventre et le haut du corps d’après les tours, quand on les donne', () => {
    expect(P.bodyWords({ sex: 'male', height: 185, weight: 94 })).toBe('very tall, sturdy build');
    expect(P.bodyWords({ sex: 'male', height: 185, weight: 94, waist: 98 })).toBe('very tall, sturdy build, a slight belly');
    expect(P.bodyWords({ sex: 'male', height: 175, weight: 95 })).toBe('tall, heavy build, a soft belly');
    expect(P.bodyWords({ sex: 'male', height: 180, weight: 82, build: 'athletique', chest: 108, waist: 76, arm: 41 }))
      .toBe('tall, athletic, toned and muscular, a flat, defined stomach, a V-shaped torso with broad shoulders, big, muscular arms');
  });

  it('aucun chiffre ne part : ni taille, ni poids, ni tours', () => {
    const p = P.buildPrompt({ sex: 'male', height: 185, weight: 94, waist: 98, chest: 104, arm: 36, thigh: 58 }, { photo: true });
    expect(p).not.toMatch(/\d/);
  });

  it('le style : teint, cheveux, barbe (pas de barbe chez une femme)', () => {
    expect(P.lookWords({ sex: 'male', skin: 's5', hair: 'boucles', hairColor: 'noir', beard: 'courte' })).toBe('tan skin, short, tight black curls, a short trimmed beard');
    expect(P.lookWords({ sex: 'female', hair: 'queue', hairColor: 'violet', beard: 'longue' })).toBe('olive skin, dyed purple hair tied in a high ponytail');
    expect(P.lookWords({ sex: 'male', hair: 'chauve', hairColor: 'blond', beard: 'aucune' })).toBe('olive skin, a bald head, clean-shaven');
  });

  it('la tenue ; la brassière seulement pour une femme', () => {
    expect(P.outfitWords({ outfit: 'sweat' })).toMatch(/purple hoodie/);
    expect(P.outfitWords({ sex: 'male', outfit: 'brassiere' })).toMatch(/black tank top/);
    expect(P.outfitWords({ sex: 'female', outfit: 'brassiere' })).toMatch(/sports bra/);
  });

  it('la demande : Ren en référence de style seulement, la photo si elle est là, fond transparent, sans marque', () => {
    const sans = P.buildPrompt({ sex: 'female' });
    expect(sans).toMatch(/style reference: do not reuse that character/);
    expect(sans).not.toMatch(/second image/);
    expect(sans).toMatch(/an adult woman/);
    expect(sans).toMatch(/fully transparent/);
    expect(sans).toMatch(/No logos/);
    expect(sans).toMatch(/art style of the reference image/);
    const avec = P.buildPrompt({}, { photo: true });
    expect(avec).toMatch(/first image is a photo of the user/);
    expect(avec).toMatch(/art style of the second image/);
    expect(avec).toMatch(/second image is only a style reference/);
    expect(avec).toMatch(/differs from the photo, follow the description/);
  });

  it('avec une photo, la photo parle pour le teint et les cheveux ; retouches', () => {
    const avec = P.buildPrompt({ skin: 's8', hair: 'afro' }, { photo: true });
    expect(avec).not.toMatch(/afro|very dark skin/);
    expect(P.buildPrompt({ skin: 's8', hair: 'afro' }, { photo: true, look: true })).toMatch(/afro/);
    expect(P.buildEditPrompt('muscle', {})).toMatch(/more muscular/);
    expect(P.buildEditPrompt('muscle', {})).toMatch(/Keep everything else exactly the same/);
    expect(P.buildEditPrompt('sourire', {}, { photo: true })).toMatch(/second image is a photo/);
    expect(P.nextOutfit({ sex: 'male', outfit: 'short' })).toBe('debardeur');
    expect(P.nextOutfit({ sex: 'female', outfit: 'short' })).toBe('brassiere');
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
