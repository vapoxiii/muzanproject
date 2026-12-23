// ---- Les regroupements (chantier 2, lot 4, étape 3) ----
// Chaque partie a son onglet ou un parent évident. Sports et Course sous Training : deux boutons à côté de
// Chrono et Programme (« Démarrer une course » lance la préparation du départ, comme dans Sports) ; Sports
// a son Retour. Mesures et Photos sous Progression : Progression et Corps montrent les mêmes quatre onglets
// (Rang, Semaines, Mesures, Photos) ; un onglet de l'autre écran y mène, comme un onglet de la barre (la pile
// repart de l'accueil, 30-navigation.js). Les anciens accès (roue, Mon univers, carte du jour, sac de la
// salle, moments) mènent toujours au même écran, désormais rangé sous son onglet.
document.getElementById('spOpen').onclick=()=>showView('sports');
document.getElementById('runOpen').onclick=()=>RUNUI.openRecorder(courseCtx());
document.getElementById('spUp').onclick=()=>{ if(!navBackFrom('sports'))showView('training'); };

// Un onglet qui mène à l'autre écran de la Progression ; le focus suit sur l'onglet du même nom
function regroupGo(tab,focus){
  const v=tab.dataset.go, p=tab.dataset.p;
  navHow='tab'; try{ showView(v,p); }finally{ navHow=null; }
  if(focus){ const t=document.querySelector('#v-'+v+' .sub[role="tablist"] [data-p="'+p+'"]:not([data-go])'); if(t)try{ t.focus({preventScroll:true}); }catch(e){} }
}
document.querySelectorAll('.sub[role="tablist"]').forEach(nav=>{
  if(!nav.querySelector('[data-go]'))return;
  // (avant le gestionnaire de showSub, qui ne connaît que les onglets de son écran)
  nav.addEventListener('click',e=>{ const t=e.target.closest('[role="tab"][data-go]'); if(!t)return; e.stopImmediatePropagation(); regroupGo(t,false); },true);
  nav.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    const tabs=[...nav.querySelectorAll('[role="tab"]')], i=tabs.indexOf(document.activeElement); if(i<0)return;
    const j=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
    if(!tabs[j].dataset.go)return;
    e.preventDefault(); e.stopImmediatePropagation(); regroupGo(tabs[j],true);
  },true);
});
