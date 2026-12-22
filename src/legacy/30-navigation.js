// ===== Navigation : une pile des écrans et des fenêtres, l'historique, le retour (chantier 2, lot 4, étape 1) =====
// Le socle, sans rien changer à l'écran. Logique sans navigateur dans src/nav/ (NAV) ; ici, les branchements.
//
// Une seule fonction de navigation, navGo : showView, openSub, setHub et showSub passent par elle. Ces
// enveloppes sont posées ici, après toutes les autres (bulle « Annuler », état du jour, cuisine, social,
// salle, Mon univers, course) : elles les entourent sans changer leur ordre.
// La pile des écrans (src/nav/pile.js) : l'accueil en bas ; un lien, une tuile ou la roue empilent ; la
// barre du bas repart de l'accueil ; un onglet remplace ; « Retour à Training » remonte à l'entrée.
// Le retour (téléphone Android, navigateur, geste de retour de Safari), un pas à la fois :
//   1. la fenêtre du dessus (fenêtres de la pile, anciennes fenêtres, frigo, séance validée, onboarding,
//      cinématique), en respectant sa garde : une saisie en cours, une course en cours ;
//   2. la roue de l'accueil ; 3. la scène de Mon univers (maison, vestiaire → voiture) ;
//   4. l'écran précédent, à la position où on l'avait laissé.
// Sur l'accueil, sans rien d'ouvert, il n'y a plus de retour dans l'app : le téléphone quitte l'app.
// L'historique du navigateur suit (src/nav/historique.js) : une entrée par retour possible.

let NAVS=[{ v:'home', sub:'', y:0 }];   // la pile des écrans
const NAVY={};                          // dernière position de défilement de chaque écran (partie/rubrique)
let navIn=0, navHow=null;               // appels imbriqués (seul le premier compte) ; la barre du bas

// L'écran affiché : la partie, sa rubrique ('' : l'entrée en tuiles) ou son onglet
function navHere(){
  const v=curView, hub=hubOf(v);
  if(hub)return { v, sub:hub.hidden?(SUB_CUR[v]||'rubrique'):'' };
  return { v, sub:SUB_CUR[v]||'' };
}
// La fonction centrale : fait la navigation demandée (run), puis met la pile, le défilement et
// l'historique à jour d'après ce qui est affiché.
function navGo(how,run){
  if(navIn)return run();
  const from=navHere(), y=window.scrollY;
  navIn++;
  let r;
  try{ r=run(); }finally{ navIn--; }
  const to=navHere();
  const res=NAV.applyNav(NAVS,navHow||how,from,to,{ hub:!!hubOf(to.v), y, memo:NAVY });
  if(!NAV.sameScreen(from,to))NAVY[NAV.screenKey(from)]=y;
  NAVS=res.stack;
  if(res.restore)navScroll(res.restore);
  navLink.sync();
  return r;
}
// Retrouver une position de défilement (le contenu peut arriver juste après l'écran)
function navScroll(y){
  let set=-1;
  const go=()=>{ const max=document.documentElement.scrollHeight-window.innerHeight; const t=Math.max(0,Math.min(y,max));
    try{ window.scrollTo({ top:t, left:0, behavior:'instant' }); }catch(e){ window.scrollTo(0,t); } set=window.scrollY; };
  go();
  const again=()=>{ if(window.scrollY===set&&window.scrollY<y-2)go(); };
  requestAnimationFrame(again); setTimeout(again,120); setTimeout(again,320);
}

const _svNav=showView; showView=function(v,sub,focus){ const a=arguments; return navGo('auto',()=>_svNav.apply(this,a)); };
const _osNav=openSub; openSub=function(v){ const a=arguments; if(v!==curView)return _osNav.apply(this,a); return navGo('auto',()=>_osNav.apply(this,a)); };
const _shNav=setHub; setHub=function(v){ const a=arguments; if(v!==curView)return _shNav.apply(this,a); return navGo('auto',()=>_shNav.apply(this,a)); };
const _ssNav=showSub; showSub=function(v){ const a=arguments; if(v!==curView)return _ssNav.apply(this,a); return navGo('auto',()=>_ssNav.apply(this,a)); };
// La barre du bas : ses boutons repartent de l'accueil (ce qu'il y avait entre les deux n'est plus en dessous)
['homeBtn','menuBtn','progBtn','profBtn','uvBtn'].forEach(id=>{
  const b=document.getElementById(id), f=b&&b.onclick; if(!f)return;
  b.onclick=function(e){ navHow='tab'; try{ return f.call(this,e); }finally{ navHow=null; } };
});

