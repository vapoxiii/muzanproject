// ---- « Parler à Ren » : l'assistant de la Nutrition, première version sans IA ----
// L'écran est dans src/nutrition/parler.js (REN) ; ici, ce que l'app lui donne : le coach choisi, la journée
// d'aujourd'hui (même calcul que l'accueil et la Nutrition), l'ajout confirmé, les deux sorties vers l'existant
// pour un aliment inconnu (« Décrire un repas », la création d'un aliment), la mémoire alimentaire, les recettes et
// le frigo (lot 5 bis). L'historique, les 20 derniers messages, reste sur le téléphone (clé ren:chat, jamais
// synchronisée) ; la mémoire (clé memoire) suit le compte.
const RENK='ren:chat';
// La mémoire alimentaire de Ren (src/nutrition/memoire.js) : lue à chaque fois (la synchronisation peut l'avoir
// changée), écrite en entier ; le frigo (22-frigo.js) lit et modifie les mêmes disponibilités
function renMemo(){ return REN.MEM.lire(sget(REN.MEM.KEY)); }
function renSetMemo(m){ try{ sset(REN.MEM.KEY,REN.MEM.ecrire(m)); }catch(e){} }
function renCoach(){ const co=coachSaved(), id=co&&co.id==='aya'?'aya':'ren'; return { id:id, name:id==='aya'?'Aya':'Ren' }; }
function renChatCtx(){
  return {
    coach:renCoach,
    face:()=>{ try{ return coachFace(renCoach().id)||''; }catch(e){ return ''; } },
    day:()=>({ date:todayStr(), slot:NUT.slotOfTime(new Date()), foodlog:foodlog, foodlib:foodlib, dayact:dayact, calbase:calbase, protGoal:PROT_GOAL }),
    use:()=>{ try{ return FRG.usages(foodlog,foodlib,new Date()); }catch(e){ return {}; } },
    add:(plan)=>{ const nx=REN.applyPlan(foodlog,plan); foodlog[plan.date]=nx[plan.date]; saveFoodlog(); renderMeals(); try{ renderNutritionHub(); }catch(e){} },
    analyse:(t)=>{ aiOpen(); const a=document.getElementById('aitext'); a.value=t; a.dispatchEvent(new Event('input',{bubbles:true})); },
    create:(n)=>{ openPicker(); document.getElementById('newfoodform').hidden=false; const i=document.getElementById('nf_n'); i.value=n; setTimeout(()=>{ try{ i.focus(); }catch(e){} },90); },
    load:()=>{ try{ const v=JSON.parse(sget(RENK)||'[]'); return Array.isArray(v)?v:[]; }catch(e){ return []; } },
    save:(l)=>{ try{ sset(RENK,JSON.stringify(l)); }catch(e){} },
    // la mémoire alimentaire (lot 5 bis) : clé « memoire », synchronisée avec le compte
    memo:renMemo,
    setMemo:renSetMemo,
    recettes:()=>recettes,
    frigo:()=>FRG.normaliser(sget('frigo')),
  };
}
function openRenChat(){ REN.openChat(renChatCtx()); }
document.getElementById('nhTalk').onclick=openRenChat;
// le bouton porte le nom du coach choisi
const _rnh=renderNutritionHub; renderNutritionHub=function(){ _rnh(); const t=document.getElementById('nhTalkT'); if(t)t.textContent='Parler à '+renCoach().name; };
renderNutritionHub();
