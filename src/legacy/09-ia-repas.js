// ---- Flux IA : décrire un repas (ou le prendre en photo) → questions à clics → estimation ----
// Photo : l'IA liste les aliments qu'elle voit ; on décoche ce qui n'y est pas et on choisit la
// quantité de chacun. La photo, réduite, ne sert qu'à l'analyse : elle n'est pas gardée.
let aiData=null, aiAnswers={}, aiEstim=null, aiMode='text', aiImg=null, aiNote='', aiOff={};
function aiOpen(){ document.getElementById('aimodal').hidden=false; aiReset(); aiLocalRender(); setTimeout(()=>document.getElementById('aitext').focus(),80); }
function aiClose(){ document.getElementById('aimodal').hidden=true; aiImg=null; }
function aiReset(){ aiData=null; aiAnswers={}; aiEstim=null; aiSlider={}; aiOpenAdj={}; aiExtras={}; aiAddN=0; aiMode='text'; aiImg=null; aiNote=''; aiOff={};
  document.getElementById('aititle').textContent='Décris ton repas';
  document.getElementById('aistep1').hidden=false; document.getElementById('aistep2').hidden=true; document.getElementById('aistep3').hidden=true;
  document.getElementById('aistep2').innerHTML=''; document.getElementById('aistep3').innerHTML='';
}
// ---- Accès à l'IA : clé personnelle (stockée uniquement sur le téléphone) ou compte ----
// L'appel lui-même est dans src/core/ai.js : clé perso → Anthropic directement ;
// sinon compte connecté → fonction serveur avec quota du jour.
const KEYK='ai:key';
let aiPendingTxt='', aiPendingImg=null;
function aiKey(){ try{ return (sget(KEYK)||'').trim(); }catch(e){ return ''; } }
function aiReady(){ return !!aiKey() || MS.ai.accountReady(); }
function renderAiStatus(){
  const s=document.getElementById('pfAiS'); if(!s)return; const key=!!aiKey(), acc=MS.ai.accountReady();
  s.textContent=key?(MS.cloud.enabled?'Clé personnelle':'Connectée'):(acc?'Incluse avec ton compte':'Non connectée'); s.setAttribute('data-on',(key||acc)?'1':'0');
  document.getElementById('pfAiB').textContent=key?'Modifier':(acc?'Ma clé':'Ajouter ma clé');
}
async function aiCall(prompt,maxTokens,keyOverride,image){
  return MS.ai.call(prompt,maxTokens,keyOverride||aiKey(),image||null);
}
function aiErrMsg(e){
  switch(e&&e.code){
    case 'network': return 'Impossible de joindre l’IA. Vérifie ta connexion.';
    case 'auth': return 'Clé refusée par Anthropic. Vérifie-la dans Profil.';
    case 'credit': return 'Crédit insuffisant sur ton compte Anthropic. Ajoute quelques dollars dans Billing.';
    case 'rate': return 'Trop de demandes. Réessaie dans quelques secondes.';
    case 'busy': return 'Le service est saturé. Réessaie dans un instant.';
    case 'trunc': case 'parse': return 'L’IA a donné une réponse incomplète. Réessaie.'+(e.refunded?' Cette analyse ne t’est pas comptée.':'');
    case 'refusal': return 'L’IA n’a pas pu traiter cette demande. Reformule-la, ou ajoute l’aliment à la main.'+(e.refunded?' Cette analyse ne t’est pas comptée.':'');
    case 'quota': return 'Tu as utilisé tes '+((e.quota&&e.quota.limit)||3)+' analyses IA du jour. Elles reviennent demain.';
    case 'session': return 'Ta connexion au compte a expiré. Reconnecte-toi pour continuer.';
    default: return 'L’IA a répondu par une erreur'+(e&&e.status?' ('+e.status+')':'')+'.';
  }
}
function aiBtns(items){
  const s2=document.getElementById('aistep2'); const box=document.createElement('div'); box.className='ai-err';
  items.forEach(it=>{ if(it.msg){ const d=document.createElement('div'); d.className='err'; d.textContent=it.msg; box.appendChild(d); return; }
    const b=document.createElement('button'); b.type='button'; b.className=it.cls; b.textContent=it.t; b.onclick=it.fn; box.appendChild(b); });
  s2.innerHTML=''; s2.appendChild(box);
}
function aiKeepPending(txt){ aiPendingTxt=txt; aiPendingImg=aiMode==='photo'&&aiImg?{img:aiImg,note:aiNote}:null; }
function aiNoKey(txt){
  aiKeepPending(txt); document.getElementById('aistep1').hidden=true; document.getElementById('aistep2').hidden=false;
  if(MS.cloud.enabled){
    aiBtns([{msg:'Connecte-toi pour utiliser l’analyse IA : 3 analyses offertes chaque jour, sans clé à configurer. En attendant, tu peux scanner un produit ou ajouter un aliment à la main.'},
          {cls:'aibtn',t:'Me connecter',fn:()=>MS.openAccount({from:'ai'})},
          {cls:'aisec',t:'Utiliser ma propre clé',fn:openKey},
          {cls:'aisec',t:'Scanner un produit',fn:()=>{ aiClose(); scanOpen('meal'); }},
          {cls:'aisec',t:'Ajouter un aliment à la main',fn:()=>{ aiClose(); const b=document.getElementById('openpick'); if(b)b.click(); }}]);
    return;
  }
  aiBtns([{msg:'L’analyse IA n’est pas encore connectée. Ajoute ta clé personnelle (2 minutes, une seule fois). En attendant, tu peux scanner un produit ou ajouter un aliment à la main.'},
          {cls:'aibtn',t:'Ajouter ma clé',fn:openKey},
          {cls:'aisec',t:'Scanner un produit',fn:()=>{ aiClose(); scanOpen('meal'); }},
          {cls:'aisec',t:'Ajouter un aliment à la main',fn:()=>{ aiClose(); const b=document.getElementById('openpick'); if(b)b.click(); }}]);
}
function aiFail(txt,e){
  if(e&&e.code==='nokey'){ aiNoKey(txt); return; }
  const items=[{msg:aiErrMsg(e)}];
  if(e&&e.code==='auth'){ aiKeepPending(txt); items.push({cls:'aibtn',t:'Vérifier ma clé',fn:openKey}); }
  else if(e&&e.code==='session'){ aiKeepPending(txt); items.push({cls:'aibtn',t:'Me reconnecter',fn:()=>MS.openAccount({from:'ai'})}); }
  else if(e&&e.code==='quota'){ items.push({cls:'aibtn',t:'Ajouter un aliment à la main',fn:()=>{ aiClose(); const b=document.getElementById('openpick'); if(b)b.click(); }}); if(!aiKey())items.push({cls:'aisec',t:'Utiliser ma propre clé',fn:()=>{ aiKeepPending(txt); openKey(); }}); }
  else if(e&&e.code==='refusal'){
    if(aiMode==='photo'||!txt)items.push({cls:'aibtn',t:'Ajouter un aliment à la main',fn:()=>{ aiClose(); const b=document.getElementById('openpick'); if(b)b.click(); }});
    else items.push({cls:'aibtn',t:'Modifier ma description',fn:()=>{ aiReset(); const t=document.getElementById('aitext'); t.value=txt; t.focus(); }});
  }
  else if(aiMode==='photo'&&aiImg){ const im=aiImg, nt=aiNote; items.push({cls:'aibtn',t:'Réessayer',fn:()=>{ aiReset(); aiAnalyzePhoto(im,nt); }}); }
  else items.push({cls:'aibtn',t:'Réessayer',fn:()=>{ aiReset(); document.getElementById('aitext').value=txt; aiAnalyze(); }});
  items.push({cls:'aisec',t:'Scanner un produit',fn:()=>{ aiClose(); scanOpen('meal'); }});
  document.getElementById('aistep1').hidden=true; document.getElementById('aistep2').hidden=false; aiBtns(items);
}
function openKey(){ document.getElementById('keyin').value=aiKey(); const m=document.getElementById('keymsg'); m.textContent=''; m.classList.remove('err'); document.getElementById('keydel').hidden=!aiKey(); document.getElementById('keymodal').hidden=false; setTimeout(()=>document.getElementById('keyin').focus(),80); }
function closeKey(){ document.getElementById('keymodal').hidden=true; }
async function saveKey(){
  const v=document.getElementById('keyin').value.trim(), m=document.getElementById('keymsg'), b=document.getElementById('keysave');
  m.classList.remove('err');
  if(!v){ m.classList.add('err'); m.textContent='Colle d’abord ta clé.'; return; }
  if(!/^sk-ant-/.test(v)){ m.classList.add('err'); m.textContent='Une clé Anthropic commence par « sk-ant- ».'; return; }
  b.disabled=true; m.textContent='Test de la clé…';
  try{
    await aiCall('Réponds uniquement par le mot OK.',8,v);
    try{ sset(KEYK,v); }catch(e){}
    renderAiStatus(); m.textContent='Clé enregistrée. L’IA est connectée.';
    setTimeout(()=>{ closeKey(); if(document.getElementById('aimodal').hidden)return;
      if(aiPendingImg){ const p=aiPendingImg; aiPendingImg=null; aiPendingTxt=''; aiReset(); aiAnalyzePhoto(p.img,p.note); }
      else if(aiPendingTxt){ const t=aiPendingTxt; aiPendingTxt=''; aiReset(); document.getElementById('aitext').value=t; aiAnalyze(); } },900);
  }catch(e){ m.classList.add('err'); m.textContent=aiErrMsg(e); }
  b.disabled=false;
}
function delKey(){ try{ sset(KEYK,''); }catch(e){} renderAiStatus(); closeKey(); }
document.getElementById('pfAiB').onclick=openKey;
document.getElementById('keyclose').onclick=closeKey;
document.getElementById('keysave').onclick=saveKey;
document.getElementById('keydel').onclick=delKey;
document.getElementById('keymodal').addEventListener('click',e=>{ if(e.target.id==='keymodal')closeKey(); });
document.getElementById('keyin').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); saveKey(); } });
renderAiStatus();

