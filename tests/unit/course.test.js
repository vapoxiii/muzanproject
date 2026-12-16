// Course à pied : tracé GPS, splits, records, fiche enregistrée.
import { describe, it, expect } from 'vitest';
import { dist, encodePath, decodePath, encodeInts, decodeInts, svgPath } from '../../src/run/geo.js';
import { blankTrack, startTrack, pauseTrack, resumeTrack, finishTrack, addFix, liveStats, kmCrossed, elapsedMs, P } from '../../src/run/track.js';
import { splits, bestEfforts, packRun, unpackPath, fromRoute, runKcal, gainSeries, smoothFixes } from '../../src/run/stats.js';
import { records, newRecords, weekTotals, dayKcal, dayKey, weeksDist } from '../../src/run/history.js';
import { fmtKm, fmtDur, fmtPace, sayPace, sayDur, runTitle } from '../../src/run/format.js';

const BASE = { lat: 45.0, lng: 4.0 };
const M_PER_DEG = 111195;            // un degré de latitude
// Générateur pseudo-aléatoire reproductible
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

// Course en ligne droite vers le nord : un point par seconde ; speeds[i] = vitesse (m/s) de la seconde i.
// bruit : écart aléatoire (m) ajouté à chaque mesure. alt(dist) : altitude.
// corr : bruit corrélé d'une seconde à l'autre (comme un vrai GPS), sinon indépendant (pire cas)
function route(speeds, { t0 = 1_766_000_000_000, noise = 0, corr = false, acc = 5, seed = 1, alt = () => 100, startAt = 0 } = {}) {
  const r = rng(seed), out = [];
  let d = startAt, c1 = 0, c2 = 0;
  for (let i = 0; i <= speeds.length; i++) {
    if (corr) { c1 = c1 * 0.9 + (r() - 0.5) * noise; c2 = c2 * 0.9 + (r() - 0.5) * noise; }
    const n1 = corr ? c1 : (r() - 0.5) * 2 * noise, n2 = corr ? c2 : (r() - 0.5) * 2 * noise;
    out.push({ t: t0 + i * 1000, lat: BASE.lat + (d + n1) / M_PER_DEG, lng: BASE.lng + n2 / (M_PER_DEG * Math.cos(BASE.lat * Math.PI / 180)), acc, alt: alt(d), d });
    if (i < speeds.length) d += speeds[i];
  }
  return out;
}
function record(fixes, { sp = 'course' } = {}) {
  const st = blankTrack(sp);
  startTrack(st, fixes[0].t);
  for (const f of fixes) addFix(st, f);
  finishTrack(st, fixes[fixes.length - 1].t);
  return st;
}
// distance finale (bilan : mesures lissées sans retard)
const finalDist = (st) => { const p = smoothFixes(st.fx); return p[p.length - 1][P.d]; };

describe('géométrie', () => {
  it('mesure la distance', () => {
    expect(dist(BASE, { lat: BASE.lat + 1, lng: BASE.lng })).toBeGreaterThan(111000);
    expect(dist(BASE, { lat: BASE.lat + 1, lng: BASE.lng })).toBeLessThan(111400);
    expect(dist(BASE, BASE)).toBe(0);
  });
  it('encode et relit un tracé et des entiers', () => {
    const pts = [{ lat: 43.29651, lng: 5.36978 }, { lat: 43.29702, lng: 5.37012 }, { lat: -33.8, lng: -151.2 }];
    const back = decodePath(encodePath(pts));
    back.forEach((p, i) => { expect(p.lat).toBeCloseTo(pts[i].lat, 5); expect(p.lng).toBeCloseTo(pts[i].lng, 5); });
    const ints = [0, 4, 9, -3, 3600, 7200, 7199, 12];
    expect(decodeInts(encodeInts(ints))).toEqual(ints);
    expect(decodeInts('')).toEqual([]);
  });
  it('dessine un tracé dans un cadre, tronçons séparés', () => {
    const pts = route(new Array(60).fill(4)).map((p) => ({ lat: p.lat, lng: p.lng }));
    const { d, start, end } = svgPath(pts, 100, 100, { segs: [30] });
    expect(d.startsWith('M')).toBe(true);
    expect((d.match(/M/g) || []).length).toBe(2);
    expect(start[1]).toBeGreaterThan(end[1]);       // vers le nord : on monte dans le dessin
  });
});

