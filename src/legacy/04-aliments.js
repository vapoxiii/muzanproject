// ---- Bibliothèque d'aliments + repas du jour ----
// Valeurs par portion : k kcal, p protéines, g glucides (hors fibres, comme sur les étiquettes), l lipides.
const FOOD_SEED=[
 {id:'f1',n:'Skyr nature',k:95,p:15,g:6,l:0.3,u:'pot 150g'},
 {id:'f2',n:'Fromage blanc 0%',k:47,p:8,g:4,l:0.2,u:'100 g'},
 {id:'f3',n:'Œuf',k:78,p:6,g:0.4,l:5.3,u:'1 œuf'},
 {id:'f4',n:'Blanc de poulet',k:165,p:31,g:0,l:3.6,u:'100 g'},
 {id:'f5',n:'Thon au naturel',k:116,p:26,g:0,l:0.8,u:'boîte 100g'},
 {id:'f6',n:'Riz cuit',k:130,p:2.7,g:28,l:0.3,u:'100 g'},
 {id:'f7',n:'Pâtes cuites',k:158,p:6,g:29,l:0.9,u:'100 g'},
 {id:'f8',n:"Flocons d'avoine",k:150,p:5,g:23,l:2.8,u:'40 g'},
 {id:'f9',n:'Banane',k:105,p:1.3,g:24,l:0.4,u:'1 moyenne'},
 {id:'f10',n:'Pomme',k:95,p:0.5,g:21,l:0.3,u:'1 moyenne'},
 {id:'f11',n:'Pain complet',k:80,p:4,g:12,l:1.1,u:'1 tranche'},
 {id:'f12',n:'Whey',k:120,p:24,g:3,l:1.5,u:'dose 30g'},
 {id:'f13',n:"Huile d'olive",k:119,p:0,g:0,l:13.5,u:'1 c. à soupe'},
 {id:'f14',n:'Amandes',k:174,p:6,g:2.5,l:15,u:'30 g'},
 {id:'f15',n:'Yaourt grec',k:130,p:13,g:6,l:6,u:'150 g'},
 {id:'f16',n:'Lait 1/2 écrémé',k:92,p:7,g:9.6,l:3.2,u:'200 ml'},
 {id:'f17',n:'Jambon blanc',k:45,p:7,g:0.4,l:1.6,u:'1 tranche'},
 {id:'f18',n:'Emmental',k:120,p:8,g:0,l:9,u:'30 g'},
 {id:'f19',n:'Steak haché 5%',k:130,p:21,g:0,l:5,u:'100 g'},
 {id:'f20',n:'Saumon',k:208,p:20,g:0,l:13,u:'100 g'},
 {id:'f21',n:'Lentilles cuites',k:116,p:9,g:12,l:0.4,u:'100 g'},
 {id:'f22',n:'Avocat',k:160,p:2,g:2,l:15,u:'1/2'},
 {id:'f23',n:'Pomme de terre cuite',k:87,p:2,g:18,l:0.1,u:'100 g'}
];
let foodlib=[], foodlog={}, editFid=null;
function loadFood(){
  let a=sget('foodlib'); try{ foodlib=a?JSON.parse(a):null; }catch(e){ foodlib=null; }
  if(!Array.isArray(foodlib)||!foodlib.length){ foodlib=FOOD_SEED.slice(); saveFoodlib(); }
  else { let ch=false; foodlib.forEach(f=>{ const s0=FOOD_SEED.find(x=>x.id===f.id); if(s0&&f.g==null&&f.l==null&&f.k===s0.k&&f.n===s0.n){ f.g=s0.g; f.l=s0.l; ch=true; } }); if(ch)saveFoodlib(); }
  let l=sget('foodlog'); try{ foodlog=l?JSON.parse(l):{}; }catch(e){ foodlog={}; } if(!foodlog||typeof foodlog!=='object')foodlog={};
  // un produit scanné sur deux téléphones hors connexion, réuni par la synchro : un seul aliment (journee.js)
  const dd=NUT.mergeScanned(foodlib,foodlog); if(dd){ foodlib=dd.foodlib; foodlog=dd.foodlog; saveFoodlib(); saveFoodlog(); }
}
function saveFoodlib(){ try{ sset('foodlib',JSON.stringify(foodlib)); }catch(e){} }
function saveFoodlog(){ try{ sset('foodlog',JSON.stringify(foodlog)); }catch(e){} }
function selDateStr(){ const m=keyFor(weekOffset).monday; const d=new Date(m); d.setDate(d.getDate()+(selDay<0?0:selDay)); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
// quantités et grammes à la française (2,25 ; 2,7 g)
function frNum(x){ return (Math.round(x*100)/100).toLocaleString('fr-FR',{maximumFractionDigits:2}); }
function foodById(id){ return foodlib.find(f=>f.id===id); }
function dayEntries(){ return foodlog[selDateStr()]||[]; }
function setDayEntries(arr){ const k=selDateStr(); if(arr.length)foodlog[k]=arr; else delete foodlog[k]; saveFoodlog(); }
function logFood(id){ logFoodQ(id,1); }
// q portions de plus dans le jour affiché (le frigo, le scanner : une quantité choisie)
function logFoodQ(id,q){ const arr=dayEntries().slice(); const i=arr.findIndex(x=>x.fid===id); if(i>=0)arr[i]={...arr[i],q:Math.round((arr[i].q+q)*10000)/10000}; else arr.push({fid:id,q:Math.round(q*10000)/10000}); setDayEntries(arr); renderMeals(); }
function chgQty(id,dq){ let arr=dayEntries().slice(); const i=arr.findIndex(x=>x.fid===id), e=arr[i]; if(!e)return; const before={...e}; e.q+=dq; if(e.q<=0)arr=arr.filter(x=>x.fid!==id); setDayEntries(arr); renderMeals(); if(e.q<=0)undoMeal(selDateStr(),before,i); }
function rmFood(id){ const arr=dayEntries(), i=arr.findIndex(x=>x.fid===id); if(i<0)return; const e={...arr[i]}; setDayEntries(arr.filter(x=>x.fid!==id)); renderMeals(); undoMeal(selDateStr(),e,i); }
// Un aliment retiré du jour (✕, ou − jusqu'à zéro) : 5 s pour l'annuler. Il revient dans son jour, à sa place,
// avec sa quantité ; s'il a été remis entre-temps, rien n'est ajouté (pas de doublon).
function undoMeal(k,e,i){
  const snap=JSON.parse(JSON.stringify(e));
  TRUI.undoToast({ kind:'aliment', one:'Aliment retiré', many:n=>n+' aliments retirés', where:()=>placeNow()+'|'+selDateStr(), undo:()=>{
    const cur=(foodlog[k]||[]).slice();
    if(cur.some(x=>x.fid===snap.fid))return;
    cur.splice(Math.min(i,cur.length),0,snap); foodlog[k]=cur; saveFoodlog(); renderMeals();
  }});
}
function hasMac(f){ return NUT.hasMacros(f); }
// Le total du jour affiché : le calcul commun de la Nutrition (src/nutrition/journee.js), somme puis arrondi
function dayTotals(){ return NUT.totals(dayEntries(),foodById); }
// « P 15 · G 6 · L 0,3 » : protéines, glucides, lipides d'une quantité (grammes) ; arrondis au gramme
// dans les lignes de repas (int), au dixième dans la liste des aliments (valeurs d'une portion)
function macLine(f,q,int){ const r=x=>int?String(Math.round(x*q)):frNum(Math.round(x*q*10)/10); return 'P '+r(f.p)+' · G '+(f.g!=null?r(f.g):'–')+' · L '+(f.l!=null?r(f.l):'–'); }
function renderMeals(){
  const t=dayTotals();
  const dt=document.getElementById('dtot'); if(dt)dt.textContent=`${t.k} kcal · ${t.p} g`;
  const box=document.getElementById('meallog'); if(!box)return; box.innerHTML='';
  const arr=dayEntries();
  if(!arr.length){ box.innerHTML='<div class="none">Rien de noté pour ce jour.</div>'; }
  arr.forEach(e=>{ const f=foodById(e.fid); if(!f)return;
    const row=document.createElement('div'); row.className='ml';
    // nom, puis kcal et macros sur une ligne discrète : le nom garde la place
    // les grammes (ou ml) en clair à côté du nom quand la portion se mesure (« 180 g ») ; − et + d'une portion ;
    // le nombre de portions ouvre la quantité précise
    const ql=NUT.qtyLabel(f.u,e.q), am=NUT.amountOf(f.u,e.q);
    row.innerHTML=`<div class="mn-w"><div class="mn-t"><div class="mn">${esc(f.n)}</div>${am?`<span class="mq">${esc(ql)}</span>`:''}</div><div class="mm"><span class="mk">${Math.round(f.k*e.q)} kcal</span><span class="mmc">${macLine(f,e.q,true)}</span></div></div><div class="qty"><button type="button" data-a="m" aria-label="Une portion de moins">−</button><button type="button" class="qv" data-a="q" aria-label="${esc(f.n+' : '+ql+'. Changer la quantité')}"><span>${frNum(e.q)}</span></button><button type="button" data-a="p" aria-label="Une portion de plus">+</button></div><button type="button" class="mx" aria-label="Retirer ${esc(f.n)}">✕</button>`;
    row.querySelector('[data-a="m"]').onclick=()=>chgQty(e.fid,-1);
    row.querySelector('[data-a="q"]').onclick=()=>openQtySheet(e.fid);
    row.querySelector('[data-a="p"]').onclick=()=>chgQty(e.fid,1);
    row.querySelector('.mx').onclick=()=>rmFood(e.fid);
    box.appendChild(row); });
  // protéines des repas notés, dans la catégorie Protéines ; total du jour dans la fenêtre d'ajout
  const pm=document.getElementById('protMeals'); if(pm)pm.textContent=t.p+' g de protéines dans tes repas notés';
  const pt=document.getElementById('pickTot'); if(pt)pt.textContent=(arr.length?'Déjà noté : '+t.k.toLocaleString('fr-FR')+' kcal':'Rien de noté pour l’instant')+'.';
  renderManage(); renderCalObj();
}
function renderPicker(q){
  const box=document.getElementById('foodresults'); if(!box)return; box.innerHTML='';
  // sans recherche : favoris et habitudes d'abord, puis les recettes, puis le reste ; recherche sans accents
  // (« oeuf » trouve « Œuf ») et mot à mot. Les anciennes versions d'une recette et les repas de l'IA non
  // gardés restent pour l'historique, sans être proposés (src/nutrition/journee.js)
  let use={}; try{ use=FRG.usages(foodlog,foodlib,new Date()); }catch(e){}
  const list=NUT.pickerList(foodlib,q||'',use,40);
  if(!list.length){ box.innerHTML='<div class="none">Aucun résultat. Crée-le ci-dessous.</div>'; return; }
  list.forEach(f=>{ const r=document.createElement('button'); r.type='button'; r.className='fr';
    r.innerHTML=`<span class="frn">${esc(f.n)}<small>${f.rec?'<b class="fr-rc">Recette</b> ':''}${esc(f.u)} · ${macLine(f,1)}</small></span><span class="frk">${f.k} kcal</span><span class="add" aria-hidden="true"></span>`;
    r.setAttribute('aria-label','Ajouter '+f.n+', '+f.k+' kcal');
    r.onclick=()=>{ logFood(f.id); r.classList.remove('added'); void r.offsetWidth; r.classList.add('added'); };
    box.appendChild(r); });
}
// Fenêtre d'ajout (recherche, création, gestion des aliments), par-dessus la page
function openPicker(){
  const pk=document.getElementById('picker'); pk.hidden=false;
  const fs=document.getElementById('foodsearch'); fs.value=''; renderPicker(''); renderMeals();
  setTimeout(()=>{ try{ fs.focus({preventScroll:true}); }catch(e){} },60);
}
function closePicker(){
  const pk=document.getElementById('picker'); if(pk.hidden)return; pk.hidden=true;
  editFid=null; document.getElementById('nf_save').textContent='Ajouter à ma liste';
  document.getElementById('newfoodform').hidden=true; document.getElementById('managelist').hidden=true;
  const b=document.getElementById('openpick'); if(b&&b.focus){ try{ b.focus({preventScroll:true}); }catch(e){} }
}
function renderManage(){
  const box=document.getElementById('managelist'); if(!box||box.hidden)return; box.innerHTML='';
  // (les recettes se gèrent dans Mes recettes : leur aliment « 1 part » suit leurs ingrédients)
  foodlib.filter(f=>!f.rec&&NUT.isListed(f)).forEach(f=>{ const r=document.createElement('div'); r.className='mgr';
    r.innerHTML=`<div class="mgn">${esc(f.n)}<small>${f.k} kcal · ${macLine(f,1)} · ${esc(f.u)}</small></div>`;
    const ed=document.createElement('button'); ed.className='mgb'; ed.textContent='✎'; ed.setAttribute('aria-label','Modifier'); ed.onclick=()=>startEdit(f.id);
    const dl=document.createElement('button'); dl.className='mgb'; dl.textContent='✕'; dl.setAttribute('aria-label','Supprimer'); dl.onclick=()=>removeFood(f.id);
    r.appendChild(ed); r.appendChild(dl); box.appendChild(r); });
}
// Retirer un aliment de Mes aliments. Déjà noté un jour, il reste caché (old) : ces jours gardent leurs
// calories (comme une recette supprimée) ; sinon il part. 5 s pour annuler.
function removeFood(id){
  const i=foodlib.findIndex(x=>x.id===id); if(i<0)return;
  const snap=JSON.parse(JSON.stringify(foodlib[i])), plan=NUT.removalPlan(id,foodlog);
  if(plan==='hide')foodlib[i].old=1; else foodlib.splice(i,1);
  saveFoodlib(); renderMeals(); const fs=document.getElementById('foodsearch'); renderPicker(fs?fs.value:'');
  TRUI.undoToast({ kind:'mesaliments', one:'Aliment retiré de ta liste', many:n=>n+' aliments retirés de ta liste', where:()=>placeNow(), undo:()=>{
    const j=foodlib.findIndex(x=>x.id===snap.id);
    if(j>=0)foodlib[j]=snap; else foodlib.splice(Math.min(i,foodlib.length),0,snap);
    saveFoodlib(); renderMeals(); const fs2=document.getElementById('foodsearch'); renderPicker(fs2?fs2.value:'');
  }});
}
// La quantité d'un aliment du jour : en grammes (ou ml) si sa portion se mesure, sinon en portions.
// Quantités toutes faites, saisie libre, ce que ça apporte ; Enregistrer remplace la quantité du jour affiché.
function openQtySheet(fid){
  const k=selDateStr(), f=foodById(fid), e0=(foodlog[k]||[]).find(x=>x.fid===fid); if(!f||!e0)return;
  const a=RCP.unitAmount(f.u), shown=q=>a?frNum(Math.round(q*a.per*10)/10):frNum(q);
  const node=document.createElement('div'); node.className='sheet tr-sheet qt-sheet';
  node.innerHTML='<div class="sheeth"><span class="st">'+esc(f.n)+'</span><button type="button" aria-label="Fermer" data-k="x">✕</button></div>'+
    '<p class="qt-per">'+esc(nf(f.k)+' kcal pour '+f.u)+' · '+esc(macLine(f,1))+'</p>'+
    '<div class="sr-q"><label for="qtIn">Quantité</label><div class="sr-qi"><input id="qtIn" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="'+shown(e0.q)+'"><span>'+(a?a.unit:'portion(s)')+'</span></div></div>'+
    '<div class="sr-chips" role="group" aria-label="Quantités toutes faites">'+NUT.qtyChips(f.u).map(c=>'<button type="button" data-q="'+c.q+'">'+esc(c.label)+'</button>').join('')+'</div>'+
    '<div class="sr-tot" aria-live="polite"><b class="num" data-v="k">0</b> kcal <span class="sr-tm num">P <i data-v="p">0</i> · G <i data-v="g">–</i> · L <i data-v="l">–</i></span></div>'+
    '<p class="qt-err" hidden>Tape une quantité, par exemple '+(a?'150':'1,5')+'.</p>'+
    '<button type="button" class="sr-add" data-k="ok">Enregistrer</button>';
  const inp=node.querySelector('#qtIn'), err=node.querySelector('.qt-err');
  const cur=()=>NUT.qtyFromInput(f.u,inp.value);
  const upd=()=>{ const q=cur(), v=q==null?null:NUT.entryValues(f,q), g1=x=>x==null?'–':frNum(Math.round(x*10)/10);
    node.querySelector('[data-v="k"]').textContent=v?nf(v.k):'–'; node.querySelector('[data-v="p"]').textContent=v?g1(v.p):'–';
    node.querySelector('[data-v="g"]').textContent=v?g1(v.g):'–'; node.querySelector('[data-v="l"]').textContent=v?g1(v.l):'–';
    node.querySelectorAll('.sr-chips button').forEach(b=>b.classList.toggle('on',q!=null&&Math.abs(+b.dataset.q-q)<1e-6)); err.hidden=true; };
  const close=TRUI.openLayer(node,{ label:'Quantité : '+f.n });
  inp.addEventListener('input',upd);
  inp.addEventListener('keydown',ev=>{ if(ev.key==='Enter'){ ev.preventDefault(); node.querySelector('[data-k="ok"]').click(); } });
  node.addEventListener('click',ev=>{
    const c=ev.target.closest('[data-q]'); if(c){ inp.value=shown(+c.dataset.q); upd(); return; }
    const b=ev.target.closest('[data-k]'); if(!b)return;
    if(b.dataset.k==='x'){ close(); return; }
    const q=cur(); if(q==null){ err.hidden=false; inp.focus(); return; }
    const arr=(foodlog[k]||[]).slice(), j=arr.findIndex(x=>x.fid===fid);
    if(j>=0){ arr[j]={...arr[j],q:Math.round(q*10000)/10000}; foodlog[k]=arr; saveFoodlog(); }
    close(); renderMeals();
  });
  upd();
  setTimeout(()=>{ try{ inp.focus({preventScroll:true}); inp.select(); }catch(x){} },80);
}
function startEdit(id){ const f=foodById(id); if(!f)return; editFid=id;
  document.getElementById('picker').hidden=false; document.getElementById('newfoodform').hidden=false;
  document.getElementById('nf_n').value=f.n; document.getElementById('nf_k').value=f.k; document.getElementById('nf_p').value=f.p; document.getElementById('nf_u').value=f.u;
  document.getElementById('nf_g').value=f.g!=null?frNum(f.g):''; document.getElementById('nf_l').value=f.l!=null?frNum(f.l):'';
  document.getElementById('nf_save').textContent='Enregistrer les modifs';
  document.getElementById('nf_n').scrollIntoView({behavior:'smooth',block:'center'});
}
// Modifier un aliment déjà noté avant aujourd'hui, ses valeurs ou sa portion : on demande si ces jours suivent.
// Oui : tout est recalculé. Non : ces jours gardent l'ancienne version (src/nutrition/journee.js, splitHistory).
// Annuler : rien n'est enregistré, le formulaire reste ouvert.
async function askPastDays(f,next){
  const past=NUT.valuesChanged(f,next)?NUT.pastDays(f.id,foodlog,todayStr()):[];
  if(!past.length)return 'all';
  return TRUI.askChoice({ title:'Corriger aussi les jours passés ?',
    text:'Cet aliment est déjà noté sur '+(past.length===1?'un jour passé':past.length+' jours passés')+'.',
    options:[{ value:'all', label:'Oui, corriger aussi ces jours', note:'Leurs calories sont recalculées avec les nouvelles valeurs.' },
             { value:'from', label:'Non, à partir d’aujourd’hui', note:'Ces jours gardent les anciennes valeurs.' }] });
}
async function saveNewFood(){
  const n=document.getElementById('nf_n').value.trim();
  const k=parseNum(document.getElementById('nf_k').value);
  const p=parseNum(document.getElementById('nf_p').value);
  const g=parseNum(document.getElementById('nf_g').value), l=parseNum(document.getElementById('nf_l').value);
  const u=document.getElementById('nf_u').value.trim()||'1 portion';
  if(!n||k==null)return;
  // glucides et lipides : facultatifs ; laissés vides, ils restent « à compléter »
  if(editFid){ const f=foodById(editFid);
    if(f){ const next={n:n,k:Math.round(k),p:(p==null?0:p),g:g,l:l,u:u};
      const how=await askPastDays(f,next); if(!how)return;
      if(how==='from'){ const sp=NUT.splitHistory(f,foodlog,todayStr(),'c'+Date.now()); foodlib.push(sp.snap); Object.assign(foodlog,sp.days); saveFoodlog(); }
      Object.assign(f,next);
      if(how==='from')TRUI.toast('Nouvelles valeurs à partir d’aujourd’hui ; les jours passés gardent les anciennes.'); }
    editFid=null; document.getElementById('nf_save').textContent='Ajouter à ma liste'; saveFoodlib(); }
  else { const id='c'+Date.now(); foodlib.push({id:id,n:n,k:Math.round(k),p:(p==null?0:p),g:g,l:l,u:u}); saveFoodlib(); logFood(id); }
  ['nf_n','nf_k','nf_p','nf_g','nf_l','nf_u'].forEach(x=>{ document.getElementById(x).value=''; });
  document.getElementById('newfoodform').hidden=true;
  const fs=document.getElementById('foodsearch'); renderPicker(fs?fs.value:''); renderMeals();
}
function reportProteins(){ const p=dayTotals().p; const dots=Math.max(0,Math.min(7,Math.round(p/27))); state.nutrition[(selDay<0?0:selDay)+1].protein=dots; save(); renderDays(); renderNutrition(); updateHero(); }
document.getElementById('openpick').onclick=openPicker;
document.getElementById('pickclose').onclick=closePicker;
document.getElementById('picker').addEventListener('click',e=>{ if(e.target.id==='picker')closePicker(); });
document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&!document.getElementById('picker').hidden)closePicker(); });
document.getElementById('foodsearch').addEventListener('input',e=>renderPicker(e.target.value));
document.getElementById('newfoodbtn').onclick=()=>{ const f=document.getElementById('newfoodform'); f.hidden=!f.hidden; if(!f.hidden)document.getElementById('nf_n').focus(); };
document.getElementById('nf_save').onclick=saveNewFood;
document.getElementById('reportp').onclick=reportProteins;
document.getElementById('managetgl').onclick=()=>{ const m=document.getElementById('managelist'); m.hidden=!m.hidden; renderManage(); };
