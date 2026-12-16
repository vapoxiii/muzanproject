// ---- Apple Santé / Health Connect (app native seulement) : pas, calories des entraînements, sorties de la montre ----
// Dans la web app, HEALTH.healthSupported() est faux : rien ne s'affiche, rien ne tourne.
// Une fois l'accès donné (une seule fois, écran du système), tout se fait seul à chaque ouverture de l'app :
//  - les pas et l'énergie active des 7 derniers jours (gardés sur ce téléphone : clé « sante:jours ») ;
//  - les sorties de course ou de marche de la montre deviennent des courses (partie Course), tracé compris ;
//  - les autres entraînements ajoutent leurs calories mesurées à l'activité du jour (dayact, marqueur a.hk).

const SANTE_KEY='sante', SANTE_DAYS='sante:jours', SANTE_SEEN='sante:importes', SANTE_GOAL=8000;
let santeBusy=false;
function santeGet(k,def){ try{ const v=JSON.parse(sget(k)||'null'); return v&&typeof v==='object'?v:def; }catch(e){ return def; } }
function santePref(){ return santeGet(SANTE_KEY,{}); }
function santeSet(p){ try{ sset(SANTE_KEY,JSON.stringify(p)); }catch(e){} }
function santeGoal(){ const g=+santePref().goal; return g>=1000&&g<=40000?g:SANTE_GOAL; }
function santeOn(){ return HEALTH.healthSupported()&&!!santePref().on; }
// « 6 432 » avec une espace insécable ordinaire (l'espace fine n'existe pas dans toutes les polices)
const santeN=(n)=>Math.round(n||0).toLocaleString('fr-FR').replace(/\u202f/g,'\u00a0');

// Une sortie de la montre faite en même temps qu'une course enregistrée dans Grind : on garde celle de Grind
function santeOverlap(r,w){ const a=Math.max(r.start,w.start), b=Math.min(r.end||r.start,w.end); return b>a?(b-a)/Math.max(1,w.end-w.start):0; }

async function santeSync(force){
  if(!santeOn()||santeBusy)return;
  const p=santePref(), now=Date.now();
  if(!force&&p.at&&now-p.at<3*60000)return;
  santeBusy=true;
  try{
    const today=new Date(); today.setHours(0,0,0,0);
    const day0=(n)=>{ const d=new Date(today); d.setDate(d.getDate()-n); return d.getTime(); };
    // pas et énergie active, 7 jours
    const ag=await HEALTH.readAggregated(day0(6),day0(-1));
    const days=Object.assign(santeGet(SANTE_DAYS,{}),HEALTH.mergeDays(ag.steps,ag.active,RUN.dayKey));
    const keep={}; Object.keys(days).sort().slice(-60).forEach(k=>{ keep[k]=days[k]; });
    try{ sset(SANTE_DAYS,JSON.stringify(keep)); }catch(e){}
    // entraînements : 14 jours la première fois, puis les 3 derniers (une montre se synchronise parfois en retard)
    const from=day0(p.wat?3:14);
    const ws=(await HEALTH.readWorkouts(from,now+60000)).map(HEALTH.normWorkout).filter(Boolean);
    const seen=new Set(santeGet(SANTE_SEEN,{ids:[]}).ids||[]), ctx=courseCtx();
    let added=0;
    ws.filter(HEALTH.isRunLike).sort((a,b)=>a.start-b.start).forEach(w=>{
      if(seen.has(w.id))return;
      seen.add(w.id);
      const runs=courseRuns();
      if(runs.some(r=>r.id==='hk-'+w.id||santeOverlap(r,w)>=0.5))return;
      const sp=TR.sportById(w.sp);
      ctx.saveRun(HEALTH.workoutRun(w,{weight:weightNow(),name:RUN.runTitle(w.start,sp?sp.n:'Course')}),{mark:true,strict:true});
      added++;
    });
    try{ sset(SANTE_SEEN,JSON.stringify({ids:[...seen].slice(-500)})); }catch(e){}
    // calories des autres entraînements, jour par jour (les jours sans entraînement perdent ce qui venait de la montre)
    const byDay=HEALTH.workoutDays(ws,RUN.dayKey);
    for(let t=from;t<=today.getTime();t+=86400000){
      const k=RUN.dayKey(t+3600000*3), cur=dayact[k];
      if(!byDay[k]&&!(cur&&cur.hk))continue;
      setDayAct(k,HEALTH.applyWorkoutDay(JSON.parse(JSON.stringify(cur||{})),byDay[k]));
    }
    santeSet(Object.assign(santePref(),{at:now,wat:now}));
    santeRender();
    if(added)TRUI.toast(added===1?'1 sortie importée de ta montre':added+' sorties importées de ta montre');
  }catch(e){ console.warn('Santé',e); }
  finally{ santeBusy=false; }
}

