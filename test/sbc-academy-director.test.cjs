'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {plan,cycle}=require('../enterprise/sbc-academy-director-v1.cjs');
const {AGENTS}=require('../enterprise/sbc-agent-operating-system-v56-25-3');
const employee={id:'e1',tenantId:1,role:'lead_researcher',active:true};
const fixture=()=>({users:[employee,{id:'e2',tenantId:2,role:'lead_researcher',active:true}],settings:{trainingCenterV2:{courses:[{id:'r',role:'lead_researcher',status:'published',version:'1',modules:[{id:'m',title:'Verify leads',status:'published',lesson:{objective:'Verify evidence',knowledgeCheck:{prompt:'Explain verification'}}}]}],assignments:[{userId:'e1',courseId:'r',status:'assigned'}],progress:[],attempts:[]}}});
test('ten distinct agents retain the seven existing keys',()=>{assert.equal(AGENTS.length,10);assert.equal(new Set(AGENTS.map(a=>a.key)).size,10);for(const k of ['KIM','LEAD','SALES','CLOSER','FULFILLMENT','GUARDIAN','ANALYST','ACADEMY_TRAINER','CUSTOMER_SUPPORT','FINANCE_OPERATIONS'])assert.ok(AGENTS.some(a=>a.key===k));});
test('trainer uses only assigned published role curriculum and never certifies',()=>{const db=fixture();const p=plan(db,employee,1);assert.equal(p.state,'NEXT_LESSON');assert.equal(p.lessonId,'m');assert.equal(p.objective,'Verify evidence');assert.equal(p.certificationGranted,false);assert.equal(p.requiredNow,false);assert.equal(plan(db,employee,2),null);db.settings.trainingCenterV2.courses[0].status='draft';assert.equal(plan(db,employee,1).state,'CURRICULUM_GAP');});
test('failed lesson generates retry guidance without modifying original progress',()=>{const db=fixture();db.settings.trainingCenterV2.progress.push({userId:'e1',courseId:'r',moduleId:'m',status:'failed'});const before=JSON.stringify(db);assert.equal(plan(db,employee,1).state,'RETRY_LESSON');assert.equal(JSON.stringify(db),before);});
test('worker persists changed guidance once and verifies durable readback, excludes other tenants',async()=>{const db=fixture();const rows=new Map();let writes=0;const pool={query:async(sql,args)=>{if(sql.startsWith('SELECT'))return [[...(rows.has(args[1])?[{value_json:rows.get(args[1])}]:[])]];assert.match(sql,/INSERT INTO sbc_agent_memory/);writes++;rows.set(args[2],args[3]);return [{affectedRows:1}];}};const opts={db,pool,tenant:1,canWrite:()=>true};assert.equal((await cycle(opts)).created,1);assert.equal((await cycle(opts)).created,0);assert.equal(writes,1);assert.equal(rows.has('e2'),false);});
test('writer hold prevents any database operations',async()=>{await assert.rejects(cycle({db:fixture(),pool:{query:()=>{throw Error('unexpected query');}},tenant:1,canWrite:()=>false}),/WRITER_CLOSED/);});
test('missing persisted readback fails rather than claiming work',async()=>{await assert.rejects(cycle({db:fixture(),pool:{query:async()=>[[]]},tenant:1,canWrite:()=>true}),/READBACK/);});

test('native supervisor schedules the Academy lane and reports remaining work',async()=>{
 const {createRuntime}=require('../enterprise/sbc-autonomy-runtime-v1.cjs');const pool={};let ran=0;
 const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>true,receiptStore:()=>({cycle:async()=>({observedSlots:0,outcomes:[]})}),assignments:async()=>({processed:0,outcomes:{}}),academy:async()=>{ran++;return {created:1,eligible:2,held:1,remaining:1};}});
 await runtime.tick();assert.equal(ran,1);assert.equal(runtime.status().lanes.academy.created,1);assert.equal(runtime.status().businessOutcome,'review_required');
});
test('no role or tenant bypass and no fabricated AM certification',()=>{
 const db=fixture();assert.equal(plan(db,{...employee,active:false},1),null);assert.equal(plan(db,{...employee,role:'owner'},1),null);
 const s=db.settings.trainingCenterV2;s.courses[0].role='account_manager';const am={...employee,role:'account_manager'};db.users[0]=am;assert.equal(plan(db,am,1).state,'ACADEMY_GATE_UNAVAILABLE');
});


