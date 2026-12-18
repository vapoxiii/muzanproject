// Lancement : état de la cinématique, minutage, moments de progression (logique pure, sans navigateur).
import { describe, it, expect } from 'vitest';
import { INTRO_KEY, INTRO_VERSION, readIntro, introDue, saveIntro, launchMode } from '../../src/lancement/etat.js';
import { fullTracks, reducedTracks, toKeyframes, TIMING, INTRO_TEXT } from '../../src/lancement/cinematique.js';
import { progressEvents, bannerFor, recordsLine, weekLine, seenStore, WEEK_OK, momentHold, MOMENT_MS } from '../../src/lancement/moments.js';

function fakeLS(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => m.delete(k), m };
}

describe('état de la cinématique', () => {
  it('due au premier lancement, plus après avoir été vue ou passée', () => {
    const ls = fakeLS();
    expect(readIntro(ls)).toBe(null);
    expect(introDue(readIntro(ls))).toBe(true);
    expect(saveIntro('passee', ls, 123)).toBe(true);
    expect(readIntro(ls)).toEqual({ etat: 'passee', v: INTRO_VERSION, t: 123 });
    expect(introDue(readIntro(ls))).toBe(false);
    saveIntro('vue', ls);
    expect(introDue(readIntro(ls))).toBe(false);
  });
  it('un échec n’est pas retenu ; une valeur abîmée ou une ancienne version la rend due', () => {
    const ls = fakeLS();
    expect(saveIntro('echec', ls)).toBe(false);
    expect(ls.m.has(INTRO_KEY)).toBe(false);
    expect(introDue(readIntro(fakeLS({ [INTRO_KEY]: '{pas du json' })))).toBe(true);
    expect(introDue({ etat: 'vue', v: INTRO_VERSION - 1 })).toBe(true);
    expect(introDue({ etat: 'autre', v: INTRO_VERSION })).toBe(true);
  });
  it('les quatre modes de lancement', () => {
    expect(launchMode({ due: true, reduced: false })).toBe('cinematique');
    expect(launchMode({ due: true, reduced: true })).toBe('cinematique-reduite');
    expect(launchMode({ due: false, reduced: false })).toBe('arrivee');
    expect(launchMode({ due: false, reduced: true })).toBe('arrivee-reduite');
  });
});

describe('minutage de la cinématique', () => {
  for (const [name, tracks, T] of [['complète', fullTracks(), TIMING.full], ['mouvement réduit', reducedTracks(), TIMING.reduced]]) {
    it(`${name} : de 6 à 10 s, images clés en ordre, opacités et transformations seulement`, () => {
      expect(T.END).toBeGreaterThanOrEqual(6000);
      expect(T.END).toBeLessThanOrEqual(10000);
      expect(T.REVEAL).toBeLessThan(T.END);
      for (const [sel, frames] of tracks) {
        const k = toKeyframes(frames, T.END);
        expect(k[0].offset).toBe(0);
        expect(k[k.length - 1].offset).toBe(1);
        for (let i = 1; i < k.length; i++) expect(k[i].offset).toBeGreaterThanOrEqual(k[i - 1].offset);
        const props = new Set(k.flatMap((x) => Object.keys(x)).filter((p) => p !== 'offset' && p !== 'easing'));
        for (const p of props) expect(['opacity', 'transform']).toContain(p);
        // chaque image clé donne toutes les propriétés de sa piste
        for (const x of k) for (const p of props) expect(x).toHaveProperty(p);
        expect(sel === null || typeof sel === 'string').toBe(true);
      }
      // le voile disparaît à la fin
      const veil = tracks.find(([sel]) => sel === null)[1];
      expect(veil[veil.length - 1].opacity).toBe(0);
    });
  }
  it('mouvement réduit : aucune transformation', () => {
    expect(reducedTracks().some(([, f]) => f.some((x) => 'transform' in x))).toBe(false);
  });
  it('les trois phrases', () => {
    expect(INTRO_TEXT).toEqual(['Chaque jour, la même route.', 'La même salle.', 'Mais toi, tu changes.']);
  });
  it('images clés : l’état tenu avant la première et après la dernière', () => {
    expect(toKeyframes([{ t: 500, opacity: 0, e: 'ease' }, { t: 1000, opacity: 1 }], 2000)).toEqual([
      { opacity: 0, offset: 0 }, { opacity: 0, offset: 0.25, easing: 'ease' }, { opacity: 1, offset: 0.5 }, { opacity: 1, offset: 1 },
    ]);
  });
});

