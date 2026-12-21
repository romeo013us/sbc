'use strict';
/* SBC Account Manager Academy · fail-closed certification and stage policy.
 * Practice gate is limited to account_manager role; owner access stays intact.
 * No state mutation, payment, dialer, or network side effects.
 */
const COURSE_ID='sbc-account-manager-mastery-20261122';
const STAGES=Object.freeze([
 Object.freeze(['am-01','am-02','am-03']),
 Object.freeze(['am-04','am-05']),
 Object.freeze(['am-07']),
 Object.freeze(['am-06','am-08']),
 Object.freeze(['am-10']),
 Object.freeze(['am-09']),
 Object.freeze(['am-11']),
 Object.freeze(['am-12'])
]);
const MODULES=STAGES.flat();
const PRACTICE=require('./sbc-am-practice-v2.cjs');
const GUIDED=require('./sbc-am-guided-practicum-v1.cjs');
const pendingWrites=new WeakMap();
function beginPendingWrite(db,userId){let users=pendingWrites.get(db);if(!users){users=new Set();pendingWrites.set(db,users);}users.add(String(userId));}
function endPendingWrite(db,userId){pendingWrites.get(db)?.delete(String(userId));}
function latestAttempt(s,userId,id,type){return (s?.attempts||[]).filter(a=>String(a.userId)===String(userId)&&a.courseId===COURSE_ID&&a.moduleId===id&&a.type===type).at(-1)||null;}
function stageIndex(moduleId){return STAGES.findIndex(s=>s.includes(String(moduleId)));}
function completed(s,userId,id){
 return Boolean((s?.progress||[]).some(p=>String(p.userId)===String(userId)&&p.courseId===COURSE_ID&&p.moduleId===id&&['completed','passed'].includes(String(p.status))));
}
// Bind new attempts to the exact bank, grading rule and product revision.
// A legacy pass keeps its original evaluation, without a fabricated version.
function assessmentId(id){
 const A=require('./sbc-am-academy-v1.cjs'),P=require('./sbc-am-product-mastery-v1.cjs');
 const identity=[A.COURSE_ID,id,A.VERSION,A.KNOWLEDGE_PASS_SCORE,id==='am-06'?P.VERSION:null,A.QUESTIONS[id]];
 return require('node:crypto').createHash('sha256').update(JSON.stringify(identity)).digest('hex');
}
function objectivePassed(s,userId,id){
 const a=latestAttempt(s,userId,id,'sbc_am_objective');
 if(a?.assessmentId!=null&&a.assessmentId!==assessmentId(id))return false;
 if(a?.passed===true&&Number(a.score)>=85)return true; // Preserve existing verified passes.
 if(id!=='am-06'||a?.passed!==false||a.productMasteryTotal!==27)return false;
 const A=require('./sbc-am-academy-v1.cjs'),P=require('./sbc-am-product-mastery-v1.cjs');
 if(a.productMasteryVersion!==P.VERSION)return false;
 try{const result=A.grade(id,a.answers,a.lang);return result.passed&&result.score===Number(a.score);}catch(_){return false;}
}
function practiced(s,userId,id){
 const a=latestAttempt(s,userId,id,'sbc_am_roleplay_for_owner_review');return Boolean(a&&String(a.response||'').trim().length>=20&&a.passed!==false);
}
function labPassed(s,userId,id){
 const a=latestAttempt(s,userId,id,'sbc_am_work_sample');
 return Boolean(a?.passed===true&&Number(a.score)>=85&&a.workSample?.version===PRACTICE.VERSION&&a.workSample?.critical?.length===0);
}
function canEnter(_state,_userId,moduleId){
 return MODULES.includes(moduleId);
}
// Tier evidence must come from the current server-side workstation profile.
function profileBinding(profile,user){
 if(!profile||!user||typeof profile.managerId!=='string'||profile.managerId!==String(user.id)||
 !Number.isSafeInteger(profile.tenantId)||profile.tenantId<1||profile.tenantId!==Number(user.tenantId)||
 !['standard','senior'].includes(profile.tier)||!Number.isSafeInteger(profile.revision)||profile.revision<1)return null;
 return {managerId:profile.managerId,tenantId:profile.tenantId,tier:profile.tier,revision:profile.revision};
}
function sameBinding(a,b){
 return Boolean(a&&b&&a.managerId===b.managerId&&a.tenantId===b.tenantId&&a.tier===b.tier&&a.revision===b.revision);
}
function readiness(s,db,userId,profile){
 const user=(db?.users||[]).find(u=>String(u.id)===String(userId));
 if(!user||user.role!=='account_manager'||user.active===false)return {ready:false,code:'NOT_AN_ACTIVE_ACCOUNT_MANAGER',done:0,total:MODULES.length,missing:MODULES.slice()};
 const modules=MODULES.map(id=>({id,completed:completed(s,userId,id),knowledge:objectivePassed(s,userId,id),practice:practiced(s,userId,id),workSample:labPassed(s,userId,id)}));
 const missing=modules.filter(m=>!m.completed||!m.knowledge||!m.practice||!m.workSample).map(m=>m.id);
 const ownerIds=new Set((db.users||[]).filter(u=>u.role==='owner'&&u.active!==false&&Number(u.tenantId)===Number(user.tenantId)).map(u=>String(u.id)));
 const a=latestAttempt(s,userId,'am-12','sbc_am_roleplay_for_owner_review'),r=a?.academyRubric;
 const binding=profileBinding(profile,user),bound=Boolean(r&&Object.hasOwn(r,'tierBinding'));
 // Historical bilingual evidence stays valid; new tier-bound evidence never falls back.
 const tier=bound?binding?.tier:'senior';
 let validRubric=false;
 try{
  const bindingValid=bound?sameBinding(r.tierBinding,binding)&&((tier==='standard'&&r.tier==='standard')||(tier==='senior'&&r.tier===undefined)):r?.tier===undefined;
  validRubric=Boolean(r&&bindingValid&&r.version===PRACTICE.VERSION&&Array.isArray(r.critical)&&r.critical.length===0&&PRACTICE.gradeRubric({...r,critical:Object.fromEntries(['truthfulness','contactPermission','paymentAuthority','privacy'].map(k=>[k,r.critical.includes(k)]))},tier).passed);
 }catch(_){}
 const capstone=Boolean(a?.passed===true&&Number(a.score)>=85&&validRubric&&ownerIds.has(String(a.reviewedBy||''))&&String(r?.reviewedBy)===String(a.reviewedBy));
 const guided=GUIDED.status(s,userId);
 return {guided,ready:missing.length===0&&capstone&&guided.ready,code:missing.length?'LESSONS_INCOMPLETE':!guided.ready?'GUIDED_PRACTICUM_INCOMPLETE':capstone?'READY_FOR_OWNER_CERTIFICATION':'CAPSTONE_OWNER_OBSERVATION_REQUIRED',done:MODULES.length-missing.length,total:MODULES.length,missing,modules,capstoneOwnerPassed:capstone};
}
function hasClearance(s,db,userId,profile){
 if(pendingWrites.get(db)?.has(String(userId)))return false;
 const facts=readiness(s,db,userId,profile);
 if(!facts.ready)return false;
 const certifications=(s?.certifications||[]).filter(c=>String(c.userId)===String(userId)&&c.courseId===COURSE_ID);
 const latest=certifications[certifications.length-1];
 const expires=latest?.expiresAt?Date.parse(latest.expiresAt):null;
 const rubric=latestAttempt(s,userId,'am-12','sbc_am_roleplay_for_owner_review')?.academyRubric;
 const bound=Boolean(rubric&&Object.hasOwn(rubric,'tierBinding'));
 const certBound=Boolean(latest&&Object.hasOwn(latest,'tierBinding'));
 if(bound!==certBound||(bound&&!sameBinding(latest.tierBinding,rubric.tierBinding)))return false;
 return latest?.status==='Certified'&&latest.academyVersion===PRACTICE.VERSION&&latest.capstoneAttemptId===latestAttempt(s,userId,'am-12','sbc_am_roleplay_for_owner_review')?.id&&latest.capstoneReviewId===latestAttempt(s,userId,'am-12','sbc_am_roleplay_for_owner_review')?.academyRubric?.reviewId&&String(latest.certifiedBy||'')!==''&&(!latest.expiresAt||(Number.isFinite(expires)&&expires>Date.now()))&&
 (db?.users||[]).some(u=>String(u.id)===String(latest.certifiedBy)&&u.role==='owner'&&u.active!==false&&Number(u.tenantId)===Number((db.users||[]).find(x=>String(x.id)===String(userId))?.tenantId));
}
// Historical grants used a seven-day window. Validate their original shape, but
// honor a valid owner authorization until explicitly revoked (owner policy).
// Keep the legacy constant for compatibility; new grants never set an expiry.
const PRODUCTION_CLEARANCE_MS=7*86400000;
function validProductionGrant(record,now){
 const granted=Date.parse(record?.grantedAt);
 if(!Number.isFinite(now)||!Number.isFinite(granted)||granted>now)return false;
 if(record.duration==='until_revoked')return record.expiresAt===null;
 return !Object.hasOwn(record,'duration')&&Number.isFinite(Date.parse(record.expiresAt))&&Date.parse(record.expiresAt)-granted===PRODUCTION_CLEARANCE_MS;
}
function productionClearance(s,db,userId,profile,now=Date.now()){
 const inactive={active:false};
 if(pendingWrites.get(db)?.has(String(userId)))return inactive;
 const u=(db?.users||[]).find(x=>String(x.id)===String(userId)&&x.role==='account_manager'&&x.active!==false);
 const binding=profileBinding(profile,u);if(!binding||binding.tier!=='standard')return inactive;
 const record=(Array.isArray(s?.amProductionClearances)?s.amProductionClearances:[]).findLast(x=>x.userId===String(userId)&&x.tenantId===binding.tenantId);
 if(record?.status!=='granted'||!sameBinding(record.binding,binding)||!validProductionGrant(record,now))return inactive;
 const capstone=latestAttempt(s,userId,'am-12','sbc_am_roleplay_for_owner_review');
 const facts=readiness(s,db,userId,profile);
 if(facts.done!==MODULES.length||!facts.capstoneOwnerPassed||record.reviewId!==capstone?.academyRubric?.reviewId||!sameBinding(binding,capstone?.academyRubric?.tierBinding)||!(db.users||[]).some(x=>String(x.id)===record.actorId&&x.role==='owner'&&x.active!==false&&Number(x.tenantId)===binding.tenantId))return inactive;
 return {active:true,duration:'until_revoked',expiresAt:null,grantedAt:record.grantedAt};
}
// Read the authoritative workstation row on every tier-bound clearance check.
async function loadProfile(pool,tenantId,managerId){
 if(!Number.isSafeInteger(tenantId)||tenantId<1||typeof managerId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/.test(managerId)||typeof pool?.query!=='function')throw Error('ACADEMY_PROFILE_LOOKUP_UNAVAILABLE');
 const [rows]=await pool.query('SELECT tier, revision FROM sbc_am_workstation_profile_v2 WHERE tenant_id=? AND manager_id=? LIMIT 2',[tenantId,managerId]);
 if(!Array.isArray(rows)||rows.length>1)throw Error('ACADEMY_PROFILE_LOOKUP_INVALID');
 if(rows.length===0)return null;
 const row=rows[0],revision=Number(row.revision);
 if(!['standard','senior'].includes(row.tier)||!Number.isSafeInteger(revision)||revision<1)throw Error('ACADEMY_PROFILE_LOOKUP_INVALID');
 return {managerId,tenantId,tier:row.tier,revision};
}
async function hasCurrentClearance(db,userId,pool){
 try{
  const s=db?.settings?.trainingCenterV2;
  const u=(db?.users||[]).find(x=>String(x.id)===String(userId)&&x.role==='account_manager'&&x.active!==false);
  if(!u)return false;
  const rubric=latestAttempt(s,userId,'am-12','sbc_am_roleplay_for_owner_review')?.academyRubric;
  const cert=(s?.certifications||[]).filter(c=>String(c.userId)===String(userId)&&c.courseId===COURSE_ID).at(-1);
  if(rubric&&cert&&!Object.hasOwn(rubric,'tierBinding')&&!Object.hasOwn(cert,'tierBinding')&&hasClearance(s,db,userId))return true;
  if(!rubric||(!cert&&!Array.isArray(s?.amProductionClearances)))return false;
  const profile=await loadProfile(pool,Number(u.tenantId),String(u.id));
  // Re-read live state following SQL I/O; revocation/re-review during I/O cannot use stale evidence.
  return hasClearance(db?.settings?.trainingCenterV2,db,userId,profile)===true||productionClearance(db?.settings?.trainingCenterV2,db,userId,profile).active===true;
 }catch(_){return false;}
}
function isTrainingSafeRoute(method,url){
 const verb=String(method||'').toUpperCase(),path=String(url||'').split('?')[0];
 if(!path.startsWith('/api/')||path.includes('%')||path.includes('..')||path.includes('//')||path.includes('\\'))return false;
 // Internal messaging is allowed during training; the Connect route still enforces tenant, active role and writer gates.
 if(require('./sbc-connect-policy-v1.cjs').allowed(verb,path))return true;
 if(verb==='GET')return ['/api/sbc/academy-am/v1/sales-mastery','/api/me','/api/v9/onboarding','/api/training','/api/v9/time/status','/api/sbc/academy-am/v1/window','/api/sbc/academy-am/v1/product-study','/api/sbc/academy-am/v1/skill-profile','/api/sbc/workforce/policy-guide','/api/sbc/sales/workforce/academy/me','/api/sbc/sales/workforce/trial/me','/api/sbc/sales/workforce/awards/me','/api/sbc/sales/workstation/me','/api/sbc/sales/compensation/me'].includes(path)||
 /^\/api\/training\/courses\/sbc-account-manager-mastery-20261122$/.test(path)||
 /^\/api\/sbc\/academy-am\/v1\/(?:quiz|lab)\/am-[0-9]{2}$/.test(path);
 if(verb==='PUT')return /^\/api\/v9\/onboarding\/[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/.test(path);
 if(verb==='POST')return ['/api/sbc/academy-am/v1/sales-mastery','/api/logout','/api/v9/time/clock','/api/training/progress','/api/sbc/academy-am/v1/window/start','/api/sbc/academy-am/v1/practice-ai','/api/sbc/academy-am/v1/field-readiness','/api/sbc/academy-am/v1/kim-simulator','/api/sbc/academy-am/v1/skill-profile','/api/sbc/academy-am/v1/guided-practicum','/api/sbc/academy-am/v1/graduation/request'].includes(path)||
 /^\/api\/sbc\/academy-am\/v1\/(?:quiz|roleplay|lab)\/am-[0-9]{2}$/.test(path);
 return false;
}
module.exports=Object.freeze({assessmentId,COURSE_ID,STAGES,MODULES,stageIndex,completed,objectivePassed,practiced,labPassed,latestAttempt,canEnter,profileBinding,sameBinding,readiness,hasClearance,loadProfile,hasCurrentClearance,productionClearance,PRODUCTION_CLEARANCE_MS,isTrainingSafeRoute,beginPendingWrite,endPendingWrite});
