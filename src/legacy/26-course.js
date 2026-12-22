// ---- Course à pied (GPS), façon Strava : la partie Course, ses accès, et ce qu'une course change ----
// Moteur et écrans : src/run (RUN, RUNUI). Ici : le stockage des courses (une clé course:<id> par
// course, synchronisée), les calories du jour, la coche de la semaine, la reprise d'une course
// interrompue (app fermée en route), et les accès depuis Sports, Training et l'accueil.

const RUN_PREF='course-pref', RUN_LIVE='course-live';
// sports qu'on peut suivre au GPS : ceux de la catégorie « Course et marche »
const RUN_SPORTS=['course','footing','fractionne','trail','marche','randonnee'];
let RUNS_CACHE=null;
function isGpsSport(id){ const s=TR.sportById(id); return !!(s&&s.c==='course'); }
function courseRuns(){
  if(RUNS_CACHE)return RUNS_CACHE;
  const out=[];
  skeys().forEach(k=>{ if(k.indexOf(RUN.RUN_KEY)!==0)return; try{ const r=JSON.parse(sget(k)); if(RUN.validRun(r))out.push(r); }catch(e){} });
  RUNS_CACHE=RUN.sortRuns(out);
  return RUNS_CACHE;
}
function coursePref(){ try{ const p=JSON.parse(sget(RUN_PREF)||'{}'); return p&&typeof p==='object'?p:{}; }catch(e){ return {}; } }
// Sports proposés au départ : celui du jour, ceux du programme, puis les classiques
function courseSports(){
  const out=[], seen=new Set();
  const sp=todayState().sport, today=sp&&isGpsSport(sp.id)?sp.id:null;      // le sport prévu aujourd'hui (src/training/day.js)
  const add=(id,o)=>{ if(seen.has(id)||!isGpsSport(id))return; seen.add(id); out.push(Object.assign({id:id,n:TR.sportById(id).n,today:false,prog:false},o||{})); };
  if(today)add(today,{today:true,prog:true});
  TR.sportsList(PROGRAM).forEach(e=>{ if(!e.gone)add(e.id,{prog:true}); });
  RUN_SPORTS.forEach(id=>add(id));
  return out;
}

// Calories du jour : la dépense mesurée des courses remplace l'estimation du sport (a.run : sports
// dont les calories viennent d'une course enregistrée)
function courseDayKcal(day){
  const k=RUN.dayKcal(courseRuns(),day), a=JSON.parse(JSON.stringify(dayact[day]||{})), from=a.run||{};
  a.sp=a.sp||{}; a.run={};
  new Set([...Object.keys(k),...Object.keys(from)]).forEach(sp=>{
    if(k[sp]>0){ a.sp[sp]=k[sp]; a.run[sp]=1; }
    else delete a.sp[sp];
  });
  if(!Object.keys(a.run).length)delete a.run;
  setDayAct(day,a);
  return k;
}
// La séance de sport cochée dans la semaine (semaine en cours seulement) : le créneau du jour de la course,
// sinon le premier pas encore fait (strict : seulement le créneau du jour, pour une sortie importée de la montre)
function courseMarkWeek(run,strict){
  if(RUN.mondayMs(run.start)!==RUN.mondayMs(Date.now()))return false;
  const st=curWeekState(), fl=st.sport&&st.sport[run.sp];
  if(!fl||!fl.length)return false;
  const e=TR.snapSports(st.prog).find(x=>x.id===run.sp), d=(new Date(run.start).getDay()+6)%7;
  const days=e&&Array.isArray(e.days)?e.days.slice().sort((a,b)=>a-b):[];
  let i=days.indexOf(d); if(i<0||i>=fl.length||fl[i])i=strict?-1:fl.indexOf(false);
  if(i<0)return false;
  fl[i]=true;
  if(st===state){ save(); render(); }
  else try{ sset(keyFor(0).k,JSON.stringify(TR.toStored(st))); }catch(e){}   // la semaine en mémoire n'est pas celle de la course
  return true;
}
function courseCtx(){
  return {
    runs:courseRuns,
    saveRun:(run,o)=>{
      o=o||{};
      try{ sset(RUN.RUN_KEY+run.id,JSON.stringify(run)); }catch(e){ TRUI.toast('Course non enregistrée : stockage plein ?'); return {}; }
      RUNS_CACHE=null;
      let kcal=0, week=false;
      if(!o.edit){ kcal=(courseDayKcal(RUN.dayKey(run.start))[run.sp])||0; if(o.fresh||o.mark)week=courseMarkWeek(run,!!o.strict); }
      courseRefresh();
      return {kcal:o.fresh?run.kcal:kcal,week:week};
    },
    deleteRun:(id)=>{
      const r=courseRuns().find(x=>x.id===id);
      sdel(RUN.RUN_KEY+id); RUNS_CACHE=null;
      if(r)courseDayKcal(RUN.dayKey(r.start));
      courseRefresh();
    },
    weight:()=>weightNow(),
    sports:courseSports,
    pref:coursePref,
    setPref:(p)=>{ try{ sset(RUN_PREF,JSON.stringify(p)); }catch(e){} },
    live:()=>{ try{ const v=sget(RUN_LIVE); return v?JSON.parse(v):null; }catch(e){ return null; } },
    setLive:(st)=>{ try{ if(st)sset(RUN_LIVE,JSON.stringify(st)); else sdel(RUN_LIVE); }catch(e){} },
  };
}

