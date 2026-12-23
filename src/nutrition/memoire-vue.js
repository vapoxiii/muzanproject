// « Ce que je sais » : la mémoire alimentaire de Ren, à consulter, corriger et effacer (lot 5 bis).
// Quatre parties : mes préférences alimentaires, mes habitudes (avec ce qui est seulement observé dans le journal),
// mes aliments habituels, mes aliments disponibles. Chaque ligne se corrige ou s'oublie d'un geste ; « Tout
// effacer » demande confirmation. Les calculs sont dans memoire.js et conseil.js ; ctx est celui de parler.js.

import * as M from './memoire.js';
import * as C from './conseil.js';
import { esc, el, ICON, openLayer, ask, toast } from '../training/ui/dom.js';
import { askChoice, askNumber } from '../training/ui/dialogs.js';

const fr = (t) => String(t).replace(/ ([?:!;»])/g, '\u00a0$1').replace(/« /g, '«\u00a0').replace(/(\d) (g|kcal|min)\b/g, '$1\u00a0$2');
const X_IC = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const GOUT = [{ value: 'aime', label: 'J’aime' }, { value: 'aimepas', label: 'Je n’aime pas' }, { value: 'evite', label: 'J’évite', note: 'Jamais proposé' }];
const KIND = { aime: 'J’aime', plat: 'Plat préféré', aimepas: 'Je n’aime pas', evite: 'J’évite', regime: 'Régime', cuisine: 'Cuisine', habitude: 'Habitude',
  repas: 'Souvent', temps: 'En cuisine', equipement: 'Équipement' };
const CHIP = { confirme: 'g', temporaire: 'g', habituel: 'g', estime: 'o', expire: 'r', epuise: 'r' };