describe('enregistrement', () => {
  it('compte la distance et le temps sans gonfler le bruit', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const st = record(route(new Array(250).fill(4), { noise: 4, corr: true, seed }));   // 1 km en 250 s
      expect(Math.abs(st.dist - 1000)).toBeLessThan(30);          // en direct (filtre, un peu en retard)
      expect(Math.abs(finalDist(st) - 1000)).toBeLessThan(25);    // bilan
      expect(st.mov / 1000).toBeGreaterThan(240);
      expect(elapsedMs(st, 0) / 1000).toBe(250);
    }
    // pire cas : ±4 m tirés au hasard à chaque seconde
    const st = record(route(new Array(250).fill(4), { noise: 4 }));
    expect(finalDist(st)).toBeGreaterThan(985);
    expect(finalDist(st)).toBeLessThan(1040);
    // sans bruit : le bilan tombe juste (pas de retard du filtre)
    expect(Math.abs(finalDist(record(route(new Array(250).fill(4)))) - 1000)).toBeLessThan(1);
  });
  it('ignore les points imprécis et les sauts', () => {
    const fixes = route(new Array(100).fill(4));
    fixes[40] = { ...fixes[40], acc: 80 };
    fixes[60] = { ...fixes[60], lat: fixes[60].lat + 500 / M_PER_DEG };   // 500 m de travers en une seconde
    const st = blankTrack();
    startTrack(st, fixes[0].t);
    const res = fixes.map((f) => addFix(st, f));
    expect(res[40]).toBe('acc');
    expect(res[60]).toBe('jump');
    expect(st.dist).toBeGreaterThan(390);
    expect(st.dist).toBeLessThan(410);
  });
  it('à l’arrêt (feu rouge), la distance ne bouge presque pas et le temps en mouvement s’arrête', () => {
    const speeds = [...new Array(100).fill(4), ...new Array(60).fill(0), ...new Array(100).fill(4)];
    const st = record(route(speeds, { noise: 3, seed: 7 }));
    expect(st.dist).toBeGreaterThan(780);
    expect(st.dist).toBeLessThan(830);
    expect(st.mov / 1000).toBeLessThan(225);
    expect(st.mov / 1000).toBeGreaterThan(195);
  });
  it('une pause coupe le tracé : ni distance ni temps pendant la pause', () => {
    const a = route(new Array(100).fill(4));
    const b = route(new Array(100).fill(4), { t0: a[a.length - 1].t + 120000, startAt: 400 + 300 });   // 300 m faits en pause
    const st = blankTrack();
    startTrack(st, a[0].t);
    a.forEach((f) => addFix(st, f));
    pauseTrack(st, a[a.length - 1].t);
    expect(addFix(st, b[0])).toBe('idle');
    resumeTrack(st, b[0].t);
    b.forEach((f) => addFix(st, f));
    finishTrack(st, b[b.length - 1].t);
    expect(st.dist).toBeGreaterThan(770);
    expect(Math.abs(finalDist(st) - 800)).toBeLessThan(2);
    expect(new Set(st.fx.map((f) => f[5])).size).toBe(2);
    expect(elapsedMs(st, 0) / 1000).toBe(200);
    expect(new Set(st.pts.map((p) => p[P.s])).size).toBe(2);
  });
  it('un trou de signal sans pause (écran verrouillé) est relié en ligne droite', () => {
    const fixes = route(new Array(200).fill(4));
    const holed = fixes.filter((f, i) => i < 50 || i > 110);
    const st = record(holed);
    expect(st.gaps).toBe(1);
    expect(st.dist).toBeGreaterThan(790);
    expect(st.mov / 1000).toBeGreaterThan(190);
  });
  it('donne l’allure du moment et l’allure moyenne', () => {
    const fixes = route([...new Array(120).fill(4), ...new Array(60).fill(2.5)]);
    const st = blankTrack();
    startTrack(st, fixes[0].t);
    fixes.forEach((f) => addFix(st, f));
    const live = liveStats(st, fixes[fixes.length - 1].t);
    expect(live.pace).toBeGreaterThan(380);      // 2,5 m/s ≈ 6:40 /km
    expect(live.pace).toBeLessThan(420);
    expect(live.avgPace).toBeGreaterThan(260);
    expect(live.avgPace).toBeLessThan(320);
    expect(live.elapsed).toBe(180);
  });
  it('annonce chaque kilomètre une seule fois', () => {
    const st = blankTrack();
    st.dist = 990; expect(kmCrossed(st)).toBe(0);
    st.dist = 1003; expect(kmCrossed(st)).toBe(1);
    st.dist = 1500; expect(kmCrossed(st)).toBe(0);
    st.dist = 2100; expect(kmCrossed(st)).toBe(2);
  });
  it('se sauvegarde et repart (JSON)', () => {
    const fixes = route(new Array(100).fill(4));
    const st = blankTrack();
    startTrack(st, fixes[0].t);
    fixes.slice(0, 50).forEach((f) => addFix(st, f));
    const again = JSON.parse(JSON.stringify(st));
    fixes.slice(50).forEach((f) => addFix(again, f));
    expect(again.dist).toBeGreaterThan(390);
  });
});