// Une demande à l'IA. La même photo ou la même description dans les 30 minutes : l'analyse déjà faite revient,
// sans nouvel appel (ni analyse du quota). Réponse tronquée, refusée ou illisible : erreur, rien n'est gardé.
const AI_CACHE=new Map(), AI_CACHE_MS=30*60*1000;
function aiHash(t){ let h=2166136261>>>0; for(let i=0;i<t.length;i++){ h^=t.charCodeAt(i); h=Math.imul(h,16777619)>>>0; } return h.toString(36)+'.'+t.length; }
async function aiAsk(key,prompt,maxTokens,image){
  const c=AI_CACHE.get(key);
  if(c&&Date.now()-c.at<AI_CACHE_MS)return JSON.parse(JSON.stringify(c.v));
  const res=await aiCall(prompt,maxTokens,null,image||null);
  if(res.stop==='max_tokens'||res.stop==='refusal'){ const er=new Error(res.stop); er.code=res.stop==='refusal'?'refusal':'trunc'; er.refunded=!!res.refunded; throw er; }
  let t=String(res.text||'').replace(/```json|```/g,'').trim();
  const a=t.indexOf('{'), b=t.lastIndexOf('}'); if(a>=0&&b>a)t=t.slice(a,b+1);
  let parsed; try{ parsed=JSON.parse(t); }catch(pe){ const er=new Error('parse'); er.code='parse'; throw er; }
  AI_CACHE.set(key,{at:Date.now(),v:parsed}); if(AI_CACHE.size>6)AI_CACHE.delete(AI_CACHE.keys().next().value);
  return JSON.parse(JSON.stringify(parsed));
}
// La réponse de l'IA, mise en forme par src/nutrition/journee.js (deux formats acceptés : voir NUT.aiReview)
function aiSetData(rv,mode){
  aiData={ nom:rv.nom, base_kcal:rv.base.k, base_prot:rv.base.p, base_gluc:rv.base.known?rv.base.g:null, base_lip:rv.base.known?rv.base.l:null, questions:rv.items };
  aiData.questions.forEach(q=>{ aiAnswers[q.id]=q.def; if(mode==='photo'&&!q.sur)aiOff[q.id]=true; });
}
function aiTextPrompt(txt){
  return `Tu es un nutritionniste. L'utilisateur décrit un repas en français : "${txt}"

Liste chaque aliment séparément (6 au maximum, les plus caloriques d'abord), avec un nom court et précis en français, cuisson comprise (ex. « riz blanc cuit », « blanc de poulet grillé »). Pour chacun :
- "donne" : true si l'utilisateur a donné sa quantité (« 150 g de riz », « 2 œufs », « une cuillère d'huile »), false sinon ;
- une question sur sa quantité et 3 options. Quantité donnée : l'option du milieu est EXACTEMENT cette quantité, les deux autres un peu moins et un peu plus. Sinon : petite, moyenne (la portion la plus courante) et grande portion ;
- pour chaque option, ce qu'elle apporte : kcal (k), protéines (p), glucides (gluc) et lipides (lip), en grammes ;
- un curseur pour régler précisément : unité, min, max, pas, valeurs pour 1 unité, valeur par défaut = la quantité donnée ou ta meilleure estimation.

Réponds UNIQUEMENT en JSON, sans texte ni backticks :
{"nom":"Nom court du repas","aliments":[{"n":"Riz blanc cuit","donne":true,"q":"Quelle quantité de riz ?","options":[{"l":"120 g","k":156,"p":3.2,"gluc":34,"lip":0.4},{"l":"150 g","k":195,"p":4,"gluc":42,"lip":0.5},{"l":"180 g","k":234,"p":4.9,"gluc":50,"lip":0.5}],"slider":{"unit":"g","min":30,"max":400,"step":10,"k_per_unit":1.3,"p_per_unit":0.027,"gluc_per_unit":0.28,"lip_per_unit":0.003,"default":150}}]}

Règles : glucides hors fibres, comme sur les étiquettes françaises. Les libellés indiquent une quantité concrète (« 150 g », « 2 œufs », « 1 c. à soupe »). N'ajoute pas d'aliment que l'utilisateur n'a pas cité, sauf un : si aucune sauce ni matière grasse n'est citée, ajoute TOUJOURS en dernier la sauce ou la matière grasse de cuisson (c'est la source de calories la plus souvent oubliée), avec "donne" : false et « Aucune » à 0 kcal en première option ; adapte-la au plat : mayo, sauce blanche ou ketchup pour un wrap ou un sandwich, spray, filet d'huile ou beurre pour un plat poêlé, vinaigrette légère ou classique pour une salade. Si le texte ne décrit pas un repas, réponds {"nom":"","aliments":[]}.`;
}
async function aiAnalyze(){
  const txt=document.getElementById('aitext').value.trim(); if(!txt)return;
  if(!aiReady()){ aiNoKey(txt); return; }
  aiMode='text';
  document.getElementById('aistep1').hidden=true;
  const s2=document.getElementById('aistep2'); s2.hidden=false;
  s2.innerHTML='<div class="spin"><i></i> Analyse du repas…</div>';
  try{
    const rv=NUT.aiReview(await aiAsk('t:'+aiHash(NUT.fold(txt).replace(/\s+/g,' ')),aiTextPrompt(txt),2400));
    if(!rv.items.length&&!rv.base.k){ aiNoText(txt); return; }
    aiSetData(rv,'text');
    renderQuestions();
  }catch(e){ aiFail(txt,e); }
}
// Rien de reconnu dans la description : on réécrit, ou on passe par Mes aliments
function aiNoText(txt){
  aiBtns([{msg:'Je n’ai pas reconnu de repas dans ce texte. Cite les aliments, par exemple « 150 g de riz et 180 g de poulet ».'},
    {cls:'aibtn',t:'Réécrire',fn:()=>{ aiReset(); document.getElementById('aitext').value=txt; aiLocalRender(); setTimeout(()=>document.getElementById('aitext').focus(),60); }},
    {cls:'aisec',t:'Ajouter un aliment à la main',fn:()=>{ aiClose(); const b=document.getElementById('openpick'); if(b)b.click(); }}]);
}
// ---- Photo du plat ----
const AI_PHOTO_MAX=1024;
function aiPhotoPick(){ const i=document.getElementById('aiphoto'); if(!i)return; i.value=''; i.click(); }
// Photo réduite à 1024 px de côté, en JPEG (sens de la photo respecté), pour l'envoi et l'aperçu
async function aiImageOf(file){
  let src=null, url=null;
  try{ src=await createImageBitmap(file,{imageOrientation:'from-image'}); }
  catch(e){ url=URL.createObjectURL(file); src=await new Promise((ok,ko)=>{ const im=new Image(); im.onload=()=>ok(im); im.onerror=ko; im.src=url; }); }
  try{
    const w=src.width||src.naturalWidth, h=src.height||src.naturalHeight; if(!w||!h)throw new Error('vide');
    const k=Math.min(1,AI_PHOTO_MAX/Math.max(w,h)), c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(w*k)); c.height=Math.max(1,Math.round(h*k));
    const g=c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,c.width,c.height); g.drawImage(src,0,0,c.width,c.height);
    const durl=c.toDataURL('image/jpeg',0.82);
    return { media_type:'image/jpeg', data:durl.slice(durl.indexOf(',')+1), url:durl };
  } finally { if(src&&src.close)src.close(); if(url)URL.revokeObjectURL(url); }
}
function aiPhotoPrompt(note){
  return `Tu es un nutritionniste. Voici la photo d'un repas.${note?` L'utilisateur précise : "${note}".`:''}

Liste les aliments que tu vois, chacun séparément (6 au maximum, les plus caloriques d'abord), avec un nom court et précis en français, cuisson comprise (ex. « riz blanc cuit », « blanc de poulet grillé », « frites »). "sur" : true si tu le vois clairement, false si tu le devines (sauce, huile, fromage fondu…).

Pour chaque aliment, une question sur sa quantité et 3 options (petite, moyenne, grande) estimées d'après la photo (taille de l'assiette, des couverts, des morceaux) : l'option du milieu est ton estimation la plus probable. Pour chaque option, ce qu'elle apporte : kcal (k), protéines (p), glucides (gluc) et lipides (lip), en grammes. Ajoute un curseur pour régler précisément : unité, min, max, pas, valeurs pour 1 unité, valeur par défaut = ton estimation.

Réponds UNIQUEMENT en JSON, sans texte ni backticks :
{"nom":"Nom court du plat","aliments":[{"n":"Riz blanc cuit","sur":true,"q":"Quelle quantité de riz ?","options":[{"l":"100 g","k":130,"p":2.7,"gluc":28,"lip":0.3},{"l":"150 g","k":195,"p":4,"gluc":42,"lip":0.5},{"l":"220 g","k":286,"p":5.9,"gluc":62,"lip":0.7}],"slider":{"unit":"g","min":30,"max":400,"step":10,"k_per_unit":1.3,"p_per_unit":0.027,"gluc_per_unit":0.28,"lip_per_unit":0.003,"default":150}}]}

Règles : glucides hors fibres, comme sur les étiquettes françaises. Les libellés indiquent une quantité concrète (« 150 g », « 2 œufs », « 1 c. à soupe »). Si le plat est cuisiné (poêlé, frit, en sauce), ajoute en dernier « Huile ou beurre de cuisson » avec "sur" : false et « Aucune » à 0 kcal en première option : c'est l'oubli le plus fréquent. Si la photo ne montre pas de repas, réponds {"nom":"","aliments":[]}.`;
}
async function aiAnalyzePhoto(img,note){
  aiMode='photo'; aiImg=img; aiNote=note||'';
  document.getElementById('aititle').textContent='Ton assiette';
  if(!aiReady()){ aiNoKey(''); return; }
  document.getElementById('aistep1').hidden=true;
  const s2=document.getElementById('aistep2'); s2.hidden=false;
  s2.innerHTML='<div class="plate-wait"><img src="'+img.url+'" alt="Ta photo"><div class="spin"><i></i> L’IA regarde ton assiette…</div></div>';
  try{
    const rv=NUT.aiReview(await aiAsk('p:'+aiHash(img.data)+':'+aiHash(aiNote),aiPhotoPrompt(aiNote),2600,img));
    if(!rv.items.length){ aiNoFood(); return; }
    aiSetData(rv,'photo'); aiData.nom=aiData.nom||'Mon assiette'; aiData.base_gluc=0; aiData.base_lip=0;
    renderQuestions();
  }catch(e){ aiFail('',e); }
}
function aiNoFood(){
  aiBtns([{msg:'Je ne vois pas de repas sur cette photo. Prends le plat bien en face, ou décris-le.'},
    {cls:'aibtn',t:'Reprendre une photo',fn:aiPhotoPick},
    {cls:'aisec',t:'Décrire mon repas',fn:()=>{ aiReset(); setTimeout(()=>document.getElementById('aitext').focus(),60); }}]);
}
document.getElementById('aiphoto').addEventListener('change',async e=>{
  const f=e.target.files&&e.target.files[0]; if(!f)return;
  const m=document.getElementById('aimodal'), note=m.hidden?'':document.getElementById('aitext').value.trim();
  m.hidden=false; aiReset(); aiMode='photo';
  document.getElementById('aititle').textContent='Ton assiette';
  document.getElementById('aistep1').hidden=true;
  const s2=document.getElementById('aistep2'); s2.hidden=false; s2.innerHTML='<div class="spin"><i></i> Lecture de la photo…</div>';
  let img;
  try{ img=await aiImageOf(f); }
  catch(err){ aiBtns([{msg:'Impossible de lire cette photo. Essaie avec une autre, ou décris ton repas.'},{cls:'aibtn',t:'Choisir une autre photo',fn:aiPhotoPick},{cls:'aisec',t:'Décrire mon repas',fn:()=>aiReset()}]); return; }
  aiAnalyzePhoto(img,note);
});
document.getElementById('aiphotoBtn').onclick=aiPhotoPick;
document.getElementById('aiphoto2').onclick=aiPhotoPick;

const EXTRAS=[
 {id:'x1',l:'🥄 Huile / beurre',k:110,p:0,g:0,f:12},
 {id:'x2',l:'🥫 Sauce (mayo, crème)',k:95,p:0,g:1,f:10},
 {id:'x3',l:'🍅 Ketchup / sauce légère',k:25,p:0,g:6,f:0},
 {id:'x4',l:'🧀 Fromage râpé',k:80,p:5,g:0,f:6.5},
 {id:'x5',l:'🍞 Pain',k:80,p:3,g:15,f:1},
 {id:'x6',l:'🥤 Boisson sucrée',k:140,p:0,g:35,f:0},
 {id:'x7',l:'🍫 Dessert / sucrerie',k:180,p:2,g:24,f:9}
];
let aiSlider={}, aiOpenAdj={}, aiExtras={}, aiAddN=0;
// Liste d'aliments (la photo, ou une description lue aliment par aliment) : chacun se coche, se décoche, et dit
// d'où vient sa valeur. Ancienne description (une question par aliment incertain, le reste dans la base) : des questions.
const aiIsList=()=>aiMode==='photo'||(aiData.questions||[]).some(q=>q.n);
// D'où vient la valeur d'un aliment : quantité donnée, estimée par l'IA, peut-être (photo), mes aliments, produit scanné
function aiTag(q){
  const S=aiSlider[q.id];
  if(S&&S.mine)return '<small class="pi-tag mine">mes aliments</small>';
  if(S&&S.name)return '<small class="pi-tag mine">produit scanné</small>';
  if(aiMode==='photo')return q.sur?'':'<small>peut-être</small>';
  return q.donne?'<small class="pi-tag ok">quantité donnée</small>':'<small class="pi-tag">quantité estimée</small>';
}
// Les grammes de la quantité choisie (option « 150 g » ou curseur en grammes) ; null sinon
function aiGramsOf(q){
  const S=aiSlider[q.id];
  if(typeof S==='number')return q.slider&&String(q.slider.unit||'g')==='g'?S:null;
  const op=(q.options||[])[aiAnswers[q.id]], m=op&&String(op.l).match(/(\d+(?:[.,]\d+)?)\s*g\b/i);
  return m?parseFloat(m[1].replace(',','.')):null;
}
// Un aliment de Mes aliments qui correspond à ce que l'IA a reconnu (« Riz cuit » pour « Riz blanc cuit ») : tous
// ses mots sont dans le nom de l'IA, sa portion est en grammes. Le plus précis (nom le plus long) d'abord.
function aiMineFor(q){
  if(!q.n||!(q.options||[]).length)return null;
  let best=null;
  foodlib.forEach(f=>{ if(!NUT.isListed(f)||f.rec)return; const a=RCP.unitAmount(f.u); if(!a||a.unit!=='g')return;
    if(!NUT.matches(q.n,f.n))return; const w=NUT.fold(f.n).length; if(!best||w>best.w)best={f:f,w:w}; });
  return best?best.f:null;
}
// Les valeurs de Grind pour une quantité d'un aliment de Mes aliments (calcul : src/nutrition/journee.js)
function aiMineValues(f,q){ const v=NUT.entryValues(f,q), r=x=>x==null?null:Math.round(x*10)/10;
  return {kcal:Math.round(v.k),prot:r(v.p),gluc:r(v.g),lip:r(v.l),name:f.n,mine:f.id,lbl:NUT.qtyLabel(f.u,q),val:NUT.amountOf(f.u,q)?NUT.amountOf(f.u,q).v:q}; }
function renderQuestions(){
  const s2=document.getElementById('aistep2'); s2.innerHTML='';
  document.getElementById('aititle').textContent=aiData.nom||'Ton repas';
  const photo=aiMode==='photo', list=aiIsList();
  if(list){
    const qs=aiData.questions||[], on=qs.filter(q=>!aiOff[q.id]).length;
    const h=document.createElement('div'); h.className='plate';
    h.innerHTML=(photo&&aiImg?`<img src="${aiImg.url}" alt="Ta photo">`:'')+`<div><p class="plate-t">${qs.length} aliment${qs.length>1?'s':''} ${photo?'repéré'+(qs.length>1?'s':''):'compris'}${on<qs.length?' · '+on+' gardé'+(on>1?'s':''):''}</p><p class="plate-s">${photo?'Quantités estimées d’après la photo : décoche ce qui n’est pas dans ton assiette, puis vérifie-les.':'Vérifie chaque aliment et sa quantité : décoche ce qui n’y est pas.'}</p></div>`;
    s2.appendChild(h);
  }
  (aiData.questions||[]).forEach(q=>{
    const b=document.createElement('div'); b.className='qblock'+(list?' pi'+(aiOff[q.id]?' off':''):'');
    if(list){
      const off=!!aiOff[q.id], hd=document.createElement('button'); hd.type='button'; hd.className='pi-h'; hd.setAttribute('aria-pressed',String(!off));
      hd.innerHTML=`<i class="pi-c" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 20 20"><path d="M4 10.5l4 4 8-9" stroke="currentColor" stroke-width="2.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></i><span class="pi-n">${esc(q.n)}${aiTag(q)}</span><span class="pi-k">${off?'':Math.round(qContrib(q).k)+' kcal'}</span>`;
      hd.onclick=()=>{ if(aiOff[q.id])delete aiOff[q.id]; else aiOff[q.id]=true; renderQuestions(); };
      b.appendChild(hd);
      if(off){ s2.appendChild(b); return; }
    }
    const S0=aiSlider[q.id];
    if(!(q.options||[]).length){
      // un aliment ajouté depuis Mes aliments : sa quantité, ses valeurs ; on le retire en le décochant
      if(S0&&S0.name){ const m1=x=>x==null?'–':frNum(x); b.insertAdjacentHTML('beforeend',`<div class="ai-scan"><div class="ai-scan-n">${esc(S0.name)} (${esc(S0.lbl||S0.val+' g')})</div><div class="ai-scan-m">${S0.kcal} kcal · P ${m1(S0.prot)} · G ${m1(S0.gluc)} · L ${m1(S0.lip)}</div></div>`); }
      s2.appendChild(b); return;
    }
    b.insertAdjacentHTML('beforeend',`<div class="qq">${esc(q.q)}</div>`);
    const o=document.createElement('div'); o.className='qopts';
    (q.options||[]).forEach((op,i)=>{ const btn=document.createElement('button'); btn.textContent=op.l;
      if(aiSlider[q.id]==null && aiAnswers[q.id]===i)btn.classList.add('on');
      btn.onclick=()=>{ aiAnswers[q.id]=i; delete aiSlider[q.id]; renderQuestions(); }; o.appendChild(btn); });
    b.appendChild(o);
    const scanbtn=document.createElement('button'); scanbtn.className='scanbtn'; scanbtn.textContent='📱 Scanner le produit';
    scanbtn.onclick=()=>scanStart(q.id); b.appendChild(scanbtn);
    // la même quantité avec un aliment de Mes aliments : les valeurs de Grind plutôt que l'estimation
    const mine=list&&!(S0&&S0.name)?aiMineFor(q):null, gr=mine?aiGramsOf(q):null;
    if(mine&&gr){ const a=RCP.unitAmount(mine.u), qq=gr/a.per, mb=document.createElement('button'); mb.type='button'; mb.className='scanbtn ai-mine';
      mb.textContent='Avec mon aliment « '+mine.n+' » · '+nf(mine.k*qq)+' kcal';
      mb.onclick=()=>{ aiSlider[q.id]=aiMineValues(mine,qq); renderQuestions(); }; b.appendChild(mb); }
    if(aiSlider[q.id] && aiSlider[q.id].name){ const sc=document.createElement('div');
      const S=aiSlider[q.id], m1=x=>x==null?'–':frNum(x);
      sc.innerHTML=`<div class="ai-scan"><div class="ai-scan-n">${esc(S.name)} (${esc(S.lbl||S.val+' g')})</div><div class="ai-scan-m">${S.kcal} kcal · P ${m1(S.prot)} · G ${m1(S.gluc)} · L ${m1(S.lip)}</div></div>`;
      b.appendChild(sc);
    }
    const sl=q.slider;
    if(sl && sl.min!=null && sl.max!=null){
      const tgl=document.createElement('button'); tgl.className='adjtgl';
      tgl.textContent = aiOpenAdj[q.id] ? 'Masquer l\'ajustement' : 'Ajuster précisément';
      tgl.onclick=()=>{ aiOpenAdj[q.id]=!aiOpenAdj[q.id];
        if(aiOpenAdj[q.id] && aiSlider[q.id]==null) aiSlider[q.id]= sl.default!=null? sl.default : Math.round((sl.min+sl.max)/2);
        renderQuestions(); };
      b.appendChild(tgl);
      if(aiOpenAdj[q.id]){
        const val = typeof aiSlider[q.id]==='number'? aiSlider[q.id] : (sl.default||sl.min);
        const box=document.createElement('div'); box.className='adjbox';
        box.innerHTML=`<div class="adjtop"><span class="al">Quantité précise</span><span class="av">${val} ${sl.unit||'g'}</span></div>`;
        const r=document.createElement('input'); r.type='range'; r.min=sl.min; r.max=sl.max; r.step=sl.step||1; r.value=val;
        r.addEventListener('input',e=>{ aiSlider[q.id]=parseFloat(e.target.value);
          box.querySelector('.av').textContent=aiSlider[q.id]+' '+(sl.unit||'g'); updateEstim(); });
        r.addEventListener('change',()=>renderQuestions());
        box.appendChild(r);
        const ends=document.createElement('div'); ends.className='adjends';
        ends.innerHTML=`<span>${sl.min} ${sl.unit||'g'}</span><span>${sl.max} ${sl.unit||'g'}</span>`;
        box.appendChild(ends); b.appendChild(box);
      }
    }
    s2.appendChild(b);
  });
  const ex=document.createElement('div'); ex.className='extras';
  ex.innerHTML='<div class="eh">Autre chose ?</div><div class="es">'+(list?'Un aliment oublié : ajoute-le depuis tes aliments, ou touche un oubli classique.':'Les oublis classiques — tape ce que tu as pris en plus.')+'</div>';
  const add=document.createElement('button'); add.type='button'; add.className='scanbtn ai-add'; add.textContent='＋ Ajouter un aliment oublié';
  add.onclick=aiAddMine; ex.appendChild(add);
  const ec=document.createElement('div'); ec.className='exchips';
  EXTRAS.forEach(x=>{ const btn=document.createElement('button'); btn.innerHTML=`${x.l}<small>+${x.k}</small>`;
    if(aiExtras[x.id])btn.classList.add('on');
    btn.onclick=()=>{ aiExtras[x.id]=!aiExtras[x.id]; renderQuestions(); }; ec.appendChild(btn); });
  ex.appendChild(ec); s2.appendChild(ex);
  const t=aiTotals();
  const est=document.createElement('div'); est.className='estim'; est.id='aiestim';
  est.innerHTML=`<div class="en2">${esc(aiData.nom||'Repas')}</div><div class="ev">${t.k} kcal</div><div class="ep">${aiMacTxt(t)}</div><p class="e-est">${aiEstNote()}</p>`;
  s2.appendChild(est);
  const lbl=document.createElement('label'); lbl.className='savetpl';
  lbl.innerHTML='<input type="checkbox" id="aitpl" checked> Enregistrer comme repas habituel (1 tap la prochaine fois)';
  s2.appendChild(lbl);
  const ok=document.createElement('button'); ok.className='aibtn'; ok.textContent='Ajouter à ma journée'; ok.onclick=aiConfirm; s2.appendChild(ok);
}
// Ce que vaut le total : une estimation de l'IA dès qu'un aliment compté vient d'elle ; sinon les valeurs de
// Mes aliments et des produits scannés (calculées par Grind)
function aiEstNote(){
  const ai=(+aiData.base_kcal>0)||(aiData.questions||[]).some(q=>!aiOff[q.id]&&!(aiSlider[q.id]&&aiSlider[q.id].name));
  return ai?'Estimation de l’IA : vérifie les quantités avant d’ajouter.':'Calculé avec tes aliments et les produits scannés.';
}
// Un aliment oublié, pris dans Mes aliments (sans appel à l'IA) : il rejoint la liste avec sa quantité
function aiAddMine(){
  pickFoodSheet({ title:'Ajouter un aliment oublié', ok:'Ajouter au repas', onPick:(f,q)=>{
    const id='m'+(++aiAddN);
    aiData.questions.push({ id:id, n:f.n, q:'', sur:true, donne:true, options:[], slider:null, def:0 });
    aiSlider[id]=aiMineValues(f,q);
    renderQuestions();
  } });
}
// Choisir un aliment de Mes aliments puis sa quantité, dans une fenêtre au-dessus : la recherche du sélecteur
// (sans accents, favoris et habitudes d'abord), puis grammes ou portions. Rien n'est noté ici : onPick(aliment, q).
function pickFoodSheet({ title, ok='Ajouter', onPick }){
  const node=document.createElement('div'); node.className='sheet tr-sheet qt-sheet pk-sheet';
  node.innerHTML='<div class="sheeth"><span class="st">'+esc(title)+'</span><button type="button" aria-label="Fermer" data-k="x">✕</button></div>'+
    '<label class="pk-q">'+TRUI.ICON.search+'<input type="search" placeholder="Un aliment de ta liste…" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-label="Chercher un aliment"></label>'+
    '<div class="foodresults pk-res"></div><div class="pk-qty" hidden></div>';
  const close=TRUI.openLayer(node,{ label:title });
  const inp=node.querySelector('input[type="search"]'), res=node.querySelector('.pk-res'), qty=node.querySelector('.pk-qty');
  let use={}; try{ use=FRG.usages(foodlog,foodlib,new Date()); }catch(e){}
  const list=()=>{ const l=NUT.pickerList(foodlib,inp.value,use,30);
    res.innerHTML=l.length?l.map(f=>'<button type="button" class="fr" data-f="'+esc(f.id)+'"><span class="frn">'+esc(f.n)+'<small>'+esc(f.u)+'</small></span><span class="frk">'+nf(f.k)+' kcal</span></button>').join(''):'<div class="none">Aucun aliment trouvé dans ta liste.</div>'; };
  const choose=f=>{
    const a=RCP.unitAmount(f.u);
    res.hidden=true; inp.closest('.pk-q').hidden=true; qty.hidden=false;
    qty.innerHTML='<p class="qt-per"><b>'+esc(f.n)+'</b> · '+esc(nf(f.k)+' kcal pour '+f.u)+'</p>'+
      '<div class="sr-q"><label for="pkIn">Quantité</label><div class="sr-qi"><input id="pkIn" type="text" inputmode="decimal" autocomplete="off" value="'+(a?frNum(a.per):'1')+'"><span>'+(a?a.unit:'portion(s)')+'</span></div></div>'+
      '<p class="qt-err" hidden>Tape une quantité, par exemple '+(a?'150':'1,5')+'.</p>'+
      '<button type="button" class="sr-add" data-k="ok">'+esc(ok)+'</button><button type="button" class="sr-again" data-k="back">Choisir un autre aliment</button>';
    const qi=qty.querySelector('#pkIn'); setTimeout(()=>{ try{ qi.focus({preventScroll:true}); qi.select(); }catch(e){} },60);
    qty.onclick=ev=>{ const b=ev.target.closest('[data-k]'); if(!b)return;
      if(b.dataset.k==='back'){ qty.hidden=true; res.hidden=false; inp.closest('.pk-q').hidden=false; inp.focus(); return; }
      const q=NUT.qtyFromInput(f.u,qi.value); if(q==null){ qty.querySelector('.qt-err').hidden=false; qi.focus(); return; }
      close(); onPick(f,q); };
    qi.addEventListener('keydown',ev=>{ if(ev.key==='Enter'){ ev.preventDefault(); qty.querySelector('[data-k="ok"]').click(); } });
  };
  inp.addEventListener('input',list);
  node.addEventListener('click',ev=>{ if(ev.target.closest('[data-k="x"]')){ close(); return; } const b=ev.target.closest('[data-f]'); if(b){ const f=foodById(b.dataset.f); if(f)choose(f); } });
  list(); setTimeout(()=>{ try{ inp.focus({preventScroll:true}); }catch(e){} },80);
}
function updateEstim(){ const t=aiTotals(); const e=document.getElementById('aiestim'); if(!e)return;
  e.querySelector('.ev').textContent=t.k+' kcal'; e.querySelector('.ep').textContent=aiMacTxt(t);
  if(aiMode==='photo')document.querySelectorAll('#aistep2 .pi').forEach((b,i)=>{ const q=aiData.questions[i], k=b.querySelector('.pi-k'); if(q&&k&&!aiOff[q.id])k.textContent=Math.round(qContrib(q).k)+' kcal'; }); }
function aiMacTxt(t){ return t.p+' g de protéines'+(t.known?' · '+t.g+' g de glucides · '+t.l+' g de lipides':''); }
// Ce qu'apporte un aliment : produit scanné, quantité au curseur, ou option choisie
const aiNum=x=>(typeof x==='number'&&isFinite(x))?x:0;
function qContrib(q){
  const S=aiSlider[q.id]; let k=0,p=0,g=0,l=0,known=false;
  if(S && S.kcal!=null){ k=S.kcal; p=aiNum(S.prot); g=aiNum(S.gluc); l=aiNum(S.lip); known=S.gluc!=null||S.lip!=null; }
  else if(typeof S==='number' && q.slider){ const sl=q.slider; k=S*aiNum(sl.k_per_unit); p=S*aiNum(sl.p_per_unit); g=S*aiNum(sl.gluc_per_unit); l=S*aiNum(sl.lip_per_unit); known=sl.gluc_per_unit!=null||sl.lip_per_unit!=null; }
  else { const op=(q.options||[])[aiAnswers[q.id]]; if(op){ k=aiNum(op.k); p=aiNum(op.p); g=aiNum(op.gluc); l=aiNum(op.lip); known=op.gluc!=null||op.lip!=null; } }
  return {k:k,p:p,g:g,l:l,known:known};
}
// Totaux du repas. Glucides et lipides : comptés si l'IA les a donnés (sinon le repas les aura « à compléter »).
// Photo : seulement les aliments gardés.
function aiTotals(){ const num=aiNum;
  let k=num(aiData.base_kcal), p=num(aiData.base_prot), g=num(aiData.base_gluc), l=num(aiData.base_lip);
  let known=aiData.base_gluc!=null||aiData.base_lip!=null;
  (aiData.questions||[]).forEach(q=>{
    if(aiOff[q.id])return;
    const c=qContrib(q); k+=c.k; p+=c.p; g+=c.g; l+=c.l; if(c.known)known=true;
  });
  EXTRAS.forEach(x=>{ if(aiExtras[x.id]){ k+=x.k; p+=x.p; g+=x.g; l+=x.f; } });
  return {k:Math.round(k), p:Math.round(p), g:Math.round(g), l:Math.round(l), known:known};
}
// Le repas analysé se note aliment par aliment : chaque ligne reste modifiable dans Mes repas (quantité précise).
// Un aliment de Mes aliments ou un produit scanné se note tel quel. Une estimation de l'IA devient un aliment
// ponctuel (tmp…, caché de Mes aliments), pour 100 g quand sa quantité est au curseur en grammes, sinon pour la
// portion choisie (« 150 g », « 1 c. à soupe »). « Repas habituel » coché : le repas entier rejoint aussi Mes
// aliments, en favori, pour le noter d'un geste la prochaine fois (le même repas déjà gardé n'est pas recopié).
function aiNewId(pre){ let t=Date.now(), id=pre+t; while(foodById(id)){ t++; id=pre+t; } return id; }
function aiLines(){
  const r1=x=>(x==null||!isFinite(x))?null:Math.round(x*10)/10, lines=[];
  const tmp=(n,u,k,p,g,l,q)=>{ if(!(k>0)||!(q>0))return; const id=aiNewId('tmp'); foodlib.push({id:id,n:String(n||'Aliment').slice(0,60),k:Math.round(k),p:r1(p)||0,g:r1(g),l:r1(l),u:u}); lines.push({fid:id,q:q}); };
  (aiData.questions||[]).forEach(q=>{
    if(aiOff[q.id])return;
    const S=aiSlider[q.id];
    if(S&&S.mine){ const f=foodById(S.mine); if(f){ const a=RCP.unitAmount(f.u); lines.push({fid:f.id,q:a?S.val/a.per:S.val}); return; } }
    if(S&&S.prod){ const f=scanProductFood(S.prod), a=RCP.unitAmount(f.u); lines.push({fid:f.id,q:a?S.val/a.per:1}); return; }
    if(typeof S==='number'&&q.slider){ const sl=q.slider, unit=String(sl.unit||'g'), h=x=>x==null?null:x*100;
      if(unit==='g'||unit==='ml')tmp(q.n,'100 '+unit,aiNum(sl.k_per_unit)*100,aiNum(sl.p_per_unit)*100,h(sl.gluc_per_unit),h(sl.lip_per_unit),S/100);
      else tmp(q.n,'1 '+unit,aiNum(sl.k_per_unit),aiNum(sl.p_per_unit),sl.gluc_per_unit,sl.lip_per_unit,S);
      return; }
    const op=(q.options||[])[aiAnswers[q.id]];
    if(op)tmp(q.n,String(op.l||'1 portion'),aiNum(op.k),aiNum(op.p),op.gluc,op.lip,1);
  });
  EXTRAS.forEach(x=>{ if(aiExtras[x.id])tmp(x.l.replace(/^\S+\s+/,''),'1 portion',x.k,x.p,x.g,x.f,1); });
  return lines;
}
function aiConfirm(){
  const t=aiTotals(), nom=aiData.nom||'Repas';
  const tpl=document.getElementById('aitpl'), keep=tpl?tpl.checked:false;
  // le repas entier : gardé dans Mes aliments (repas habituel), sans doublon si le même y est déjà
  const v={n:nom,k:t.k,p:t.p,g:t.known?t.g:null,l:t.known?t.l:null,u:'1 portion'};
  const habit=()=>{ const same=foodlib.find(f=>NUT.isListed(f)&&!f.rec&&f.n===v.n&&f.k===v.k&&f.p===v.p&&f.u===v.u);
    if(same){ same.fav=1; return { f:same, made:false }; } const f=Object.assign({id:aiNewId('c')},v,{fav:1}); foodlib.push(f); return { f:f, made:true }; };
  // ancienne réponse de l'IA (un plat de base et des questions sans noms d'aliments) : le repas en une ligne, comme avant
  if(+aiData.base_kcal>0||(aiData.questions||[]).some(q=>!q.n)){
    if(!(t.k>0)){ aiClose(); TRUI.toast('Rien à ajouter : aucun aliment gardé.'); return; }
    const f=keep?habit().f:Object.assign({id:aiNewId('tmp')},v); if(!keep)foodlib.push(f);
    saveFoodlib(); logFood(f.id); aiClose(); return;
  }
  const lines=aiLines();
  if(!lines.length){ saveFoodlib(); aiClose(); TRUI.toast('Rien à ajouter : aucun aliment gardé.'); return; }
  const arr=dayEntries().slice();
  lines.forEach(L=>{ const q=Math.round(L.q*10000)/10000; const e=arr.find(x=>x.fid===L.fid); if(e)e.q=Math.round((e.q+q)*10000)/10000; else arr.push({fid:L.fid,q:q}); });
  const kept=keep?habit():null;
  saveFoodlib(); setDayEntries(arr); renderMeals();
  aiClose();
  const n=lines.length;
  TRUI.toast(nom+' : '+n+' aliment'+(n>1?'s':'')+' ajouté'+(n>1?'s':'')+', '+nf(t.k)+' kcal'+(kept?(kept.made?' ; gardé dans tes repas habituels':' ; déjà dans tes repas habituels'):''));
}
// En décrivant : ce qui est déjà dans Mes aliments (une recette, un repas habituel) se note en un toucher, sans
// appel à l'IA (ni analyse du quota). Les mots de l'aliment dans le texte, ou le texte dans son nom.
function aiLocalRender(){
  const box=document.getElementById('aiLocal'); if(!box)return;
  const t=document.getElementById('aitext').value;
  let use={}; try{ use=FRG.usages(foodlog,foodlib,new Date()); }catch(e){}
  const l=NUT.suggestFromText(foodlib,t,use,3);
  box.hidden=!l.length;
  box.innerHTML=l.length?'<p class="ai-local-t">Déjà dans tes aliments, sans analyse :</p><div class="ai-local-l">'+l.map(f=>'<button type="button" class="qchip" data-f="'+esc(f.id)+'" aria-label="'+esc('Noter '+f.n+', '+nf(f.k)+' kcal')+'">'+esc(f.n)+'<small>'+nf(f.k)+'</small></button>').join('')+'</div>':'';
}
document.getElementById('aitext').addEventListener('input',aiLocalRender);
document.getElementById('aiLocal').addEventListener('click',e=>{ const b=e.target.closest('[data-f]'); if(!b)return; const f=foodById(b.dataset.f); if(!f)return;
  aiClose(); logFood(f.id); TRUI.toast(f.n+' : ajouté à ta journée'); });
document.getElementById('aibtn').onclick=aiOpen;
document.getElementById('aiclose').onclick=aiClose;
document.getElementById('aigo').onclick=aiAnalyze;
document.getElementById('aimodal').addEventListener('click',e=>{ if(e.target.id==='aimodal')aiClose(); });
