'use strict';
const {day,bounds}=require('./sbc-am-daily-report-v1.cjs');
const synthetic=require('./sbc-synthetic-record.cjs');
const excluded=c=>synthetic(c)||['deleted','archived','duplicate','quarantined'].includes(String(c.status||'').toLowerCase());
const count=n=>Number.isSafeInteger(n)&&n>=0;
const scope=(x,t)=>x&&Number(x.tenantId??x.tenant_id)===t&&(x.tenantId==null||x.tenant_id==null||Number(x.tenantId)===Number(x.tenant_id));
const stamp=x=>typeof x==='string'?Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(x)?x.replace(' ','T')+'Z':x):x instanceof Date?+x:NaN;
function researchCounts(source,t,date,now){
 if(!Array.isArray(source?.events)||source.events.length>10000||!Array.isArray(source?.customers)||source.customers.length>5000)throw Error('RESEARCH_COVERAGE');
 const customers=new Map(),ids=new Set(),claims=new Map();
 for(const c of source.customers){if(!scope(c,t)||!c.id||customers.has(c.id))throw Error('RESEARCH_CUSTOMER_SCOPE');customers.set(c.id,c);}
 for(const e of source.events){
  if(!scope(e,t)||!e.id||ids.has(e.id)||!e.user_id)throw Error('RESEARCH_EVENT_SCOPE');ids.add(e.id);
  const ts=stamp(e.created_at);if(!Number.isFinite(ts)||ts>now)throw Error('RESEARCH_TIMESTAMP');
  const m=typeof e.meta_json==='string'?JSON.parse(e.meta_json):e.meta_json;
  if(!m||typeof m.customerId!=='string'||!m.customerId||typeof m.researchComplete!=='boolean')throw Error('RESEARCH_METADATA');
  const c=customers.get(m.customerId);if(!c||excluded(c))continue;
  const actor=String(e.user_id),prior=claims.get(m.customerId);
  const conflict=String(m.researcherId||'')!==actor||!!prior&&(prior.conflict||prior.actor!==actor||prior.complete!==m.researchComplete);
  if(!prior||ts<prior.ts)claims.set(m.customerId,{actor,ts,complete:m.researchComplete,conflict});else if(conflict)prior.conflict=true;
 }
 // Older events inherited tenant 1. Never read another tenant's audit stream to fill a gap.
 // Check intake markers for this Miami day against locally scoped audit evidence.
 if(t!==1&&!source.events.length)throw Error('RESEARCH_TENANT_UNVERIFIED');
 for(const c of customers.values()){
  if(!c.submitted_by||excluded(c))continue;
  const created=stamp(c.created_at);
  if(!Number.isFinite(created))throw Error('RESEARCH_INTAKE_DATE');
  if(day(created)!==date)continue;
  const claim=claims.get(c.id);
  if(!claim||claim.conflict||claim.actor!==String(c.submitted_by))throw Error('RESEARCH_INTAKE_GAP');
 }
 const out=new Map();for(const v of claims.values()){if(v.conflict||day(v.ts)!==date)continue;const r=out.get(v.actor)||{saved:0,complete:0};r.saved++;if(v.complete)r.complete++;out.set(v.actor,r);}return out;
}
function review({tenantId,now=Date.now(),report,users,research}={}){
 const t=Number(tenantId);if(!Number.isSafeInteger(t)||t<1||!Number.isFinite(now)||report?.readOnly!==true||!Array.isArray(report.managers)||report.managers.length>100||!Array.isArray(users))throw Error('WORKFORCE_SCOPE');
 bounds(report.date);if(report.date>day(now))throw Error('WORKFORCE_DATE');
 const roster=users.filter(u=>scope(u,t)&&u.active!==false&&['account_manager','lead_researcher'].includes(u.role));
 if(roster.length>100||roster.some(u=>typeof u.id!=='string'||!u.id)||new Set(roster.map(u=>u.id)).size!==roster.length)throw Error('WORKFORCE_IDENTITY');
 const map=new Map(roster.map(u=>[u.id,u])),seen=new Set();
 const managers=report.managers.map(m=>{if(map.get(m.id)?.role!=='account_manager'||seen.has(m.id))throw Error('WORKFORCE_REPORT_IDENTITY');seen.add(m.id);
  const c=m.calls||{},valid=['attempts','connected','failed','pending'].every(k=>count(c[k]))&&c.connected<=c.attempts&&c.failed+c.pending<=c.attempts;
  const shift=m.shift?.status==='CLOSED_REVIEW'&&Array.isArray(m.shift.flags)&&m.shift.flags.length===0&&count(m.shift.workMinutes);
  return {managerId:m.id,providerAttempts:valid?c.attempts:null,connected:valid?c.connected:null,providerFailures:valid?c.failed:null,manualRecords:count(m.manual?.total)?m.manual.total:null,connectionRatePct:valid&&c.attempts?Math.round(c.connected/c.attempts*1000)/10:null,workMinutes:shift?m.shift.workMinutes:null,salesCents:null,performanceScore:null};
 });
 let counts=null;try{counts=researchCounts(research,t,report.date,now);}catch{}
 const researchers=roster.filter(u=>u.role==='lead_researcher').map(u=>({researcherId:u.id,name:String(u.name||u.username||u.id).slice(0,130),savedSubmissions:counts?counts.get(u.id)?.saved??0:null,completeSubmissions:counts?counts.get(u.id)?.complete??0:null,target:16,stretchTarget:20,salesReadyCount:null}));
 return {schema:'SBC_AM_WORKFORCE_INTELLIGENCE_V1',date:report.date,managers,researchers,researchEvidence:counts?'RECORDED_INTAKE_ONLY':'UNAVAILABLE',readOnly:true,personnelActionAuthorized:false,payrollAuthorized:false,aiCostCents:0,limitation:'Current active roster, not historical staffing or scheduled attendance. Research complete at intake does not establish sales-ready eligibility. Manual records may overlap provider calls. No individual score, verified sales, commission, or employment decision.'};
}
module.exports={review};
