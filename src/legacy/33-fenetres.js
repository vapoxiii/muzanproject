// ---- Fenêtres et bandeaux (chantier 2, lot 4, étape 5) ----
// Les anciennes fenêtres de la page (ajout d'aliment, analyse IA, clé IA, compte, scanner, photo agrandie,
// séance validée, onboarding) se ferment comme celles de la pile (src/training/ui/dom.js) : ✕, Échap, et un
// toucher à côté pour celles en feuille. Échap fait comme le retour du téléphone (30-navigation.js) : la
// fenêtre du dessus d'abord, en demandant avant de perdre une saisie ou une analyse ; dans l'onboarding,
// la question précédente. Le bandeau de synchronisation : src/ui/account.js et styles/cloud.css.

// Échap : sur window, avant tout le reste ; la pile garde le sien (elle répond si une de ses fenêtres est ouverte)
window.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||TRUI.topLayer())return;
  const w=navTopWindow(); if(!w||w.kind==='layer'||w.kind==='intro')return;
  e.preventDefault(); e.stopImmediatePropagation();
  navCloseWindow(w);
},true);

// Un toucher à côté de la feuille (sur le fond) : la même fermeture, avec sa garde. Écouté sur le document,
// avant la fenêtre : la fenêtre du compte n'existe qu'après le démarrage (src/ui/account.js).
const FEN_SHEETS=new Set(['picker','aimodal','keymodal','accmodal']);
let fenDown=null;
document.addEventListener('pointerdown',e=>{ fenDown=FEN_SHEETS.has(e.target&&e.target.id)?e.target:null; },true);
document.addEventListener('click',e=>{
  const el=e.target; if(!el||!FEN_SHEETS.has(el.id))return;
  e.stopImmediatePropagation();            // (au lieu de l'ancienne fermeture, sans garde)
  const down=fenDown===el; fenDown=null; if(!down)return;
  const w=navWindows().find(x=>x.el===el); if(w)navCloseWindow(w);
},true);