test('training guidance is restricted to current unambiguous workforce identities',()=>{
 const db=fixture(),now=Date.parse('2026-12-11T18:00:00Z');
 for(const patch of [{role:'demo'},{role:'customer'},{active:false},{expiresAt:'2026-12-10'},{expiresAt:'invalid'},{tenant_id:2}]){
  const user={...employee,...patch};db.users=[user];assert.equal(plan(db,user,1,{now}),null);
 }
 const user={...employee,expiresAt:''};db.users=[user,{...user}];assert.equal(plan(db,user,1,{now}),null);
 db.users=[user];assert.equal(plan(db,user,1,{now}).state,'NEXT_LESSON');
});
test('all canonical employee roles report missing or ambiguous role curriculum instead of apparent completion',()=>{
 const now=Date.parse('2026-12-11T18:00:00Z');
 for(const role of ['lead_researcher','fulfillment','hr_manager','account_manager']){
  const user={...employee,role};const db=fixture();db.users=[user];
  const course=db.settings.trainingCenterV2.courses[0];course.role=role;
  const amGates={MODULES:['m','m2'],completed:()=>true,objectivePassed:()=>true,practiced:()=>true,labPassed:()=>true,canEnter:()=>true};
  if(role==='account_manager'){course.id='sbc-account-manager-mastery-20261122';db.settings.trainingCenterV2.assignments[0].courseId=course.id;}
  if(role!=='account_manager')course.modules=[];
  assert.equal(plan(db,user,1,{amGates,now}).state,'CURRICULUM_GAP');
  course.modules=[{id:'m',status:'published'},{id:'m',status:'published'}];
  assert.equal(plan(db,user,1,{amGates,now}).state,'CURRICULUM_GAP');
 }
});
test('worker holds incomplete curriculum evidence and never persists guidance for duplicate or expired employee records',async()=>{
 const db=fixture(),now=Date.parse('2026-12-11T18:00:00Z');db.settings.trainingCenterV2.courses[0].modules=[];
 db.users.push({...employee,id:'expired',expiresAt:'2026-12-10'},{...employee,id:'duplicate'},{...employee,id:'duplicate'});
 const rows=new Map();const pool={query:async(sql,args)=>{if(sql.startsWith('SELECT'))return [[...(rows.has(args[1])?[{value_json:rows.get(args[1])}]:[])]];rows.set(args[2],args[3]);return [{affectedRows:1}];}};
 const result=await cycle({db,pool,tenant:1,canWrite:()=>true,clock:()=>now});assert.equal(result.eligible,1);assert.equal(result.held,1);assert.deepEqual([...rows.keys()],['e1']);assert.equal(JSON.parse(rows.get('e1')).state,'CURRICULUM_GAP');
});

test('AM auto training identifies each unfinished checkpoint without changing progress or granting certification',()=>{
 const db=fixture(),user={...employee,role:'account_manager'};db.users=[user];
 const course=db.settings.trainingCenterV2.courses[0];course.id='sbc-account-manager-mastery-20261122';course.role='account_manager';
 db.settings.trainingCenterV2.assignments[0].courseId=course.id;
 const gates={MODULES:['m'],completed:()=>true,objectivePassed:()=>false,practiced:()=>false,labPassed:()=>true,canEnter:()=>true};
 const before=JSON.stringify(db),p=plan(db,user,1,{amGates:gates});
 assert.deepEqual(p.missingCheckpoints,['KNOWLEDGE_CHECK','GUIDED_PRACTICE']);
 assert.equal(p.nextCheckpoint,'KNOWLEDGE_CHECK');assert.equal(p.certificationGranted,false);assert.equal(JSON.stringify(db),before);
 gates.canEnter=()=>false;const held=plan(db,user,1,{amGates:gates});
 assert.equal(held.state,'ACADEMY_GATE_REVIEW');assert.equal(held.nextCheckpoint,null);
});