// ---- affichage : la puce des pas (accueil), le Profil ----
function santeRender(){
  const sup=HEALTH.healthSupported(), on=santeOn();
  const T=document.getElementById('pfSanteT'), G=document.getElementById('pfSante');
  if(T)T.hidden=!sup; if(G)G.hidden=!sup;
  if(sup){
    document.getElementById('pfSanteK').textContent=HEALTH.healthName();
    const S=document.getElementById('pfSanteS'); S.textContent=on?'Connectée':'Non connectée'; S.setAttribute('data-on',on?'1':'0');
    const B=document.getElementById('pfSanteB'); B.textContent=on?'Gérer':'Connecter'; B.setAttribute('aria-label',(on?'Gérer ':'Connecter ')+HEALTH.healthName());
    document.getElementById('pfPas').textContent=santeN(santeGoal())+' par jour';
  }
  const chip=document.getElementById('hdPas'), top=document.getElementById('hdLowTop');
  const d=santeGet(SANTE_DAYS,{})[RUN.dayKey(Date.now())];
  const show=on&&!!d;
  if(chip){ chip.hidden=!show; if(top)top.classList.toggle('pas',show); }
  if(show){
    const steps=d.s||0, f=Math.min(1,steps/santeGoal());
    document.getElementById('hdPasN').textContent=santeN(steps);
    const r=document.getElementById('hdPasR'); r.style.strokeDasharray=(f*50.3).toFixed(1)+' 60';
    chip.classList.toggle('done',f>=1);
    chip.setAttribute('aria-label',santeN(steps)+' pas aujourd’hui sur '+santeN(santeGoal())+'. Voir l’activité');
  }
}

// ---- la fiche Activité : aujourd'hui, la semaine, les entraînements de la montre ----
function santeOpen(){
  const days=santeGet(SANTE_DAYS,{}), goal=santeGoal(), now=Date.now(), today=RUN.dayKey(now), d=days[today]||{s:0,a:0};
  const week=[]; for(let i=6;i>=0;i--){ const t=now-i*86400000; week.push({k:RUN.dayKey(t),l:new Date(t).toLocaleDateString('fr-FR',{weekday:'narrow'}),v:(days[RUN.dayKey(t)]||{}).s||0}); }
  const max=Math.max(goal,...week.map(x=>x.v));
  const bars=week.map((x,i)=>{ const h=Math.max(3,Math.round(x.v/max*64)); return '<g><rect x="'+(i*44+10)+'" y="'+(70-h)+'" width="24" height="'+h+'" rx="6" class="'+(x.v>=goal?'ok':'')+(x.k===today?' cur':'')+'"/><text x="'+(i*44+22)+'" y="88">'+esc(x.l.toUpperCase())+'</text></g>'; }).join('');
  const gy=70-Math.round(goal/max*64);
  // entraînements de la montre aujourd'hui : courses importées et calories du jour
  const runs=courseRuns().filter(r=>r.src==='montre'&&RUN.dayKey(r.start)===today);
  const a=dayact[today]||{}, hk=a.hk||{}, rows=[];
  runs.forEach(r=>rows.push([(TR.sportById(r.sp)||{n:'Course'}).n,RUN.fmtKm(r.dist)+' km · '+RUN.fmtDur(r.mov),r.kcal]));
  Object.keys(hk).forEach(k=>{ if(k==='m')rows.push(['Musculation','',a.mk||0]); else rows.push([(TR.sportById(k)||{n:(a.spn&&a.spn[k])||'Entraînement'}).n,'',(a.sp||{})[k]||0]); });
  const node=document.createElement('div'); node.className='sheet tr-sheet sa';
  node.innerHTML='<p class="sa-k">Aujourd’hui</p><p class="sa-n"><b class="num">'+santeN(d.s)+'</b> pas</p>'
    +'<span class="bar sa-bar"><i style="width:'+Math.min(100,Math.round((d.s||0)/goal*100))+'%"></i></span>'
    +'<p class="sa-s">Objectif : '+santeN(goal)+' pas'+(d.a?' · '+santeN(d.a)+' kcal actives':'')+'</p>'
    +'<svg class="sa-week" viewBox="0 0 308 94" role="img" aria-label="Pas des 7 derniers jours"><line x1="4" x2="304" y1="'+gy+'" y2="'+gy+'" class="goal"/>'+bars+'</svg>'
    +(rows.length?'<p class="sa-h">Entraînements de la montre</p><div class="sa-list">'+rows.map(r=>'<div class="sa-w"><b>'+esc(r[0])+'</b><span>'+esc(r[1])+'</span><span class="num">'+(r[2]?'+'+santeN(r[2])+' kcal':'')+'</span></div>').join('')+'</div>':'')
    +'<p class="sa-src">Données d’'+esc(HEALTH.healthName())+' : pas de l’iPhone et de la montre, comptés une seule fois. Les calories des entraînements s’ajoutent à ton objectif du jour.</p>'
    +'<div class="sa-act"><button type="button" class="tr-btn ghost" data-a="goal">Objectif de pas</button><button type="button" class="tr-btn" data-a="sync">Actualiser</button></div>';
  const close=TRUI.openLayer(node,{label:'Activité'});
  node.addEventListener('click',e=>{
    const b=e.target.closest('[data-a]'); if(!b)return;
    if(b.dataset.a==='sync'){ close(); santeSync(true); }
    else if(b.dataset.a==='goal'){ close(); santeGoalAsk(); }
  });
}
function santeGoalAsk(){
  TRUI.askNumber({title:'Objectif de pas',text:'Par jour.',value:santeGoal(),min:2000,max:30000,step:500,unit:'pas',ok:'Enregistrer'}).then(v=>{
    if(v==null)return; santeSet(Object.assign(santePref(),{goal:v})); santeRender();
  });
}

