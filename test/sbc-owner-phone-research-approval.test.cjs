'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');

async function exercise(source,assert,compile){
 const a=source.indexOf('// SBC_OWNER_PHONE_RESEARCH_APPROVAL_V1'),b=source.indexOf("app.post('/api/tasks',auth",a);assert.ok(a>=0&&b>a,'approval route absent');
 function fixture({duplicate=false,filled=false,suppressed=false,stale=false,fail=false,outcome='FOUND'}={}){
  const c={id:'c1',tenantId:1,businessName:'Example',phone:filled?'+13055550999':'',assignedTo:'jm',status:'Lead',verificationStatus:'Needs Verification',doNotCall:suppressed},e={outcome,phone:outcome==='FOUND'?'+13055550123':'',sourceUrl:'https://example.org/contact',checkedDate:'2026-12-13',notes:'Location matched',businessName:'Example',address:'',city:'',zip:'',website:'',ownerReviewRequired:true,contactAuthorized:false};
  const t={id:'t1',tenantId:1,customerId:'c1',assignedTo:'r1',phoneResearchHandoff:true,contactAuthorized:false,status:'Completed',completionBasis:'research_evidence_owner_review',researchEvidence:e},owner={id:'owner',role:'owner',tenantId:1},db={customers:[c],tasks:[t],users:[owner]};
  if(duplicate)db.customers.push({...c,id:'c2',phone:e.phone});
  let stored=JSON.parse(JSON.stringify(t)),writes=0,handlers={};
  const row=x=>({id:x.id,tenant_id:x.tenantId,business_name:x.businessName,phone:x.phone,assigned_to:x.assignedTo,status:x.status,lead_intelligence_json:JSON.stringify({...x.leadIntelligence,verificationStatus:x.verificationStatus})});
  const ctx={app:{get(_p,_a,_o,fn){handlers.get=fn},post(_p,_a,_o,fn){handlers.post=fn}},auth(){},ownerOnly(){},db,sbcTaskSerialize:fn=>fn(),sbcTaskRequestTenant:r=>r.tenantId,sbcTaskUnique:(rows,id)=>{const m=rows.filter(x=>x.id===id);return m.length===1?m[0]:null},sbcTaskTenant:x=>x?.tenantId,sbcTaskOwnership:x=>x?.tenantId,sbcTaskWriterReady:()=>true,sbcTaskError:(res,n,error)=>res.status(n).json({ok:false,error}),MYSQL_RECOVERY_EVALUATED:true,MYSQL_RECOVERY_REQUIRED:false,now:()=> '2026-12-13T22:00:00Z',SNAPSHOT_TENANTS:{researchRevision:x=>JSON.stringify(x)},SBC_PHONE_RECOVERY:{isHeld:()=>false},require:p=>p==='node:crypto'?{createHash:()=>({update(s){this.s=s;return this},digest(){return this.s}})}:p.includes('phone-research-evidence')?{validate:x=>({...x,ownerReviewRequired:true,contactAuthorized:false})}:{phone:x=>String(x||'').replace(/[^+\d]/g,''),isSuppressed:(_r,c)=>c.doNotCall===true},
  saveData:async()=>{writes++;if(fail)throw Error('save failed');stored=JSON.parse(JSON.stringify(t));},
  mysqlPool:{query:async(sql)=>{if(sql.includes('sbc_workspace'))return [[{tasks:JSON.stringify([stored])}]];if(sql.includes('WHERE tenant_id=? AND id=?'))return [[{...row(c),phone:stale?'+13055550888':c.phone}]];return [db.customers.map(row)];}}};
  compile(source.slice(a,b),ctx);
  async function call(kind,body,tenantId=1,user=owner){let r={status:200};await handlers[kind]({tenantId,user,params:{id:'t1'},query:{},body},{setHeader(){},status(n){r.status=n;return this},json(v){r.body=v;return this}});return r;}
  return {c,t,call,writes:()=>writes};
 }
 let f=fixture(),q=await f.call('get'),revision=q.body.items[0].revision,r=await f.call('post',{decision:'APPROVE_PHONE',revision});assert.equal(q.body.total,1);assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.c.phone,'+13055550123');assert.equal(f.c.assignedTo,'jm');assert.equal(f.c.verificationStatus,'Needs Verification');assert.equal(f.t.researchDecision.contactAuthorized,false);
 assert.equal((await f.call('post',{decision:'APPROVE_PHONE',revision})).status,409);assert.equal(f.writes(),1);
 for(const options of [{duplicate:true},{filled:true},{suppressed:true},{stale:true},{outcome:'CONFLICT'}]){f=fixture(options);q=await f.call('get');r=await f.call('post',{decision:'APPROVE_PHONE',revision:q.body.items[0].revision});assert.equal(r.status,409,JSON.stringify(options));assert.equal(f.writes(),0);}
 f=fixture({outcome:'NOT_FOUND'});q=await f.call('get');r=await f.call('post',{decision:'RECORD_NO_CHANGE',revision:q.body.items[0].revision});assert.equal(r.status,200);assert.equal(f.c.phone,'');
 f=fixture();q=await f.call('get');revision=q.body.items[0].revision;assert.equal((await f.call('post',{decision:'APPROVE_PHONE',revision:'stale'})).status,409);assert.equal((await f.call('post',{decision:'APPROVE_PHONE',revision},2)).status,403);assert.equal((await f.call('post',{decision:'APPROVE_PHONE',revision},1,{id:'r1',role:'researcher'})).status,403);
 f=fixture({fail:true});q=await f.call('get');r=await f.call('post',{decision:'APPROVE_PHONE',revision:q.body.items[0].revision});assert.equal(r.status,503);assert.equal(f.c.phone,'');assert.equal(f.t.researchDecision,undefined);
}

test('owner phone research approval only fills blank CRM phone after verified evidence',async()=>{await exercise(read('server.js'),assert,(code,context)=>vm.runInNewContext(code,context));});
test('owner Task Center exposes guarded research approval actions',()=>{const ui=read('public/app.js');assert.equal(ui,read('browser_public/app.js'));new vm.Script(ui);assert.match(ui,/openPhoneResearchApprovals/);assert.match(ui,/receipt\.persistence\?\.verified!==true/);});