// Un écran en arrière, à la position où on l'avait laissé
function navBackScreen(){
  const r=NAV.popScreen(NAVS,window.scrollY); if(!r)return false;
  const from=navHere(), to=r.to;
  NAVY[NAV.screenKey(from)]=window.scrollY;
  NAVS=r.stack;
  navIn++;
  try{
    if(to.v!==curView)showView(to.v,to.sub||null);
    else if(hubOf(to.v)){ if(to.sub)openSub(to.v,to.sub); else setHub(to.v,true); }
    else showSub(to.v,to.sub,false);
  }finally{ navIn--; }
  if(r.restore)navScroll(r.restore); else window.scrollTo(0,0);
  focusTitle(to.v);
  navLink.sync();
  return true;
}
// « Retour à Training », « Retour à la Nutrition » : l'entrée de la partie, déjà en dessous ou à la place
function navUp(v){
  const below=NAVS[NAVS.length-2];
  if(curView===v&&NAVS.length>1&&NAV.sameScreen(below,{ v, sub:'' })){ navBackScreen(); return; }
  setHub(v,true); window.scrollTo(0,0); focusTitle(v);
}
// Le Retour de Course : la partie d'où l'on vient
function navBackFrom(v){ return curView===v&&NAVS.length>1&&NAVS[NAVS.length-1].v===v?navBackScreen():false; }

// ---- les fenêtres ouvertes ----
// Anciennes fenêtres de la page, chacune fermée par son propre bouton (comme au toucher)
const NAV_OLD={ picker:'pickclose', aimodal:'aiclose', keymodal:'keyclose', accmodal:'accX', scanner:'scanclose', lightbox:'lbclose' };
// Saisie en cours dans les anciennes fenêtres qui la perdent en se fermant : la clé de l'IA, le compte
const NAV_TYPING={};
function navWindows(){
  const out=[];
  document.querySelectorAll('body > .tr-modal, body > .tr-full').forEach(el=>{ if(!el.classList.contains('out'))out.push({ kind:'layer', el }); });
  const lc=document.querySelector('body > .lc'); if(lc)out.push({ kind:'intro', el:lc });
  if(FZ.el&&FZ.scene&&FZ.scene.isOpen&&!FZ.el.hidden)out.push({ kind:'frigo', el:FZ.el });   // Mon frigo (22-frigo.js)
  Object.keys(NAV_OLD).forEach(id=>{ const el=document.getElementById(id); if(el&&!el.hidden)out.push({ kind:'old', el }); });
  const mo=document.getElementById('moment'); if(mo&&!mo.hidden)out.push({ kind:'moment', el:mo });
  const onb=document.getElementById('onb'); if(onb&&!onb.hidden)out.push({ kind:'onb', el:onb });
  return out;
}
// La fenêtre du dessus : la plus haute à l'écran (z-index, puis la dernière ajoutée)
function navTopWindow(){
  const list=navWindows().sort((a,b)=>a.el.compareDocumentPosition(b.el)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1)
    .map((w,i)=>Object.assign(w,{ z:parseInt(getComputedStyle(w.el).zIndex,10)||0, order:i }));
  const s=NAV.stackWindows(list);
  return s[s.length-1]||null;
}
// L'onboarding : le retour revient à la question précédente ; à la première, il n'y a pas de retour
const navOnbBack=()=>{ const b=document.getElementById('oqBack'); return !!(b&&!b.hidden&&b.isConnected&&!document.getElementById('onb').hidden); };
// Une saisie en cours dans une ancienne fenêtre
function navOldDirty(el){
  if(el.id==='aimodal')return !document.getElementById('aistep2').hidden||!document.getElementById('aistep3').hidden;
  return !!(NAV_TYPING[el.id]&&NAV_TYPING[el.id].dirty());
}
function navCloseOld(el){
  const btn=document.getElementById(NAV_OLD[el.id]);
  const shut=()=>{ if(el.hidden)return; if(btn)btn.click(); else el.hidden=true; };
  if(navOldDirty(el)){
    const meal=el.id==='aimodal';
    TRUI.ask({ title:meal?'Quitter sans ajouter ce repas ?':'Quitter sans enregistrer ?', text:meal?'L’analyse de ce repas sera perdue.':'Ce que tu as écrit sera perdu.', ok:'Quitter', cancel:'Rester', danger:true })
      .then(ok=>{ if(ok)shut(); });
    return false;
  }
  shut();
  return el.hidden;
}
function navCloseWindow(w){
  switch(w.kind){
    case 'layer':{ const t=TRUI.topLayer(); if(!t)return false; (t.guard||t.close)(); return t.back.classList.contains('out'); }
    case 'old': return navCloseOld(w.el);
    case 'moment': hideMoment(); return true;
    case 'frigo': if(FZ.move)fzMoveEnd(); else fzClose(); return true;   // comme Échap dans le frigo
    case 'intro':{ const b=w.el.querySelector('.lc-skip'); if(b)b.click(); return true; }
    case 'onb':{ if(!navOnbBack())return false; document.getElementById('oqBack').click(); return true; }
  }
  return false;
}
// Mon univers : un trajet ou une porte en cours s'arrête dans la voiture ; la maison et le vestiaire y reviennent
const navUvScene=()=>{ const box=document.getElementById('uv'), s=box&&box.getAttribute('data-scene'); return curView==='univers'&&!!s&&s!=='car'; };
function navUvBack(){
  if(curView!=='univers')return false;
  if(UV.going||UV.busy){ uvReset(); uvFocus('uvCarT'); return true; }
  if(!navUvScene())return false;
  uvScene('car'); uvFocus('uvCarT');
  return true;
}

