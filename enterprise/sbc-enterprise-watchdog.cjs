'use strict';
// Independent timer observes the native supervisor; it never invokes its handlers.
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {transaction}=require('./sbc-automation-events.cjs');
const INTERVAL=60000,STALE=300000;
const names=['receipts','assignments','inquiries','delivery','academy','support','finance','handoffs','lifecycle','reviews','phoneRecovery','research','workstation','outbox','backupProducer','backup'];
const reasons=['HANDLER_BLOCKED','EVIDENCE_MISSING','BACKLOG_EXCEPTIONS','BACKLOG_PENDING','MISSING_RECEIPTS','WORK_HELD','WORK_REMAINING'];
const validKeys=new Set(['runtime:HEARTBEAT_STALE','runtime:NOT_RUN',...names.flatMap(n=>reasons.map(r=>n+':'+r))]);
const count=n=>Number.isSafeInteger(n)&&n>=0;
const stamp=x=>typeof x==='string'?Date.parse(x):NaN;
function observe(s,now,allowed,expectedLanes=[]){
 if(!count(now))throw Error('WATCHDOG_CLOCK_INVALID');
 const findings={},clear=[],mark=(k,n)=>{if(count(n)&&n>0)findings[k]=n;else if(n===0)clear.push(k);};
 const cycle=stamp(s?.lastCompletedAt),started=stamp(s?.lastStartedAt);
 const result={mode:'UNKNOWN',cycleAt:Number.isFinite(cycle)&&cycle<=now?cycle:null,findings,clear};
 if(allowed!==true||s?.mode==='disabled')return {...result,mode:'PAUSED'};
 if(s?.mode!=='enabled')return result;
 const relevant=s.running===true?started:cycle;
 if(!Number.isFinite(relevant)){mark('runtime:NOT_RUN',1);return {...result,mode:'NOT_RUN'};}
 if(relevant>now||now-relevant>STALE){mark('runtime:HEARTBEAT_STALE',1);return {...result,mode:'STALE'};}
 if(s.running===true)return {...result,mode:'RUNNING'};
 if(s.running!==false||!Number.isFinite(cycle)||cycle>now)return result;
 result.mode='OBSERVED';
 mark('runtime:NOT_RUN',0);mark('runtime:HEARTBEAT_STALE',0);
 for(const n of names){
  const l=s.lanes?.[n];if(!l){if(expectedLanes.includes(n))mark(n+':EVIDENCE_MISSING',1);continue;}
  const key=r=>n+':'+r;
  if(l.status!=='completed'){
   if(['blocked','partial','not_run'].includes(l.status))mark(key('HANDLER_BLOCKED'),1);
   else mark(key('EVIDENCE_MISSING'),1);
   continue;
  }
  mark(key('HANDLER_BLOCKED'),0);
  if(n==='receipts'||n==='assignments'){
   const b=l.backlog;
   let evidence=l.backlogStatus==='available'&&count(b?.pending)&&count(b?.exceptions);
   if(evidence){mark(key('BACKLOG_EXCEPTIONS'),b.exceptions);mark(key('BACKLOG_PENDING'),b.pending);}
   if(n==='receipts'){
    const days=l.days;
    if(Array.isArray(days)&&days.length===2&&days.every(d=>d.status==='completed'&&count(d.observedSlots)&&count(d.expectedDueSlots))){
     const missing=days.reduce((sum,d)=>sum+Math.max(0,d.expectedDueSlots-d.observedSlots),0);mark(key('MISSING_RECEIPTS'),missing);
    }else evidence=false;
   }
   mark(key('EVIDENCE_MISSING'),evidence?0:1);
  }else{
   const evidence=count(l.held)&&count(l.remaining)&&count(l.eligible)&&count(l.created);
   mark(key('EVIDENCE_MISSING'),evidence?0:1);
   if(evidence){mark(key('WORK_HELD'),l.held);mark(key('WORK_REMAINING'),l.remaining);}
  }
 }
 return result;
}
function validate(s){
 if(s===null)return;
 if(!s||s.schema!==1||!count(s.observedAt)||!['UNKNOWN','PAUSED','NOT_RUN','STALE','RUNNING','OBSERVED'].includes(s.mode)||!(s.cycleAt===null||count(s.cycleAt)&&s.cycleAt<=s.observedAt)||!s.incidents||Array.isArray(s.incidents)||typeof s.incidents!=='object')throw Error('WATCHDOG_EVIDENCE_INVALID');
 for(const [k,x] of Object.entries(s.incidents)){
  if(!validKeys.has(k)||!x||!['OPEN','RECOVERY_PENDING','RECOVERED'].includes(x.state)||!count(x.affected)||!count(x.firstSeenAt)||!count(x.changedAt)||x.firstSeenAt>x.changedAt||x.changedAt>s.observedAt||
   (x.state==='OPEN'?(x.affected===0||x.clearCycleAt!==null):(x.affected!==0||!count(x.clearCycleAt)||x.clearCycleAt>x.changedAt)))throw Error('WATCHDOG_EVIDENCE_INVALID');
 }
}
function transition(old,observation,now){
 validate(old);if(!count(now)||old&&now<old.observedAt)throw Error('WATCHDOG_CLOCK_INVALID');
 const {mode,cycleAt,findings,clear}=observation;
 if(!findings||!Array.isArray(clear)||Object.entries(findings).some(([k,n])=>!validKeys.has(k)||!count(n)||n===0)||clear.some(k=>!validKeys.has(k)||Object.hasOwn(findings,k)))throw Error('WATCHDOG_EVIDENCE_INVALID');
 const incidents={...old?.incidents};
 for(const [k,n] of Object.entries(findings)){
  const p=incidents[k];
  incidents[k]=p?.state==='OPEN'&&p.affected===n?p:{state:'OPEN',affected:n,firstSeenAt:p&&p.state!=='RECOVERED'?p.firstSeenAt:now,changedAt:now,clearCycleAt:null};
 }
 if(mode==='OBSERVED'&&count(cycleAt))for(const k of clear){
  const p=incidents[k];if(!p||cycleAt<=p.changedAt&&p.state==='OPEN')continue;
  if(p.state==='OPEN')incidents[k]={...p,state:'RECOVERY_PENDING',affected:0,changedAt:now,clearCycleAt:cycleAt};
  else if(p.state==='RECOVERY_PENDING'&&cycleAt>p.clearCycleAt)incidents[k]={...p,state:'RECOVERED',changedAt:now,clearCycleAt:cycleAt};
 }
 const next={schema:1,observedAt:now,mode,cycleAt,incidents};validate(next);return next;
}
function inspect(s,now){
 validate(s);if(!count(now))throw Error('WATCHDOG_CLOCK_INVALID');
 const state=!s?'NOT_VERIFIED':now<s.observedAt||now-s.observedAt>STALE?'STALE':s.mode==='OBSERVED'?'OBSERVED':s.mode;
 const incidents=s?.incidents||{},values=Object.values(incidents);
 return {state,observedAt:s?new Date(s.observedAt).toISOString():null,cycleAt:s?.cycleAt!=null?new Date(s.cycleAt).toISOString():null,open:values.filter(x=>x.state==='OPEN').length,pendingRecovery:values.filter(x=>x.state==='RECOVERY_PENDING').length,recovered:values.filter(x=>x.state==='RECOVERED').length,incidents,readOnly:true,coverageComplete:false,productionCertified:false,externalCalls:0};
}
const identity=tenant=>'enterprise_watchdog_'+createHash('sha256').update(String(tenant)).digest('hex');
const where="tenant_id=? AND memory_id=? AND scope_type='enterprise_watchdog' AND scope_id='native_supervisor' AND memory_key='incidents_v1'";
async function readState(pool,tenant,lock=false){
 const [rows]=await pool.query('SELECT value_json FROM sbc_agent_memory WHERE '+where+' LIMIT 1'+(lock?' FOR UPDATE':''),[tenant,identity(tenant)]);
 if(!Array.isArray(rows)||rows.length>1)throw Error('WATCHDOG_EVIDENCE_INVALID');
 if(!rows.length)return null;
 const raw=rows[0].value_json,v=typeof raw==='string'?JSON.parse(raw):raw;validate(v);return v;
}
async function record({pool,tenant,observation,now,canWrite}){
 if(!Number.isSafeInteger(tenant)||tenant<1||!pool||typeof canWrite!=='function'||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
 const next=await transaction(pool,canWrite,async tx=>{
  await tx.query("INSERT INTO sbc_agent_memory(memory_id,tenant_id,scope_type,scope_id,memory_key,value_json,sensitivity,source_agent,created_at,updated_at) VALUES (?,?,'enterprise_watchdog','native_supervisor','incidents_v1','null','PRIVATE','GUARDIAN',UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE memory_id=memory_id",[identity(tenant),tenant]);
  const old=await readState(tx,tenant,true),v=transition(old,observation,now);
  if(!isDeepStrictEqual(old,v)){
   if(canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
   const [ack]=await tx.query('UPDATE sbc_agent_memory SET value_json=?,updated_at=UTC_TIMESTAMP() WHERE '+where,[JSON.stringify(v),tenant,identity(tenant)]);
   if(ack?.affectedRows!==1||!isDeepStrictEqual(await readState(tx,tenant,true),v))throw Error('WATCHDOG_READBACK_FAILED');
  }
  return v;
 });
 if(canWrite()!==true||!isDeepStrictEqual(await readState(pool,tenant),next))throw Error('WATCHDOG_READBACK_FAILED');
 return inspect(next,now);
}
async function read({pool,tenant,clock=Date.now}){
 if(!pool||!Number.isSafeInteger(tenant)||tenant<1)throw Error('WATCHDOG_EVIDENCE_INVALID');
 return inspect(await readState(pool,tenant),clock());
}
function createWatchdog({tenant,getPool,canWrite,routinesAllowed,getStatus,expectedLanes=[],clock=Date.now,record:save=record,schedule=setTimeout,cancel=clearTimeout,log=()=>{}}){
 let enabled=false,busy=false,timer=null,generation=0,stopped=false;
 async function tick(){
  if(busy||stopped)return;busy=true;
  const epoch=generation;
  try{
   const pool=getPool(),gate=()=>!stopped&&generation===epoch&&canWrite()===true&&getPool()===pool;
   if(!pool||!gate())return;
   const now=clock(),observation=observe(getStatus(),now,routinesAllowed()===true,expectedLanes);
   if(!gate())return;
   await save({pool,tenant,observation,now,canWrite:gate});
  }catch{try{log('WATCHDOG_EVIDENCE_UNAVAILABLE');}catch{}}
  finally{busy=false;}
 }
 function arm(delay){
  if(!enabled||timer!==null)return;
  const epoch=generation;
  timer=schedule(async()=>{
   if(!enabled||generation!==epoch)return;
   timer=null;
   try{await tick();}finally{if(enabled&&generation===epoch)arm(INTERVAL);}
  },delay);timer?.unref?.();
 }
 return {tick,start(){if(!enabled){generation++;stopped=false;enabled=true;arm(0);}},stop(){generation++;enabled=false;stopped=true;if(timer!==null)cancel(timer);timer=null;}};
}
module.exports={observe,transition,inspect,record,read,createWatchdog};
