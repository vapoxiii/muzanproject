// Bandeau d'un moment de progression hors séance (rang, semaine validée, niveau) : en haut de l'écran,
// discret et non bloquant, il s'efface seul. Le toucher ouvre la Progression (onOpen).
// Mouvement réduit : un simple fondu (styles/lancement.css).
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CHECK = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let cur = null, timer = null;

function iconFor(b) {
  if (b.kind === 'rang') return `<span class="lmb-ic lmb-ic-rk"><span class="rk-em${b.rank === 'SS' ? ' ss' : ''}" data-tier="${esc(b.tier || 'c')}"><span class="rk-em-in"><span class="rk-em-k">Rang</span><span class="rk-em-l">${esc(b.rank)}</span></span></span></span>`;
  if (b.kind === 'niveau') return `<span class="lmb-ic lmb-ic-lv"><small>Niv.</small><b>${esc(b.level)}</b></span>`;
  return `<span class="lmb-ic lmb-ic-wk">${CHECK}</span>`;
}

export function hideBanner(now = false) {
  clearTimeout(timer);
  const el = cur; cur = null;
  if (!el) return;
  if (now) { el.remove(); return; }
  el.classList.add('out');
  setTimeout(() => el.remove(), 300);
}

export function showBanner(b, { onOpen = null, ms = 3600 } = {}) {
  if (!b) return null;
  hideBanner(true);
  const wrap = document.createElement('div');
  wrap.className = 'lmb';
  wrap.setAttribute('role', 'status');
  wrap.setAttribute('aria-live', 'polite');
  wrap.dataset.kind = b.kind;
  wrap.innerHTML = `<button type="button" class="lmb-b">${iconFor(b)}<span class="lmb-tx"><b>${esc(b.title)}</b>${b.sub ? `<small>${esc(b.sub)}</small>` : ''}</span><i class="lmb-sw" aria-hidden="true"></i></button>`;
  wrap.querySelector('.lmb-b').addEventListener('click', () => { hideBanner(); if (onOpen) onOpen(b); });
  document.body.appendChild(wrap);
  cur = wrap;
  timer = setTimeout(() => hideBanner(), ms);
  return wrap;
}
