'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),express=require('express');
const twilio=require('twilio');
const {runWithTenantContext}=require('../enterprise/tenant-context.cjs');
const {register}=require('../routes/sbc-call-command-live-v3.cjs');
const V3=require('../enterprise/sbc-call-command-live-v3.cjs');
const sid='AC'+'1'.repeat(32),keySid='SK'+'2'.repeat(32),appSid='AP'+'3'.repeat(32);
function goodZone(now=new Date()){
 for(const tz of ['America/New_York','America/Chicago','America/Los_Angeles','Pacific/Honolulu','Europe/London','Asia/Tokyo','Pacific/Auckland']){
  const hour=Number(new Intl.DateTimeFormat('en-US',{timeZone:tz,hour:'2-digit',hourCycle:'h23'}).format(now));
  if(hour>=10&&hour<=17)return tz;
 }
 throw Error('No test timezone in permitted daytime window');
}
test('V3 account permission, one-use Twilio webhook, no client-number overrides and durable history',async(t)=>{
 // Pin the offline fixture to a known permitted local time; real policy remains unchanged.
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-11-30T17:00:00Z')});
 const env=process.env,snapshot={};
 for(const name of ['SBC_CALL_COMMAND_V3_ENABLED','SBC_CALL_COMMAND_MANUAL_ENABLED','SBC_CALL_COMMAND_INTERNAL_TEST_PHONE','SBC_CALL_COMMAND_INTERNAL_TEST_TENANT_ID','SBC_PUBLIC_URL','SBC_APP_URL','TWILIO_ACCOUNT_SID',
  'TWILIO_API_KEY_SID','TWILIO_API_KEY_SECRET','SBC_CALL_COMMAND_TWIML_APP_SID',
  'TWILIO_PHONE_NUMBER','TWILIO_AUTH_TOKEN'])snapshot[name]=env[name];
 Object.assign(env,{SBC_CALL_COMMAND_V3_ENABLED:'1',SBC_CALL_COMMAND_MANUAL_ENABLED:'1',SBC_PUBLIC_URL:'https://sbc.test',
  SBC_APP_URL:'',TWILIO_ACCOUNT_SID:sid,TWILIO_API_KEY_SID:keySid,
  TWILIO_API_KEY_SECRET:['offline','synthetic','voice','secret'].join('-'),
  SBC_CALL_COMMAND_TWIML_APP_SID:appSid,TWILIO_PHONE_NUMBER:'+13055550199',
  TWILIO_AUTH_TOKEN:['synthetic','voice','webhook','test'].join('-')});
 let server;
 const customer={id:'cust-1',tenant_id:7,assigned_to:'m1',phone:'3055550147',status:'Lead',account_notes_json:null};
 const state={customers:[customer],events:[],outbox:[]};let registryBlocked=false,priorDials=0,paused=false;let activeLock=null,denyLock=false,lockRequests=0,lockReleases=0;
 const users=[{id:'m1',role:'account_manager',active:true,tenantId:7}];
 const pool={async getConnection(){
  let snapshot=null;
  return {async beginTransaction(){snapshot=structuredClone(state)},
   async rollback(){if(snapshot){state.customers=snapshot.customers;state.events=snapshot.events;state.outbox=snapshot.outbox;}},
   async commit(){snapshot=null},release(){},
   async query(sql,p){
    if(sql.startsWith('SELECT global_kill,'))return [paused?[{global_kill:1,outbound_kill:0,sales_kill:0}]:[{global_kill:0,outbound_kill:0,sales_kill:0}]];
    if(sql.startsWith('SELECT id,phone,status,assigned_to,tenant_id FROM sbc_customers'))return [state.customers.filter(x=>x.tenant_id===p[0]&&[p[1],p[2]].includes(String(x.phone||'').replace(/\D/g,'')))];
    if(sql.includes('FROM sbc_lead_consent_registry'))return [registryBlocked?[{id:1}]:[]];
    if(sql.includes('FROM sbc_revenue_touch_suppression'))return [[]];
    if(sql.startsWith('SELECT id AS dial_id'))return [Array.from({length:priorDials},(_,i)=>({dial_id:i}))];
    if(sql.startsWith('INSERT INTO sbc_revenue_event_jobs')){state.outbox.push({id:p[0],type:p[2]});return [{affectedRows:1}];}
    if(sql.startsWith('SELECT id FROM sbc_revenue_event_jobs'))return [state.outbox.filter(e=>e.id===p[1])];
    if(sql.startsWith('SELECT id,phone,status,assigned_to,account_notes_json,tenant_id FROM sbc_customers')||sql.startsWith('SELECT id,phone,status,assigned_to,account_notes_json,tenant_id,follow_up FROM sbc_customers')){
     if(sql.includes('AND id<>?')){
      const digits=value=>String(value||'').replace(/\D/g,'');
      return [[...state.customers.filter(x=>x.tenant_id===p[0]&&x.id!==p[1]&&
       [p[2],p[3]].includes(digits(x.phone)))],[]];
     }
     return [[...state.customers.filter(x=>x.tenant_id===p[0]&&x.id===p[1])],[]];
    }
    if(sql.startsWith('UPDATE sbc_customers SET account_notes_json=')){
     const row=state.customers.find(x=>x.tenant_id===p[2]&&x.id===p[3]);
     if(!row)return [{affectedRows:0},[]];row.account_notes_json=p[0];return [{affectedRows:1},[]];
    }
    if(sql.startsWith('INSERT INTO sbc_activities')){
     state.events.push({id:p[0],activity_type:p[1],message:p[2],meta_json:p[3],
      created_at:p[4],tenant_id:p[5]});return [{affectedRows:1},[]];
    }
    if(sql.startsWith('SELECT GET_LOCK(?,')&&sql.endsWith(') AS acquired')){assert.equal(p[1],0,'legacy human-call policy retains immediate lock acquisition');lockRequests++;if(denyLock||activeLock)return [[{acquired:0}],[]];activeLock=p[0];return [[{acquired:1}],[]];}
    if(sql==='SELECT RELEASE_LOCK(?) AS released'){assert.equal(activeLock,p[0]);activeLock=null;lockReleases++;return [[{released:1}],[]];}
    if(sql.startsWith('SELECT id,meta_json FROM sbc_activities')){
     let rows=state.events.filter(x=>x.tenant_id===p[0]&&x.activity_type===p[1]);
     if(sql.includes('$.actorId')){assert.equal(typeof p[3],'string','expiry filter must be applied before the bounded SQL result');rows=rows.filter(x=>{const m=JSON.parse(x.meta_json);return m.actorId===p[2]&&(m.status==='DIALING'||(m.status==='PREPARED'&&(!Number.isFinite(Date.parse(m.expiresAt))||Date.parse(m.expiresAt)>Date.parse(p[3]))));}).slice(0,251);}
     else if(sql.includes('INTERVAL 10 MINUTE'))rows=rows.filter(x=>Date.parse(x.created_at.replace(' ','T')+'Z')>=Date.now()-600000).slice(0,250);
     return [rows.map(x=>({id:x.id,meta_json:x.meta_json})),[]];
    }
    if(sql.startsWith('SELECT id,meta_json,tenant_id FROM sbc_activities WHERE id=')){
     return [state.events.filter(x=>x.id===p[0]&&x.activity_type===p[1]),[]];
    }
    if(sql.startsWith('SELECT id,meta_json,tenant_id FROM sbc_activities WHERE tenant_id=')){
     return [state.events.filter(x=>x.tenant_id===p[0]&&x.activity_type===p[1]),[]];
    }
    if(sql.startsWith('UPDATE sbc_activities SET meta_json=')){
     const row=state.events.find(x=>x.tenant_id===p[1]&&x.id===p[2]);
     if(!row)return [{affectedRows:0},[]];row.meta_json=p[0];return [{affectedRows:1},[]];
    }
    throw Error('Unexpected SQL: '+sql);
   }};
 }};
 const cached={id:'cust-1',tenantId:7,assignedTo:'m1',salesQueueState:'available',phone:'3055550147'};
 const ctx={db:{users,customers:[cached]},mysqlPool:pool,recoveryRequired:()=>false,academyCleared:()=>true};
 const app=express();
 // Include the actual production session boundary. Provider calls have no
 // employee cookies, while all CRM requests still require a session.
 const serverSource=require('node:fs').readFileSync(require('node:path').join(__dirname,'../server.js'),'utf8');
 const start=serverSource.indexOf('const ZERO_TRUST_PUBLIC_API_ALLOWLIST=');
 const edge=serverSource.slice(start,serverSource.indexOf('\n',serverSource.indexOf('app.use(',start)));
 assert.ok(start>0&&edge.includes('Zero-trust edge'));
 require('node:vm').runInNewContext(edge,{app,process:{env:{}},SBC_VOICE_EDGE:V3,SBC_PRIVATE_PREVIEW_EDGE:{isPreviewAssetRequest:()=>false},
  sessionCookieToken:req=>req.get('x-test-signed-in')==='yes'});
 app.use(express.urlencoded({extended:false}));app.use(express.json());
 app.use((req,res,next)=>{
  if(['/api/v6606/crm/call-command/twiml','/api/v6606/crm/call-command/status'].includes(req.path))return next();
  const who=req.get('x-person')||'manager';
  req.user=who==='owner'?{id:'owner',role:'owner',active:true,tenantId:7}:
   who==='outsider'?{id:'other',role:'account_manager',active:true,tenantId:7}:who==='delegate'?users.find(u=>u.id==='m2'):users[0];
  runWithTenantContext({tenantId:req.user.tenantId,actorId:req.user.id},()=>next());
 });
 const auth=(req,res,next)=>req.user?next():res.status(401).json({ok:false});
 register(app,{auth,getContext:()=>ctx});
 try{
  server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
  const origin='http://127.0.0.1:'+server.address().port;
  async function request(method,path,body,who='manager'){
   const r=await fetch(origin+path,{method,headers:{'Content-Type':'application/json','x-person':who,'x-test-signed-in':'yes'},
    ...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};
  }
  const url='/api/v6606/crm/account-portfolios/cust-1';
  const manual='/api/v6606/crm/call-command/manual',number='+12025550123';
  const provider='/api/v6606/crm/call-command/';
  const providerHeaders={'content-type':'application/x-www-form-urlencoded','x-twilio-signature':'invalid'};
  for(const path of [provider+'twiml',provider+'status']){
   assert.equal((await fetch(origin+path,{method:'POST'})).status,401);
   assert.equal((await fetch(origin+path,{headers:providerHeaders})).status,401);
   assert.equal((await fetch(origin+path,{method:'POST',headers:providerHeaders,body:'AttemptId=x'})).status,403);
  }
  for(const path of [provider+'manual/start',provider+'twiml/extra',provider+'provider-setup',url+'/call-start',provider+'cancel-prepared']){
   assert.equal((await fetch(origin+path,{method:'POST',headers:providerHeaders})).status,401);
  }
  const manualApproval={phone:number,phoneVerified:true,dncChecked:true,callingAuthorized:true,
   consentOrLegalBasisVerified:true,policyReviewed:true,prospectTimeZone:goodZone(),
   evidence:'Owner checked lawful calling basis and current suppression evidence for synthetic internal test destination.'};
  // Reproduce JM's early Eastern shift with an unrecognized area code and a known Pacific lead.
  t.mock.timers.setTime(new Date('2026-11-30T15:00:00Z').getTime());
  const unknown=await request('POST',manual+'/readiness',{phone:'+15125550124'});
  assert.equal(unknown.data.liveCallAvailable,true,JSON.stringify(unknown.data));
  cached.prospectTimeZone='America/Los_Angeles';
  const pacific=await request('GET',url+'/call-readiness');
  assert.equal(pacific.data.liveCallAvailable,true,JSON.stringify(pacific.data));
  registryBlocked=true;
  assert.equal((await request('GET',url+'/call-readiness')).data.liveCallAvailable,false,'suppression still blocks during early shift');
  registryBlocked=false;
  delete cached.prospectTimeZone;
  t.mock.timers.setTime(new Date('2026-11-30T17:00:00Z').getTime());
  const direct=await request('POST',manual+'/readiness',{phone:number});
  assert.equal(direct.data.liveCallAvailable,true,'AM enters a new number without approval or verification');
  assert.deepEqual(direct.data.reasons,[]);
  assert.equal(state.events.length,0,'readiness cannot manufacture verification or a call');
  assert.equal((await request('POST',manual+'/readiness',{phone:number},'owner')).data.liveCallAvailable,false,'policy change is AM-only');
  assert.equal((await request('POST',manual+'/readiness',{phone:'(305) 555-0147'})).data.liveCallAvailable,true,'assigned match routes through CRM');
  assert.equal((await request('POST',manual+'/readiness',{phone:'3055550147'},'outsider')).data.liveCallAvailable,false,'no crossing portfolios via keypad');
  // A designated internal test destination is not a CRM sales account.
  env.SBC_CALL_COMMAND_INTERNAL_TEST_PHONE='+13055550188';
  env.SBC_CALL_COMMAND_INTERNAL_TEST_TENANT_ID='7';
  state.customers.push({id:'internal-test',tenant_id:7,assigned_to:'other',phone:'3055550188',status:'Lead'});
  assert.equal((await request('POST',manual+'/readiness',{phone:'3055550188'})).data.liveCallAvailable,true,'internal test number works despite unrelated CRM assignment');
  registryBlocked=true;
  assert.equal((await request('POST',manual+'/readiness',{phone:'3055550188'})).data.liveCallAvailable,false,'internal test retains suppression checks');
  registryBlocked=false;
  state.customers.pop();
  delete env.SBC_CALL_COMMAND_INTERNAL_TEST_PHONE;
  delete env.SBC_CALL_COMMAND_INTERNAL_TEST_TENANT_ID;

  assert.equal((await request('POST',manual+'/authorization',manualApproval)).status,403);
  assert.equal((await request('POST',manual+'/authorization',manualApproval,'owner')).status,200);
  assert.equal((await request('POST',manual+'/readiness',{phone:number})).data.liveCallAvailable,true);
  delete env.SBC_CALL_COMMAND_MANUAL_ENABLED;
  let manualReady=await request('POST',manual+'/readiness',{phone:number});
  assert.equal(manualReady.data.liveCallAvailable,true,'verified manual calling requires no additional hosting secret');
  assert.equal(manualReady.data.activationState,'CONFIGURED');
  assert.equal(manualReady.data.webhookUrl,'https://sbc.test/api/v6606/crm/call-command/twiml');
  for(const flag of ['0','invalid']){
   env.SBC_CALL_COMMAND_MANUAL_ENABLED=flag;
   assert.equal((await request('POST',manual+'/readiness',{phone:number})).data.liveCallAvailable,false);
   assert.equal((await request('POST',manual+'/start',{phone:number,requestId:'4'.repeat(32)})).status,423);
  }
  delete env.SBC_CALL_COMMAND_MANUAL_ENABLED;
  ctx.academyCleared=()=>false;
  assert.equal((await request('POST',manual+'/readiness',{phone:number})).data.liveCallAvailable,false,'training clearance still required for independent calling');
  ctx.academyCleared=()=>true;
  assert.equal(state.customers.length,1,'manual permission never creates a CRM record');
  assert.equal((await request('POST',manual+'/start',{phone:'+12025550124',requestId:'8'.repeat(32)},'owner')).status,403,'owner surface is unchanged');
  assert.equal((await request('POST',manual+'/revoke',{phone:number},'owner')).status,200);
  assert.equal((await request('POST',manual+'/readiness',{phone:number})).data.liveCallAvailable,false);

  let ready=await request('GET',url+'/call-readiness');
  assert.equal(ready.status,200);assert.equal(ready.data.liveCallAvailable,true,'assigned CRM calls need no contact attestation');
  const invalid=await request('POST',url+'/call-authorization',{evidence:'too short'},'owner');
  assert.equal(invalid.status,400);
  const approval={phoneVerified:true,dncChecked:true,callingAuthorized:true,
   consentOrLegalBasisVerified:true,policyReviewed:true,prospectTimeZone:goodZone(),
   evidence:'Owner reviewed company outreach permission and Do Not Call verification in the offline test fixture.'};
  assert.equal((await request('POST',url+'/call-authorization',approval)).status,403,'manager cannot attest');
  // Certified staff can verify their own assigned contact, never another worker's.
  const delegated={...approval,expectedPhone:'+13055550147',evidence:'Account manager verified business number, applicable DNC screening and lawful outreach basis in the offline fixture.'};
  assert.equal((await request('POST',url+'/call-verification',delegated,'outsider')).status,403);
  ctx.academyCleared=()=>false;
  assert.equal((await request('POST',url+'/call-verification',delegated)).status,403);
  ctx.academyCleared=()=>true;
  assert.equal((await request('POST',url+'/call-verification',{...delegated,dncChecked:false})).status,400);
  assert.equal((await request('POST',url+'/call-verification',{...delegated,expectedPhone:'+13035550147'})).status,409);
  registryBlocked=true;
  assert.notEqual((await request('POST',url+'/call-verification',delegated)).status,200);
  registryBlocked=false;
  const self=await request('POST',url+'/call-verification',delegated);
  assert.equal(self.status,200);assert.equal(self.data.durable,true);
  assert.equal((await request('GET',url+'/call-readiness')).data.liveCallAvailable,true);
  assert.equal((await request('POST',url+'/call-revoke',{},'owner')).status,200);
  assert.equal((await request('POST',url+'/call-verification',delegated)).status,403,'owner revocation cannot be self-overridden');
  const saved=await request('POST',url+'/call-authorization',approval,'owner');
  assert.equal(saved.status,200);assert.equal(saved.data.durable,true);
  ready=await request('GET',url+'/call-readiness');
  assert.equal(ready.data.liveCallAvailable,true,JSON.stringify(ready.data));
  // A post-approval suppression on a duplicate phone must invalidate readiness.
  state.customers.push({id:'later-dnc',tenant_id:7,phone:'(305) 555-0147',status:'DNC'});
  let duplicate=await request('GET',url+'/call-readiness');
  assert.equal(duplicate.data.liveCallAvailable,false);assert(duplicate.data.reasons.includes('DNC_PHONE_SUPPRESSED'));
  assert.equal((await request('POST',url+'/call-start',{requestId:'9'.repeat(32)})).status,403);
  state.customers.pop();
  const recovery=ctx.recoveryRequired;ctx.recoveryRequired=undefined;
  duplicate=await request('GET',url+'/call-readiness');
  assert.equal(duplicate.data.liveCallAvailable,false);assert(duplicate.data.reasons.includes('CALL_LOG_NOT_READY'));
  ctx.recoveryRequired=recovery;
  ctx.academyCleared=()=>false;
  let rejected=await request('GET',url+'/call-readiness');
  assert.equal(rejected.data.liveCallAvailable,false,'revoked Academy certification must block dial readiness');
  assert(rejected.data.reasons.includes('ACADEMY_CERTIFICATION_REQUIRED'),'explicit Academy clearance required');
  assert.equal((await request('POST',url+'/call-start',{requestId:'0'.repeat(32)})).status,403);
  ctx.academyCleared=async()=>true;
  ready=await request('GET',url+'/call-readiness');
  assert.equal(ready.data.liveCallAvailable,true,'asynchronous verified Academy clearance is awaited');
  ctx.academyCleared=async()=>{throw Error('profile unavailable')};
  rejected=await request('GET',url+'/call-readiness');assert.equal(rejected.data.liveCallAvailable,false);
  ctx.academyCleared=async()=>true;
  ctx.db.customers=[];
  rejected=await request('GET',url+'/call-readiness');
  assert.equal(rejected.data.liveCallAvailable,false,'missing routing context must fail closed');
  assert(rejected.data.reasons.includes('ACCOUNT_ROUTING_CONTEXT_UNAVAILABLE'));
  ctx.db.customers=[cached];
  cached.salesQueueState='callback_assigned';
  cached.salesCallbackAssignedTo='m1';
  rejected=await request('GET',url+'/call-readiness');
  assert.equal(rejected.data.liveCallAvailable,false,'Spanish callback requires an owner-approved bilingual AM, not individual call approval');
  assert(rejected.data.reasons.includes('SPANISH_HANDOFF_REQUIRED'));assert(!rejected.data.reasons.includes('ACCOUNT_NOT_ASSIGNED'));
  cached.salesQueueState='spanish_callback';cached.salesCallbackAssignedTo='';
  assert.equal((await request('GET',url+'/call-readiness')).data.liveCallAvailable,false,'unclaimed Spanish handoff must not remain callable by English AM');
  cached.salesQueueState='callback_assigned';cached.salesCallbackAssignedTo='m1';
  cached.salesCallbackAssignedTo='another-rep';
  assert.equal((await request('GET',url+'/call-readiness')).data.liveCallAvailable,false);
  cached.salesCallbackAssignedTo='m1';
  users[0].spanishCallingApprovedByOwner=true;
  ready=await request('GET',url+'/call-readiness');
  assert.equal(ready.data.liveCallAvailable,true,'certified bilingual AM can see owner-attested assigned callback');

  assert.equal((await request('GET',url+'/call-readiness',null,'outsider')).status,403);
  assert.equal((await request('POST',url+'/call-start',{expectedPhone:'+17865550199',requestId:'d'.repeat(32)})).data.code,'CRM_PHONE_CHANGED');
  const requestId='a'.repeat(32);
  denyLock=true;
  const locked=await request('POST',url+'/call-start',{requestId});
  assert.equal(locked.status,409);assert.equal(state.events.filter(e=>e.activity_type==='sbc_call_command_v3').length,0);
  denyLock=false;
  const older={id:'ccv3_'+'e'.repeat(32),tenant_id:7,activity_type:'sbc_call_command_v3',created_at:'2026-11-30 15:00:00',meta_json:JSON.stringify({actorId:'m1',tenantId:7,customerId:'older-customer',status:'DIALING',expiresAt:'2026-11-30T15:02:00.000Z'})};
  state.events.push(older);
  assert.equal((await request('POST',url+'/call-start',{requestId})).status,409,'older unresolved dialing session remains locked');
  state.events.pop();
  assert.equal(activeLock,null);
  // A large history of abandoned, expired preparations must not consume the active-session limit.
  const expired=Array.from({length:300},(_,i)=>({...older,id:'expired-'+i,meta_json:JSON.stringify({actorId:'m1',tenantId:7,customerId:'older-customer',status:'PREPARED',expiresAt:'2026-11-30T15:02:00.000Z'})}));
  state.events.push(...expired);
  const prepared=await request('POST',url+'/call-start',{requestId});
  assert.equal(prepared.status,200,JSON.stringify(prepared.data));
  state.events=state.events.filter(e=>!e.id.startsWith('expired-'));
  assert.equal(prepared.data.durable,true);assert.equal(prepared.data.manualOnly,true);assert.equal(activeLock,null);assert(lockRequests>=3);assert(lockReleases>=2);
  const jwt=JSON.parse(Buffer.from(prepared.data.token.split('.')[1],'base64url').toString());
  assert.equal(jwt.grants.voice.outgoing.application_sid,appSid,'dedicated TwiML app only');
  assert.notEqual(jwt.grants.voice.incoming?.allow,true);
  const same=await request('POST',url+'/call-start',{requestId});
  assert.equal(same.status,200);assert.equal(same.data.attemptId,prepared.data.attemptId);
  assert.equal(same.data.duplicate,true);
  assert.equal((await request('POST',url+'/call-start',{requestId:'b'.repeat(32)})).status,409);
  const web='/api/v6606/crm/call-command/twiml';
  async function twilioPost(path,body,valid=true){
   const sig=twilio.getExpectedTwilioSignature(env.TWILIO_AUTH_TOKEN,'https://sbc.test'+path,body);
   const response=await fetch(origin+path,{method:'POST',
    headers:{'content-type':'application/x-www-form-urlencoded','x-twilio-signature':valid?sig:'invalid'},
    body:new URLSearchParams(body)});
   return {status:response.status,text:await response.text()};
  }
  const params={AttemptId:prepared.data.attemptId,From:'client:'+V3.identityFor(7,'m1'),
   AccountSid:sid,CallSid:'CA'+'4'.repeat(32),To:'+19998887777'};
  assert.equal((await twilioPost(web,params,false)).status,403);
  ctx.academyCleared=async()=>false;
  assert.equal((await twilioPost(web,params)).status,403,'profile revocation after preparation must reject signed dial');
  ctx.academyCleared=async()=>true;
  state.customers.push({id:'after-permit',tenant_id:7,phone:'305-555-0147',status:'Do Not Call'});
  assert.equal((await twilioPost(web,params)).status,403,'suppression added after permit must block signed dial');
  state.customers.pop();
  assert.equal((await request('POST',manual+'/authorization',manualApproval,'owner')).status,200);
  assert.equal((await request('POST',manual+'/start',{phone:number,requestId:'7'.repeat(32)})).status,409,'CRM and manual calls share worker lock');
  registryBlocked=true;
  assert.equal((await twilioPost(web,params)).status,403,'fresh consent registry suppression wins');
  registryBlocked=false;paused=true;
  assert.equal((await twilioPost(web,params)).status,403,'revenue pause wins even with signed permit');
  paused=false;priorDials=2;
  const uncapped=await request('GET',url+'/call-readiness');
  assert.equal(uncapped.data.liveCallAvailable,true,'prior attempts do not impose an arbitrary rolling cap');
  const connection=await twilioPost(web,params);
  assert.equal(connection.status,200,connection.text);
  assert(connection.text.includes('+13055550147'),'Dial must use authoritative CRM phone');
  assert(!connection.text.includes('+19998887777'),'browser-supplied To must be ignored');
  assert.equal((await twilioPost(web,params)).status,403,'attempt can only be spent once');
  const cancel=provider+'cancel-prepared';
  assert.equal((await request('POST',cancel,{attemptId:prepared.data.attemptId,requestId})).data.canceled,false,'cannot release a provider-started call');
  const currentSession=state.events.find(e=>e.id===prepared.data.attemptId);
  const currentMeta=JSON.parse(currentSession.meta_json);
  currentMeta.expiresAt=new Date(Date.now()-5000).toISOString();
  currentSession.meta_json=JSON.stringify(currentMeta);
  assert.equal((await request('POST',url+'/call-start',{requestId:'c'.repeat(32)})).status,409,
   'an already-dialing live call must stay locked even when its preparation TTL expires');
  const cb='/api/v6606/crm/call-command/status?attempt='+prepared.data.attemptId;
  const childSid='CA'+'5'.repeat(32);
  assert.equal((await twilioPost(cb,{AccountSid:sid,CallSid:childSid,CallStatus:'in-progress',SequenceNumber:'2',Timestamp:'Mon, 30 Nov 2026 17:00:05 GMT'})).status,200);
  assert.equal((await twilioPost(cb,{AccountSid:sid,CallSid:childSid,CallStatus:'ringing',SequenceNumber:'1',Timestamp:'Mon, 30 Nov 2026 17:00:02 GMT'})).status,200);
  const completed=await twilioPost(cb,{AccountSid:sid,CallSid:childSid,CallStatus:'completed',SequenceNumber:'3',Timestamp:'Mon, 30 Nov 2026 17:00:17 GMT',CallDuration:'12',SipResponseCode:'200'});
  assert.equal(completed.status,200,completed.text);
  const history=await request('GET',url+'/call-history');
  assert.equal(history.status,200);
  assert.equal(history.data.history[0].status,'COMPLETED');
  assert.equal(history.data.history[0].callSid,'CA'+'5'.repeat(32));
  assert.equal(history.data.history[0].answeredAt,'2026-11-30T17:00:05.000Z');
  assert.equal(history.data.history[0].ringingAt,'2026-11-30T17:00:02.000Z');
  assert.equal(history.data.history[0].durationSeconds,12);
  assert.equal(history.data.history[0].sipResponseCode,200);
  assert.equal(history.data.history[0].disconnectParty,'unknown');
  assert.equal(history.data.history[0].outcome,'connected_completed');
  assert.equal((await request('GET',provider+'owner/daily-review?date=2026-11-30','', 'manager')).status,403);
  const daily=await request('GET',provider+'owner/daily-review?date=2026-11-30',null,'owner');
  assert.equal(daily.status,200);
  assert.equal(daily.data.managers.find(m=>m.actorId==='m1').connected,1);
  assert.equal(daily.data.managers.find(m=>m.actorId==='m1').knownDurationSeconds,12);

  env.SBC_CALL_COMMAND_V3_ENABLED='0';
  assert.equal((await twilioPost(cb,{AccountSid:sid,CallSid:'CA'+'5'.repeat(32),CallStatus:'completed'})).status,200,
   'signed provider completion remains recordable after an emergency disable');
  assert.deepEqual(state.outbox.map(x=>x.type),['call.completed'],'completion replay emits one handoff');
  env.SBC_CALL_COMMAND_V3_ENABLED='1';
  assert.equal((await request('POST',url+'/call-revoke',{},'owner')).status,200);
  ready=await request('GET',url+'/call-readiness');
  assert.equal(ready.data.liveCallAvailable,false,'owner revocation blocks further calling');
  state.customers.push({id:'dnc-copy',tenant_id:7,phone:'(305) 555-0147',status:'DNC'});
  assert.equal((await request('POST',url+'/call-authorization',approval,'owner')).status,409,
   'another account with the same suppressed phone must block owner approval');
  assert.equal((await request('POST',manual+'/readiness',{phone:number})).data.liveCallAvailable,true);
  registryBlocked=true;
  assert.equal((await request('POST',manual+'/readiness',{phone:number})).data.liveCallAvailable,false,'manual path respects consent registry');
  registryBlocked=false;paused=true;
  assert.equal((await request('POST',manual+'/start',{phone:number,requestId:'2'.repeat(32)})).status,403,'manual path respects owner pause');
  paused=false;priorDials=2;
  assert.equal((await request('POST',manual+'/readiness',{phone:number})).data.liveCallAvailable,true,
   'manual keypad is not blocked by an arbitrary rolling call cap');
  priorDials=0;
  // A different number with no legacy permission record must reach the signed dial.
  const numberDirect='+17865550132';
  const free=await request('POST',manual+'/start',{phone:numberDirect,requestId:'6'.repeat(32)});
  assert.equal(free.status,200,JSON.stringify(free.data));
  assert.equal(state.customers.length,2,'manual call has not created a customer');
  const freeParams={AttemptId:free.data.attemptId,From:'client:'+V3.identityFor(7,'m1'),AccountSid:sid,CallSid:'CA'+'6'.repeat(32),To:'+19998887777'};
  state.customers.push({id:'manual-dnc',tenant_id:7,phone:numberDirect,status:'DNC'});
  assert.equal((await twilioPost(web,freeParams)).status,403,'new suppression blocks an already prepared manual call');
  state.customers.pop();
  const freeDial=await twilioPost(web,freeParams);
  assert.equal(freeDial.status,200,freeDial.text);assert(freeDial.text.includes(numberDirect));assert(!freeDial.text.includes(freeParams.To));
  assert.equal((await twilioPost(web,freeParams)).status,403);
  const freeStatus='/api/v6606/crm/call-command/status?attempt='+free.data.attemptId;
  assert.equal((await twilioPost(freeStatus,{AccountSid:sid,CallSid:'CA'+'7'.repeat(32),CallStatus:'completed'})).status,200);
  const freeHistory=await request('POST',manual+'/history',{phone:numberDirect});
  assert.equal(freeHistory.data.history[0].status,'COMPLETED');
  assert.equal((await request('POST',manual+'/history',{phone:numberDirect},'outsider')).data.history.length,0);
  const matched=await request('POST',manual+'/start',{phone:'(305) 555-0147',requestId:'c'.repeat(32)});
  assert.equal(matched.status,403,'suppression and revocation still apply to typed CRM numbers');
  const canceled=await request('POST',manual+'/start',{phone:numberDirect,requestId:'d'.repeat(32)});
  const cancelBody={attemptId:canceled.data.attemptId,requestId:'d'.repeat(32)};
  assert.equal((await request('POST',cancel,cancelBody,'outsider')).status,404);
  assert.equal((await request('POST',cancel,{...cancelBody,requestId:'3'.repeat(32)})).status,404);
  assert.equal((await request('POST',cancel,cancelBody)).data.canceled,true);
  assert.equal((await twilioPost(web,{...freeParams,AttemptId:cancelBody.attemptId})).status,403,'canceled preparation cannot dial');
  const secondManual=await request('POST',manual+'/start',{phone:number,requestId:'5'.repeat(32)});
  assert.equal(secondManual.status,200);
  assert.equal((await request('POST',manual+'/revoke',{phone:number},'owner')).status,200);
  assert.equal((await twilioPost(web,{...freeParams,AttemptId:secondManual.data.attemptId})).status,403,'revocation invalidates prepared manual permit');
  {
  // Accepted callback only: exercise the actual registered readiness, preparation,
  // signed webhook and scoped history, without a live provider call.
  users.push({id:'m2',role:'account_manager',active:true,tenantId:7});
  const date='2026-11-30',commitmentId='commit-delegated',work={state:'DELEGATE_OFFERED',managerId:'m1',delegateId:'m2',delegationId:'delegation-a',commitmentId,date,time:'12:00'};
  const briefing={id:commitmentId,followUp:date,outcome:'FOLLOW_UP_REQUESTED',callbackBrief:{date,time:'12:00',timeZone:'America/New_York'}};
  const delegated={id:'delegated',tenant_id:7,assigned_to:'m1',phone:'3055550146',status:'Lead',follow_up:date,account_notes_json:null};
  const setGrant=(grantState,delegationId='delegation-a')=>{state.customers.find(c=>c.id==='delegated').account_notes_json=JSON.stringify([{source:'CALLBACK_COVERAGE_360',callbackWork:{...work,state:grantState,actorId:grantState==='DELEGATE_ACCEPTED'?'m2':'owner',delegationId}},briefing]);};
  state.customers.push(delegated);ctx.db.customers.push({id:'delegated',tenantId:7,assignedTo:'m1',salesQueueState:'available',phone:'3055550146'});
  const delegatedUrl='/api/v6606/crm/account-portfolios/delegated';
  setGrant('DELEGATE_OFFERED');
  assert.equal((await request('GET',delegatedUrl+'/call-readiness',null,'delegate')).status,403,'offer does not grant calling');
  setGrant('DELEGATE_ACCEPTED');
  assert.equal((await request('GET',delegatedUrl+'/call-readiness',null,'delegate')).data.liveCallAvailable,true);
  assert.equal((await request('GET',delegatedUrl+'/call-readiness',null,'outsider')).status,403);
  assert.equal((await request('POST',manual+'/readiness',{phone:'3055550146'},'delegate')).data.liveCallAvailable,false,'keypad cannot use delegated access');
  registryBlocked=true;assert.equal((await request('GET',delegatedUrl+'/call-readiness',null,'delegate')).data.liveCallAvailable,false);registryBlocked=false;
  const delegationRequest='8'.repeat(32),preparedDelegate=await request('POST',delegatedUrl+'/call-start',{requestId:delegationRequest},'delegate');assert.equal(preparedDelegate.status,200,JSON.stringify(preparedDelegate.data));
  const dp={AttemptId:preparedDelegate.data.attemptId,From:'client:'+V3.identityFor(7,'m2'),AccountSid:sid,CallSid:'CA'+'8'.repeat(32),To:'+19998887777'};
  setGrant('DELEGATE_REVOKED');assert.equal((await twilioPost(web,dp)).status,403,'revocation blocks prepared delegated call');
  setGrant('DELEGATE_ACCEPTED','delegation-b');assert.equal((await twilioPost(web,dp)).status,403,'new offer cannot revive old signed attempt');
  assert.equal((await request('POST',cancel,{attemptId:dp.AttemptId,requestId:delegationRequest},'delegate')).data.canceled,true);
  const secondDelegate=await request('POST',delegatedUrl+'/call-start',{requestId:'9'.repeat(32)},'delegate');assert.equal(secondDelegate.status,200,JSON.stringify(secondDelegate.data));
  const delegatedDial=await twilioPost(web,{...dp,AttemptId:secondDelegate.data.attemptId});assert.equal(delegatedDial.status,200,delegatedDial.text);assert(delegatedDial.text.includes('+13055550146'));assert(!delegatedDial.text.includes(dp.To));
  assert.equal(state.customers.find(x=>x.id==='delegated').assigned_to,'m1');const dh=await request('GET',delegatedUrl+'/call-history',null,'delegate');assert.equal(dh.status,200);assert(dh.data.history.every(x=>x.actorId==='m2'));
  setGrant('DELEGATE_REVOKED','delegation-b');assert.equal((await request('GET',delegatedUrl+'/call-history',null,'delegate')).status,403);
  }

 }finally{
  if(server)await new Promise(resolve=>server.close(resolve));
  for(const [k,v] of Object.entries(snapshot)){if(v===undefined)delete env[k];else env[k]=v}
 }
});
