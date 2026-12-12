'use strict';
// Deterministic training preparation, not model-backed tutoring or certification.
const crypto=require('node:crypto');
const roles={lead_generator:'lead_researcher',researcher:'lead_researcher',prospector:'lead_researcher',lead_generation:'lead_researcher',business_prospecting_specialist:'lead_researcher',sales_account_manager:'account_manager',sales_rep:'caller',sales:'caller'};
const roleOf=u=>roles[u.role]||u.role;
const workforceRoles=new Set(['lead_researcher','account_manager','hr_manager','fulfillment','caller']);
function eligibleIdentity(db,user,tenant,now){
 if(!Number.isSafeInteger(tenant)||tenant<1||!user||user.active===false||Number(user.tenantId)!==tenant||(user.tenant_id!=null&&Number(user.tenant_id)!==tenant)||!workforceRoles.has(roleOf(user))||!user.id||!Number.isFinite(now))return false;
 if(user.expiresAt!=null&&user.expiresAt!==''&&!(Date.parse(user.expiresAt)>now))return false;
 const matches=(Array.isArray(db?.users)?db.users:[]).filter(x=>x&&same(x.id,user.id)&&Number(x.tenantId??x.tenant_id)===tenant);
 return matches.length===1&&matches[0].role===user.role&&matches[0].active!==false&&(matches[0].tenant_id==null||Number(matches[0].tenant_id)===tenant)&&(matches[0].expiresAt==null||matches[0].expiresAt===''||Date.parse(matches[0].expiresAt)>now);
}
const same=(a,b)=>String(a)===String(b);
const terminal=new Set(['completed','passed']);
const amCourse='sbc-account-manager-mastery-20261122';
const scope='academy_director';
const key='current_guidance_v1';
const base={mode:'scripted_curriculum_guidance',requiredNow:false,certificationGranted:false,payrollChanged:false};
function plan(db,user,tenant,{amGates,now=Date.now()}={}){
 if(!eligibleIdentity(db,user,tenant,now))return null;
 const s=db?.settings?.trainingCenterV2;
 if(!s||!Array.isArray(s.courses)||!Array.isArray(s.assignments)||!Array.isArray(s.progress))return {...base,state:'TRAINING_STATE_UNAVAILABLE'};
 const role=roleOf(user);
 const assignments=s.assignments.filter(a=>same(a.userId,user.id)&&a.status!=='withdrawn');
 const courses=s.courses.filter(c=>c.status==='published'&&(c.role===role||c.role==='all')&&assignments.some(a=>same(a.courseId,c.id)));
 if(!courses.some(c=>c.role===role))return {...base,state:'CURRICULUM_GAP'};
 if(role==='account_manager'&&(!amGates||!courses.some(c=>c.id===amCourse)))return {...base,state:'ACADEMY_GATE_UNAVAILABLE'};
 const ordered=courses.slice().sort((a,b)=>Number(b.role===role)-Number(a.role===role));
 for(const c of ordered){
  if(role==='account_manager'&&c.role===role&&c.id!==amCourse)continue;
  let modules=(Array.isArray(c.modules)?c.modules:[]).filter(m=>m&&m.status==='published').slice().sort((a,b)=>(Number(a.order)||0)-(Number(b.order)||0));
  if(!modules.length||modules.some(m=>typeof m.id!=='string'||!m.id)||new Set(modules.map(m=>m.id)).size!==modules.length)return {...base,state:'CURRICULUM_GAP',courseId:String(c.id)};
  if(c.id===amCourse){if(!Array.isArray(amGates?.MODULES)||!amGates.MODULES.length||amGates.MODULES.some(id=>!modules.some(m=>m.id===id)))return {...base,state:'CURRICULUM_GAP',courseId:String(c.id)};modules=amGates.MODULES.map(id=>modules.find(m=>m.id===id));}
  for(const m of modules){
   const p=s.progress.find(p=>same(p.userId,user.id)&&same(p.courseId,c.id)&&same(p.moduleId,m.id));
   let checkpoint={};
   if(c.id===amCourse){
    const missingCheckpoints=[['LESSON_COMPLETION',amGates.completed],['KNOWLEDGE_CHECK',amGates.objectivePassed],['GUIDED_PRACTICE',amGates.practiced],['PRACTICAL_LAB',amGates.labPassed]].filter(([,check])=>!check.call(amGates,s,user.id,m.id)).map(([name])=>name);
    if(!missingCheckpoints.length)continue;
    if(!amGates.canEnter(s,user.id,m.id))return {...base,state:'ACADEMY_GATE_REVIEW',courseId:c.id,lessonId:String(m.id),missingCheckpoints,nextCheckpoint:null};
    checkpoint={missingCheckpoints,nextCheckpoint:missingCheckpoints[0]};
   }else if(terminal.has(p?.status))continue;
   return {...base,...checkpoint,state:['failed','retraining_required'].includes(p?.status)?'RETRY_LESSON':'NEXT_LESSON',courseId:String(c.id),courseVersion:String(c.version||''),lessonId:String(m.id),title:String(m.title||'').slice(0,200),objective:String(m.lesson?.objective||m.description||'').slice(0,1000)};
  }
 }
 return {...base,state:'REVIEW_REQUIRED',reason:'Completion evidence is not certification.'};
}
async function read(pool,tenant,userId){
 const [rows]=await pool.query("SELECT value_json FROM sbc_agent_memory WHERE tenant_id=? AND scope_type='academy_director' AND scope_id=? AND memory_key='current_guidance_v1' LIMIT 1",[tenant,String(userId)]);
 return rows[0]?.value_json??null;
}
function matches(value,expected){try{return JSON.stringify(typeof value==='string'?JSON.parse(value):value)===JSON.stringify(expected)}catch{return false}}
async function cycle({db,pool,tenant,canWrite,limit=20,amGates,clock=Date.now}){
 if(!Number.isSafeInteger(tenant)||tenant<1||typeof canWrite!=='function'||canWrite()!==true||!pool)throw Error('AUTONOMY_WRITER_CLOSED');
 if(!Array.isArray(db?.users))throw Error('ACADEMY_DB_UNAVAILABLE');
 let created=0,eligible=0,held=0,remaining=0;
 for(const user of db.users){
  const p=plan(db,user,tenant,{amGates,now:clock()});if(!p)continue;eligible++;
  if(!['NEXT_LESSON','RETRY_LESSON','REVIEW_REQUIRED'].includes(p.state))held++;
  const uid=String(user.id);
  if(canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
  if(matches(await read(pool,tenant,uid),p))continue;
  if(created>=Math.min(20,Math.max(1,Number(limit)||20))){remaining++;continue;}
  if(canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
  const id='academy_'+crypto.createHash('sha256').update(JSON.stringify([tenant,uid])).digest('hex');
  await pool.query("INSERT INTO sbc_agent_memory (memory_id,tenant_id,scope_type,scope_id,memory_key,value_json,sensitivity,source_agent,created_at,updated_at) VALUES (?,?,'academy_director',?,'current_guidance_v1',?,'PRIVATE','ACADEMY_TRAINER',UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE value_json=VALUES(value_json),updated_at=UTC_TIMESTAMP()",[id,tenant,uid,JSON.stringify(p)]);
  if(!matches(await read(pool,tenant,uid),p))throw Error('ACADEMY_GUIDANCE_READBACK_FAILED');
  created++;
 }
 return {created,eligible,held,remaining};
}
module.exports={plan,cycle,read,matches};