describe('bilan', () => {
  // 5,3 km : 1er km à 5:00, 2e à 4:00, le reste à 5:00 ; une côte de 40 m au 3e km
  const speeds = [...new Array(300).fill(1000 / 300), ...new Array(240).fill(1000 / 240), ...new Array(990).fill(1000 / 300)];
  const hill = (d) => (d < 2000 ? 100 : d < 3000 ? 100 + (d - 2000) * 0.04 : 140);
  const st = record(route(speeds, { alt: hill }));
  const pts = smoothFixes(st.fx);
  it('découpe en kilomètres', () => {
    const sp = splits(pts);
    expect(sp.length).toBe(6);
    expect(Math.abs(sp[0][1] - 300)).toBeLessThanOrEqual(3);
    expect(Math.abs(sp[1][1] - 240)).toBeLessThanOrEqual(3);
    expect(sp[2][2]).toBeGreaterThanOrEqual(36);
    expect(sp[5][0]).toBeGreaterThan(250);         // dernier morceau partiel (≈ 300 m)
    expect(sp[5][0]).toBeLessThan(350);
  });
  it('trouve les meilleurs efforts (sans gain artificiel au bout du tracé)', () => {
    const b = bestEfforts(pts);
    expect(Math.abs(b['1k'] - 240)).toBeLessThanOrEqual(1);
    const flat = bestEfforts(smoothFixes(record(route(new Array(800).fill(4))).fx));
    expect(flat['1k']).toBe(250);
    expect(b['5k']).toBeGreaterThan(1420);
    expect(b['5k']).toBeLessThan(1460);
    expect(b['10k']).toBeUndefined();
  });
  it('mesure le dénivelé sans compter le bruit', () => {
    const flat = record(route(new Array(300).fill(4), { alt: () => 100 + (Math.random() - 0.5) * 4 }));
    const g = gainSeries(smoothFixes(flat.fx));
    expect(g[g.length - 1]).toBeLessThan(6);
  });
  it('estime les calories (course nette, marche plus légère)', () => {
    expect(runKcal({ dist: 10000, mov: 3000 }, 70)).toBe(700);
    expect(runKcal({ dist: 5000, mov: 3600 }, 70)).toBe(190);
    expect(runKcal({ dist: 10000, mov: 3000, gain: 200 }, 70)).toBe(770);
  });
  it('produit une fiche compacte qui se relit', () => {
    const run = packRun(st, { id: 'x1', weight: 70, name: 'Course du soir' });
    expect(run.id).toBe('x1');
    expect(run.dist).toBeGreaterThan(5250);
    expect(run.splits.length).toBe(6);
    expect(run.best['1k']).toBeGreaterThan(230);
    expect(JSON.stringify(run).length).toBeLessThan(20000);
    const { pts } = unpackPath(run);
    expect(pts.length).toBeGreaterThan(500);
    expect(pts[0].t).toBe(run.start);
    expect(pts[pts.length - 1].alt).toBe(140);
    let d = 0; for (let i = 1; i < pts.length; i++) d += dist(pts[i - 1], pts[i]);
    expect(Math.abs(d - run.dist) / run.dist).toBeLessThan(0.01);
  });
  it('reprend un tracé de montre', () => {
    const r = route(new Array(400).fill(3)).map((f) => ({ lat: f.lat, lng: f.lng, t: f.t, alt: f.alt }));
    const pts = fromRoute(r);
    expect(pts[pts.length - 1][P.d]).toBeGreaterThan(1190);
    expect(bestEfforts(pts)['1k']).toBeGreaterThan(330);
  });
});

