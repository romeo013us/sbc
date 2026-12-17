'use strict';
// Review-only import of Lorna's Phone research worksheet. No CRM writes or outreach.
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const Evidence=require('./sbc-phone-research-evidence.cjs');
const Phone=require('./sbc-call-command-voice-preflight-v2.cjs');
const H=require('./sbc-phone-recovery-v66137.cjs');
const HEAD=['#','Action','Business','City and ZIP','Status','Verified phone','Public source URL','Checked on','Find listing','CRM ID','Industry','Possible phone • unverified','Source or caution','Research notes'];
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const text=x=>String(x??'').trim();
const name=x=>text(x).replace(/\s+/g,' ').toLowerCase();
const scope=(x,t)=>x&&Number(x.tenantId??x.tenant_id)===t&&!(x.tenantId!=null&&x.tenant_id!=null&&Number(x.tenantId)!==Number(x.tenant_id));
function parse(input){
 if(typeof input!=='string'||!input.length||input.length>750000)throw Error('RESEARCH_INPUT_LIMIT');
 input=input.replace(/^\uFEFF/,'');
 const norm=v=>text(v).replace(/\s+/g,' ').toLowerCase();
 const required=['Business','Status','Verified phone','Public source URL','Checked on','CRM ID'];
 function read(delimiter){
  const rows=[];let row=[],cell='',quoted=false,closed=false;
  const end=()=>{row.push(cell);cell='';closed=false;};
  const next=()=>{end();if(row.some(x=>text(x)))rows.push(row);row=[];};
  for(let i=0;i<input.length;i++){const c=input[i];
   if(quoted){if(c==='"'){if(input[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
   if(c===delimiter){end();continue;}
   if(c==='\n'||c==='\r'){if(c==='\r'&&input[i+1]==='\n')i++;next();continue;}
   if(closed)throw Error('RESEARCH_DELIMITED_INVALID');
   if(c==='"'&&!cell){quoted=true;continue;}
   cell+=c;
  }
  if(quoted)throw Error('RESEARCH_DELIMITED_INVALID');next();
  const wanted=HEAD.map(norm),headers=[];
  for(let i=0;i<Math.min(rows.length,12);i++){
   const candidate=rows[i].map(norm);
   while(candidate.length>HEAD.length&&!candidate.at(-1))candidate.pop();
   if(candidate.length===HEAD.length&&new Set(candidate).size===HEAD.length&&wanted.every(h=>candidate.includes(h)))headers.push({i,candidate});
  }
  if(headers.length!==1)throw Error('RESEARCH_HEADER_OR_ROW_INVALID');
  const {i,candidate}=headers[0],data=rows.slice(i+1);
  if(!data.length||data.length>500)throw Error('RESEARCH_HEADER_OR_ROW_INVALID');
  const indices=wanted.map(h=>candidate.indexOf(h)),min=Math.max(...required.map(h=>candidate.indexOf(norm(h))))+1;
  return data.map(r=>{
   if(r.length<min||r.slice(HEAD.length).some(v=>text(v)))throw Error('RESEARCH_HEADER_OR_ROW_INVALID');
   if(indices.every((idx,n)=>norm(r[idx])===wanted[n]))throw Error('RESEARCH_HEADER_OR_ROW_INVALID');
   return indices.map(idx=>r[idx]??'');
  });
 }
 const matches=[];
 for(const delimiter of ['\t',',']){try{matches.push(read(delimiter));}catch{}}
 if(matches.length!==1)throw Error('RESEARCH_HEADER_OR_ROW_INVALID');
 return matches[0];
}
function date(v){const s=text(v);if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;
 if(!/^[A-Za-z]{3,9} \d{1,2}, \d{4}$/.test(s))throw Error('RESEARCH_DATE_INVALID');
 const d=new Date(s+' UTC');if(!Number.isFinite(+d))throw Error('RESEARCH_DATE_INVALID');return d.toISOString().slice(0,10);}
function plan({input,tenant,customers,rows,tasks,persistedTasks=null,stamp}){
 if(!Number.isSafeInteger(tenant)||tenant<1||!Array.isArray(customers)||!Array.isArray(rows)||rows.length>5000||rows.some(r=>!scope(r,tenant))||!Array.isArray(tasks))throw Error('RESEARCH_SCOPE_UNVERIFIED');
 const records=parse(input),ids=new Map(),phones=new Map();
 for(const r of records){const id=text(r[9]),p=Phone.phone(text(r[5]));ids.set(id,(ids.get(id)||0)+1);if(p&&text(r[4])==='Verified')phones.set(p,(phones.get(p)||0)+1);}
 const matches=(list,id)=>list.filter(x=>scope(x,tenant)&&String(x.id)===id);
 const items=records.map(r=>{
  const id=text(r[9]),business=text(r[2]),result=text(r[4]),p=Phone.phone(text(r[5]));
  const item={customerId:id,businessName:business,reportedStatus:result,state:'REPORTED_EXCEPTION',contactAuthorized:false};
  const hold=state=>({...item,state});
  if(!/^[A-Za-z0-9_.:-]{1,80}$/.test(id)||!business||ids.get(id)!==1)return hold('DUPLICATE_OR_INVALID_ID');
  if(result==='Open')return hold('NOT_RESEARCHED');
  if(result!=='Verified')return item;
  if(!p||phones.get(p)!==1)return hold('INVALID_OR_DUPLICATE_PHONE');
  const cr=matches(customers,id),rr=matches(rows,id);
  if(cr.length!==1||rr.length!==1)return hold('CRM_MATCH_REQUIRED');
  const c=cr[0],row=rr[0];
  if(name(c.businessName)!==name(business)||name(row.business_name)!==name(business)||text(c.assignedTo??c.assigned_to)!==text(row.assigned_to)||name(c.status)!==name(row.status)||text(c.phone)!==text(row.phone)||c._recoveryProjection)return hold('CRM_RECONCILIATION_REQUIRED');
  if(c.doNotContact||c.doNotCall||c.do_not_call||c.isSuppressed||c.salesSuppressed||c.optedOut||c.emailOptOut||c.smsOptOut||c.sbcSmsOptOut||c.test||c.isTestRecord||H.isHeld(c)||!['new','lead','prospect','qualified','contacted','customer'].includes(name(c.status)))return hold('RESTRICTED');
  if(text(c.phone))return hold(Phone.phone(c.phone)===p?'ALREADY_MATCHES':'EXISTING_PHONE_REVIEW');
  if(rows.some(x=>String(x.id)!==id&&Phone.phone(x.phone)===p)||customers.some(x=>scope(x,tenant)&&String(x.id)!==id&&Phone.phone(x.phone)===p))return hold('DUPLICATE_CRM_PHONE');
  const relevant=list=>list.filter(t=>scope(t,tenant)&&String(t.customerId)===id&&t.phoneResearchHandoff===true);
  const existing=relevant(tasks),durable=Array.isArray(persistedTasks)?relevant(persistedTasks):[];
  let match=null;
  if(existing.length||durable.length){
   if(existing.length!==1||durable.length!==1)return hold('EXISTING_RESEARCH_TASK');
   const x=existing[0],y=durable[0];
   const usable=t=>t.status==='Open'&&t.contactAuthorized===false&&!t.researchDraft&&!t.researchEvidence&&!t.researchDecision&&typeof t.id==='string'&&!!t.assignedTo;
   if(!usable(x)||!usable(y)||!isDeepStrictEqual(JSON.parse(JSON.stringify(x)),y))return hold('EXISTING_RESEARCH_TASK');
   match=x;
  }
  try{
   const url=new URL(text(r[6]));url.hash='';
   const notes=('Researcher-reported worksheet result. Listed location: '+text(r[3])+'. '+text(r[13])).replace(/\t/g,' ').slice(0,1000);
   const evidence=Evidence.validate({outcome:'FOUND',phone:p,sourceUrl:url.href,checkedDate:date(r[7]),notes,businessName:business},stamp);
   return {...item,state:match?'READY_FOR_EXISTING_ASSIGNMENT':'READY_FOR_OWNER_REVIEW',managerId:text(row.assigned_to),...(match?{taskId:match.id,researcherId:String(match.assignedTo),taskRevision:hash(match)}:{}),evidence};
  }catch{return hold('EVIDENCE_REVIEW_REQUIRED');}
 });
 const counts={};for(const i of items)counts[i.state]=(counts[i.state]||0)+1;
 return {items,counts,revision:hash([tenant,items]),contactAuthorized:false};
}
// The workspace saver can coalesce requests. A failed call can follow a
// committed snapshot, so reconcile a rejection against durable task IDs first.
async function saveBatch({tasks,created,updated,save,readTasks}){
 const before=updated.map(({task})=>({...task}));
 const restore=()=>{
  for(const t of created){
   const index=tasks.indexOf(t);
   if(index>=0)tasks.splice(index,1);
  }
  updated.forEach(({task,fields},i)=>{
   for(const key of Object.keys(fields)){
    if(Object.hasOwn(before[i],key))task[key]=before[i][key];
    else delete task[key];
   }
  });
 };
 for(const {task,fields} of updated)Object.assign(task,fields);
 tasks.unshift(...created);
 let result;
 try{result=await save();}
 catch(error){
  // Never roll back a possibly committed batch on an unavailable read.
  const stored=await readTasks();
  const matches=t=>stored.filter(v=>String(v.id)===String(t.id));
  if(created.every(t=>!matches(t).length)&&before.every(t=>isDeepStrictEqual(matches(t),[JSON.parse(JSON.stringify(t))])))restore();
  throw error;
 }
 if(result?.skipped===true||result?.ok===false||result?.persisted===false){
  restore();
  throw Error('RESEARCH_STAGING_UNCONFIRMED');
 }
 // Verification failure after a possible commit must leave tasks in place.
 return readTasks();
}
module.exports={parse,plan,saveBatch};
