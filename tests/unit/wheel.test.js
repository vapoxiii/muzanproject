import { describe, it, expect } from 'vitest';
import { WHEEL_PARTS, polar, sectorPath, partAt, wheelLayout } from '../../src/home/wheel.js';

describe('roue de l’accueil', () => {
  it('cinq parts, ce qui n’est pas dans la barre du bas : Sports en haut, Course à droite, Mon univers à gauche', () => {
    expect(WHEEL_PARTS.map((p) => p.k)).toEqual(['sports', 'course', 'body', 'social', 'univers']);
    expect(WHEEL_PARTS.map((p) => p.n)).toEqual(['Sports', 'Course', 'Corps', 'Social', 'Mon univers']);
    const at = (k) => WHEEL_PARTS.find((p) => p.k === k).a;
    expect(at('sports')).toBe(90);
    expect(Math.cos(at('course') * Math.PI / 180)).toBeGreaterThan(0);
    expect(Math.cos(at('univers') * Math.PI / 180)).toBeLessThan(0);
    // une part tous les 72°
    const a = WHEEL_PARTS.map((p) => (p.a + 360) % 360).sort((x, y) => x - y);
    a.forEach((v, i) => { if (i) expect(v - a[i - 1]).toBe(72); });
    expect(a[0] + 360 - a[a.length - 1]).toBe(72);
  });

  it('la part sous le doigt : par l’angle, rien sur le personnage ni loin de l’anneau', () => {
    const k = (dx, dy) => (partAt(dx, dy, 70, 180) || {}).k || null;
    expect(k(0, 120)).toBe('sports');            // au-dessus du centre
    expect(k(120, 40)).toBe('course');           // à droite, un peu haut
    expect(k(70, -100)).toBe('body');            // en bas à droite
    expect(k(-70, -100)).toBe('social');         // en bas à gauche
    expect(k(-120, 40)).toBe('univers');         // à gauche, un peu haut
    expect(['body', 'social']).toContain(k(0, -150));   // pile entre deux parts : l'une des deux, pas de trou
    expect(k(2, -150)).toBe('body');             // un peu à droite : la plus proche
    expect(k(20, 20)).toBe(null);                // sur le personnage du centre
    expect(k(0, 205)).toBe('sports');            // juste au-delà du bord : encore accepté
    expect(k(0, 260)).toBe(null);                // trop loin
  });

  it('géométrie : points et parts d’anneau', () => {
    const [x, y] = polar(10, 90);
    expect(x).toBeCloseTo(0); expect(y).toBeCloseTo(-10);    // en haut de l'écran : y négatif
    const d = sectorPath(70, 180, 61.5, 118.5);
    expect(d).toMatch(/^M[\d.,-]+ A180,180 0 0 0 [\d.,-]+ L[\d.,-]+ A70,70 0 0 1 [\d.,-]+ Z$/);
  });

  it('taille et place : tient dans l’écran, centrée sur le buste, le titre au-dessus', () => {
    for (const [w, h] of [[320, 568], [360, 640], [390, 844], [430, 932], [520, 1100]]) {
      const L = wheelLayout(w, h);
      expect(L.d).toBeLessThanOrEqual(Math.max(240, Math.min(w - 24, 380)));
      expect(L.cx).toBe(Math.round(w / 2));
      expect(L.cy - L.r1).toBeGreaterThanOrEqual(70);          // place du titre « Où on va ? »
      expect(L.cy + L.r1).toBeLessThanOrEqual(h - 20);
      expect(L.r0).toBeGreaterThan(40);                        // le personnage reste visible au centre
    }
  });
});