// ---- la partie Course ----
let courseFrom='sports';
function openCourse(from){ if(curView!=='course')courseFrom=from||curView||'sports'; showView('course'); }
function renderCourseView(){
  const root=document.getElementById('crBody'); if(!root)return;
  const runs=courseRuns();
  document.getElementById('crSub').textContent=runs.length?RUNUI.lastRunLine(runs):'Parcours, allure, splits et records';
  RUNUI.renderCourse(courseCtx(),root);
}
function courseRefresh(){ if(curView==='course')renderCourseView(); renderCourseCard(); }
// le Retour : l'écran d'où l'on vient (la pile, 30-navigation.js), sinon la partie qui a ouvert Course
document.getElementById('crBack').onclick=()=>{ if(!navBackFrom('course'))showView(courseFrom&&courseFrom!=='course'?courseFrom:'sports'); };
const _svC=showView; showView=function(v,sub,focus){ const r=_svC(v,sub,focus); if(v==='course'){ try{ renderCourseView(); }catch(e){ console.error(e); } } return r; };

// Dans Sports : la carte « Course GPS » au-dessus de la liste
function renderCourseCard(){
  const box=document.getElementById('spCourse'); if(!box)return;
  const runs=courseRuns(), w=RUN.weekTotals(runs,Date.now());
  const sub=runs.length?(w.n?RUN.fmtKm(w.dist,1)+' km cette semaine':RUNUI.lastRunLine(runs)):'Parcours, allure et records';
  // la carte ouvre la présentation (Course) ; « Démarrer », à part, lance tout de suite la préparation du départ
  box.innerHTML='<div class="sp-run-w"><button type="button" class="sp-run" data-act="course"><span class="sp-run-ic" aria-hidden="true">'+TR.sportIcon(TR.sportById('course'),22)+'</span>'
    +'<span class="sp-run-t"><b>Course GPS</b><small>'+esc(sub)+'</small></span></button>'
    +'<button type="button" class="sp-run-go" data-act="start" aria-label="Démarrer une course">Démarrer</button></div>';
}
// « Démarrer » : la préparation du départ (GPS, type de sortie, compte à rebours), comme dans Course ;
// l'enregistreur ne s'ouvre qu'une fois (src/run/ui.js), un double toucher ne lance rien de plus
document.getElementById('spCourse').addEventListener('click',e=>{
  if(e.target.closest('[data-act="start"]')){ RUNUI.openRecorder(courseCtx()); return; }
  if(e.target.closest('[data-act="course"]'))openCourse('sports');
});

// Accès : la tuile du jour (accueil) et la carte du jour (Training) d'une sortie de course mènent à Course
const _gsC=goSession; goSession=function(target){
  const sp=String(target||'').indexOf('sp:')===0?target.slice(3):null;
  if(sp&&isGpsSport(sp)){ goToday(); openCourse(curView==='home'?'home':curView); return; }
  return _gsC(target);
};

// ---- reprise d'une course interrompue (app fermée, téléphone redémarré…) ----
function courseResume(){
  let st=null; try{ const v=sget(RUN_LIVE); st=v?JSON.parse(v):null; }catch(e){ st=null; }
  if(!st||!st.start||!Array.isArray(st.pts)){ if(st)sdel(RUN_LIVE); return; }
  if(st.status==='done'){
    RUNUI.openRun(courseCtx(),RUN.packRun(st,{weight:weightNow(),name:RUN.runTitle(st.start,TR.sportById(st.sp)?TR.sportById(st.sp).n:'Course')}),{fresh:true});
    return;
  }
  // le temps passé app fermée ne compte pas : la course reprend en pause, là où elle s'est arrêtée
  if(st.status==='run'){ const last=st.pts.length?st.pts[st.pts.length-1][0]:st.start; RUN.pauseTrack(st,Math.max(last,Math.min(st.at||last,Date.now()))); }
  if(st.status!=='pause'){ sdel(RUN_LIVE); return; }
  RUNUI.openRecorder(courseCtx(),{saved:st});
}
renderCourseCard();
setTimeout(()=>{ try{ courseResume(); }catch(e){ console.error(e); } },600);
