// ---- Le catalogue d'aliments dans « Chercher » (lot catalogue) ----
// Sous les résultats de Mes aliments, dès deux lettres : les aliments de la table Ciqual de l'Anses qui
// répondent, au fil de la frappe (la table est dans l'app : rien n'est envoyé) ; puis, à la demande, les
// produits de marque d'Open Food Facts (le nom cherché part chez Open Food Facts, comme le code au scanner).
// Un aliment choisi s'ouvre sur la fiche du scanner (quantité, portions, total : 07-scanner.js, scanShowProduct)
// et rejoint Mes aliments en étant noté, avec sa source : il n'est jamais ajouté deux fois
// (src/nutrition/catalogue.js ; Mes aliments : 04-aliments.js).
let CAT_DATA=null, CAT_STATE='idle', OFF_Q='', OFF_RES=null, OFF_ERR=null, OFF_BUSY=false;
const catKey=t=>CATA.mots(t).join(' ');
const catLongEnough=t=>catKey(t).replace(/ /g,'').length>=CATA.MIN_LETTRES;
// la table, lue une fois (le service worker la garde : elle marche aussi sans réseau) ; Ren IA s'en sert aussi
function catReady(){ return CATA.charger().then(c=>{ CAT_DATA=c; CAT_STATE='ok'; return c; }); }
let CAT_FAIL=0;
function catEnsure(){
  if(CAT_STATE==='ok'||CAT_STATE==='loading'||(CAT_STATE==='error'&&Date.now()-CAT_FAIL<30000))return;   // un échec : nouvel essai 30 s après
  CAT_STATE='loading';
  catReady().catch(()=>{ CAT_STATE='error'; CAT_FAIL=Date.now(); }).then(catRefresh);
}
// la recherche ouverte se redessine, à la même hauteur de défilement
function catRefresh(){
  const pk=document.getElementById('picker'), fs=document.getElementById('foodsearch'), box=document.getElementById('foodresults');
  if(!pk||pk.hidden||!fs||!box)return;
  const top=box.scrollTop; renderPicker(fs.value); box.scrollTop=top;
}
// un aliment du catalogue déjà dans Mes aliments (même code Ciqual) mais pas trouvé là sous ce nom (renommé…) :
// sa fiche montre l'aliment de la liste, comme le scanner pour un produit déjà connu
function catLocal(a){
  const f=NUT.byCiqual(foodlib,a.code), c=f&&NUT.per100(f); if(!c)return null;
  return {ciq:a.code, code:null, name:f.n, brand:'', k:c.k, p:c.p, noProt:false, g:c.g, l:c.l, unit:c.unit, serving:0, fid:f.id, local:true, from:'ciqual', source:CATA.sourceCiqual(CAT_DATA)};
}
const catMac=x=>{ const v=y=>y==null?'–':frNum(Math.round(y*10)/10); return 'P '+v(x.p)+' · G '+v(x.g)+' · L '+v(x.l); };
function catSec(titre,src){ const d=document.createElement('div'); d.className='fr-sec'; d.innerHTML='<span>'+esc(titre)+'</span>'+(src?'<small>'+esc(src)+'</small>':''); return d; }
function catNote(t,cls){ const d=document.createElement('div'); d.className='none'+(cls?' '+cls:''); d.textContent=t; return d; }
function catRow(name,sub,k,label,onPick){
  const r=document.createElement('button'); r.type='button'; r.className='fr fr-cat';
  r.innerHTML='<span class="frn">'+esc(name)+'<small>'+sub+'</small></span><span class="frk">'+nf(k)+' kcal</span><span class="add" aria-hidden="true"></span>';
  r.setAttribute('aria-label',label); r.onclick=onPick; return r;
}
const OFF_MSG={ reseau:'Open Food Facts ne répond pas (pas de réseau ?). Réessaie un peu plus tard.',
  limite:'Trop de recherches d’affilée : Open Food Facts en accepte 10 par minute. Réessaie dans un instant.',
  serveur:'Open Food Facts n’a pas pu répondre. Réessaie un peu plus tard.' };
