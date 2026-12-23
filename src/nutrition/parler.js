// « Parler à Ren » : l'assistant de la Nutrition, première version, sans IA (lot 5, architecture validée).
// Ren répond avec ce que Grind sait déjà : ce qu'il reste (calories, protéines, glucides, lipides), le bilan
// du jour, l'activité comptée, les valeurs d'un aliment de Mes aliments. Il note aussi ce qu'on lui dit avoir
// mangé, une fois l'ajout confirmé. Rien ne part à l'IA, rien ne quitte le téléphone : un aliment qu'il ne
// connaît pas passe, au choix, par « Décrire un repas » (l'analyse existante) ou par la création d'un aliment.
// Les chiffres viennent de src/nutrition/assistant.js : le même calcul que l'accueil et la Nutrition.
// L'historique (20 messages) reste sur le téléphone, sans synchronisation.
//
// ctx, fourni par l'app (src/legacy/31-parler.js) :
//   coach()          → { id, name } : Ren ou Aya
//   face()           → petite image du coach ('' sinon)
//   day()            → { date, foodlog, foodlib, dayact, calbase, protGoal } : la journée d'aujourd'hui
//   use()            → fréquence des aliments (FRG.usages), pour choisir le bon aliment
//   add(plan)        → enregistre l'ajout confirmé et redessine la Nutrition
//   analyse(text)    → ouvre « Décrire un repas » avec ce texte
//   create(name)     → ouvre la création d'un aliment avec ce nom
//   load(), save(l)  → l'historique
//   now()            → l'heure (facultatif ; les tests la fixent)

import * as A from './assistant.js';
import { SLOTS } from './journee.js';
import { esc, el, ICON, openLayer, REDUCED } from '../training/ui/dom.js';

export { applyPlan } from './assistant.js';
export const KEEP = 20;

const nf = (x) => Math.round(x).toLocaleString('fr-FR');
// espaces insécables : avant ? ! : ;, après « et avant », entre un nombre et son unité
const fr = (t) => String(t).replace(/ ([?:!;»])/g, '\u00a0$1').replace(/« /g, '«\u00a0').replace(/(\d) (g|kcal|ml)\b/g, '$1\u00a0$2');
const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const dayKey = (d) => d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate();
export function dayLabel(at, now) {
  const d = new Date(at), n = new Date(now), y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (dayKey(d) === dayKey(n)) return 'Aujourd’hui';
  if (dayKey(d) === dayKey(y)) return 'Hier';
  return cap(DAYS[d.getDay()]) + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
}

export const SUGGESTIONS = [
  { t: 'Combien de calories me reste\u2011t\u2011il\u00a0?' },
  { t: 'Combien de protéines me reste\u2011t\u2011il\u00a0?' },
  { t: 'Fais le bilan de ma journée' },
  { t: 'Comment se répartissent mes repas\u00a0?' },
  { t: 'J’ai mangé…', fill: 'J’ai mangé ' },
];
const CAN = 'Pour l’instant, je réponds sur ta journée : ce qu’il te reste (calories, protéines, glucides, lipides), le bilan, la part de chaque repas, l’activité comptée, les valeurs d’un aliment de ta liste. Et je note ce que tu me dis avoir mangé.';