describe('moments de progression', () => {
  const lvlOf = (xp) => Math.floor(Math.sqrt(Math.max(0, xp) / 25)) + 1;
  const RANKS = [['E', 0], ['D', 400], ['C', 1500], ['B', 4500]];
  const rank = (xp) => { let i = 0; RANKS.forEach((r, j) => { if (xp >= r[1]) i = j; }); return { i, k: RANKS[i][0] }; };
  const K = 'fitweek:2026-W43';

  it('niveau, rang, semaine validée : seulement quand ils changent pour de vrai', () => {
    expect(progressEvents(null, { xp: 10, k: K, sc: 10 }, { lvlOf, rank })).toEqual([]);
    expect(progressEvents({ xp: 100, k: K, sc: 10 }, { xp: 130, k: K, sc: 20 }, { lvlOf, rank })).toEqual([]);
    const ev = progressEvents({ xp: 1490, k: K, sc: 55 }, { xp: 1530, k: K, sc: 66 }, { lvlOf, rank });
    expect(ev.map((e) => e.key)).toEqual(['rang:C', 'semaine:' + K]);
    expect(progressEvents({ xp: 2000, k: K, sc: 40 }, { xp: 2030, k: K, sc: 40 }, { lvlOf, rank }).map((e) => e.key)).toEqual(['niveau:10']);
    // XP qui baisse (une coche retirée) : rien ; semaine qui change pendant que l'app est ouverte : rien
    expect(progressEvents({ xp: 2030, k: K, sc: 70 }, { xp: 2000, k: K, sc: 50 }, { lvlOf, rank })).toEqual([]);
    expect(progressEvents({ xp: 100, k: 'fitweek:2026-W42', sc: 50 }, { xp: 100, k: K, sc: 70 }, { lvlOf, rank })).toEqual([]);
    expect(WEEK_OK).toBe(60);
  });
  it('une seule fois : les moments déjà vus sont écartés, et retenus sur le téléphone', () => {
    const ls = fakeLS();
    const seen = seenStore(ls);
    seen.add('semaine:' + K);
    const again = seenStore(ls);
    expect(again.has('semaine:' + K)).toBe(true);
    expect(progressEvents({ xp: 1490, k: K, sc: 55 }, { xp: 1530, k: K, sc: 66 }, { lvlOf, rank, seen: again }).map((e) => e.key)).toEqual(['rang:C']);
    for (let i = 0; i < 200; i++) again.add('niveau:' + i);
    expect(seenStore(ls).list().length).toBe(120);
  });
  it('le bandeau : le plus fort en titre, le reste dessous, avec les XP', () => {
    const b = bannerFor([{ type: 'niveau', key: 'niveau:10', to: 10 }, { type: 'semaine', key: 'semaine:' + K }],
      { gain: 30, streak: 3 });
    expect(b).toMatchObject({ kind: 'semaine', title: 'Semaine validée', sub: 'Série de 3 semaines · niveau 10 · +30 XP' });
    expect(b.keys).toEqual(['semaine:' + K, 'niveau:10']);
    const r = bannerFor([{ type: 'rang', key: 'rang:B', to: 'B' }], { gain: 55, rankTitle: () => 'Aguerri', rankTier: () => 'c' });
    expect(r).toMatchObject({ kind: 'rang', title: 'Rang B atteint', sub: 'Aguerri · +55 XP', rank: 'B', tier: 'c' });
    expect(bannerFor([{ type: 'niveau', key: 'niveau:4', to: 4 }], { gain: 0 })).toMatchObject({ title: 'Niveau 4 atteint', sub: '' });
    expect(bannerFor([], {})).toBe(null);
    expect(bannerFor([{ type: 'semaine', key: 's' }], { streak: 1 }).sub).toBe('Ta série commence');
  });
  it('les lignes de l’écran « Séance validée »', () => {
    expect(recordsLine([])).toBe(null);
    expect(recordsLine([{ n: 'Squat', txt: '100 kg × 8' }])).toEqual({ title: 'Record', text: 'Squat · 100 kg × 8' });
    expect(recordsLine([{ n: 'Squat', txt: 'a' }, { n: 'RDL', txt: 'b' }, { n: 'Leg curl', txt: 'c' }])).toEqual({ title: '3 records', text: 'Squat, RDL…' });
    expect(weekLine(4)).toEqual({ title: 'Semaine validée', text: 'Série de 4 semaines' });
  });
});

// Chantier 2, lot 1 (R4) : « Séance validée » reste affiché le temps le plus long de ce qu'il montre
describe('durée de « Séance validée »', () => {
  it('séance classique : 3,8 s ; une ligne de plus (record ou semaine) : 4,7 s ; les deux : 5,6 s', () => {
    expect(momentHold()).toBe(3800);
    expect(momentHold({ lines: 0 })).toBe(3800);
    expect(momentHold({ lines: 1 })).toBe(4700);
    expect(momentHold({ lines: 2 })).toBe(5600);
  });
  it('avec Partager : jamais moins de 6,5 s, même avec des lignes (la régression du chantier 1)', () => {
    expect(momentHold({ share: true })).toBe(MOMENT_MS.share);
    expect(momentHold({ lines: 1, share: true })).toBe(6500);
    expect(momentHold({ lines: 2, share: true })).toBe(6500);
  });
  it('le plus long l’emporte, quel que soit l’élément', () => {
    for (let lines = 0; lines <= 6; lines++) for (const share of [false, true]) {
      const t = momentHold({ lines, share });
      expect(t).toBeGreaterThanOrEqual(MOMENT_MS.base + MOMENT_MS.line * lines);
      if (share) expect(t).toBeGreaterThanOrEqual(MOMENT_MS.share);
      expect(t).toBe(Math.max(MOMENT_MS.base + MOMENT_MS.line * lines, share ? MOMENT_MS.share : 0));
    }
    expect(momentHold({ lines: 5, share: true })).toBe(8300);          // beaucoup à lire : plus que Partager
  });
  it('une valeur absurde ne raccourcit rien', () => {
    expect(momentHold({ lines: -3 })).toBe(3800);
    expect(momentHold({ lines: -3, share: true })).toBe(6500);
  });
});