async function offSearch(t){
  if(OFF_BUSY)return;
  OFF_BUSY=true; OFF_Q=catKey(t); OFF_RES=null; OFF_ERR=null; catRefresh();
  const r=await CATA.rechercherOFF(t);
  OFF_BUSY=false;
  if(r.ok)OFF_RES=r.produits; else OFF_ERR=r.err||'serveur';
  catRefresh();
}
function catSections(q){
  const box=document.getElementById('foodresults'); if(!box)return;
  const t=String(q||'').trim();
  if(!catLongEnough(t))return;                     // sans recherche : Mes aliments seulement, comme avant
  const empty=box.querySelector(':scope > .none'); if(empty)empty.textContent='Rien dans Mes aliments.';
  // la table Ciqual (sans ce qui est déjà dans Mes aliments)
  catEnsure();
  box.appendChild(catSec('Catalogue', CAT_DATA?'Anses · Ciqual '+CAT_DATA.version:'Anses · Ciqual'));
  if(CAT_STATE==='ok'){
    // (ceux que Mes aliments montre déjà ci-dessus ne sont pas répétés)
    const shown=new Set(NUT.pickerList(foodlib,t,{},40).filter(f=>f.ciq!=null).map(f=>String(f.ciq)));
    const list=CATA.chercher(CAT_DATA,t,{max:12,exclure:shown});
    if(!list.length)box.appendChild(catNote('Rien dans le catalogue sous ce nom.'));
    list.forEach(a=>box.appendChild(catRow(a.n,'100 g · '+catMac(a),a.k,a.n+', '+a.k+' kcal pour 100 g : choisir la quantité',
      ()=>scanShowProduct(catLocal(a)||CATA.produitCiqual(a,CAT_DATA)))));
  } else box.appendChild(catNote(CAT_STATE==='error'?'Le catalogue n’a pas pu être lu. Réessaie un peu plus tard.':'Lecture du catalogue…'));
  // les produits de marque : à la demande (une recherche par appui)
  const same=OFF_Q===catKey(t);
  if(same&&(OFF_BUSY||OFF_RES||OFF_ERR)){
    box.appendChild(catSec('Produits de marque','Open Food Facts'));
    if(OFF_BUSY)box.appendChild(catNote('Recherche dans Open Food Facts…'));
    else if(OFF_ERR)box.appendChild(catNote(OFF_MSG[OFF_ERR]||OFF_MSG.serveur,'fr-err'));
    else if(!OFF_RES.length)box.appendChild(catNote('Aucun produit de marque trouvé sous ce nom.'));
    else {
      OFF_RES.forEach(P=>box.appendChild(catRow(P.name,(P.brand?esc(P.brand)+' · ':'')+'100 g · '+catMac(P),P.k,
        P.name+(P.brand?', '+P.brand:'')+', '+Math.round(P.k)+' kcal pour 100 g : choisir la quantité',
        ()=>{ const loc=scanLocal(P.code); scanShowProduct(loc?{...loc,from:'off'}:P); })));
      box.appendChild(catNote('Valeurs saisies par les contributeurs d’Open Food Facts (ODbL) : vérifie-les avec l’étiquette.','fr-cred'));
    }
    if(OFF_ERR&&!OFF_BUSY){ const b=document.createElement('button'); b.type='button'; b.className='fr-off'; b.textContent='Réessayer'; b.onclick=()=>offSearch(t); box.appendChild(b); }
  } else {
    const b=document.createElement('button'); b.type='button'; b.className='fr-off';
    b.textContent='Chercher « '+t.slice(0,40)+' » dans les produits de marque'; b.onclick=()=>offSearch(t);
    box.appendChild(b);
  }
}
const _rpCAT=renderPicker;
renderPicker=function(q){ _rpCAT(q); try{ catSections(q); }catch(e){ console.error(e); } };
