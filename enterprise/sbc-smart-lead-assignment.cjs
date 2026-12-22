'use strict';
/* Owner-only targeted batch selection. Geographic/industry filters use relational
 * CRM evidence; unknown languages are review-only, never inferred from location. */
const {createHash}=require('node:crypto');
const {researchFieldsFromRow}=require('./integration/sbc-snapshot-tenants.cjs');
const STATES=Object.fromEntries('AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming'.split('|').map(s=>[s.slice(0,2),s.slice(3)]));
const stateCode=value=>Object.keys(STATES).find(k=>k.toLowerCase()===String(value||'').trim().toLowerCase()||STATES[k].toLowerCase()===String(value||'').trim().toLowerCase())||'';
const fields=['industry','state','language','priority','excludeWorked','requireValidNumber'];
function configuration(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!fields.includes(k)))throw Error('SMART_FILTER_INVALID');
 if(typeof raw.industry!=='string'||typeof raw.state!=='string')throw Error('SMART_FILTER_INVALID');
 const industry=raw.industry.trim(),state=raw.state.trim();
 if(industry.length>120||state.length>40||state&&!stateCode(state)||!['english_preferred','english_confirmed'].includes(raw.language)||!['identified_need','oldest','standard'].includes(raw.priority)||typeof raw.excludeWorked!=='boolean'||typeof raw.requireValidNumber!=='boolean')throw Error('SMART_FILTER_INVALID');
 return {industry,state:stateCode(state),language:raw.language,priority:raw.priority,excludeWorked:raw.excludeWorked,requireValidNumber:raw.requireValidNumber};
}
const normalize=s=>String(s||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function industryMatches(value,filter){
 if(!filter)return true; const n=normalize(value),f=normalize(filter);
 if(!n||!f)return false;
 if(f==='construction')return /\b(construction|contractors?|roofing|roofers?|plumbing|plumbers?|hvac|electricians?|electrical contractors?|remodel(?:ing|ers?)?|builders?|general contractors?|concrete|masonry|carpentry|excavation|drywall|painting contractors?)\b/.test(n);
 return (' '+n+' ').includes(' '+f+' ');
}
function stateFromRow(row){
 const loc=researchFieldsFromRow(row);
 let value=String(loc.address||'').trim().replace(/,\s*(?:USA|US|United States(?: of America)?)\s*$/i,'').replace(/\s+\d{5}(?:-\d{4})?\s*$/,'').trim();
 // A city name alone, area code, surname or website language is never state evidence.
 for(const [code,name] of Object.entries(STATES).sort((a,b)=>b[1].length-a[1].length)){
  if(new RegExp('(?:,\\s*|\\s+)'+code+'$').test(value)||new RegExp(',\\s*'+name+'$','i').test(value))return code;
 }
 return '';
}
function wasWorked(row,customer,history){
 if(String(row.status||'').trim().toLowerCase()==='contacted'||history.has(String(row.id)))return true;
 let notes;try{notes=typeof row.account_notes_json==='string'?JSON.parse(row.account_notes_json):row.account_notes_json||[];}catch{return true;}
 if(!Array.isArray(notes)||notes.some(n=>!n||typeof n!=='object'))return true;
 if(notes.some(n=>n.source==='MANUAL_MANAGER_REPORTED'||['CONNECTED','NO_ANSWER','FOLLOW_UP_REQUESTED','BAD_NUMBER','DO_NOT_CONTACT'].includes(n.outcome)))return true;
 return Boolean(customer?.salesLastAttemptAt||customer?.salesCadenceLastAt||customer?.salesLastRoutedCallLogId);
}
function digest(managerId,amount,filters,items){
 return createHash('sha256').update(JSON.stringify([managerId,amount,filters,items.map(i=>[i.id,i.language,i.reviewRequired,i.need,i.state,i.industry])])).digest('hex');
}
function targetPlan({rows,customers,users,callLogs,tenantId,managerId,amount,filters,workedIds,planAllocation,now=Date.now()}){
 const f=configuration(filters);if(!Array.isArray(rows)||rows.length>5000||rows.some(r=>Number(r.tenant_id)!==tenantId||String(r.assigned_to||'')!==''))throw Error('SMART_INVENTORY_UNAVAILABLE');
 if(new Set(rows.map(r=>r.id)).size!==rows.length||!(workedIds instanceof Set))throw Error('SMART_INVENTORY_UNAVAILABLE');
 const cache=new Map();for(const c of customers){if(Number(c?.tenantId??c?.tenant_id)!==tenantId)continue;const id=String(c.id);cache.set(id,cache.has(id)?null:c);}
 const excluded={INDUSTRY:0,STATE:0,PREVIOUSLY_WORKED:0,INVALID_PHONE:0};
 const validPhone=value=>{let p=String(value||'').trim().replace(/[\s().-]/g,'');if(/^\d{10}$/.test(p))p='+1'+p;else if(/^1\d{10}$/.test(p))p='+'+p;return /^\+[1-9]\d{7,14}$/.test(p);};
 const narrowed=rows.filter(r=>{
  if(!industryMatches(r.industry,f.industry)){excluded.INDUSTRY++;return false;}
  if(f.state&&stateFromRow(r)!==f.state){excluded.STATE++;return false;}
  if(f.excludeWorked&&wasWorked(r,cache.get(String(r.id)),workedIds)){excluded.PREVIOUSLY_WORKED++;return false;}
  if(f.requireValidNumber&&!validPhone(r.phone)){excluded.INVALID_PHONE++;return false;}
  return true;
 });
 const purpose=f.language==='english_preferred'?'prospect_review':'sales';
 // Both modes retain canonical phone checks. Preferred English permits unknown
 // language only for ownership review; verified English sales-ready accounts rank first.
 const plan=planAllocation({rows:narrowed,customers,users,callLogs,tenantId,limit:amount,now,purpose,smartPriority:f.priority});
 const byId=new Map(narrowed.map(r=>[r.id,r])),review=new Set(plan.proposedReviewIds);
 const items=plan.managers.flatMap(m=>m.accountIds).map(id=>{
  const r=byId.get(id),c=cache.get(id),brief=c?.leadIntelligence?.researchBrief;
  const need=brief?.websitePresence==='not_found'?'Website not found in research':'No documented website gap';
  return {id,name:String(r.business_name||c?.businessName||id).slice(0,255),industry:String(r.industry||''),state:stateFromRow(r),language:c?.preferredContactLanguage==='en'?'en':'unknown',need,reviewRequired:review.has(id)};
 });
 return {filters:f,purpose,managerId,requested:amount,scanned:rows.length,matched:narrowed.length,eligible:plan.totalEligible,shortfall:amount-items.length,items,excluded,holds:plan.holds,previewToken:digest(managerId,amount,f,items),contactAuthorized:false,validPhonePolicy:'All assignments require an aligned valid CRM number. Disabling the filter does not override the existing sales eligibility policy.'};
}
async function loadWorked(conn,rows,tenant,db,enabled){
 const worked=new Set();if(!enabled||!rows.length)return worked;
 const ids=new Set(rows.map(r=>String(r.id)));
 for(const log of [...(db.callLogs||[]),...(db.callReports||[])]){
  if(Number(log?.tenantId??log?.tenant_id)!==tenant)continue;
  const id=String(log.customerId??log.customer_id??'');if(ids.has(id))worked.add(id);
 }
 const [events]=await conn.query("SELECT activity_type,meta_json,tenant_id FROM sbc_activities WHERE tenant_id=? AND activity_type IN ('sbc_call_command_v3','am_batch_lead_returned','call_report') AND JSON_UNQUOTE(JSON_EXTRACT(CASE WHEN JSON_VALID(meta_json) THEN meta_json ELSE '{}' END,'$.customerId')) IN ("+rows.map(()=>'?').join(',')+") ORDER BY id ASC LIMIT 15001",[tenant,...ids]);
 if(!Array.isArray(events)||events.length>15000||events.some(e=>Number(e.tenant_id)!==tenant))throw Error('SMART_HISTORY_UNAVAILABLE');
 for(const e of events){let m;try{m=typeof e.meta_json==='string'?JSON.parse(e.meta_json):e.meta_json;}catch{throw Error('SMART_HISTORY_UNAVAILABLE');}const id=String(m?.customerId||'');if(!ids.has(id))throw Error('SMART_HISTORY_UNAVAILABLE');worked.add(id);}
 return worked;
}
module.exports={configuration,industryMatches,stateFromRow,targetPlan,loadWorked};