export function openMemoire(ctx, { coach = { name: 'Ren' }, onChange = () => {} } = {}) {
  const now = () => (ctx.now ? ctx.now() : Date.now());
  const get = () => (ctx.memo ? ctx.memo() : M.vide());
  const node = el(`<div class="pe rmem">
    <div class="pe-top"><button type="button" class="pe-back" data-m="close">${ICON.back}<span>${esc(coach.name)}</span></button><span class="pe-tt">Ce que je sais</span><span class="rch-sp" aria-hidden="true"></span></div>
    <div class="pe-body rmem-body"></div></div>`);
  const body = node.querySelector('.rmem-body');
  const close = openLayer(node, { sheet: false, label: 'Ce que ' + coach.name + ' sait de toi' });
  const save = (m) => { if (ctx.setMemo) ctx.setMemo(m); onChange(); draw(); };

  const row = (k, v, acts, cls = '') => `<div class="rmem-row${cls}"><span class="rmem-k">${esc(k)}</span><span class="rmem-v">${v}</span><span class="rmem-a">${acts}</span></div>`;
  const forget = (id, n) => `<button type="button" class="rmem-x" data-m="del" data-id="${esc(id)}" aria-label="${esc('Oublier : ' + n)}">${X_IC}</button>`;
  const btn = (m, id, label, aria) => `<button type="button" class="rmem-b" data-m="${m}" data-id="${esc(id)}"${aria ? ` aria-label="${esc(aria)}"` : ''}>${esc(label)}</button>`;
  const section = (title, inner, empty) => `<section class="rmem-s"><h2 class="pe-lab">${esc(title)}</h2>${inner || `<p class="rmem-none">${esc(fr(empty))}</p>`}</section>`;

  function html() {
    const m = get(), t = now(), day = ctx.day ? ctx.day() : { foodlib: [] };
    const ordre = (a, b) => String(a.n).localeCompare(String(b.n), 'fr');
    // préférences
    const gouts = ['aime', 'plat', 'aimepas', 'evite'].flatMap((k) => M.faitsDe(m, k).sort(ordre));
    const prefs = [...gouts.map((f) => row(KIND[f.k], esc(f.n), (f.k === 'plat' ? '' : btn('fix', f.id, 'Corriger', 'Corriger : ' + f.n)) + forget(f.id, f.n), f.k === 'evite' ? ' warn' : '')),
      ...M.faitsDe(m, 'regime', 'cuisine').map((f) => row(KIND[f.k], esc(M.texteFait(f)), forget(f.id, M.texteFait(f))))].join('');
    // habitudes : ce qui a été dit, puis ce qui est seulement observé
    const tm = M.fait(m, 't');
    const habs = [
      tm ? row(KIND.temps, esc(fr(M.texteFait(tm))), btn('temps', 't', 'Changer', 'Changer le temps de cuisine') + forget('t', 'temps de cuisine')) : '',
      ...M.faitsDe(m, 'habitude', 'repas', 'equipement').map((f) => row(KIND[f.k], esc(fr(M.texteFait(f))), forget(f.id, M.texteFait(f)))),
    ].join('');
    let obs = '';
    try {
      const tr = C.tendances({ foodlog: day.foodlog || {}, foodlib: day.foodlib || [], dayact: day.dayact || {}, calbase: day.calbase, protGoal: day.protGoal, memo: m, now: t });
      obs = tr.map((x) => `<div class="rmem-obs"><p>${esc(fr(x.texte))}</p><span class="rmem-a">${x.action && x.action.fait ? btn('tok', x.cle, 'Retenir') : ''}${btn('tno', x.cle, 'Ignorer')}</span></div>`).join('');
    } catch (e) { obs = ''; }
    // chez soi
    const chez = M.chezSoi(m, day.foodlib || [], t);
    const label = (x) => M.etiquette(x.d, x.statut, t);
    const stockRow = (x) => {
      const dispo = M.DISPONIBLE.has(x.statut);
      const acts = (dispo ? btn('fini', x.d.id, 'Épuisé', 'Épuisé : ' + x.d.n) : btn('chez', x.d.id, 'J’en ai', 'J’en ai : ' + x.d.n)) +
        (!x.food && !x.d.fid && ctx.create ? btn('create', x.d.id, 'Créer', 'Créer l’aliment ' + x.d.n) : '') + forget(x.d.id, x.d.n);
      return row(x.d.n, `<span class="rmem-st ${CHIP[x.statut]}">${esc(label(x))}</span>${!x.food && !x.d.fid ? '<span class="rmem-nv">Pas dans tes aliments : sans valeurs</span>' : ''}`, acts, ' stock');
    };
    const usuels = chez.filter((x) => x.d.hab).sort((a, b) => ordre(a.d, b.d)).map(stockRow).join('');
    const frigo = ctx.frigo ? ctx.frigo() : null;
    const pins = frigo && frigo.pin ? Object.keys(frigo.pin).map((id) => (day.foodlib || []).find((f) => f.id === id)).filter((f) => f && !f.old && !chez.some((x) => x.food && x.food.id === f.id)) : [];
    const pinLine = pins.length ? `<p class="rmem-note">Rangés par toi dans le frigo : ${esc(pins.map((f) => M.nomBas(f.n)).join(', '))}. ${esc(coach.name)} les compte chez toi, sauf si tu les dis épuisés.</p>` : '';
    const dispos = chez.filter((x) => !x.d.hab).sort((a, b) => (M.DISPONIBLE.has(b.statut) - M.DISPONIBLE.has(a.statut)) || ordre(a.d, b.d)).map(stockRow).join('');
    const n = m.faits.length + m.dispo.length;
    return `<p class="rmem-lead">${esc(fr(coach.name + ' retient seulement ce que tu lui confirmes. Ce qu’il voit dans ton journal reste une observation tant que tu ne la confirmes pas.'))}</p>` +
      section('Mes préférences alimentaires', prefs, 'Dis à ' + coach.name + ' ce que tu aimes ou pas, par exemple « j’aime le poulet, je n’aime pas les champignons ».') +
      section('Mes habitudes', habs + (obs ? `<p class="rmem-sub">Observé dans ton journal, pas retenu</p>${obs}` : ''), 'Par exemple « je cuisine rarement plus de 20 minutes » ou « je prends un skyr le matin ».') +
      section('Mes aliments habituels', usuels + pinLine, 'Par exemple « j’ai toujours du riz et des œufs ».') +
      section('Mes aliments disponibles', dispos, 'Par exemple « j’ai du riz, des œufs et du thon chez moi ». Un aliment dit il y a longtemps n’est plus compté.') +
      `<p class="rmem-sync">Enregistré sur ce téléphone, et sur ton compte si tu en as un. Rien n’est envoyé à une IA.</p>` +
      (n ? '<button type="button" class="pe-del" data-m="all">Tout effacer</button>' : '');
  }
  function draw() { body.innerHTML = html(); }

  node.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    const a = b.dataset.m, id = b.dataset.id, t = now();
    if (a === 'close') { close(); return; }
    const m = get();
    if (a === 'del') {
      const f = M.fait(m, id), d = m.dispo.find((x) => x.id === id);
      save(M.oublier(m, [id]));
      toast((f || d) ? `Oublié : ${M.nomBas(f ? (f.k === 'temps' ? 'ton temps de cuisine' : f.n) : d.n)}` : 'Oublié');
      return;
    }
    if (a === 'fix') {
      const f = M.fait(m, id); if (!f) return;
      const v = await askChoice({ title: f.n, options: GOUT, value: f.k, ok: 'Corriger' });
      if (v && v !== f.k) save(M.corriger(get(), id, v, now()));
      return;
    }
    if (a === 'temps') {
      const f = M.fait(m, 't');
      const v = await askNumber({ title: 'Temps de cuisine au plus', value: f ? f.min : 20, min: 5, max: 120, step: 5, unit: 'min' });
      if (v) save(M.changerTemps(get(), v, now()));
      return;
    }
    if (a === 'fini' || a === 'chez') {
      const d = m.dispo.find((x) => x.id === id); if (!d) return;
      save(a === 'fini' ? M.epuiser(m, [{ id }], t) : M.declarer(m, [{ id, n: d.n, ...(d.fid ? { fid: d.fid } : {}), ...(d.hab ? { hab: 1 } : {}) }], t));
      return;
    }
    if (a === 'create') { const d = m.dispo.find((x) => x.id === id); if (d && ctx.create) { close(); ctx.create(d.n); } return; }
    if (a === 'tok' || a === 'tno') {
      const day = ctx.day ? ctx.day() : {};
      const tr = C.tendances({ foodlog: day.foodlog || {}, foodlib: day.foodlib || [], dayact: day.dayact || {}, calbase: day.calbase, protGoal: day.protGoal, memo: m, now: t }).find((x) => x.cle === id);
      let mm = m;
      if (a === 'tok' && tr && tr.action && tr.action.fait) mm = M.retenir(mm, [tr.action.fait], t);
      save(M.repondre(mm, id, a === 'tok' ? 'oui' : 'non', t));
      return;
    }
    if (a === 'all') {
      const ok = await ask({ title: 'Tout effacer ?', text: 'Tes goûts, tes habitudes et ce que tu as chez toi seront oubliés, sur ce téléphone et sur ton compte.', ok: 'Tout effacer', danger: true });
      if (ok) { save(M.vide()); toast('C’est effacé'); }
    }
  });
  draw();
  return close;
}
