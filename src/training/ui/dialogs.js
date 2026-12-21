// Saisie d'un nombre dans l'app (au curseur), à la place de la fenêtre prompt() du navigateur.
import { esc, el, openLayer } from './dom.js';
import { slider } from './slider.js';

export function askNumber({ title, text = '', value, min, max, step = 1, unit = '', ok = 'Enregistrer', fmt = null }) {
  return new Promise((resolve) => {
    let v = Math.min(max, Math.max(min, Math.round(value / step) * step)), answered = false;
    const show = fmt || ((x) => x.toLocaleString('fr-FR') + (unit ? ' ' + unit : ''));
    const node = el(`<div class="sheet tr-sheet tr-ask tr-num">
      <p class="ask-t">${esc(title)}</p>${text ? `<p class="ask-p">${esc(text)}</p>` : ''}
      <div class="num-sl"></div>
      <div class="num-st"><button type="button" class="tr-btn ghost" data-d="-1" aria-label="Moins ${step} ${esc(unit)}">− ${step.toLocaleString('fr-FR')}</button><button type="button" class="tr-btn ghost" data-d="1" aria-label="Plus ${step} ${esc(unit)}">+ ${step.toLocaleString('fr-FR')}</button></div>
      <div class="ask-b"><button type="button" class="tr-btn ghost" data-a="0">Annuler</button><button type="button" class="tr-btn" data-a="1">${esc(ok)}</button></div></div>`);
    const sl = slider({ label: title, min, max, step, value: v, fmt: show, minor: null, every: null, names: [title], onInput: (x) => { v = x; } });
    sl.classList.add('big');
    node.querySelector('.num-sl').appendChild(sl);
    const close = openLayer(node, { onClose: () => { if (!answered) resolve(null); }, label: title });
    node.addEventListener('click', (e) => {
      const d = e.target.closest('[data-d]');
      if (d) { v = Math.min(max, Math.max(min, v + (+d.dataset.d) * step)); sl.set(v); return; }
      const b = e.target.closest('[data-a]');
      if (!b) return;
      answered = true;
      resolve(b.dataset.a === '1' ? v : null);
      close();
    });
    setTimeout(() => { const k = node.querySelector('.tsl-kn'); if (k) try { k.focus({ preventScroll: true }); } catch (e) { /* rien */ } }, 50);
  });
}

// Un choix parmi plusieurs (ou plusieurs, multi : true), de la même famille qu'askNumber : on choisit,
// puis Enregistrer. Une option : { value, label, desc?, note?, img?, disabled? }. Rend la valeur choisie
// (la liste avec multi), ou null si on annule (Annuler, Échap, le fond).
export function askChoice({ title, text = '', options = [], value = null, multi = false, ok = 'Enregistrer' }) {
  return new Promise((resolve) => {
    let cur = multi ? [...(Array.isArray(value) ? value : [])] : value, answered = false;
    const role = multi ? 'checkbox' : 'radio';
    const node = el(`<div class="sheet tr-sheet tr-ask tr-choice">
      <p class="ask-t">${esc(title)}</p>${text ? `<p class="ask-p">${esc(text)}</p>` : ''}
      <div class="ch-list" role="${multi ? 'group' : 'radiogroup'}" aria-label="${esc(title)}">${options.map((o, i) => `<button type="button" class="ch-o" role="${role}" data-i="${i}" aria-checked="false"${o.disabled ? ' disabled' : ''}>${o.img ? `<img class="ch-img" src="${esc(o.img)}" alt="">` : ''}<span class="ch-t"><b>${esc(o.label)}</b>${o.note || o.desc ? `<span>${esc(o.note || o.desc)}</span>` : ''}</span><i class="ch-mk" aria-hidden="true"></i></button>`).join('')}</div>
      <div class="ask-b"><button type="button" class="tr-btn ghost" data-a="0">Annuler</button><button type="button" class="tr-btn" data-a="1">${esc(ok)}</button></div></div>`);
    const btns = [...node.querySelectorAll('.ch-o')], okB = node.querySelector('[data-a="1"]');
    const on = (o) => (multi ? cur.includes(o.value) : cur === o.value);
    const paint = () => { btns.forEach((b, i) => b.setAttribute('aria-checked', String(on(options[i])))); okB.disabled = !multi && !options.some(on); };
    paint();
    const close = openLayer(node, { onClose: () => { if (!answered) resolve(null); }, label: title });
    node.addEventListener('click', (e) => {
      const b = e.target.closest('.ch-o');
      if (b) {
        if (b.disabled) return;
        const o = options[+b.dataset.i];
        cur = multi ? (cur.includes(o.value) ? cur.filter((v) => v !== o.value) : cur.concat(o.value)) : o.value;
        paint(); return;
      }
      const a = e.target.closest('[data-a]');
      if (!a || a.disabled) return;
      answered = true;
      resolve(a.dataset.a === '1' ? (multi ? options.map((o) => o.value).filter((v) => cur.includes(v)) : cur) : null);
      close();
    });
    // le focus sur l'option choisie (sinon la première possible)
    setTimeout(() => { const f = btns.find((b) => b.getAttribute('aria-checked') === 'true') || btns.find((b) => !b.disabled); if (f) try { f.focus({ preventScroll: true }); } catch (e) { /* rien */ } }, 50);
  });
}

// Un texte court (un prénom…), même fenêtre : Entrée ou Enregistrer valide. Rend le texte, null si on annule.
export function askText({ title, text = '', value = '', max = 60, placeholder = '', ok = 'Enregistrer', autocomplete = 'off' }) {
  return new Promise((resolve) => {
    let answered = false, close = null;
    const node = el(`<div class="sheet tr-sheet tr-ask tr-text">
      <p class="ask-t">${esc(title)}</p>${text ? `<p class="ask-p">${esc(text)}</p>` : ''}
      <input class="tx-in" type="text" maxlength="${max}" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="${esc(autocomplete)}" autocapitalize="words" enterkeyhint="done" aria-label="${esc(title)}" data-autofocus>
      <div class="ask-b"><button type="button" class="tr-btn ghost" data-a="0">Annuler</button><button type="button" class="tr-btn" data-a="1">${esc(ok)}</button></div></div>`);
    const inp = node.querySelector('input');
    const done = (yes) => { if (answered) return; answered = true; resolve(yes ? inp.value.trim().slice(0, max) : null); close(); };
    close = openLayer(node, { onClose: () => { if (!answered) resolve(null); }, label: title });
    node.addEventListener('click', (e) => { const a = e.target.closest('[data-a]'); if (a) done(a.dataset.a === '1'); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); done(true); } });
  });
}