// Un pas en arrière (le retour du téléphone) : rend true s'il a fermé ou quitté quelque chose
function navBackStep(){
  const w=navTopWindow();
  if(w)return navCloseWindow(w);
  if(WHEEL&&WHEEL.isOpen()){ WHEEL.close(true); return true; }
  if(navUvBack())return true;
  return navBackScreen();
}
// Le nombre de retours possibles : les écrans sous celui affiché, les fenêtres, la roue, la scène
function navDepth(){
  let d=NAVS.length-1;
  navWindows().forEach(w=>{ d+=w.kind==='onb'?(navOnbBack()?1:0):1; });
  if(WHEEL&&WHEEL.isOpen())d++;
  if(navUvScene())d++;
  return d;
}

const navLink=NAV.createHistoryLink({ win:window, depth:navDepth, back:navBackStep, wait:4000 });

// Ce qui change sans passer par navGo : les fenêtres, la roue, la scène de Mon univers, l'onboarding
TRUI.onLayerChange(()=>navLink.sync());
function navWatchOld(el){ if(!el||el._navW)return; el._navW=1; navMO.observe(el,{ attributes:true, attributeFilter:['hidden'] });
  if(el.id==='keymodal'||el.id==='accmodal')NAV_TYPING[el.id]=NAV.watchTyping(el); }
const navMO=new MutationObserver(recs=>{
  recs.forEach(r=>{
    if(r.type==='childList')r.addedNodes.forEach(n=>{ if(n.id&&NAV_OLD[n.id])navWatchOld(n); else if(n===FZ.el)navMO.observe(n,{ attributes:true, attributeFilter:['hidden','class'] }); });
    else if(r.attributeName==='hidden'&&NAV_TYPING[r.target.id]&&!r.target.hidden)NAV_TYPING[r.target.id].reset();   // elle se rouvre
  });
  navLink.sync();
});
navMO.observe(document.body,{ childList:true });
navMO.observe(document.documentElement,{ attributes:true, attributeFilter:['class'] });
Object.keys(NAV_OLD).forEach(id=>navWatchOld(document.getElementById(id)));
{ const el=document.getElementById('moment'); if(el)navMO.observe(el,{ attributes:true, attributeFilter:['hidden'] }); }
{ const el=document.getElementById('onb'); if(el)navMO.observe(el,{ attributes:true, attributeFilter:['hidden'], subtree:true, childList:true }); }   // sa flèche « Question précédente »
{ const el=document.getElementById('uv'); if(el)navMO.observe(el,{ attributes:true, attributeFilter:['data-scene'] }); }
if(FZ.el)navMO.observe(FZ.el,{ attributes:true, attributeFilter:['hidden','class'] });
// Les vrais gestes de l'utilisateur : une entrée de l'historique ne s'ajoute qu'après l'un d'eux
['pointerdown','pointerup','mousedown','touchend','keydown'].forEach(t=>window.addEventListener(t,e=>{ if(NAV.isActivation(e))navLink.activation(); },{ capture:true, passive:true }));

if(curView!=='home')NAVS.push(Object.assign(navHere(),{ y:0 }));
navLink.start();
