'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const S=require('../enterprise/integration/sbc-snapshot-tenants.cjs');
test('research address, city, ZIP and source survive a relational snapshot and restart',async()=>{
 const c={id:'lead1',tenantId:1,businessName:'Fixture',address:'100 Example Street',city:'Miami, FL',zip:'33101',verificationSource:'https://example.org/contact',leadIntelligence:{researchSubmittedBy:'r1',researchBrief:{googleBusinessUrl:'https://maps.google.com/'}}};
 let stored;
 const conn={query:async(sql,args)=>{if(sql.startsWith('SELECT'))return [[]];if(sql.startsWith('INSERT INTO sbc_customers')){const keys=sql.match(/\((.*?)\) VALUES/)[1].split(', ');stored=Object.fromEntries(keys.map((k,i)=>[k,args[i]]));}return [{affectedRows:1}];}};
 await S.persist(conn,S.prepare({customers:[c]},1),{sqlDate:()=>null,sqlDateTime:()=>null,now:()=>''});
 assert(stored);
 assert.deepEqual(S.researchFieldsFromRow(stored),{address:c.address,city:c.city,zip:c.zip,verificationSource:c.verificationSource});
 assert.equal(JSON.parse(stored.lead_intelligence_json).researchSubmittedBy,'r1');
 assert.equal(c.leadIntelligence.researchLocationV1,undefined,'snapshot must not mutate live object');
});
test('legacy addresses survive and explicit clears do not resurrect a stale relational address',()=>{
 assert.deepEqual(S.researchFieldsFromRow({address:'Existing street',city:'Existing city',zip:'00123',lead_intelligence_json:'{}'}),{address:'Existing street',city:'Existing city',zip:'00123',verificationSource:''});
 assert.equal(S.researchFieldsFromRow({address:'Old address',lead_intelligence_json:JSON.stringify({researchLocationV1:{address:''}})}).address,'');
});
test('research editor guard defers redraw while editing or saving and protects drafts on navigation',()=>{
 const source=read('public/lead-research.js'),a=source.indexOf('function researchEditorProtected('),b=source.indexOf('function setTab(',a);
 assert(a>=0&&b>a);let confirmed=0;
 const context={researchEditor:null,window:{confirm(){confirmed++;return false;}}};
 vm.runInNewContext(source.slice(a,b),context);
 assert.equal(context.researchEditorProtected(),false);
 context.researchEditor={form:{isConnected:true},dirty:true,saving:false};
 assert.equal(context.researchEditorProtected(),true);
 assert.equal(context.canCloseResearchEditor(),false);assert.equal(confirmed,1);
 context.researchEditor.saving=true;assert.equal(context.canCloseResearchEditor(),false);assert.equal(confirmed,1);
});
test('both workstations share protected editor, save-next and server receipt validation',()=>{
 const ui=read('public/lead-research.js');assert.equal(ui,read('browser_public/lead-research.js'));new vm.Script(ui);
 assert.match(ui,/function drawLeads\(\)\{\s*if\(researchEditorProtected\(\)\)return;/);
 assert.match(ui,/Save & open next/);assert.match(ui,/receipt\.persistence\?\.verified!==true/);
 assert.match(ui,/researchEditor\.dirty=true/);
 assert.match(read('server.js'),/SNAPSHOT_TENANTS\.researchFieldsFromRow\(r\)/);
});

test('revision tracks editable research and assignment changes, not unrelated timestamp noise',()=>{
 const c={id:'c1',tenantId:1,businessName:'Business',phone:'3055550111',assignedTo:'r1',verificationStatus:'Needs Verification'};
 assert.match(S.researchRevision(c),/^[a-f0-9]{64}$/);
 assert.equal(S.researchRevision(c),S.researchRevision({...c,updatedAt:'later'}));
 for(const change of [{phone:'3055550112'},{assignedTo:'jm'},{doNotCall:true},{address:'New address'},{verificationStatus:'Sales Ready'}])
  assert.notEqual(S.researchRevision(c),S.researchRevision({...c,...change}));
});
test('actual correction route requires writer, revision and matching durable readback',async()=>{
 const source=read('server.js'),a=source.indexOf("app.post('/api/v9/lead-verification/:id',auth,"),b=source.indexOf('// SBC PHONE RECOVERY:',a);
 assert(a>=0&&b>a);
 function fixture({writer=true,match=true}={}){
  const c={id:'c1',tenantId:1,researcherId:'r1',businessName:'Business',phone:'3055550111',assignedTo:'r1',status:'Lead',verificationStatus:'Needs Verification',leadIntelligence:{}};
  let handler,writes=0;
  const context={app:{post(_p,_a,fn){handler=fn}},auth(){},db:{customers:[c]},sbcLornaRole:u=>u.role==='lead_researcher',requireRequestTenant:r=>r.tenantId,sbcTaskWriterReady:()=>writer,SNAPSHOT_TENANTS:S,normalizeLeadQuality(){},now:()=> '2026-12-13T16:00:00Z',audit(){},enqueueLeadAssist(){},saveData:async()=>{writes++;},mysqlPool:{query:async(sql,args)=>{assert.match(sql,/WHERE id=\? AND tenant_id=\?/);assert.deepEqual(Array.from(args),['c1',1]);return [[{id:'c1',tenant_id:1,address:'',phone:match?c.phone:'old',lead_intelligence_json:JSON.stringify({researchLocationV1:{address:c.address||''}})}]];}},require:p=>{assert.equal(p,'./enterprise/crm-text-integrity-v66140.cjs');return require('../enterprise/crm-text-integrity-v66140.cjs');}};
  vm.runInNewContext(source.slice(a,b),context);
  return {c,writes:()=>writes,call:async(body)=>{const out={code:200};await handler({user:{id:'r1',role:'lead_researcher'},params:{id:'c1'},tenantId:1,body},{setHeader(){},status(n){out.code=n;return this},json(v){out.body=v;return this}});return out;}};
 }
 let f=fixture({writer:false});assert.equal((await f.call({phone:'3055550122',researchRevision:S.researchRevision(f.c)})).code,423);assert.equal(f.writes(),0);
 f=fixture();assert.equal((await f.call({phone:'3055550122',researchRevision:'bad'})).code,409);assert.equal(f.writes(),0);
 let result=await f.call({phone:'3055550122',address:'New street',researchRevision:S.researchRevision(f.c)});assert.equal(result.code,200);assert.equal(result.body.persistence.verified,true);
 f=fixture({match:false});result=await f.call({phone:'3055550122',researchRevision:S.researchRevision(f.c)});assert.equal(result.code,503);assert.equal(result.body.ok,false);
});
