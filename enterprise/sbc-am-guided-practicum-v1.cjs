'use strict';
const VERSION='2026.12.04.guided.1';
const ORDER=['day1-match','day2-quotes','day3-barber','day3-auto','day3-restaurant','day4-exam'];
const BOUNDARY=[5,7,10,10,10,12];
const PERSONAS={'day3-barber':'skeptical-barber','day3-auto':'busy-mechanic','day3-restaurant':'budget-restaurant'};
const MATCH=[
 ['A new barber needs one page with hours, services and contact details; no existing domain.','Choose Starter; verify domain availability, ownership, first-year and renewal terms.','Choose Custom and promise unlimited pages.','Choose Visibility and say it includes a website.',0],
 ['An established contractor needs several service pages and a team page; already owns a domain.','Buy a second domain without asking.','Choose Custom; verify existing domain access, scope and renewal before connecting it.','Use Visibility as a multi-page website.',1],
 ['A salon only wants Google Business Profile cleanup and basic printed branding, not a website.','Sell hosting anyway.','Promise first-place Google ranking.','Choose Visibility; confirm profile access, artwork and exact offer.',2],
 ['A restaurant has a domain and wants to retain branded email while rebuilding a multi-page site.','Change nameservers immediately.','Choose Custom subject to scope; inspect DNS and preserve email records with approval.','Cancel its current email first.',1],
 ['A repair shop needs only a new website address, not design or hosting.','Charge a Starter package automatically.','Promise all domain renewals are free.','Check domain availability and actual registration/renewal price; quote only the domain.',2]
];
const BUNDLES=[
 {title:'New shop: Starter website + 250 business cards (separate approved print quantity)',ids:['starter','cards250']},
 {title:'Salon: Visibility + an additional 250 cards explicitly requested beyond included cards',ids:['visibility','cards250']},
 {title:'Established auto shop: Advanced website + 1,000 additional cards, subject to proof',ids:['advanced','cards1000']}
];
const fail=(code,status=422)=>{throw Object.assign(Error(code),{status});};
// Read-only callers may inspect a new worker before a training state exists.
const records=s=>Array.isArray(s?.amGuidedPracticum)?s.amGuidedPracticum:[];
const enrollment=(s,id)=>records(s).find(r=>r.version===VERSION&&r.userId===String(id));
function enroll(s,id,tenant){
 if(!Number.isSafeInteger(tenant)||tenant<1)fail('GUIDED_TENANT_INVALID',403);
 const existing=enrollment(s,id);if(existing){if(existing.tenantId!==tenant)fail('GUIDED_TENANT_DENIED',403);return;}
 if((s.certifications||[]).filter(c=>String(c.userId)===String(id)&&c.courseId==='sbc-account-manager-mastery-20261122').at(-1)?.status==='Certified')return;
 if(records(s).length>=10000)fail('GUIDED_CAPACITY',503);
 s.amGuidedPracticum=records(s).concat({version:VERSION,userId:String(id),tenantId:tenant,passed:{},startedAt:new Date().toISOString()});
}
function status(s,id){
 const e=enrollment(s,id),passed=e?ORDER.filter(k=>e.passed?.[k]?.passed===true):[];
 return {required:!!e,ready:!e||passed.length===ORDER.length,passed,next:e?ORDER.find(k=>!passed.includes(k))||null:null,requiredActivities:ORDER.length};
}
function canEnter(s,id,index){const st=status(s,id);return !st.required||ORDER.every((k,i)=>index<BOUNDARY[i]||st.passed.includes(k));}
function check(s,id,tenant,key){const e=enrollment(s,id);if(!e||e.tenantId!==tenant)fail('GUIDED_ENROLLMENT_REQUIRED',403);if(status(s,id).next!==key)fail('GUIDED_ACTIVITY_OUT_OF_ORDER',409);return e;}
function publicActivity(key){
 if(key==='day1-match')return {key,day:1,title:'Technology specialist · package matching',intro:'Identify the need first. Select the right service and domain setup. All five must be correct.',questions:MATCH.map((q,i)=>({id:i,prompt:q[0],choices:q.slice(1,4)}))};
 if(key==='day2-quotes'){const catalog=require('./sbc-am-product-mastery-v1.cjs').CATALOG;return {key,day:2,title:'Product expert · quote workshop',intro:'Use these fictional training snapshot prices. Calculate the one-time subtotal in dollars, then choose the correct verification step. No live quote or charge. Taxes, shipping, renewals and extras are excluded.',bundles:BUNDLES.map(b=>({title:b.title,items:b.ids.map(id=>{const p=catalog.find(x=>x.id===id);if(!p||!Number.isFinite(p.price))fail('GUIDED_PRICE_REFERENCE_MISSING',503);return {name:p.name,price:p.price,unit:p.unit};})})),verification:['Verify current price, inclusions, proof, tax, shipping and renewals before issuing an approved quote.','Send a charge immediately.','Promise these snapshot prices and renewals forever.']};}
 if(PERSONAS[key])return {key,day:3,title:'Professional Account Manager · '+({'day3-barber':'Barbershop','day3-auto':'Auto repair','day3-restaurant':'Restaurant'}[key]),intro:'Complete two distinct discovery questions, then recommend, handle objections and close. A clean passing score is required. Guided scripted customer; not live AI.',personaId:PERSONAS[key]};
 if(key==='day4-exam')return {key,day:4,title:'Final product mastery exam',intro:'Answer every question. At least 95% is required. This is a fresh recheck of the existing official product exam; it does not replace earlier evidence or owner certification.',questions:require('./sbc-am-academy-v1.cjs').publicQuestions('am-06','en')};
 fail('GUIDED_ACTIVITY_UNKNOWN',404);
}
function store(e,key,result){if(result.passed)e.passed={...e.passed,[key]:{passed:true,score:result.score,at:new Date().toISOString()}};return result;}
function record(s,id,tenant,key,input){
 const e=check(s,id,tenant,key);let result;
 if(key==='day1-match'){
  if(!Array.isArray(input?.answers)||input.answers.length!==MATCH.length||input.answers.some(n=>!Number.isInteger(n)||n<0||n>2))fail('GUIDED_ANSWERS_INVALID');
  const details=MATCH.map((q,i)=>({correct:input.answers[i]===q[4],feedback:q[q[4]+1]}));const correct=details.filter(d=>d.correct).length;result={score:correct*20,passed:correct===5,details};
 }else if(key==='day2-quotes'){
  const a=publicActivity(key),totals=a.bundles.map(b=>Math.round(b.items.reduce((n,p)=>n+p.price,0)*100));
  if(!Array.isArray(input?.answers)||input.answers.length!==3||input.answers.some(n=>!Number.isSafeInteger(n)||n<0||n>100000000))fail('GUIDED_QUOTE_ANSWERS_INVALID');
  const details=totals.map((n,i)=>({correct:input.answers[i]===n&&input.verification?.[i]===0,feedback:'Training subtotal $'+(n/100).toFixed(2)+'. Verify real quote terms before making any commitment.'}));const correct=details.filter(d=>d.correct).length;result={score:Math.round(correct/3*100),passed:correct===3,details};
 }else if(key==='day4-exam'){const g=require('./sbc-am-academy-v1.cjs').grade('am-06',input?.answers,'en');result={score:g.score,passed:g.passed,details:g.details.map(d=>({correct:d.correct,feedback:d.rationale}))};}
 else fail('GUIDED_USE_SERVER_SIMULATOR');
 return store(e,key,result);
}
function recordKim(s,id,tenant,key,simulation){
 const e=check(s,id,tenant,key);
 if(!PERSONAS[key]||simulation?.personaId!==PERSONAS[key]||simulation.stage!=='complete'||!simulation.result)fail('GUIDED_SIMULATION_INVALID');
 const r=simulation.result;return store(e,key,{score:r.score,passed:r.passed===true&&r.score>=85&&Array.isArray(r.criticalFlags)&&r.criticalFlags.length===0,details:[]});
}
module.exports={VERSION,ORDER,BOUNDARY,PERSONAS,enroll,status,canEnter,check,publicActivity,record,recordKim};
