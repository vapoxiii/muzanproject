// ---- « Parler à Ren » : l'assistant de la Nutrition, sans IA ou avec Ren IA (chantier 6) ----
// L'écran est dans src/nutrition/parler.js (REN) ; ici, ce que l'app lui donne : le coach choisi, la journée
// d'aujourd'hui (même calcul que l'accueil et la Nutrition), l'ajout confirmé, les deux sorties vers l'existant
// pour un aliment inconnu (« Décrire un repas », la création d'un aliment), la mémoire alimentaire, les recettes et
// le frigo (lot 5 bis). L'historique, les 20 derniers messages, reste sur le téléphone (clé ren:chat, jamais
// synchronisée) ; la mémoire (clé memoire) suit le compte. Ren IA passe par MS.ren (src/core/ren-ia.js).
const RENK='ren:chat';
// La mémoire alimentaire de Ren (src/nutrition/memoire.js) : lue à chaque fois (la synchronisation peut l'avoir
// changée), écrite en entier ; le frigo (22-frigo.js) lit et modifie les mêmes disponibilités
function renMemo(){ return REN.MEM.lire(sget(REN.MEM.KEY)); }
function renSetMemo(m){ try{ sset(REN.MEM.KEY,REN.MEM.ecrire(m)); }catch(e){} }
function renCoach(){ const co=coachSaved(), id=co&&co.id==='aya'?'aya':'ren'; return { id:id, name:id==='aya'?'Aya':'Ren' }; }
// Ren IA (chantier 6) : la conversation passe par la fonction serveur « ren » (MS.ren) quand un compte est connecté
// et que le consentement est donné. Le choix (activé ou non, et la version du texte accepté) reste sur le téléphone
// (clé ren:ia, jamais synchronisée).
const RENIA='ren:ia';
function renIaPref(){ try{ const v=JSON.parse(sget(RENIA)||'null'); return v&&typeof v==='object'?v:null; }catch(e){ return null; } }
function renIaCtx(){
  return {
    // local : app sans serveur · compte : à connecter · consent : à accepter · off : refusé · ok : Ren IA répond
    etat:()=>{ if(!MS.ren.cloud)return 'local'; if(!MS.ren.ready())return 'compte'; const p=renIaPref(); if(!p||p.v!==MS.ren.consent)return 'consent'; return p.on?'ok':'off'; },
    activer:()=>{ try{ sset(RENIA,JSON.stringify({ v:MS.ren.consent, on:true, at:Date.now() })); }catch(e){} },
    desactiver:()=>{ try{ sset(RENIA,JSON.stringify({ v:MS.ren.consent, on:false, at:Date.now() })); }catch(e){} },
    appel:(b)=>MS.ren.call(b),
    quota:()=>MS.ren.quota(),
    connecter:()=>MS.openAccount(),
  };
}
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
    ia:renIaCtx(),
    // le catalogue Ciqual (34-catalogue.js) : Ren IA y cherche les aliments absents de Mes aliments ; un aliment
    // du catalogue rejoint Mes aliments seulement quand le repas proposé est noté (même aliment qu'à la recherche)
    catalogue:()=>CAT_DATA,
    chargerCatalogue:()=>catReady(),
    alimentCatalogue:(a)=>scanProductFood({ ciq:a.code, name:a.n, k:a.k, p:a.p==null?0:a.p, g:a.g, l:a.l }).id,
  };
}
function openRenChat(){ REN.openChat(renChatCtx()); }
document.getElementById('nhTalk').onclick=openRenChat;
// le bouton porte le nom du coach choisi
const _rnh=renderNutritionHub; renderNutritionHub=function(){ _rnh(); const t=document.getElementById('nhTalkT'); if(t)t.textContent='Parler à '+renCoach().name; };
renderNutritionHub();
