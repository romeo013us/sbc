'use strict';
// Deterministic training preparation, not model-backed tutoring or certification.
const crypto=require('node:crypto');
const roles={lead_generator:'lead_researcher',researcher:'lead_researcher',prospector:'lead_researcher',lead_generation:'lead_researcher',business_prospecting_specialist:'lead_researcher',sales_account_manager:'account_manager',sales_rep:'caller',sales:'caller'};
const roleOf=u=>roles[u.role]||u.role;
const same=(a,b)=>String(a)===String(b);
const terminal=new Set(['completed','passed']);
const amCourse='sbc-account-manager-mastery-20261122';
const scope='academy_director';
const key='current_guidance_v1';
const base={mode:'scripted_curriculum_guidance',requiredNow:false,certificationGranted:false,payrollChanged:false};
function plan(db,user,tenant,{amGates}={}){
 if(!Number.isSafeInteger(tenant)||tenant<1||!user||user.active===false||Number(user.tenantId)!==tenant||!user.id||['owner','system'].includes(user.role))return null;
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
  let modules=(c.modules||[]).filter(m=>m.status==='published').slice().sort((a,b)=>(Number(a.order)||0)-(Number(b.order)||0));
  if(c.id===amCourse)modules=amGates.MODULES.map(id=>modules.find(m=>m.id===id)).filter(Boolean);
  for(const m of modules){
   const p=s.progress.find(p=>same(p.userId,user.id)&&same(p.courseId,c.id)&&same(p.moduleId,m.id));
   if(c.id===amCourse){
    if(amGates.completed(s,user.id,m.id)&&amGates.objectivePassed(s,user.id,m.id)&&amGates.practiced(s,user.id,m.id)&&amGates.labPassed(s,user.id,m.id))continue;
    if(!amGates.canEnter(s,user.id,m.id))return {...base,state:'ACADEMY_GATE_REVIEW',courseId:c.id};
   }else if(terminal.has(p?.status))continue;
   return {...base,state:['failed','retraining_required'].includes(p?.status)?'RETRY_LESSON':'NEXT_LESSON',courseId:String(c.id),courseVersion:String(c.version||''),lessonId:String(m.id),title:String(m.title||'').slice(0,200),objective:String(m.lesson?.objective||m.description||'').slice(0,1000)};
  }
 }
 return {...base,state:'REVIEW_REQUIRED',reason:'Completion evidence is not certification.'};
}
async function read(pool,tenant,userId){
 const [rows]=await pool.query("SELECT value_json FROM sbc_agent_memory WHERE tenant_id=? AND scope_type='academy_director' AND scope_id=? AND memory_key='current_guidance_v1' LIMIT 1",[tenant,String(userId)]);
 return rows[0]?.value_json??null;
}
function matches(value,expected){try{return JSON.stringify(typeof value==='string'?JSON.parse(value):value)===JSON.stringify(expected)}catch{return false}}
async function cycle({db,pool,tenant,canWrite,limit=20,amGates}){
 if(!Number.isSafeInteger(tenant)||tenant<1||typeof canWrite!=='function'||canWrite()!==true||!pool)throw Error('AUTONOMY_WRITER_CLOSED');
 if(!Array.isArray(db?.users))throw Error('ACADEMY_DB_UNAVAILABLE');
 let created=0,eligible=0,held=0,remaining=0;
 for(const user of db.users){
  const p=plan(db,user,tenant,{amGates});if(!p)continue;eligible++;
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
