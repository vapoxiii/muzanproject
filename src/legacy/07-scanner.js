// ---- Scanner code-barres + Open Food Facts ----
let scanMode='meal', scanCurQ=null, scanActive=false, scanLast='', scanProd=null, scanBusy=false;
let scanStream=null, scanVideo=null, scanTimer=null, scanTick=0;
const SCAN_STRATS=[{locate:false},{locate:true,p:'medium'},{locate:false},{locate:true,p:'large'}];
const SCAN_CV=document.createElement('canvas');
function scanStart(qid){ scanOpen('question',qid); }
function scanSetMsg(t){ const m=document.getElementById('scanmsg'); if(m)m.textContent=t; }
function scanRes(html){ document.getElementById('scanres').innerHTML=html; }
function scanHalt(){
  scanActive=false; clearTimeout(scanTimer);
  if(scanStream){ try{ scanStream.getTracks().forEach(t=>t.stop()); }catch(e){} scanStream=null; }
  scanVideo=null;
}
function scanStop(){ scanHalt(); document.getElementById('scanner').hidden=true; document.getElementById('scanvideo').innerHTML=''; scanCurQ=null; scanProd=null; scanBusy=false; }
function scanFail(msg,showRetry){
  scanHalt(); document.querySelector('.scan-cam').classList.add('done');
  scanRes('<p class="sr-msg err">'+esc(msg)+'</p>'+(showRetry?'<button type="button" class="sr-again" id="scanAgain">Scanner à nouveau</button>':''));
  const b=document.getElementById('scanAgain'); if(b)b.onclick=()=>scanOpen(scanMode,scanCurQ);
}
async function scanOpen(mode,qid){
  scanHalt();
  scanMode=mode||'meal'; scanCurQ=qid||null; scanLast=''; scanProd=null; scanBusy=false; scanTick=0;
  document.getElementById('scanner').hidden=false; document.getElementById('scanner').setAttribute('aria-label','Scanner un produit');
  document.querySelector('.scan-cam').classList.remove('done');
  scanSetMsg('Place le code-barres dans le cadre'); scanRes('');
  const box=document.getElementById('scanvideo'); box.innerHTML='';
  if(typeof Quagga==='undefined'){   // module de lecture chargé à la première utilisation
    scanSetMsg('Chargement du scanner…'); try{ await MS.loadQuagga(); }catch(e){}
    if(document.getElementById('scanner').hidden)return;
    scanSetMsg('Place le code-barres dans le cadre');
  }
  if(typeof Quagga==='undefined'){ scanSetMsg('Scanner indisponible'); scanFail('Le module de lecture n’a pas pu se charger. Vérifie ta connexion puis réessaie.',true); return; }
  let stream;
  try{
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)throw {name:'Unsupported'};
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
  }catch(e){
    const n=e&&e.name; scanSetMsg('Caméra indisponible');
    if(n==='NotAllowedError'||n==='PermissionDeniedError')scanFail('Accès à la caméra refusé. Dans Réglages > Safari > Caméra, autorise ce site, puis rouvre l’app.',true);
    else if(n==='NotFoundError')scanFail('Aucune caméra trouvée sur cet appareil.',false);
    else scanFail('La caméra n’est pas disponible ici ('+(n||'erreur')+').',true);
    return;
  }
  if(document.getElementById('scanner').hidden){ stream.getTracks().forEach(t=>t.stop()); return; }   // fermé pendant la demande d'accès
  scanStream=stream;
  const v=document.createElement('video'); v.setAttribute('playsinline',''); v.setAttribute('webkit-playsinline',''); v.muted=true; v.autoplay=true; v.srcObject=stream;
  box.appendChild(v); scanVideo=v;
  try{ await v.play(); }catch(e){}
  scanActive=true; scanLoop();
}
async function scanLoop(){
  if(!scanActive||!scanVideo)return;
  const v=scanVideo;
  if(v.readyState>=2&&v.videoWidth){
    const W=Math.min(960,v.videoWidth), H=Math.round(v.videoHeight*W/v.videoWidth);
    SCAN_CV.width=W; SCAN_CV.height=H; SCAN_CV.getContext('2d').drawImage(v,0,0,W,H);
    const st=SCAN_STRATS[scanTick++%SCAN_STRATS.length], src=SCAN_CV.toDataURL('image/jpeg',0.85);
    const code=await new Promise(res=>{
      let done=false; const to=setTimeout(()=>{ if(!done){ done=true; res(null); } },2000);
      try{
        Quagga.decodeSingle({src:src,numOfWorkers:0,inputStream:{size:W},locate:st.locate,locator:{patchSize:st.p||'medium',halfSample:true},
          decoder:{readers:['ean_reader','ean_8_reader','upc_reader']}},r=>{ if(done)return; done=true; clearTimeout(to); res(r&&r.codeResult?r.codeResult.code:null); });
      }catch(e){ done=true; clearTimeout(to); res(null); }
    });
    if(scanActive&&code)scanOnCode(code);
  }
  if(scanActive)scanTimer=setTimeout(scanLoop,50);
}
function scanOnCode(code){
  if(!scanActive||scanBusy)return;
  if(code!==scanLast){ scanLast=code; return; }   // deux lectures identiques de suite : évite les fausses détections
  scanBusy=true; scanHalt(); scanLookup(code);
}
// Un produit déjà scanné (ou saisi) est dans Mes aliments avec son code : on le reprend tel quel, sans réseau
// (valeurs pour 100 g d'après sa portion ; src/nutrition/journee.js)
function scanLocal(code){
  const f=NUT.byBarcode(foodlib,code), c=f&&NUT.per100(f); if(!c)return null;
  const a=RCP.unitAmount(f.u);
  return {code:code, name:String(f.n).replace(/ · \d+(?:[.,]\d+)? ?(?:g|ml)$/,''), brand:'', k:c.k, p:c.p, noProt:false, g:c.g, l:c.l, unit:c.unit,
    serving:a&&a.per!==100?a.per:0, fid:f.id, local:true};
}
async function scanLookup(code){
  document.querySelector('.scan-cam').classList.add('done');
  const loc=scanLocal(code);
  if(loc){ scanProd=loc; scanRender(); return; }
  scanSetMsg('Produit détecté'); scanRes('<p class="sr-msg">Recherche du produit…</p>');
  let d=null;
  try{
    const r=await fetch('https://world.openfoodfacts.org/api/v2/product/'+encodeURIComponent(code)+'.json?fields=code,product_name,generic_name,brands,nutriments,serving_quantity');
    d=await r.json();
  }catch(e){ scanManual(code,{why:'Open Food Facts ne répond pas (pas de réseau ?). Tu peux saisir les valeurs de l’emballage, ou réessayer plus tard.'}); return; }
  if(!d||d.status!==1||!d.product){ scanManual(code,{why:'Produit inconnu d’Open Food Facts ('+code+'). Saisis les valeurs de l’emballage : il sera reconnu au prochain scan.'}); return; }
  // la même lecture que la recherche de produits de marque (src/nutrition/catalogue.js) : valeurs pour 100 g ;
  // glucides et lipides absents de la base restent « à compléter » (null)
  const P=CATA.produitOFF(d.product,code);
  if(P.k==null){ scanManual(code,{name:P.name, p:P.noProt?null:P.p, g:P.g, l:P.l, why:'Ce produit n’a pas de calories dans Open Food Facts. Complète avec l’emballage.'}); return; }
  scanProd={...P, name:P.name||'Produit scanné'};
  scanRender();
}
// Une fiche ouverte depuis « Chercher » (catalogue Ciqual, produits de marque : 34-catalogue.js) : celle du
// scanner, sans la caméra ; « Revenir à la recherche » la referme sur la recherche, restée ouverte dessous
function scanShowProduct(P){
  scanHalt(); scanMode='meal'; scanCurQ=null; scanLast=''; scanBusy=false; scanProd=P;
  const sc=document.getElementById('scanner'); sc.hidden=false; sc.setAttribute('aria-label','Ajouter un aliment');
  document.querySelector('.scan-cam').classList.add('done'); document.getElementById('scanvideo').innerHTML='';
  scanRender();
}
function scanRender(){
  const P=scanProd; if(!P)return;
  const def=P.serving>0?Math.round(P.serving):100;
  const chips=[]; if(P.serving>0)chips.push({v:Math.round(P.serving),l:'1 portion · '+Math.round(P.serving)+' g'}); [50,100,150,200].forEach(v=>{ if(!chips.some(c=>c.v===v))chips.push({v:v,l:v+' g'}); });
  const U=P.unit||'g';
  // ouverte depuis la recherche (P.from) : d'où vient l'aliment, et retour à la recherche plutôt qu'un autre scan
  const src=P.from==='ciqual'?P.source:P.from==='off'?[P.brand,'Open Food Facts'].filter(Boolean).join(' · '):P.brand;
  scanSetMsg(P.local?'Déjà dans tes aliments':P.from==='ciqual'?'Catalogue Ciqual':P.from==='off'?'Produit de marque':'Produit trouvé');
  scanRes('<div class="sr-name">'+esc(P.name)+'</div>'+(src?'<div class="sr-brand">'+esc(src)+'</div>':'')+
    '<div class="sr-per num">'+Math.round(P.k)+' kcal pour 100 '+U+'</div>'+
    '<div class="sr-mac num">'+[['Protéines',P.noProt?null:P.p],['Glucides',P.g],['Lipides',P.l]].map(([k,v])=>'<span>'+k+' <b>'+(v==null?'–':frNum(Math.round(v*10)/10)+' g')+'</b></span>').join('')+'</div>'+
    '<div class="sr-q"><label for="scanqty">Quantité</label><div class="sr-qi"><input id="scanqty" type="text" inputmode="decimal" value="'+def+'"><span>'+U+'</span></div></div>'+
    '<div class="sr-chips" id="srChips">'+chips.map(c=>'<button type="button" data-v="'+c.v+'">'+esc(U==='g'?c.l:c.l.replace(/ g$/,' ml'))+'</button>').join('')+'</div>'+
    '<div class="sr-tot"><b class="num" id="srK">0</b> kcal <span class="sr-tm num">P <i id="srP">0</i> · G <i id="srG">–</i> · L <i id="srL">–</i></span></div>'+
    '<button type="button" class="sr-add" id="scanAdd">'+(scanMode==='question'?'Utiliser pour cette question':'Ajouter à ma journée')+'</button>'+
    '<button type="button" class="sr-again" id="scanAgain">'+(P.from?'Revenir à la recherche':'Scanner un autre produit')+'</button>');
  const inp=document.getElementById('scanqty');
  const qty=()=>{ const q=parseFloat(String(inp.value).replace(',','.')); return (isFinite(q)&&q>0)?Math.min(q,5000):0; };
  const upd=()=>{ const q=qty();
    const g1=x=>x==null?'–':frNum(Math.round(x*q/100*10)/10);
    document.getElementById('srK').textContent=nf(P.k*q/100); document.getElementById('srP').textContent=(P.p*q/100).toFixed(1).replace('.',',');
    document.getElementById('srG').textContent=g1(P.g); document.getElementById('srL').textContent=g1(P.l);
    document.querySelectorAll('#srChips button').forEach(b=>b.classList.toggle('on',+b.getAttribute('data-v')===q)); };
  inp.addEventListener('input',upd);
  document.querySelectorAll('#srChips button').forEach(b=>b.onclick=()=>{ inp.value=b.getAttribute('data-v'); upd(); });
  document.getElementById('scanAgain').onclick=()=>{ if(P.from)scanStop(); else scanOpen(scanMode,scanCurQ); };
  document.getElementById('scanAdd').onclick=()=>{ const q=qty(); if(!q){ inp.focus(); return; } scanConfirm(q); };
  upd();
}
// Produit inconnu, sans calories, ou réseau coupé : on saisit les valeurs de l'emballage (pour 100 g), puis la
// quantité ; l'aliment garde le code-barres, il sera reconnu au prochain scan, même hors connexion.
function scanManual(code,pre){
  pre=pre||{}; scanHalt(); document.querySelector('.scan-cam').classList.add('done');
  scanSetMsg('Saisie des valeurs'); scanProd=null;
  const v=x=>x==null?'':frNum(Math.round(x*10)/10), add=scanMode==='question'?'Utiliser pour cette question':scanMode==='recette'?'Ajouter à la recette':'Ajouter à ma journée';
  scanRes('<p class="sr-msg">'+esc(pre.why||'')+'</p>'+
    '<div class="sr-man">'+
      '<label class="sr-f"><span>Nom du produit</span><input id="smN" type="text" autocomplete="off" maxlength="60" value="'+esc(pre.name||'')+'" placeholder="Ex. Granola chocolat"></label>'+
      '<p class="sr-man-k">Pour 100 g, lu sur l’emballage</p>'+
      '<div class="nf4 sr-man4"><input id="smK" type="text" inputmode="decimal" placeholder="kcal" aria-label="Calories pour 100 g">'+
        '<input id="smP" type="text" inputmode="decimal" placeholder="prot. g" aria-label="Protéines pour 100 g" value="'+v(pre.p)+'">'+
        '<input id="smG" type="text" inputmode="decimal" placeholder="gluc. g" aria-label="Glucides pour 100 g" value="'+v(pre.g)+'">'+
        '<input id="smL" type="text" inputmode="decimal" placeholder="lip. g" aria-label="Lipides pour 100 g" value="'+v(pre.l)+'"></div>'+
      '<div class="sr-q"><label for="scanqty">Quantité mangée</label><div class="sr-qi"><input id="scanqty" type="text" inputmode="decimal" value="100"><span>g</span></div></div>'+
      '<p class="sr-msg err" id="smErr" hidden></p>'+
      '<button type="button" class="sr-add" id="scanAdd">'+esc(add)+'</button>'+
      '<button type="button" class="sr-again" id="scanAgain">Scanner un autre produit</button>'+
    '</div>');
  const val=id=>NUT.parseQty(document.getElementById(id).value), err=document.getElementById('smErr');
  const bad=(m,id)=>{ err.textContent=m; err.hidden=false; const i=document.getElementById(id); if(i)i.focus(); };
  document.getElementById('scanAgain').onclick=()=>scanOpen(scanMode,scanCurQ);
  document.getElementById('scanAdd').onclick=()=>{
    const k=val('smK'), p=val('smP'), g=val('smG'), l=val('smL'), q=val('scanqty');
    if(k==null||k<0||k>950)return bad('Les calories pour 100 g : un nombre entre 0 et 950.','smK');
    for(const [x,id] of [[p,'smP'],[g,'smG'],[l,'smL']])if(x!=null&&(x<0||x>100))return bad('Pour 100 g, chaque valeur est entre 0 et 100 g.',id);
    if(q==null||!(q>0)||q>5000)return bad('La quantité mangée, en grammes.','scanqty');
    const name=(document.getElementById('smN').value.trim()||'Produit '+code).slice(0,60);
    scanProd={code:code, name:name, brand:'', k:k, p:p==null?0:p, noProt:p==null, g:g, l:l, serving:0, manual:true};
    scanConfirm(q);
  };
  setTimeout(()=>{ const i=document.getElementById(pre.name?'smK':'smN'); if(i)try{ i.focus({preventScroll:true}); }catch(e){} },60);
}
// L'aliment d'un produit scanné : un seul par produit, pour 100 g (comme dans les recettes) ; la quantité mangée
// devient des portions. Déjà dans Mes aliments (même un ancien « Produit · 40 g ») : on le reprend, sans doublon.
// Un aliment du catalogue Ciqual (P.ciq) de même, par son code Ciqual, gardé avec lui (ciq) à la place du code-barres.
function scanProductFood(P){
  const short=P.name.length>38?P.name.slice(0,36)+'…':P.name;
  let f=P.fid?foodById(P.fid):null; if(!f||f.old)f=P.ciq?NUT.byCiqual(foodlib,P.ciq):NUT.byBarcode(foodlib,P.code);
  const rv=x=>x==null?null:Math.round(x*10)/10;
  // (un identifiant neuf même pour deux aliments créés dans la même milliseconde : une carte de Ren IA à deux aliments du catalogue)
  if(!f){ let id=Date.now(); while(foodById('c'+id))id++; f={id:'c'+id,n:short,k:Math.round(P.k),p:rv(P.p),g:rv(P.g),l:rv(P.l),u:'100 '+(P.unit||'g'),fav:1,...(P.ciq?{ciq:String(P.ciq)}:{bc:P.code})}; foodlib.push(f); saveFoodlib(); }
  else if(!P.local&&f.g==null&&f.l==null&&(P.g!=null||P.l!=null)){ const a0=RCP.unitAmount(f.u), m=a0?a0.per/100:1; f.g=P.g==null?null:rv(P.g*m); f.l=P.l==null?null:rv(P.l*m); saveFoodlib(); }
  return f;
}
function scanConfirm(qty){
  const P=scanProd; if(!P)return;
  const r1=x=>x==null?null:Math.round(x*qty/100*10)/10;
  const kcal=Math.round(P.k*qty/100), prot=Math.round(P.p*qty/100*10)/10, gluc=r1(P.g), lip=r1(P.l), short=P.name.length>38?P.name.slice(0,36)+'…':P.name;
  if(scanMode==='question'&&scanCurQ&&aiData){
    // (le produit rejoint Mes aliments quand le repas est ajouté : 09-ia-repas.js, aiConfirm)
    aiSlider[scanCurQ]={val:qty,kcal:kcal,prot:prot,gluc:gluc,lip:lip,name:short,prod:P}; aiAnswers[scanCurQ]=-1; renderQuestions(); scanStop(); return;
  }
  const f=scanProductFood(P), am=RCP.unitAmount(f.u); logFoodQ(f.id,am?qty/am.per:1);
  scanStop(); try{ aiClose(); }catch(e){}
  // depuis « Chercher » : l'aliment est maintenant dans Mes aliments, en tête de la recherche restée ouverte
  if(P.from){ const fs=document.getElementById('foodsearch'); if(fs&&!document.getElementById('picker').hidden)renderPicker(fs.value); }
  const t=document.getElementById('xpToast'); if(t){ t.textContent='+'+kcal+' kcal ajoutés'; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); setTimeout(()=>t.classList.remove('on'),1600); }
}
document.getElementById('scanOpen').onclick=()=>scanOpen('meal');
document.getElementById('aiscan').onclick=()=>{ aiClose(); scanOpen('meal'); };
document.getElementById('scanclose').onclick=scanStop;