// ---- Ce que répond Ren : un message { t, card?, plan?, acts? }, sans IA ----
// « une crème brûlée » → « Crème brûlée » : le nom d'un aliment à créer, sans sa quantité
export function nameOf(part) {
  return cap(String(part || '').trim().replace(/^(\d+(?:[.,]\d+)?|un|une|deux|trois|quatre|cinq|demi|demie)\s*(kg|g|gr|grammes?|ml|cl|l)?\s+(?:de |d'|d’|des |du )?/i, '').trim());
}
const listFr = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' et ' + a[a.length - 1]);
const notFound = (names) => `Je ne trouve pas ${listFr(names.map((n) => '« ' + n + ' »'))} dans tes aliments.`;
// les cartes gardées dans l'historique : le strict nécessaire pour les redessiner
function slim(card) {
  if (!card) return null;
  if (card.type === 'reste') return { type: 'reste', k: card.k, eaten: card.eaten, target: card.target };
  if (card.type === 'slots') return { type: 'slots', eaten: card.eaten, slots: card.slots.map((x) => ({ s: x.s, n: x.n, k: x.k })) };
  if (card.type === 'bilan') {
    const m = (k) => ({ eaten: card.macros[k].eaten, target: card.macros[k].target });
    return { type: 'bilan', eaten: card.eaten, target: card.target, macros: { p: m('p'), g: m('g'), l: m('l') } };
  }
  return null;
}
export function answer(text, ctx) {
  const t = String(text || '').trim();
  const day = ctx.day(), use = ctx.use ? ctx.use() : {};
  const add = A.parseAdd(t, day.foodlib, use);
  if (add) {
    const unknown = add.unknown.map((u) => A.originalOf(t, u));
    const acts = unknown.length ? { names: unknown.map(nameOf).filter(Boolean), text: unknown.join(', ') } : null;
    if (!add.items.length) {
      if (!acts) return { t: 'Dis-moi ce que tu as mangé et combien, par exemple « 200 g de poulet et 150 g de riz ».' };
      return { t: notFound(unknown) + (acts.names.length === 1 ? ' Tu peux le créer, ou le décrire à l’IA.' : ' Tu peux les décrire à l’IA.'), acts };
    }
    // le créneau dit (« à mon déjeuner »), sinon celui de l'heure
    const plan = A.planAdd({ date: day.date, items: add.items, slot: A.slotIdOf(add.slot) || day.slot || null }, day.foodlib);
    if (!plan.ok) {
      const bad = plan.errors.filter((e) => e.startsWith('quantite:')).map((e) => (day.foodlib.find((f) => f.id === e.slice(9)) || {}).n).filter(Boolean);
      return { t: bad.length ? `La quantité de ${listFr(bad)} me paraît impossible : vérifie-la et redis-moi.` : 'Je n’arrive pas à préparer cet ajout : redis-le-moi autrement.' };
    }
    return { t: (acts ? notFound(unknown) + ' Je note le reste ?' : 'Je note ça pour aujourd’hui ?'), plan, state: 'ask', acts };
  }
  const v = A.foodAnswer(t, day.foodlib, use);
  if (v) return { t: v.text };
  const c = A.dayContext(day), a = A.localAnswer(t, c);
  if (a && a.intent === 'bilan') {
    // la carte montre les macros : le texte dit le reste et les repas
    const head = c.left >= 0 ? `${nf(c.eaten)} kcal sur ${nf(c.target)}, il en reste ${nf(c.left)}.` : `${nf(c.eaten)} kcal sur ${nf(c.target)}, ${nf(-c.left)} au-dessus de ton objectif.`;
    const n = c.meals.length, meals = n ? ` ${n} aliment${n > 1 ? 's' : ''} noté${n > 1 ? 's' : ''}${c.incomplete ? `, dont ${c.incomplete} sans glucides ni lipides` : ''}.` : ' Rien de noté pour l’instant.';
    return { t: 'Aujourd’hui : ' + head + meals, card: slim(a.card) };
  }
  if (a) return { t: a.text, card: slim(a.card) };
  const low = t.toLowerCase();
  if (/^(merci|super|parfait|top|ok|d'accord|d’accord|cool|génial)\b/.test(low)) return { t: 'Avec plaisir.' };
  if (/^(salut|bonjour|bonsoir|coucou|hello|hey|yo)\b/.test(low)) return { t: 'Salut ! ' + CAN };
  return { t: CAN };
}
// Le premier mot de Ren, à l'ouverture : la journée en une phrase
export function greeting(ctx) {
  const c = A.dayContext(ctx.day());
  if (!c.meals.length) return 'Rien de noté aujourd’hui. Dis-moi ce que tu as mangé, par exemple « 200 g de poulet et 150 g de riz », ou demande-moi ce qu’il te reste.';
  const head = c.left >= 0 ? `${nf(c.eaten)} kcal sur ${nf(c.target)} aujourd’hui, il t’en reste ${nf(c.left)}.` : `${nf(c.eaten)} kcal sur ${nf(c.target)} aujourd’hui, ${nf(-c.left)} au-dessus.`;
  return head + ' Demande-moi ce qu’il te reste ou un bilan, ou dis-moi ce que tu as mangé.';
}

// ---- Dessins ----
const LABEL = { kcal: 'Calories', p: 'Protéines', g: 'Glucides', l: 'Lipides' };
const UNIT = { kcal: 'kcal', p: 'g', g: 'g', l: 'g' };
function gauge(k, eaten, target) {
  const pct = target > 0 ? Math.max(0, Math.min(100, (eaten / target) * 100)) : 0;
  const over = k === 'kcal' && eaten > target;
  return `<div class="rn-g${over ? ' over' : ''}"><span class="rn-gk">${LABEL[k]}</span><span class="rn-gv num"><b>${nf(eaten)}</b> / ${nf(target)}\u00a0${UNIT[k]}</span><span class="rn-bar" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></span></div>`;
}
function cardHtml(c) {
  if (!c) return '';
  if (c.type === 'reste') return `<div class="rn-card">${gauge(c.k, c.eaten, c.target)}</div>`;
  if (c.type === 'bilan') return `<div class="rn-card">${gauge('kcal', c.eaten, c.target)}${['p', 'g', 'l'].map((k) => gauge(k, c.macros[k].eaten, c.macros[k].target)).join('')}</div>`;
  // par repas : la part de chaque créneau dans ce qui a été mangé
  if (c.type === 'slots') return `<div class="rn-card">${c.slots.map((x) => { const pc = c.eaten > 0 ? Math.round((x.k / c.eaten) * 100) : 0;
    return `<div class="rn-g"><span class="rn-gk">${esc(x.n)}</span><span class="rn-gv num"><b>${nf(x.k)}</b>\u00a0kcal · ${pc}\u00a0%</span><span class="rn-bar" aria-hidden="true"><i style="width:${pc}%"></i></span></div>`; }).join('')}</div>`;
  return '';
}
function planHtml(m, i) {
  const p = m.plan, full = p.lines.every((l) => l.g != null && l.l != null), tot = p.totals;
  const rows = p.lines.map((l) => `<li><span class="rn-pn">${esc(l.n)}</span><span class="rn-pq num">${esc(l.label)}</span><span class="rn-pk num">${nf(l.k)}\u00a0kcal</span></li>`).join('');
  const foot = m.state === 'ask'
    ? `<div class="rn-btns"><button type="button" class="tr-btn ghost" data-rc="no" data-i="${i}">Annuler</button><button type="button" class="tr-btn" data-rc="ok" data-i="${i}">Ajouter</button></div>`
    : `<p class="rn-pst${m.state === 'done' ? ' done' : ''}">${m.state === 'done' ? 'Ajouté ' + ((SLOTS.find((x) => x.id === m.plan.slot) || { a: 'à aujourd’hui' }).a) : 'Rien d’ajouté'}</p>`;
  const when = (SLOTS.find((x) => x.id === p.slot) || { a: 'aujourd’hui' }).a;
  return `<div class="rn-card rn-plan"><p class="rn-pt">À noter ${when}</p><ul class="rn-pl">${rows}</ul>
    <p class="rn-ptot num"><b>${nf(tot.k)}\u00a0kcal</b> · P\u00a0${nf(tot.p)}${full ? ` · G\u00a0${nf(tot.g)} · L\u00a0${nf(tot.l)}` : ''}</p>${foot}</div>`;
}
function actsHtml(a, i) {
  const create = a.names.length === 1 ? `<button type="button" class="tr-btn ghost" data-rc="create" data-i="${i}">Créer «\u00a0${esc(a.names[0])}\u00a0»</button>` : '';
  return `<div class="rn-btns rn-acts">${create}<button type="button" class="tr-btn ghost" data-rc="ai" data-i="${i}">Le décrire à l’IA</button></div>`;
}
const CHAT_IC = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 18.5 3.5 21l4-1.4A9 9 0 1 0 5 18.5z"/></svg>';
const SEND_IC = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>';
export { CHAT_IC };

// ---- L'écran ----
export function openChat(ctx) {
  const now = () => (ctx.now ? ctx.now() : Date.now());
  const coach = (ctx.coach && ctx.coach()) || { id: 'ren', name: 'Ren' };
  const face = (ctx.face && ctx.face()) || '';
  // l'historique gardé, puis les messages de cette ouverture dans l'ordre (keep : à garder ; le mot
  // d'accueil et un ajout qui attend sa confirmation ne le sont pas)
  const hist = (ctx.load ? ctx.load() : []).filter((m) => m && (m.who === 'me' || m.who === 'ren') && typeof m.t === 'string').slice(-KEEP);
  const sess = [];
  const all = () => hist.concat(sess);
  const node = el(`<div class="pe rch">
    <div class="pe-top"><button type="button" class="pe-back" data-rc="close">${ICON.back}<span>Nutrition</span></button>
      <span class="rch-who">${face ? `<img src="${esc(face)}" alt="">` : ''}<b>${esc(coach.name)}</b></span><span class="rch-sp" aria-hidden="true"></span></div>
    <div class="rch-list" role="log" aria-live="polite" aria-label="Conversation avec ${esc(coach.name)}"></div>
    <div class="rch-foot">
      <div class="rch-sug" role="group" aria-label="Suggestions">${SUGGESTIONS.map((x, i) => `<button type="button" class="rch-chip" data-s="${i}">${esc(x.t)}</button>`).join('')}</div>
      <form class="rch-in" autocomplete="off"><label class="rch-lbl" for="rchIn">Ton message à ${esc(coach.name)}</label>
        <input id="rchIn" type="text" enterkeyhint="send" autocomplete="off" autocapitalize="sentences" maxlength="300" placeholder="Demande à ${esc(coach.name)}…">
        <button type="submit" class="rch-send" aria-label="Envoyer" disabled>${SEND_IC}</button></form>
      <p class="rch-note">Sans IA : ${esc(coach.name)} répond avec ta journée, rien ne quitte ton téléphone.</p>
    </div></div>`);
  const list = node.querySelector('.rch-list'), form = node.querySelector('form'), input = node.querySelector('input'), send = node.querySelector('.rch-send');
  // le clavier du téléphone : l'écran se cale sur la partie visible, la saisie reste au-dessus du clavier
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  const fit = () => {
    const back = node.parentElement; if (!back || !vv) return;
    back.style.top = vv.offsetTop + 'px'; back.style.bottom = 'auto'; back.style.height = vv.height + 'px';
    list.scrollTop = list.scrollHeight;
  };
  let close = null;
  close = openLayer(node, { sheet: false, label: 'Parler à ' + coach.name, guard: () => close(),
    onClose: () => { if (vv) { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); } } });
  if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); }

  // l'historique sur le téléphone : les 20 derniers messages, l'ajout réduit à ce qu'on en montre
  function keep() {
    const out = all().filter((m) => m.keep !== false).slice(-KEEP).map((m) => {
      const o = { who: m.who, t: m.t, at: m.at };
      if (m.card) o.card = m.card;
      if (m.acts) o.acts = m.acts;
      if (m.plan) { o.plan = { slot: m.plan.slot || null, lines: m.plan.lines.map((l) => ({ n: l.n, label: l.label, k: l.k, g: l.g, l: l.l })), totals: m.plan.totals }; o.state = m.state; }
      return o;
    });
    if (ctx.save) ctx.save(out);
  }
  function msgHtml(m, i) {
    if (m.who === 'me') return `<div class="rch-m me" data-mi="${i}"><p>${esc(fr(m.t))}</p></div>`;
    return `<div class="rch-m ren" data-mi="${i}">${face ? `<img class="rch-f" src="${esc(face)}" alt="">` : `<span class="rch-f" aria-hidden="true">${esc(coach.name.charAt(0))}</span>`}
      <div class="rch-b"><p>${esc(fr(m.t))}</p>${cardHtml(m.card)}${m.plan ? planHtml(m, i) : ''}${m.acts ? actsHtml(m.acts, i) : ''}</div></div>`;
  }
  // dessiner les messages à partir de from (les précédents ne bougent pas : un lecteur d'écran n'annonce
  // que les nouveaux) ; un jour nouveau a son intertitre
  function drawFrom(from, smooth) {
    const msgs = all(), t = now();
    let html = '', last = from > 0 ? dayLabel(msgs[from - 1].at || t, t) : null;
    for (let i = from; i < msgs.length; i++) {
      const lb = dayLabel(msgs[i].at || t, t);
      if (lb !== last) { html += `<p class="rch-day">${lb}</p>`; last = lb; }
      html += msgHtml(msgs[i], i);
    }
    list.insertAdjacentHTML('beforeend', html);
    requestAnimationFrame(() => { try { list.scrollTo({ top: list.scrollHeight, behavior: smooth && !REDUCED ? 'smooth' : 'auto' }); } catch (e) { list.scrollTop = list.scrollHeight; } });
  }
  function redraw(i) {
    const n = list.querySelector(`[data-mi="${i}"]`);
    if (n) n.outerHTML = msgHtml(all()[i], i);
  }
  function push(m) { sess.push(m); keep(); }
  function ask(text) {
    const t = String(text || '').trim().slice(0, 300);
    if (!t) return;
    const from = all().length;
    push({ who: 'me', t, at: now() });
    const r = answer(t, ctx), m = { who: 'ren', t: r.t, at: now() };
    if (r.card) m.card = r.card;
    if (r.acts) m.acts = r.acts;
    if (r.plan) { m.plan = r.plan; m.state = r.state; m.keep = false; }
    push(m);
    drawFrom(from, true);
  }
  // un ajout tranché : il rejoint l'historique, suivi du mot de Ren
  function settle(i, ok) {
    const m = all()[i];
    if (!m || !m.plan || m.state !== 'ask') return;
    m.state = ok ? 'done' : 'no'; m.keep = true;
    if (ok) ctx.add(m.plan);
    redraw(i);
    const from = all().length;
    if (ok) {
      const c = A.dayContext(ctx.day());
      push({ who: 'ren', t: `C’est noté : ${nf(m.plan.totals.k)} kcal de plus. ` + (c.left >= 0 ? `Il te reste ${nf(c.left)} kcal.` : `Tu es ${nf(-c.left)} kcal au-dessus de ton objectif.`), at: now() });
    } else push({ who: 'ren', t: 'D’accord, je n’ajoute rien.', at: now() });
    drawFrom(from, true);
  }

  node.addEventListener('click', (e) => {
    const b = e.target.closest('[data-rc], [data-s]');
    if (!b) return;
    if (b.dataset.s != null) {
      const sg = SUGGESTIONS[+b.dataset.s];
      if (sg.fill) { input.value = sg.fill; send.disabled = false; try { input.focus(); input.setSelectionRange(sg.fill.length, sg.fill.length); } catch (x) { /* rien */ } return; }
      ask(sg.t); return;
    }
    const act = b.dataset.rc, i = +b.dataset.i, m = all()[i];
    if (act === 'close') { close(); return; }
    if (!m) return;
    if (act === 'ok' || act === 'no') { settle(i, act === 'ok'); return; }
    if (act === 'create' && m.acts) { close(); ctx.create(m.acts.names[0]); return; }
    if (act === 'ai' && m.acts) { close(); ctx.analyse(m.acts.text); }
  });
  input.addEventListener('input', () => { send.disabled = !input.value.trim(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); const v = input.value; input.value = ''; send.disabled = true; ask(v); });

  // à l'ouverture : la journée en une phrase (non gardée : elle change d'une ouverture à l'autre)
  sess.push({ who: 'ren', t: greeting(ctx), at: now(), keep: false });
  drawFrom(0, false);
  return close;
}
