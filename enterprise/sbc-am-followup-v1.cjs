'use strict';
// Existing CRM follow_up is the canonical commitment; no duplicated tasks or outbound actions.
const Routing=require('./sbc-call-routing-v1.cjs');
const Revenue=require('./sbc-revenue-reporting-truth-v66142.cjs');
const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
const status=x=>String(x||'').trim().toLowerCase();
const restricted=/^(?:do not call|do not contact|dnc|opt.?out|unsubscribe|lost|deleted|archived|bad number|wrong number|not interested|not qualified|closed|duplicate)$/;
const quoteStage=/^(?:proposal|proposal sent|quote sent|quoted|negotiation|decision)$/;
function day(v){const d=new Date(v);if(v==null||!Number.isFinite(+d))throw Error('FOLLOWUP_DATE_INVALID');const p=Object.fromEntries(fmt.formatToParts(d).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;}
function dueDate(v){
 if(v==null||v==='')return null;
 const s=v instanceof Date?v.toISOString().slice(0,10):String(v).slice(0,10),t=Date.parse(s+'T00:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==s)return null;
 return s;
}
const assigned=r=>String(r?.assigned_to||'');
const tenantOf=c=>Number(c?.tenantId??c?.tenant_id);
function hold(r,c,tenant,now){
 if(!c||tenantOf(c)!==tenant||String(c.id)!==String(r.id)||String(c.assignedTo??c.assigned_to??'')!==assigned(r)||status(c.status)!==status(r.status))return 'CRM_RECONCILIATION_REQUIRED';
 if(restricted.test(status(r.status))||Routing.hasDnc(c)||c.doNotContact===true||c.doNotCall===true||c.salesSuppressed===true||c.optedOut===true||c.test===true||c.isTestRecord===true||Revenue.isQaCustomer(c))return 'CONTACT_RESTRICTED';
 if(Date.parse(c.websiteSalesBadNumberUntil||'')>now)return 'PHONE_RESEARCH_REQUIRED';
 if(c.preferredContactLanguage==='es'||['spanish_callback','callback_assigned'].includes(String(c.salesQueueState||'')))return 'LANGUAGE_WORKFLOW_REVIEW';
 return '';
}
function build({rows,customers,users,tenantId,managerId=null,now=Date.now()}){
 const tenant=Number(tenantId),today=day(now);
 if(!Number.isSafeInteger(tenant)||tenant<1||!Array.isArray(rows)||rows.length>5000||!Array.isArray(customers)||!Array.isArray(users))throw Error('FOLLOWUP_COVERAGE_UNCONFIRMED');
 const staff=new Map(),cache=new Map(),seen=new Set();
 for(const u of users){if(tenantOf(u)!==tenant||u?.role!=='account_manager'||u.active===false)continue;const id=String(u.id||'');if(!id||staff.has(id))throw Error('FOLLOWUP_STAFF_AMBIGUOUS');staff.set(id,u);}
 if(managerId!==null&&!staff.has(String(managerId)))throw Error('FOLLOWUP_MANAGER_DENIED');
 for(const c of customers){if(tenantOf(c)!==tenant)continue;const id=String(c.id);cache.set(id,cache.has(id)?null:c);}
 const empty=()=>({overdue:0,dueToday:0,upcoming:0,held:0,quoteStageUnscheduled:0});
 const counts=empty(),byManager=new Map([...staff].filter(([id])=>managerId===null||id===String(managerId)).map(([id,u])=>[id,{managerId:id,name:String(u.name||u.username||id),...empty()}]));
 const items=[],held=[],unscheduledQuotes=[];let outsideActivePortfolio=0;
 for(const r of rows){
  const id=String(r?.id||'');
  if(!id||seen.has(id)||Number(r.tenant_id)!==tenant||(managerId!==null&&assigned(r)!==String(managerId)))throw Error('FOLLOWUP_SCOPE_UNCONFIRMED');seen.add(id);
  const manager=byManager.get(assigned(r)),due=dueDate(r.follow_up),quote=quoteStage.test(status(r.status));
  if(!manager){if(r.follow_up||quote)outsideActivePortfolio++;continue;}
  if(!r.follow_up&&!quote)continue;
  const base={id,businessName:String(r.business_name||id).slice(0,220),managerId:assigned(r),dueDate:due,stage:String(r.status||'').slice(0,60),quoteStage:quote};
  const reason=hold(r,cache.get(id),tenant,now)||(r.follow_up&&!due?'INVALID_FOLLOWUP_DATE':'');
  const inc=k=>{counts[k]++;manager[k]++;};
  if(reason){inc('held');held.push({...base,reason});continue;}
  if(!due){inc('quoteStageUnscheduled');unscheduledQuotes.push(base);continue;}
  const key=due<today?'overdue':due===today?'dueToday':'upcoming';inc(key);items.push({...base,priority:key,ownerReview:key==='overdue'});
 }
 items.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.id.localeCompare(b.id));
 return {schema:'SBC_AM_FOLLOWUP_V1',today,timeZone:'America/New_York',counts,managers:[...byManager.values()],items,held,unscheduledQuotes,outsideActivePortfolio,readOnly:true,contactAuthorized:false,contactSent:false,aiCostCents:0};
}
function completion({row,customer,actor,tenantId,body,now=Date.now()}){
 const tenant=Number(tenantId);
 if(!row||Number(row.tenant_id)!==tenant||!actor?.id||!['owner','account_manager'].includes(actor.role)||actor.active===false||(actor.role==='account_manager'&&assigned(row)!==String(actor.id)))throw Error('FOLLOWUP_SCOPE_DENIED');
 if(!body||Object.keys(body).some(k=>!['expectedDate','note'].includes(k)))throw Error('FOLLOWUP_INPUT_INVALID');
 const due=dueDate(row.follow_up);
 if(!due||body.expectedDate!==due)throw Error('FOLLOWUP_DATE_CHANGED');
 const note=typeof body.note==='string'?body.note.trim():'';
 if(!note||note.length>500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(note))throw Error('FOLLOWUP_NOTE_REQUIRED');
 if(hold(row,customer,tenant,now))throw Error('FOLLOWUP_INTERNAL_REVIEW_REQUIRED');
 return {previousDate:due,note,actorId:String(actor.id),managerId:assigned(row),completedAt:new Date(now).toISOString(),contactSent:false,phoneCallPlaced:false};
}
module.exports={build,completion,day,dueDate};