// ---- relier, gérer ----
async function santeConnect(){
  const name=HEALTH.healthName();
  if(!(await HEALTH.healthAvailable())){
    if(HEALTH.healthPlatform()==='android')TRUI.ask({title:'Health Connect n’est pas installé',text:'C’est l’app de Google qui rassemble les données de ta montre et de tes apps de sport. Installe-la, puis reviens ici.',ok:'L’installer'}).then(ok=>{ if(ok)HEALTH.installHealthConnect(); });
    else TRUI.toast(name+' n’est pas disponible sur cet appareil');
    return;
  }
  const ok=await TRUI.ask({title:'Relier '+name+' ?',text:'Grind lira tes pas, tes calories actives et les entraînements de ta montre (une Apple Watch par exemple), pour les compter tout seul. Rien n’est écrit dans '+name+', rien n’est partagé.',ok:'Continuer'});
  if(!ok)return;
  try{ await HEALTH.healthConnect(); }catch(e){ TRUI.toast('Accès non accordé'); return; }
  santeSet(Object.assign(santePref(),{on:true,asked:true,at:0}));
  santeRender();
  await santeSync(true);
  TRUI.toast(name+' est relié : tout se met à jour à chaque ouverture');
}
function santeManage(){
  const name=HEALTH.healthName();
  TRUI.ask({title:'Ne plus lire '+name+' ?',text:'Ce qui est déjà importé reste. Pour retirer l’accès au système : Réglages › Santé › Accès aux données et appareils › Grind'+(HEALTH.healthPlatform()==='android'?' (ou dans l’app Health Connect)':'')+'.',ok:'Ne plus lire',danger:true}).then(ok=>{
    if(!ok)return; santeSet(Object.assign(santePref(),{on:false})); santeRender(); TRUI.toast(name+' n’est plus lu');
  });
}
document.getElementById('pfSanteB').onclick=()=>{ if(santeOn())santeManage(); else santeConnect(); };
document.getElementById('pfPasB').onclick=santeGoalAsk;
document.getElementById('hdPas').onclick=santeOpen;

// au démarrage, et à chaque retour dans l'app ; la première fois (app native), on propose de relier Santé
santeRender();
if(HEALTH.healthSupported()){
  setTimeout(()=>{
    const p=santePref();
    if(p.on)santeSync(false);
    else if(!p.asked&&sget('onb:done')){ santeSet(Object.assign(p,{asked:true})); santeConnect(); }
  },1500);
  document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible')santeSync(false); });
}