describe('historique', () => {
  const day = (s) => new Date(s).getTime();
  const runs = [
    { id: 'a', start: day('2026-12-14T08:00:00'), dist: 5000, mov: 1600, kcal: 350, sp: 'course', best: { '1k': 300, '5k': 1600 } },
    { id: 'b', start: day('2026-12-16T18:30:00'), dist: 10200, mov: 3300, kcal: 710, sp: 'course', best: { '1k': 290, '5k': 1580, '10k': 3250 } },
    { id: 'c', start: day('2026-12-16T07:00:00'), dist: 3000, mov: 1500, kcal: 120, sp: 'marche', best: { '1k': 480 } },
    { id: 'd', start: day('2026-12-07T18:00:00'), dist: 8000, mov: 2700, kcal: 560, sp: 'course', best: { '1k': 305, '5k': 1650 } },
  ];
  it('tient les records', () => {
    const r = records(runs);
    expect(r['1k']).toMatchObject({ t: 290, id: 'b' });
    expect(r['5k'].id).toBe('b');
    expect(r.longest.id).toBe('b');
    expect(newRecords(runs[1], runs)).toEqual(['1k', '5k', '10k', 'longest']);
    expect(newRecords(runs[0], runs)).toEqual([]);
  });
  it('fait les totaux de la semaine et des semaines passées', () => {
    const w = weekTotals(runs, day('2026-12-17T12:00:00'));
    expect(w).toEqual({ n: 3, dist: 18200, mov: 6400 });
    const ws = weeksDist(runs, day('2026-12-17T12:00:00'), 3);
    expect(ws.map((x) => x.dist)).toEqual([0, 8000, 18200]);
  });
  it('additionne les calories d’un jour par sport', () => {
    expect(dayKey(day('2026-12-16T07:00:00'))).toBe('2026-12-16');
    expect(dayKcal(runs, '2026-12-16')).toEqual({ course: 710, marche: 120 });
  });
});

describe('affichage', () => {
  it('formate à la française', () => {
    expect(fmtKm(5234)).toBe('5,23');
    expect(fmtDur(3753)).toBe('1:02:33');
    expect(fmtDur(332)).toBe('5:32');
    expect(fmtPace(332)).toBe('5:32');
    expect(fmtPace(null)).toBe('–:–');
    expect(sayPace(332)).toBe('5 minutes 32');
    expect(sayDur(1000)).toBe('16 minutes 40 secondes');
    expect(runTitle(new Date('2026-12-16T18:30:00').getTime())).toBe('Course du soir');
  });
});

describe('carte', () => {
  it('redessine le fond OpenFreeMap aux couleurs du thème sombre', async () => {
    const { recolor } = await import('../../src/run/map.js');
    const style = { version: 8, layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#fff' } },
      { id: 'water', type: 'fill', 'source-layer': 'water', paint: { 'fill-color': { stops: [[0, '#cde'], [10, '#bcd']] } } },
      { id: 'park', type: 'fill', 'source-layer': 'park', paint: { 'fill-color': '#dfd', 'fill-outline-color': '#cec' } },
      { id: 'building', type: 'fill', 'source-layer': 'building', paint: { 'fill-color': '#eee' } },
      { id: 'highway_motorway_inner', type: 'line', 'source-layer': 'transportation', paint: { 'line-color': '#fff' } },
      { id: 'highway_path', type: 'line', 'source-layer': 'transportation', paint: { 'line-color': '#fff', 'line-dasharray': [2, 2] } },
      { id: 'waterway', type: 'line', 'source-layer': 'waterway', paint: { 'line-color': '#acd' } },
      { id: 'place_label', type: 'symbol', 'source-layer': 'place', layout: { 'text-field': '{name}' }, paint: { 'text-color': '#333' } },
      { id: 'poi', type: 'symbol', 'source-layer': 'poi', layout: { 'icon-image': 'x' } },
      { id: 'building-3d', type: 'fill-extrusion', 'source-layer': 'building', paint: {} },
    ] };
    const before = JSON.stringify(style);
    const d = recolor(style, true);
    expect(JSON.stringify(style)).toBe(before);                      // l'original n'est pas touché
    const L = Object.fromEntries(d.layers.map((l) => [l.id, l.paint]));
    expect(L.background['background-color']).toBe('#1B1923');
    expect(L.water['fill-color']).toBe('#13202B');
    expect(L.park['fill-color']).toBe('#1B2420');
    expect(L.park['fill-outline-color']).toBe('#1B2420');
    expect(L.building['fill-color']).toBe('#25222E');
    expect(L.highway_motorway_inner['line-color']).toBe('#4C4759');
    expect(L.highway_path['line-color']).toBe('#3C3748');
    expect(L.highway_path['line-dasharray']).toEqual([2, 2]);
    expect(L.waterway['line-color']).toBe('#1B2C3A');
    expect(L.place_label['text-color']).toBe('#A49DB5');
    expect(L.poi['icon-opacity']).toBe(0.5);
    expect(L['building-3d']['fill-extrusion-color']).toBe('#2A2733');
    const l = recolor(style, false);
    expect(l.layers[0].paint['background-color']).toBe('#F3F0F8');
    expect(l.layers[1].paint['fill-color']).toEqual({ stops: [[0, '#cde'], [10, '#bcd']] });
  });
});
