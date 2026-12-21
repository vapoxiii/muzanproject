// Fiche « Mon profil » : l'écran (chantier 2, lot 2).
//
// Une fenêtre plein écran au-dessus du Profil, comme les éditeurs : les réponses du profil en groupes,
// puis les objectifs calculés. Chaque ligne ouvre une petite fenêtre pour cette seule donnée ; seule
// elle est enregistrée. Si la modification change les objectifs, « Tes objectifs changent » montre
// l'avant et l'après ; rien ne bouge sans « Mettre à jour ».
//
// ctx (fourni par src/legacy/29-mon-profil.js) :
//   profile() coach() questions() coaches() portrait(id) year() today() weigh() face() cloud()
//   targets(p) valid(p) current() → { protein, base }
//   saveProfile(patch) saveWeight(kg) saveCoach(patch) applyTargets(changes) editBase() adapt()

import { el, esc, openLayer, ask, toast, ICON } from '../training/ui/dom.js';
import { askNumber, askChoice, askText } from '../training/ui/dialogs.js';
import { GROUPS, FIELDS, optionsOf, numberSpec, valueText, summaryText, shortSummary, birthYearEffects, fieldError, targetChanges, recalcChanges } from './fiche.js';

const nf = (n) => Math.round(Number(n)).toLocaleString('fr-FR');

// Ce que la fiche a besoin de lire, en une fois
function view(ctx) {
  return { profile: ctx.profile() || {}, coach: ctx.coach() || {}, questions: ctx.questions(), coaches: ctx.coaches(),
    portrait: ctx.portrait, year: ctx.year(), today: ctx.today(), weigh: ctx.weigh() };
}
export function summary(ctx) { return shortSummary(view(ctx)); }

// La fenêtre d'une ligne ; rend la nouvelle valeur, ou null (annulé, inchangé)
async function pick(id, ctx) {
  const F = FIELDS[id], v = view(ctx), p = v.profile;
  const cur = F.store === 'coach' ? v.coach[id === 'coach' ? 'id' : 'tone'] : id === 'weight' ? (v.weigh ? v.weigh.w : p.weight) : p[id];
  let out = null;
  if (F.kind === 'text') out = await askText({ title: F.title, value: cur || '', max: F.max, placeholder: 'Ton prénom', autocomplete: 'given-name' });
  else if (F.kind === 'choice') out = await askChoice({ title: F.title, text: F.text || '', options: optionsOf(id, v), value: cur });
  else if (F.kind === 'multi') out = await askChoice({ title: F.title, text: F.text || '', options: optionsOf(id, v), value: Array.isArray(cur) ? cur : [], multi: true });
  else {
    const s = numberSpec(id, v.questions, cur);
    const fmt = id === 'birthYear' ? (x) => `${x} · ${v.year - x} ans` : id === 'height' ? (x) => (x / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' m'
      : id === 'weight' ? (x) => x.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' kg' : (x) => String(x);
    out = await askNumber({ title: F.title, text: F.text || '', value: s.value, min: s.min, max: s.max, step: s.step, fmt });
    if (out != null && s.step < 1) out = Math.round(out * 10) / 10;
  }
  if (out == null) return null;
  const same = Array.isArray(out) ? Array.isArray(cur) && out.length === cur.length && out.every((x, i) => x === cur[i]) : out === cur || (cur != null && Number(out) === Number(cur) && F.kind === 'number');
  return same ? null : { value: out };
}

// « Tes objectifs changent » : l'avant et l'après, ligne par ligne ; true si « Mettre à jour »
function proposeTargets(ch, current) {
  return new Promise((resolve) => {
    let answered = false;
    const rows = [['Protéines', ch.protein ? `${nf(ch.protein.from)} → ${nf(ch.protein.to)} g par jour` : `inchangées, ${nf(current.protein)} g par jour`, !!ch.protein],
      ['Base au repos', ch.base ? `${nf(ch.base.from)} → ${nf(ch.base.to)} kcal` : `inchangée, ${nf(current.base)} kcal`, !!ch.base]];
    const node = el(`<div class="sheet tr-sheet tr-ask mp-prop">
      <p class="ask-t">Tes objectifs changent</p><p class="ask-p">Calculés depuis ton profil, avec les mêmes formules qu’au départ.</p>
      <div class="mp-prop-l">${rows.map(([k, t, on]) => `<p class="${on ? 'on' : ''}"><span>${esc(k)}</span><b>${esc(t)}</b></p>`).join('')}</div>
      ${ch.base ? '<p class="ask-p">La nouvelle base remplace celle d’aujourd’hui, ajustements de chaque semaine compris.</p>' : ''}
      <div class="ask-b"><button type="button" class="tr-btn ghost" data-a="0">Garder mes objectifs</button><button type="button" class="tr-btn" data-a="1" data-autofocus>Mettre à jour</button></div></div>`);
    const close = openLayer(node, { onClose: () => { if (!answered) resolve(false); }, label: 'Tes objectifs changent' });
    node.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b) return; answered = true; resolve(b.dataset.a === '1'); close(); });
  });
}

