'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),P=require('../enterprise/v66149-hr-workstation-policy.cjs');
test('HR policy exposes actual recorded cycles, not a blanket biweekly assumption',()=>{
 const model=P.overview({tenantId:1,users:[{id:'standard',name:'Standard',role:'account_manager',tenantId:1},{id:'legacy',name:'Legacy',role:'lead_researcher',tenantId:1},{id:'foreign',name:'Foreign',role:'account_manager',tenantId:2}],v9:{compensation:{standard:{payPeriod:'Biweekly',payRate:5},legacy:{payPeriod:'Weekly',payRate:4},foreign:{payPeriod:'Monthly'}}},actor:{role:'hr_manager'}});
 assert.equal(model.policy.accountManagerProposedPayCycle,'Biweekly');assert.equal(model.policy.signedTermsOverride,true);
 assert.equal(model.people.find(p=>p.id==='standard').payPeriod,'Biweekly');assert.equal(model.people.find(p=>p.id==='legacy').payPeriod,'Weekly');
 assert.equal(model.policy.automaticPersonnelAction,false);assert.equal(model.policy.earnedPayUnaffected,true);
 assert(!model.people.some(p=>p.id==='foreign'));assert(!model.policy.automaticTransfer);
});
test('duplicate or overlapping pay drafts cannot be submitted for the same tenant worker',()=>{
 const d={tenantId:1,workerId:'m1',periodStart:'2026-11-01',periodEnd:'2026-11-14',status:'Pending Owner Review'};
 const proposal={...d,periodStart:'2026-11-14',periodEnd:'2026-11-27'};
 assert.equal(P.overlapsDraft([d],proposal),true);
 assert.equal(P.overlapsDraft([{...d,status:'Owner Approved - Manual Transfer Required'}],proposal),true);
 assert.equal(P.overlapsDraft([{...d,status:'Owner Rejected'}],proposal),false);
 assert.equal(P.overlapsDraft([{...d,tenantId:2}],proposal),false);
 assert.equal(P.overlapsDraft([{...d,workerId:'m2'}],proposal),false);
 assert.equal(P.overlapsDraft([d],{...proposal,periodStart:'2026-11-15'}),false);
});

const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
async function editUsername(body,{id='am1',tenant=1,fail=false}={}){
 const users=[{id:'am1',tenantId:1,username:'jabez',name:'Jabez',role:'account_manager',active:true,passwordHash:'hash1',createdAt:'original'},{id:'am2',tenantId:2,username:'taken',name:'Other',role:'account_manager'},{id:'usr_owner',tenantId:1,username:'owner',role:'owner'},{id:'lr1',tenantId:1,username:'lorna',role:'lead_researcher'}];
 const db={users,settings:{v9:{onboarding:{am1:{status:'Incomplete'}}}}};let saved=0,status=200,result;
 const line=source('server.js').split('\n').find(l=>l.startsWith("app.put('/api/users/:id',"));
 assert(line,'owner-only update route missing');
 let handler;const auth=()=>{},ownerOnly=()=>{};
 vm.runInNewContext(line,{app:{put:(route,a,o,h)=>{assert.equal(a,auth);assert.equal(o,ownerOnly);handler=h;}},auth,ownerOnly,db,sbcTaskWriterReady:()=>true,requireRequestTenant:()=>tenant,sbcTaskSerialize:fn=>fn(),hashPassword:v=>'hash:'+v,now:()=> 'new',audit:()=>{},saveData:async()=>{if(fail)throw Error('db failed');const marker=users[0][Symbol.for('sbc.workforce.username.rename')];if(users[0].username!=='jabez'){assert.equal(marker.from,'jabez');assert.equal(marker.to,users[0].username);}saved++;}});
 await handler({params:{id},body,user:{role:'owner'}},{status(n){status=n;return this;},json(r){result=r;return this;}});
 return {users,saved,status,result,db};
}
test('owner can rename a workforce login without replacing the employee ID, hash, or onboarding record',async()=>{
 const r=await editUsername({username:' Jabez.B '});
 assert.equal(r.status,200);assert.equal(r.saved,1);assert.equal(r.result.username,'jabez.b');assert.equal(r.users[0].id,'am1');assert.equal(r.users[0].passwordHash,'hash1');assert.equal(r.users[0].createdAt,'original');assert.equal(r.users[0][Symbol.for('sbc.workforce.username.rename')],undefined);assert.equal(r.db.settings.v9.onboarding.am1.status,'Incomplete');
});
test('duplicate, malformed, reserved and foreign-tenant username edits are rejected without changing the employee',async()=>{
 for(const [username,status] of [['TAKEN',409],['x!',400],['owner',400],['demo',400],['lorna',400]]){
  const r=await editUsername({username,name:'not saved'});assert.equal(r.status,status);assert.equal(r.users[0].username,'jabez');assert.equal(r.users[0].name,'Jabez');assert.equal(r.saved,0);
 }
 const foreign=await editUsername({username:'newname'},{id:'am2'});assert.equal(foreign.status,404);assert.equal(foreign.saved,0);
 const owner=await editUsername({username:'newowner'},{id:'usr_owner'});assert.equal(owner.status,400);
});
test('failed database save restores the old username instead of reporting success',async()=>{
 const r=await editUsername({username:'jabez.new'},{fail:true});assert.equal(r.status,503);assert.equal(r.users[0].username,'jabez');assert.equal(r.saved,0);
});
test('both owner workforce edit forms submit an editable username and MySQL persists it by existing ID',()=>{
 for(const root of ['public','browser_public']){
  const legacy=source(root+'/v10.js'),modern=source(root+'/app.js');
  assert.doesNotMatch(legacy,/name="username"[^>]*existing\?'disabled'/);
  assert.match(modern.slice(modern.indexOf('function editCallerUser('),modern.indexOf('async function loadV22_0Executive')), /name="username"/);
 }
 const sql=source('enterprise/integration/sbc-snapshot-tenants.cjs');const workforce=sql.slice(sql.indexOf("await persistTable(conn, 'sbc_workforce_users'"),sql.indexOf('// Preserve actual call-routing decisions'));
 assert.match(workforce,/username: u.username/);assert.match(workforce,/immutable: \['created_at', 'username'\]/);assert.match(sql,/column === 'username' && Boolean\(rename\)/);
});
