'use strict';
// Revisit existing internal handoffs in the revenue broker. The business row,
// original activity, job status and route timestamp stay intact. No new timer.
const {transaction,envelope}=require('./sbc-automation-events.cjs');
const {reviewRules}=require('./sbc-automation-review.cjs');
const {rules:lifecycle}=require('./sbc-lifecycle-automation.cjs');
const rules=Object.freeze([...reviewRules,...lifecycle]);
const index=new Map(rules.map(r=>[r.type,r]));
const states=['OPEN','ESCALATED','CHECKING','CLEARED','UNVERIFIED'];
const positive=n=>Number.isSafeInteger(n)&&n>0;
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_:.\/-]{1,100}$/.test(id);
const scope="tenant_id=? AND entity_type='sbc_automation' AND status='ROUTED'";
const due="(next_attempt_at IS NULL OR next_attempt_at<=UTC_TIMESTAMP())";
const stamp="TIMESTAMPDIFF(SECOND,'1970-01-01',UTC_TIMESTAMP())";
const age="TIMESTAMPDIFF(SECOND,'1970-01-01',created_at)";
function minutes(topic){
 if(/checkout|reversal|lease|order\.value/.test(topic))return 60;
 if(/renewal|followup|expired|orphan|vendor|stalled/.test(topic))return 240;
 return 1440;
}
function transition(previous,signal,now,created,topic){
 if(!positive(now)||!positive(created)||now<created||!index.has(topic)||
    ![true,false,null].includes(signal))throw Error('REVIEW_EVIDENCE_INVALID');
 if(previous!==undefined&&(!previous||!states.includes(previous.state)||!positive(previous.since)||
    !positive(previous.checked)||previous.since<created||previous.checked<previous.since||previous.checked>now))
  throw Error('REVIEW_EVIDENCE_INVALID');
 // A bypassed or missing record is never evidence of successful work.
 const since=previous?.state==='CLEARED'&&signal!==false?now:previous?.since??created;
 let state='UNVERIFIED';
 if(signal===true)state=now-since>=minutes(topic)*60?'ESCALATED':'OPEN';
 if(signal===false){
  if(previous?.state==='CHECKING'&&now-previous.checked<60)return previous;
  state=['CHECKING','CLEARED'].includes(previous?.state)?'CLEARED':'CHECKING';
 }
 return {state,since,checked:now};
}
function parseJob(tenant,rule,row){
 const e=envelope(tenant,rule.type,row.entity_id);
 const payload=JSON.parse(row.payload_json);
 if(e.key!==row.id||payload?.v!==1||payload.department!==e.department)throw Error('REVIEW_EVENT_INVALID');
 const key=rule.refExpression?/^(.+):\d{4}-\d{2}-\d{2}$/.exec(e.ref)?.[1]:e.ref;
 if(!validId(key))throw Error('REVIEW_EVENT_INVALID');
 return {row,key,payload};
}
function assertGate(tenant,canWrite){
 if(!positive(tenant)||typeof canWrite!=='function'||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
}
async function checkTopic(pool,tenant,rule,limit,canWrite){
 // Skip empty topics without a write transaction. Reclaim the due subset under
 // lock before touching any handoff. One batch locks only one source family.
 const [ids]=await pool.query('SELECT id FROM sbc_revenue_event_jobs WHERE '+scope+
  ' AND event_type=? AND '+due+' ORDER BY next_attempt_at,created_at,id LIMIT ?',[tenant,rule.type,limit]);
 if(!ids.length)return {checked:0,changed:0,blocked:0};
 return transaction(pool,canWrite,async tx=>{
  const [rows]=await tx.query('SELECT id,entity_id,payload_json,'+stamp+' AS epoch,'+age+
   ' AS opened FROM sbc_revenue_event_jobs WHERE '+scope+' AND event_type=? AND '+due+
   ' AND id IN (?) ORDER BY id FOR UPDATE',[tenant,rule.type,ids.map(r=>r.id)]);
  const jobs=[],invalid=[];
  for(const row of rows){
   try{jobs.push(parseJob(tenant,rule,row));}catch{invalid.push(row.id);}
  }
  const byId=new Map();
  if(jobs.length){
   const a=rule.alias,ref=rule.refExpression||a+'.id';
   const [source]=await tx.query('SELECT '+a+'.id AS source_id, '+ref+' AS current_ref, ('+rule.condition+
    ') AS matches_rule FROM '+rule.source+' '+a+' WHERE '+a+'.tenant_id=? AND '+a+'.id IN (?) ORDER BY '+
    a+'.id FOR UPDATE',[tenant,jobs.map(j=>j.key)]);
   for(const s of source)byId.set(s.source_id,byId.has(s.source_id)?null:s);
  }
  let changed=0,blocked=0;
  const updates=[];
  for(const {row,key,payload} of jobs){
   const s=byId.get(key);
   // A later dated renewal supersedes the old cycle. Missing or ambiguous
   // evidence must remain visible even if the active lead was removed.
   const signal=!s||!s.current_ref||![0,1].includes(s.matches_rule)?null:
    s.current_ref===row.entity_id&&s.matches_rule===1;
   let review;
   try{review=transition(payload.review,signal,Number(row.epoch),Number(row.opened),rule.type);}
   catch{invalid.push(row.id);continue;}
   if(review.state!==payload.review?.state)changed++;
   if(review.state==='UNVERIFIED')blocked++;
   const delay={OPEN:900,ESCALATED:900,CHECKING:120,CLEARED:7200,UNVERIFIED:1800}[review.state];
   updates.push({id:row.id,body:JSON.stringify({...payload,review}),delay});
  }
  assertGate(tenant,canWrite);
  if(invalid.length){
   const [result]=await tx.query("UPDATE sbc_revenue_event_jobs SET status='ROUTE_HELD' WHERE "+scope+
    ' AND event_type=? AND id IN (?)',[tenant,rule.type,invalid]);
   if(result.affectedRows!==invalid.length)throw Error('REVIEW_ACK_CONFLICT');
  }
  if(updates.length){
   const cases='CASE id '+updates.map(()=> 'WHEN ? THEN ?').join(' ')+' END';
   const keys=updates.map(x=>x.id);
   const [result]=await tx.query('UPDATE sbc_revenue_event_jobs SET payload_json='+cases+
    ', next_attempt_at=TIMESTAMPADD(SECOND,'+cases+',UTC_TIMESTAMP()) WHERE '+scope+
    ' AND event_type=? AND id IN (?)',
    [...updates.flatMap(x=>[x.id,x.body]),...updates.flatMap(x=>[x.id,x.delay]),tenant,rule.type,keys]);
   if(result.affectedRows!==updates.length)throw Error('REVIEW_ACK_CONFLICT');
   const [saved]=await tx.query('SELECT id,payload_json FROM sbc_revenue_event_jobs WHERE '+scope+
    ' AND event_type=? AND id IN (?) AND next_attempt_at>UTC_TIMESTAMP()',[tenant,rule.type,keys]);
   const verified=new Map(saved.map(r=>[r.id,r.payload_json]));
   if(updates.some(x=>verified.get(x.id)!==x.body))throw Error('REVIEW_READBACK_FAILED');
  }
  return {checked:rows.length,changed,blocked:blocked+invalid.length};
 });
}
function createCycle({check=checkTopic}={}){
 let cursor=0;
 return async function cycle({pool,tenant,canWrite,pressure}){
  assertGate(tenant,canWrite);
  const slow=pressure?.throttled===true,topics=slow?3:8,limit=slow?4:20;
  let created=0,eligible=0,held=0,remaining=0;
  for(let i=0;i<topics;i++){
   const rule=rules[cursor];cursor=(cursor+1)%rules.length;
   try{
    const result=await check(pool,tenant,rule,limit,canWrite);
    const {changed,checked,blocked}=result;
    if(![changed,checked,blocked].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=limit)||
       changed>checked||blocked>checked)throw Error('REVIEW_EVIDENCE_INVALID');
    created+=changed;eligible+=checked;held+=blocked;
    if(checked===limit)remaining++;
   }catch(e){
    if(e?.message==='AUTONOMY_WRITER_CLOSED')throw e;
    held++;
   }
   assertGate(tenant,canWrite);
  }
  return {created,eligible,held,remaining,externalCalls:0};
 };
}
// Aggregate only. Never return private names, record keys, payloads or SQL errors.
async function summary(pool,tenant){
 if(!positive(tenant))throw Error('INVALID_TENANT');
 const [rows]=await pool.query("SELECT event_type,CASE WHEN JSON_VALID(payload_json) THEN "+
  "COALESCE(JSON_UNQUOTE(JSON_EXTRACT(payload_json,'$.review.state')),'PENDING') ELSE 'UNVERIFIED' END AS phase,"+
  ' COUNT(*) AS total,SUM(CASE WHEN next_attempt_at<UTC_TIMESTAMP()-INTERVAL 15 MINUTE THEN 1 ELSE 0 END) AS late '+
  'FROM sbc_revenue_event_jobs WHERE '+scope+' AND event_type IN (?) GROUP BY event_type,phase',
  [tenant,[...index.keys()]]);
 const counts={PENDING:0,OPEN:0,CHECKING:0,CLEARED:0,ESCALATED:0,UNVERIFIED:0};
 const groups=new Map();let late=0;
 for(const r of rows){
  const n=Number(r.total),behind=Number(r.late);
  if(!index.has(r.event_type)||!positive(n)||!Number.isSafeInteger(behind)||behind<0||behind>n)throw Error('REVIEW_EVIDENCE_INVALID');
  const phase=Object.hasOwn(counts,r.phase)?r.phase:'UNVERIFIED';
  counts[phase]+=n;late+=behind;
  if(['PENDING','CHECKING','CLEARED'].includes(phase))continue;
  const {department,message}=envelope(tenant,r.event_type,'summary');
  const group=groups.get(r.event_type)||{department,message,active:0,priority:0};
  group.active+=n;if(phase!=='OPEN')group.priority+=n;
  groups.set(r.event_type,group);
 }
 const priorities=[...groups.values()].sort((a,b)=>b.priority-a.priority||b.active-a.active||a.message.localeCompare(b.message));
 return {readOnly:true,ruleCount:index.size,counts,late,priorities,externalCalls:0,productionCertified:false};
}
module.exports={rules,transition,createCycle,summary};