// Enregistre une ligne : la donnée seule, puis les règles (âge), puis la proposition d'objectifs.
// Rend true si quelque chose a été enregistré.
async function save(id, value, ctx) {
  const F = FIELDS[id], before = { ...(ctx.profile() || {}) };
  if (F.store === 'coach') { ctx.saveCoach(id === 'coach' ? { id: value } : { tone: value }); toast(F.done); return true; }
  const extra = {};
  if (id === 'birthYear') {
    const fx = birthYearEffects(before, value, ctx.year(), ctx.valid);
    if (fx.needsParent) {
      if (!await ask({ title: 'Tu as moins de 15 ans : un parent doit être d’accord pour que tu utilises l’app. C’est le cas ?', ok: 'Oui', cancel: 'Non' })) return false;
      extra.parentOk = true;
    }
    if (fx.goalToForme) {
      if (!await ask({ title: 'Avant 18 ans, l’objectif « Perte de gras » n’est pas proposé.', text: 'Ton objectif passera à « Forme ».', ok: 'Enregistrer' })) return false;
      extra.goal = 'forme';
    }
  }
  const after = { ...before, [id]: value, ...extra };
  const bad = fieldError(id, ctx.valid(after));
  if (bad) { toast('À vérifier : ' + bad); return false; }
  if (id === 'weight') ctx.saveWeight(value);
  else ctx.saveProfile({ [id]: value, ...extra });
  if (F.targets) {
    const current = ctx.current();
    const ch = targetChanges({ before, after, current, targets: ctx.targets, valid: ctx.valid });
    if (ch && await proposeTargets(ch, current)) { ctx.applyTargets(ch); toast('Objectifs mis à jour'); return true; }
  }
  toast(F.done);
  return true;
}

// Le choix du coach, seul (ligne « Coach » du Profil)
export async function editCoach(ctx) {
  const r = await pick('coach', ctx);
  if (r) await save('coach', r.value, ctx);
}

// La fiche
export function openMyProfile(ctx) {
  let progNote = false;
  const node = el(`<div class="pe mprof">
    <div class="pe-top"><button type="button" class="pe-back" data-mp="close">${ICON.back}<span>Profil</span></button><span class="pe-tt">Mon profil</span><span class="mp-sp" aria-hidden="true"></span></div>
    <div class="pe-body"></div></div>`);
  const body = node.querySelector('.pe-body');
  const row = (id, v) => {
    const t = valueText(id, v), F = FIELDS[id];
    return `<div class="pf-row" data-row="${id}"><span class="pf-k">${esc(F.label)}</span><span class="pf-s${t ? '' : ' empty'}">${esc(t || 'À renseigner')}</span><button type="button" class="pf-b" data-f="${id}" aria-label="${esc(`Modifier : ${F.label}, ${t || 'à renseigner'}`)}">Modifier</button></div>`;
  };
  const render = (focusId) => {
    const v = view(ctx), cur = ctx.current(), face = ctx.face(), name = valueText('firstName', v);
    const initial = (name || '?').charAt(0).toUpperCase();
    const st = body.scrollTop;
    body.innerHTML = `<div class="mp-id"><span class="mp-face" aria-hidden="true">${face ? `<img src="${esc(face)}" alt="">` : `<b>${esc(initial)}</b>`}</span>
        <div class="mp-who"><h1 class="mp-name" tabindex="-1">${esc(name || 'Mon profil')}</h1><p class="mp-sum">${esc(summaryText(v))}</p></div></div>`
      + GROUPS.map((g) => `<h2 class="grp-t">${esc(g.title)}</h2><div class="grp">${g.rows.map((id) => row(id, v)).join('')}</div>`
        + (g.id === 'entrainement' && progNote ? `<p class="pf-hint mp-note"><span>Ton programme ne change pas.</span><button type="button" class="mp-link" data-mp="adapt">Adapter avec ${esc(valueText('coach', v) || 'Ren')}</button></p>` : '')).join('')
      + `<h2 class="grp-t">Mes objectifs<span class="grp-m">calculés</span></h2><div class="grp mp-calc">
          <div class="pf-row" data-row="protein"><span class="pf-k">Protéines</span><span class="pf-s">${nf(cur.protein)} g par jour</span></div>
          <div class="pf-row" data-row="base"><span class="pf-k">Base au repos</span><span class="pf-s">${nf(cur.base)} kcal</span><button type="button" class="pf-b" data-mp="base" aria-label="${esc(`Modifier la base au repos, ${nf(cur.base)} kcal`)}">Modifier</button></div></div>
        <p class="pf-hint">Les protéines viennent de ton poids et de ton objectif. La base s’ajuste aussi chaque semaine, dans Nutrition.</p>
        <button type="button" class="tr-btn ghost wide mp-recalc" data-mp="recalc">Recalculer depuis mon profil</button>
        <p class="pf-hint mp-foot">Ces informations restent sur ton téléphone${ctx.cloud() ? ', et dans ton compte si tu en as un' : ''}.</p>`;
    body.scrollTop = st;
    if (focusId) { const f = body.querySelector(`[data-f="${focusId}"], [data-mp="${focusId}"]`); if (f) try { f.focus({ preventScroll: true }); } catch (e) { /* rien */ } }
  };
  const close = openLayer(node, { sheet: false, label: 'Mon profil' });
  render();
  let busy = false;
  node.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-f], [data-mp]');
    if (!b || busy) return;
    const act = b.dataset.mp;
    if (act === 'close') { close(); return; }
    if (act === 'adapt') { close(); ctx.adapt(); return; }
    busy = true;
    try {
      if (act === 'base') { await ctx.editBase(); render('base'); return; }
      if (act === 'recalc') {
        const current = ctx.current();
        const ch = recalcChanges({ profile: ctx.profile(), current, targets: ctx.targets, valid: ctx.valid });
        if (!ch) toast(ctx.profile() && !ctx.valid(ctx.profile()).length ? 'Tes objectifs sont à jour' : 'Complète ton profil pour calculer tes objectifs');
        else if (await proposeTargets(ch, current)) { ctx.applyTargets(ch); toast('Objectifs mis à jour'); }
        render('recalc'); return;
      }
      const id = b.dataset.f, r = await pick(id, ctx);
      if (r && await save(id, r.value, ctx) && FIELDS[id].prog) progNote = true;
      render(id);
    } finally { busy = false; }
  });
  return close;
}
