// ===== Fiche « Mon profil » (chantier 2, lot 2) =====
// Profil → « Mon profil » ouvre une fiche au lieu de relancer le questionnaire : chaque ligne ouvre une
// petite fenêtre pour cette seule donnée (PRF, src/profil). L'onboarding du premier lancement ne change pas,
// et reste le chemin pour créer un profil qui n'existe pas encore.
// Mêmes clés qu'avant : « profile », « coach », et la pesée du jour (« bodylog ») pour le poids. Les
// objectifs (protéines, base au repos) ne changent que sur accord, avec l'avant et l'après.

function mpWeigh(){ for(let i=bodylog.length-1;i>=0;i--){ const e=bodylog[i]; if(e&&+e.w>0)return { d:e.d, w:+e.w }; } return null; }
function mpRefresh(){ applyProfile(); renderProfileP1(); try{ renderMeals(); }catch(e){ console.error(e); } try{ renderBody(); }catch(e){ console.error(e); } refreshV3(false); }
const MP_CTX={
  profile:()=>PROFILE, coach:()=>COACH||{ id:'ren', tone:'bienveillant' },
  questions:()=>OQ, coaches:()=>COACHES, portrait:(id)=>coachPortrait(id),
  year:()=>new Date().getFullYear(), today:()=>todayStr(), weigh:mpWeigh, face:()=>persoFace(), cloud:()=>!!MS.cloud.enabled,
  targets:(p)=>computeTargets(p), valid:(p)=>profileValid(p),
  current:()=>({ protein:PROT_GOAL, base:calbase }),
  // la donnée seule, ajoutée au profil existant (ses autres champs, connus ou non, restent) ; relu après
  // l'écriture : une valeur reçue d'un autre appareil entre-temps est fusionnée champ par champ
  saveProfile:(patch)=>{ PROFILE=Object.assign({},PROFILE||{},patch,{ updatedAt:new Date().toISOString() }); jset('profile',PROFILE); PROFILE=jget('profile',PROFILE); mpRefresh(); },
  saveWeight:(kg)=>{ logMeasure(kg,null); MP_CTX.saveProfile({ weight:kg }); },
  saveCoach:(patch)=>{ COACH=Object.assign({ id:'ren', tone:'bienveillant' },COACH||{},patch); jset('coach',COACH); COACH=jget('coach',COACH); mpRefresh(); try{ coachIntoHome(); }catch(e){ console.error(e); } },
  // « Mettre à jour » : seulement ce qui a été proposé
  applyTargets:(ch)=>{ const patch={}; if(ch.protein)patch.protein=ch.protein.to; if(ch.base){ patch.calBase=ch.base.to; calbase=ch.base.to; saveCalbase(); } MP_CTX.saveProfile(patch); },
  editBase:()=>askCalbase(),
  adapt:()=>openCoachProgram('profil'),
};
// Profil : « Mon profil » ouvre la fiche (sans profil, « Créer » garde le questionnaire) ; « Coach » ouvre le choix du coach
document.getElementById('pfAvB').onclick=()=>{ if(PROFILE)PRF.openMyProfile(MP_CTX); else onbOpen(0); };
document.getElementById('pfCoachB').onclick=()=>PRF.editCoach(MP_CTX);
const _rpMp=renderProfileP1;
renderProfileP1=function(){
  _rpMp();
  const b=document.getElementById('pfAvB'); if(b){ b.textContent=PROFILE?'Voir':'Créer'; b.setAttribute('aria-label',PROFILE?'Voir mon profil':'Créer mon profil'); }
  const s=document.getElementById('pfMeS'); if(s)s.textContent=PROFILE?PRF.summary(MP_CTX):'';
};
renderProfileP1();
