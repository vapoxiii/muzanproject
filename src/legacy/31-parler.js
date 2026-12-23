// ---- « Parler à Ren » : l'assistant de la Nutrition, première version sans IA ----
// L'écran est dans src/nutrition/parler.js (REN) ; ici, ce que l'app lui donne : le coach choisi, la journée
// d'aujourd'hui (même calcul que l'accueil et la Nutrition), l'ajout confirmé, et les deux sorties vers
// l'existant pour un aliment inconnu (« Décrire un repas », la création d'un aliment). L'historique, les 20
// derniers messages, reste sur le téléphone (clé ren:chat, jamais synchronisée).
const RENK='ren:chat';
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
  };
}
function openRenChat(){ REN.openChat(renChatCtx()); }
document.getElementById('nhTalk').onclick=openRenChat;
// le bouton porte le nom du coach choisi
const _rnh=renderNutritionHub; renderNutritionHub=function(){ _rnh(); const t=document.getElementById('nhTalkT'); if(t)t.textContent='Parler à '+renCoach().name; };
renderNutritionHub();
