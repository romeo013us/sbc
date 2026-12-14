'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const H=require('../enterprise/sbc-phone-research-evidence.cjs');
const now='2026-12-13T16:00:00.000Z',task={id:'phone_research_abc',phoneResearchHandoff:true,contactAuthorized:false,tenantId:1,assignedTo:'lorna',status:'In Progress'};
const valid={outcome:'FOUND',phone:'+1 (305) 555-0123',sourceUrl:'https://business.example.org/contact',checkedDate:'2026-12-13',notes:'Matched business name and location'};
test('phone evidence is required and captured as an owner-review report, not a CRM change',()=>{
 assert.throws(()=>H.validate(undefined,now));const r=H.validate(valid,now);assert.equal(r.phone,'+13055550123');assert.equal(r.ownerReviewRequired,true);assert.equal(r.contactAuthorized,false);assert.equal(r.checkedDate,'2026-12-13');
});
test('no reliable number can be reported without inventing a phone',()=>{
 const r=H.validate({...valid,outcome:'NOT_FOUND',phone:''},now);assert.equal(r.phone,'');assert.equal(r.outcome,'NOT_FOUND');
});
test('invalid phone, missing source, future date and unsafe source are rejected',()=>{
 for(const b of [{phone:'123'},{sourceUrl:''},{sourceUrl:'javascript:alert(1)'},{sourceUrl:'http://127.0.0.1/'},{checkedDate:'2026-12-14'},{checkedDate:'2026-02-30'},{notes:''},{outcome:'NOT_FOUND'}])assert.throws(()=>H.validate({...valid,...b},now));
});
test('only evidence-required phone assignments are affected',()=>{assert.equal(H.required(task),true);assert.equal(H.required({type:'Research',title:'Other task'}),false);});
const server=fs.readFileSync(require('node:path').join(__dirname,'../server.js'),'utf8');
const routeStart=server.indexOf("app.post('/api/workforce/assigned-tasks/:id/status'");
const routeEnd=server.indexOf('\n}));',routeStart);
assert.ok(routeStart>=0&&routeEnd>routeStart,'researcher status route boundaries');
const src=server.slice(routeStart,routeEnd+5);
assert.doesNotMatch(src,/ownerOnly|phone-research-backlog/,'researcher fixture must not register owner routes');
function fixture({stored=true}={}){
 let handler, saved=0;const t={...task},actor={id:'lorna',tenantId:1,role:'lead_researcher',active:true};let persisted=null;
 const db={tasks:[t],users:[actor]};
 const context={app:{post(_p,_a,fn){handler=fn}},auth(){},db,require:p=>{assert.equal(p,'./enterprise/sbc-phone-research-evidence.cjs');return H},sbcTaskSerialize:fn=>fn(),sbcTaskRequestTenant:r=>r.tenantId,sbcTaskUnique:(rows,id)=>rows.find(r=>r.id===id),sbcTaskTenant:r=>r.tenantId,sbcTaskOwnership:r=>r.tenantId,sbcTaskWriterReady:()=>true,sbcTaskError:(res,n,error)=>res.status(n).json({ok:false,error}),now:()=>now,saveData:async()=>{saved++;if(stored){persisted=JSON.parse(JSON.stringify(t));if(persisted.researchEvidence)persisted.researchEvidence=Object.fromEntries(Object.entries(persisted.researchEvidence).reverse());}},mysqlPool:{query:async()=>[[{tasks:JSON.stringify(persisted?[persisted]:[task])}]]}};
 vm.runInNewContext(src,context);
 return {t,saved:()=>saved,call:async(body,tenantId=1)=>{const out={statusCode:200};await handler({body,tenantId,user:actor,params:{id:t.id}},{setHeader(){},status(n){out.statusCode=n;return this},json(v){out.body=v;return this}});return out;}};
}
test('actual status route rejects completion without evidence and persists a valid owner-review report',async()=>{
 const f=fixture();assert.equal((await f.call({status:'Completed'})).statusCode,400);assert.equal(f.saved(),0);
 const r=await f.call({status:'Completed',researchEvidence:valid});assert.equal(r.statusCode,200);assert.equal(f.t.status,'Completed');assert.equal(f.t.researchEvidence.phone,'+13055550123');assert.equal(f.t.completionBasis,'research_evidence_owner_review');assert.equal((await f.call({status:'Completed',researchEvidence:valid})).body.replayed,true);assert.equal(f.saved(),1);
});
test('cross-tenant request and missing durable readback do not confirm completion',async()=>{const f=fixture();assert.equal((await f.call({status:'Completed',researchEvidence:valid},2)).statusCode,403);const g=fixture({stored:false});assert.equal((await g.call({status:'Completed',researchEvidence:valid})).statusCode,503);});

test('research result includes proposed address and website without changing CRM',()=>{
 const r=H.validate({...valid,businessName:'Fixture Business',address:'100 Main St',city:'Miami, FL',zip:'33101',website:'https://business.example.org/'},now);
 assert.equal(r.address,'100 Main St');assert.equal(r.zip,'33101');assert.equal(r.contactAuthorized,false);
});
test('workspace opens user-initiated Google Maps and editable evidence fields in both mirrors',()=>{
 const path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
 const ui=read('public/lead-research.js');assert.equal(ui,read('browser_public/lead-research.js'));new vm.Script(ui);
 assert.match(ui,/https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
 assert.match(ui,/function businessMapsLookup\(lead\)/);assert.match(ui,/phoneEvidenceForm\(task,function/);assert.match(ui,/done\.hidden=phoneTask/);
 assert.match(ui,/businessName:business\.value\.trim\(\)/);assert.match(ui,/address:address\.value\.trim\(\)/);assert.match(ui,/sourceUrl:source\.value\.trim\(\)/);
 assert.match(ui,/actionable=own&&c\.researchEditable===true/);assert.match(ui,/form\.append\(businessMapsLookup\(lead\)\)/);
 assert.match(server,/researchEditable:editable\(c\)/);assert.match(server,/researchOwned:owns\(c\)/);assert.match(server,/researchLead:researchLead\(t\)/);
});
