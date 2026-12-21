'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const v3=require('../enterprise/sbc-call-command-live-v3.cjs');
const {randomBytes}=require('node:crypto');
const actor={id:'manager-1',role:'account_manager',active:true,tenantId:7};
const account={id:'cust-1',tenant_id:7,assigned_to:'manager-1',phone:'3055550147',status:'Lead'};
const cert={kind:'SBC_CALL_AUTH_V3',phone:'+13055550147',authorizedAt:'2026-11-19T12:00:00.000Z',
 expiresAt:'2026-11-26T12:00:00.000Z',verifiedBy:'owner',prospectTimeZone:'America/New_York',
 phoneVerified:true,dncChecked:true,callingAuthorized:true,consentOrLegalBasisVerified:true,evidence:'Owner verified commercial outreach permission and DNC screening from external records.'};
const when=new Date('2026-11-19T16:00:00Z');
test('certificate is default-deny and bound to exact verified phone and expiry',()=>{
 assert.equal(v3.authorizationRecord([],account,when),null);
 assert.equal(v3.authorizationRecord([cert],account,when)?.phone,'+13055550147');
 assert.equal(v3.authorizationRecord([cert],{...account,phone:'3055550999'},when),null);
 assert.equal(v3.authorizationRecord([cert],account,new Date('2026-11-27T12:00:00Z')),null);
});
test('later owner revocation cancels prior phone authorization',()=>{
 assert.equal(v3.authorizationRecord([cert,{kind:'SBC_CALL_AUTH_V3_REVOKED',authorizedAt:'2026-11-20T00:00:00Z'}],account,new Date('2026-11-21T16:00:00Z')),null);
});
test('assigned CRM calling has no hours gate but still blocks suppressed, foreign and revoked calls',()=>{
 const opt={account,user:actor,tenantId:7,providerReady:true,loggingReady:true,enabled:true,now:when,prospectTimeZone:'America/New_York'};
 assert.equal(v3.evaluate(opt).allowed,true);
 assert.equal(v3.evaluate({...opt,cert:null}).allowed,true);
 assert.equal(v3.evaluate({...opt,revoked:true}).allowed,false);
 assert.equal(v3.evaluate({...opt,account:{...account,status:'DNC'}}).allowed,false);
 assert.equal(v3.evaluate({...opt,tenantId:4}).allowed,false);
 assert.equal(v3.evaluate({...opt,user:{...actor,id:'manager-2'}}).allowed,false);
 assert.equal(v3.evaluate({...opt,now:new Date('2026-11-19T03:00:00Z')}).allowed,true);
 assert.equal(v3.evaluate({...opt,enabled:false}).allowed,false);
});
test('session identity and XML cannot be controlled by client supplied number',()=>{
 const s=v3.identityFor(7,'manager-1');
 assert.match(s,/^sbc_cc_7_[a-f0-9]{20}$/);
 assert.equal(v3.matchesIdentity(7,'manager-1',s),true);
 assert.equal(v3.matchesIdentity(7,'manager-1',v3.legacyIdentityFor(7,'manager-1')),true);
 assert.equal(v3.matchesIdentity(7,'manager-2',s),false);
 const xml=v3.dialXml({phone:'+13055550147',from:'+13055550198',
   statusUrl:'https://app.example.com/api/v6606/crm/call-command/status?attempt=callv3_abc'});
 assert.match(xml,/<Number/);assert.match(xml,/\+13055550147/);
 assert(!xml.includes('javascript:'));
 assert.throws(()=>v3.dialXml({phone:'123',from:'+13055550198',statusUrl:'https://example.com/status'}));
});
test('signed webhook fails closed on forged signatures or origins',()=>{
 const f=v3.verifyTwilioForm({originalUrl:'/api/v6606/crm/call-command/twiml',headers:{'x-twilio-signature':'wrong','content-type':'application/x-www-form-urlencoded'},body:{AttemptId:'x'}},
 {authToken:'fake',origins:['https://app.example.com'],validateRequest:()=>false});
 assert.equal(f,false);
});
test('account call credentials never leak from preflight alone',()=>{
 const r=v3.evaluate({account,user:actor,tenantId:7,cert,providerReady:true,loggingReady:true,enabled:true,now:when});
 assert.equal(r.token,undefined);assert.equal(r.callSid,undefined);
});

test('configured human-click calling is operational by default; explicit stop still wins',()=>{
 const cfg={SBC_PUBLIC_URL:'https://sbc.example',TWILIO_ACCOUNT_SID:'AC'+'1'.repeat(32),
 TWILIO_API_KEY_SID:'SK'+'2'.repeat(32),TWILIO_API_KEY_SECRET:randomBytes(24).toString('hex'),
 SBC_CALL_COMMAND_TWIML_APP_SID:'AP'+'3'.repeat(32),TWILIO_PHONE_NUMBER:'+13055550199',
 TWILIO_AUTH_TOKEN:randomBytes(24).toString('hex')};
 const ready=v3.settings(cfg);
 assert.equal(ready.configured,true);
 assert.equal(ready.enabled,true,'configured calling should not silently remain off');
 assert.equal(ready.activationState,'CONFIGURED');
 assert.equal(v3.settings({...cfg,SBC_CALL_COMMAND_V3_ENABLED:'0'}).enabled,false);
 assert.equal(v3.settings({...cfg,SBC_CALL_COMMAND_V3_ENABLED:'0'}).activationState,'PAUSED_BY_OWNER');
 assert.equal(v3.settings({...cfg,SBC_CALL_COMMAND_V3_ENABLED:'1'}).enabled,true);
 assert.equal(v3.settings({...cfg,SBC_CALL_COMMAND_V3_ENABLED:'typo'}).enabled,false);
 assert.equal(v3.settings({...cfg,SBC_CALL_COMMAND_V3_ENABLED:'typo'}).activationState,'INVALID_SETTING');
 const missing=v3.settings({...cfg,SBC_CALL_COMMAND_TWIML_APP_SID:''});
 assert.equal(missing.enabled,false);
 assert.equal(missing.activationState,'PROVIDER_SETUP_REQUIRED');
 assert(missing.missingSettings.includes('SBC_CALL_COMMAND_TWIML_APP_SID'));
 assert.equal(v3.settings({...cfg,TWILIO_TWIML_APP_SID:cfg.SBC_CALL_COMMAND_TWIML_APP_SID,SBC_CALL_COMMAND_TWIML_APP_SID:''}).enabled,false,'never fall back to legacy owner TwiML app');
});

test('call console translates backend gates into staff actions',()=>{
 const ui=require('../public/sbc-call-command-live-v3.js');
 assert.equal(ui.readableReason('ACADEMY_CERTIFICATION_REQUIRED'),'Complete Academy 360 certification before calling.');
 assert.match(ui.readableReason('SPANISH_HANDOFF_REQUIRED'),/Spanish Call Station/);
 assert.equal(ui.readableReason('SPANISH_CALLBACK_NOT_DUE'),'This Spanish callback is scheduled for a later time.');
 assert.match(ui.statusText({ok:true,liveCallAvailable:false,reasons:['PHONE_INVALID']}),/Enter a valid business phone number/);
 assert.doesNotMatch(ui.statusText({ok:true,liveCallAvailable:true}),/approv|verif/i);
 assert.match(ui.statusText({ok:true,liveCallAvailable:false,reasons:['OPT_OUT_LOOKUP_UNAVAILABLE']}),/opt-out list/);
 assert.match(ui.render({account,role:'account_manager',manual:true}),/Retry check/);
});

test('call console is a focused four-step workflow with safe shortcuts',()=>{
 const ui=require('../public/sbc-call-command-live-v3.js');
 const html=ui.render({account:{id:'cust-1',businessName:'Miami Test Shop',phone:'+13055550147'},role:'account_manager',lang:'en'});
 assert.match(html,/FOCUS MODE/);
 assert.match(html,/Miami Test Shop/);
 assert.match(html,/1 · Call/);
 assert.match(html,/4 · Save outcome/);
 assert.match(html,/Alt\+C/);
 assert.match(html,/Live call in progress/);
});


test('call authorization cannot override closed, archived or duplicate account restrictions',()=>{
 const opt={account,user:actor,tenantId:7,cert,providerReady:true,loggingReady:true,enabled:true,now:when};
 for(const status of ['Archived','Duplicate','Closed','Invalid Number','Blocked','Suppressed','Opt-out']){
  const row={...account,status};
  assert.equal(v3.isSuppressed(row),true,status);
  assert.equal(v3.evaluate({...opt,account:row}).allowed,false,status);
 }
});

test('call console distinguishes system configuration from contact review and hides setup keys from staff',()=>{
 const ui=require('../public/sbc-call-command-live-v3.js');
 const payload={ok:true,liveCallAvailable:false,reasons:['PHONE_INVALID','PHONE_NOT_VERIFIED','DNC_SCREENING_REQUIRED','OUTREACH_AUTHORIZATION_REQUIRED','CALLING_BASIS_UNVERIFIED','PROSPECT_TIME_ZONE_UNVERIFIED','VOICE_PROVIDER_NOT_READY','CALL_COMMAND_NOT_ENABLED'],activationState:'PROVIDER_SETUP_REQUIRED',missingSettings:['TWILIO_API_KEY_SID','SBC_CALL_COMMAND_TWIML_APP_SID']};
 const owner=ui.statusText(payload,'owner'),staff=ui.statusText(payload,'account_manager');
 assert.match(owner,/TWILIO_API_KEY_SID/);assert.match(owner,/SBC_CALL_COMMAND_TWIML_APP_SID/);
 assert.match(owner,/Contact review/);assert.match(staff,/Owner action/);
 assert.doesNotMatch(staff,/TWILIO_API_KEY_SID|SBC_CALL_COMMAND_TWIML_APP_SID/);
 assert.doesNotMatch(owner,/\.\./);assert.doesNotMatch(staff,/\.\./);
 assert.match(ui.statusText({ok:true,liveCallAvailable:false,reasons:['CALL_COMMAND_NOT_ENABLED'],activationState:'PAUSED_BY_OWNER'},'owner'),/paused by owner/i);
});

test('owner system snapshot fails closed and never returns credentials or grants calling',()=>{
 const cfg=v3.settings({SBC_PUBLIC_URL:'https://sbc.example',TWILIO_ACCOUNT_SID:'AC'+'1'.repeat(32),TWILIO_API_KEY_SID:'SK'+'2'.repeat(32),TWILIO_API_KEY_SECRET:'test-secret',SBC_CALL_COMMAND_TWIML_APP_SID:'AP'+'3'.repeat(32),TWILIO_PHONE_NUMBER:'+13055550199',TWILIO_AUTH_TOKEN:'test-token'});
 const ready=v3.systemReadiness({cfg,databaseReady:true,sdkReady:true,loggingReady:true});
 assert.equal(ready.status,'CONFIGURATION_READY');assert.equal(ready.liveProviderVerified,false);assert.equal(ready.callingAuthorized,false);
 assert.doesNotMatch(JSON.stringify(ready),/test-secret|test-token|13055550199|AC1{32}/);
 const blocked=v3.systemReadiness({cfg,databaseReady:true,sdkReady:false,loggingReady:false});
 assert.equal(blocked.status,'BLOCKED');assert.deepEqual(blocked.holds,['VOICE_SDK_UNAVAILABLE','CALL_LOG_NOT_READY']);
 const missing=v3.systemReadiness({cfg:v3.settings({}),databaseReady:false,sdkReady:true,loggingReady:false});
 assert.equal(missing.status,'BLOCKED');assert.ok(missing.missingSettings.includes('TWILIO_ACCOUNT_SID'));assert.ok(missing.holds.includes('MYSQL_UNAVAILABLE'));
});

test('dedicated vault application works without another environment slot, never aliases legacy',async()=>{
 const env={SBC_PUBLIC_URL:'https://sbc.example',TWILIO_ACCOUNT_SID:'AC'+'1'.repeat(32),
 TWILIO_API_KEY_SID:'SK'+'2'.repeat(32),TWILIO_API_KEY_SECRET:'test-key',
 TWILIO_PHONE_NUMBER:'+13055550199',TWILIO_AUTH_TOKEN:'test-token',
 TWILIO_TWIML_APP_SID:'AP'+'4'.repeat(32)};
 const dedicated='AP'+'3'.repeat(32);
 const cfg=await v3.runtimeSettings(()=>Promise.resolve(dedicated),env);
 assert.equal(cfg.appSid,dedicated);assert.equal(cfg.configured,true);
 assert.equal((await v3.runtimeSettings(()=>Promise.resolve(env.TWILIO_TWIML_APP_SID),env)).configured,false);
 assert.equal((await v3.runtimeSettings(()=>Promise.reject(Error('database unavailable')),env)).configured,false);
 assert.equal((await v3.runtimeSettings(()=>Promise.resolve('invalid'),env)).configured,false);
 assert.equal((await v3.runtimeSettings(()=>Promise.resolve(dedicated),{...env,SBC_CALL_COMMAND_V3_ENABLED:'0'})).enabled,false);
 assert.equal((await v3.runtimeSettings(()=>Promise.resolve(dedicated),{...env,SBC_CALL_COMMAND_TWIML_APP_SID:'invalid'})).configured,false);
 assert.equal((await v3.runtimeSettings(()=>{throw Error('should not consult vault')},{...env,SBC_CALL_COMMAND_TWIML_APP_SID:'AP'+'5'.repeat(32)})).appSid,'AP'+'5'.repeat(32));
});
test('owner provider setup control is not rendered for staff',()=>{
 const ui=require('../public/sbc-call-command-live-v3.js');
 const account={id:'cust-1',businessName:'Test',phone:'+13055550147'};
 assert.match(ui.render({account,role:'owner',lang:'en'}),/sbcCcV3ProviderSetup/);
 assert.doesNotMatch(ui.render({account,role:'account_manager',lang:'en'}),/sbcCcV3ProviderSetup/);
});
test('provider application setup is bound to the exact dedicated webhook and account',async()=>{
 const cfg=v3.settings({SBC_PUBLIC_URL:'https://sbc.example',TWILIO_ACCOUNT_SID:'AC'+'1'.repeat(32),TWILIO_API_KEY_SID:'SK'+'2'.repeat(32),TWILIO_API_KEY_SECRET:'key',TWILIO_PHONE_NUMBER:'+13055550199',TWILIO_AUTH_TOKEN:'token'});
 const dedicated={sid:'AP'+'3'.repeat(32),account_sid:cfg.accountSid,friendly_name:'SBC Call Command V3',voice_url:cfg.origin+'/api/v6606/crm/call-command/twiml',voice_method:'POST',voice_caller_id_lookup:false,public_application_connect_enabled:false};
 const calls=[];
 const request=async(url,options)=>{calls.push({url,method:options.method});return {ok:true,json:async()=>({applications:[dedicated],next_page_uri:null})}};
 assert.equal(await v3.ensureDedicatedApp(cfg,{request}),dedicated.sid);
 assert.equal(calls.length,1);assert.equal(calls[0].method,'GET');
 await assert.rejects(v3.ensureDedicatedApp(cfg,{request:async()=>({ok:true,json:async()=>({applications:[{...dedicated,voice_url:'https://sbc.example/api/voice/twiml'}],next_page_uri:null})})}),/PROVIDER_APP_CONFLICT/);
 const createCalls=[];
 assert.equal(await v3.ensureDedicatedApp(cfg,{request:async(url,options)=>{createCalls.push(options);return {ok:true,json:async()=>options.method==='GET'?{applications:[],next_page_uri:null}:dedicated}}}),dedicated.sid);
 assert.equal(createCalls.length,2);assert.equal(createCalls[1].method,'POST');
 assert.equal(new URLSearchParams(createCalls[1].body).get('VoiceUrl'),dedicated.voice_url);
 await assert.rejects(v3.ensureDedicatedApp(cfg,{legacySid:dedicated.sid,request}),/PROVIDER_APP_CONFLICT/);
});

test('local microphone check releases every audio track without placing or recording a call',async()=>{
 const ui=require('../public/sbc-call-command-live-v3.js');
 let stopped=0,requests=0;
 const mic={getUserMedia:async options=>{requests++;assert.deepEqual(options,{audio:true,video:false});return {getAudioTracks:()=>[{readyState:'live',enabled:true}],getTracks:()=>[{stop:()=>stopped++},{stop:()=>stopped++}]}}};
 assert.equal(await ui.checkMicrophone(mic),true);
 assert.equal(requests,1);assert.equal(stopped,2);
 await assert.rejects(ui.checkMicrophone({getUserMedia:async()=>{throw Object.assign(Error('denied'),{name:'NotAllowedError'})}}),/Microphone permission denied/);
 await assert.rejects(ui.checkMicrophone(null),/Microphone access unavailable/);
 let ended=0;
 await assert.rejects(ui.checkMicrophone({getUserMedia:async()=>({getAudioTracks:()=>[],getTracks:()=>[{stop:()=>ended++}]})}),/No active microphone/);
 assert.equal(ended,1);
 for(const role of ['owner','account_manager']){
  const html=ui.render({account:{id:'x',phone:'+13055550147'},role,lang:'en'});
  assert.match(html,/sbcCcV3AudioCheck/);
  assert.match(html,/No call is placed/);
 }
});

test('provider setup classifies transport, credential and response failures without exposing secret detail',async()=>{
 const cfg=v3.settings({SBC_PUBLIC_URL:'https://sbc.example',TWILIO_ACCOUNT_SID:'AC'+'1'.repeat(32),TWILIO_API_KEY_SID:'SK'+'2'.repeat(32),TWILIO_API_KEY_SECRET:'key',TWILIO_PHONE_NUMBER:'+13055550199',TWILIO_AUTH_TOKEN:'token'});
 const cases=[
  [async()=>{throw Error('private network detail')},'PROVIDER_APP_NETWORK_UNAVAILABLE'],
  [async()=>({ok:false,status:401}),'PROVIDER_APP_AUTH_REJECTED'],
  [async()=>({ok:false,status:403}),'PROVIDER_APP_AUTH_REJECTED'],
  [async()=>({ok:false,status:429}),'PROVIDER_APP_RATE_LIMITED'],
  [async()=>({ok:true,json:async()=>{throw Error('private response body')}}),'PROVIDER_APP_RESPONSE_INVALID']
 ];
 for(const [request,code] of cases)await assert.rejects(v3.ensureDedicatedApp(cfg,{request}),e=>e.message===code);
});

test('delegated verification remains bound to the current assigned manager',()=>{
 const delegated={...cert,verificationRole:'account_manager',verifiedBy:actor.id,assignedManagerId:actor.id};
 assert.equal(v3.authorizationRecord([delegated],account,when)?.verifiedBy,actor.id);
 assert.equal(v3.authorizationRecord([delegated],{...account,assigned_to:'other-manager'},when),null);
 assert.equal(v3.authorizationRecord([{...delegated,verifiedBy:'other-manager'}],account,when),null);
 const ui=require('../public/sbc-call-command-live-v3.js');
 const gate=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 assert.doesNotMatch(ui.render({account,role:'account_manager',lang:'en'}),/sbcCcV3OwnerForm/);
 assert.doesNotMatch(ui.render({account,role:'account_manager',lang:'en',manual:true}),/sbcCcV3OwnerForm/);
 assert.equal(gate.allowed('POST','/api/v6606/crm/account-portfolios/cust-1/call-verification'),true);
 assert.equal(gate.allowed('POST','/api/v6606/crm/account-portfolios/cust-1/call-revoke'),false);
 assert.equal(gate.allowed('POST','/api/v6606/crm/call-command/manual/authorization'),false);
});

// Run database compatibility and fail-closed policy cases in the existing V3 CI gate.
require('./sbc-voice-dial-policy-compat.test.cjs');

test('assigned account console and keypad enable Call Now without approval UI and release unused attempts on SDK failure',async()=>{
 const {JSDOM}=require('jsdom'),fs=require('node:fs'),path=require('node:path');
 const read=name=>fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
 const html=read('sbc-account-manager-v1.html');
 assert.doesNotMatch(html,/sbcAmManualRequest|Request alternate-number verification/);
 const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://sbc.test/sbc-account-manager-v1.html'});
 const w=dom.window,byId=id=>w.document.getElementById(id),requests=[];
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 try{
  Object.defineProperty(w,'isSecureContext',{value:true});
  Object.defineProperty(w.navigator,'mediaDevices',{value:{getUserMedia:async()=>({getAudioTracks:()=>[{readyState:'live',enabled:true}],getTracks:()=>[]})}});
  w.fetch=async(url,opts)=>{
   requests.push({url,body:opts.body?JSON.parse(opts.body):{}});
   return {ok:true,json:async()=>({ok:true,liveCallAvailable:true,attemptId:'ccv3_'+'b'.repeat(32),token:'offline'})};
  };
  let connects=0;
  w.Twilio={Device:class{constructor(_token,opts){assert.equal(opts.maxCallSignalingTimeoutMs,30000);assert.equal(opts.enableImprovedSignalingErrorPrecision,true);} on(){} destroy(){} async connect({params}){
   assert.equal(params.AttemptId,'ccv3_'+'b'.repeat(32));connects++;throw Error('offline device');
  }}};
  for(const file of ['sbc-call-command-live-v3.js','sbc-call-command-v1.js'])w.eval(read(file));
  const a={id:'cust-1',phone:'+1 786-555-0147',status:'Lead',businessName:'Fixture Shop'};
  byId('accountDetail').hidden=false;
  w.SBCCallCommand.open({account:a,accounts:[a],role:'account_manager',onNext(){}});
  await tick();
  assert.match(byId('sbcCallCommandLiveV3').textContent,/ASSIGNED ACCOUNT CALLING/);
  assert.equal(byId('sbcCcV3Call').disabled,false);
  assert.equal(connects,0);
  byId('sbcCcV3Call').click();await tick();
  assert.equal(connects,1);
  assert.ok(requests[0].url.endsWith('/cust-1/call-readiness'));
  assert.ok(requests[1].url.endsWith('/cust-1/call-start'));
  assert.equal(requests[1].body.expectedPhone,a.phone);
  assert.ok(requests[2].url.endsWith('/cancel-prepared'));
  assert.equal(requests[2].body.requestId,requests[1].body.requestId);
  assert.equal(w.SBCCallCommandLiveV3.isBusy(),false);
  assert.match(byId('sbcCcV3Status').textContent,/offline device/);
  w.SBCCallCommandLiveV3.openManual({phone:'+13055550130',role:'account_manager'});
  await tick();
  assert.equal(byId('sbcCcV3Call').disabled,false);
  assert.ok(requests.at(-1).url.endsWith('/manual/readiness'));
  byId('sbcCcV3Call').click();await tick();
  assert.equal(connects,2);
  assert.equal(requests.find(r=>r.url.endsWith('/manual/start')).body.phone,'+13055550130');
  assert.equal(requests.some(r=>/verification|authorization/.test(r.url)),false);
 }finally{dom.window.close();}
});

test('accepted delegated callback uses a bounded grant without bypassing voice gates or account ownership',()=>{
 const t=new Date('2026-11-19T16:00:00Z'),date='2026-11-19',brief={date,time:'11:00',timeZone:'America/New_York'},delegate={id:'manager-2',role:'account_manager',tenantId:7,active:true},staff=[actor,delegate];
 const work={state:'DELEGATE_ACCEPTED',actorId:delegate.id,managerId:actor.id,delegateId:delegate.id,delegationId:'grant-a',commitmentId:'commit-a',date,time:'11:00'};
 const row={...account,follow_up:date,account_notes_json:[{source:'CALLBACK_COVERAGE_360',callbackWork:work},{id:'commit-a',followUp:date,outcome:'FOLLOW_UP_REQUESTED',callbackBrief:brief}]};
 const opts={account:row,user:delegate,tenantId:7,staff,providerReady:true,loggingReady:true,enabled:true,now:t,prospectTimeZone:'America/New_York'};
 const grant=v3.delegatedCallGrant(delegate,row,7,staff,+t);assert(grant);assert.equal(v3.evaluate(opts).allowed,true);assert.equal(v3.validateActor(delegate,row,7,staff),false,'no full account access');
 assert.notEqual(v3.callBinding(row,grant),v3.callBinding(row));
 assert.equal(v3.evaluate({...opts,now:new Date('2026-11-19T18:00:00Z')}).allowed,false);
 assert.equal(v3.evaluate({...opts,suppressed:true}).allowed,false);
 assert.equal(v3.evaluate({...opts,enabled:false}).allowed,false);
 assert.equal(v3.evaluate({...opts,revoked:true}).allowed,false);
 assert.equal(v3.evaluate({...opts,staff:[actor,{...delegate,active:false}]}).allowed,false);
 assert.equal(v3.evaluate({...opts,account:{...row,follow_up:'2026-11-20'}}).allowed,false);
 assert.equal(v3.evaluate({...opts,account:{...row,account_notes_json:[{source:'CALLBACK_COVERAGE_360',callbackWork:{...work,state:'DELEGATE_REVOKED'}},...row.account_notes_json]}}).allowed,false);
});
test('fresh outbound token spans an ordinary sales call without widening one-use authorization',()=>{
 const twilio=require('twilio');
 const cfg={configured:true,accountSid:'AC'+'1'.repeat(32),apiKeySid:'SK'+'2'.repeat(32),apiKeySecret:'test-only',appSid:'AP'+'3'.repeat(32)};
 const identity=v3.identityFor(7,'sbc-test-manager');
 const token=v3.voiceToken(cfg,identity,twilio);
 assert.throws(()=>v3.voiceToken(cfg,'sbc-test-manager',twilio),/VOICE_IDENTITY_INVALID/);
 const claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'));
 assert.equal(claims.exp-claims.iat,3600);
 assert.equal(v3.VOICE_TOKEN_TTL_SECONDS,3600);
 assert.equal(claims.grants.identity,identity);
 assert.equal(claims.grants.voice.outgoing.application_sid,cfg.appSid);
 assert.notEqual(claims.grants.voice.incoming?.allow,true);
 const routes=require('node:fs').readFileSync(require('node:path').join(__dirname,'../routes/sbc-call-command-live-v3.cjs'),'utf8');
 assert.equal((routes.match(/expiresIn:V3\.VOICE_TOKEN_TTL_SECONDS/g)||[]).length,2);
});

test('interactive CRM and AM manual calling do not block on local time or unknown-zone fallback',()=>{
 const afternoon=new Date('2026-12-18T18:37:00Z');
 const opts={account,user:actor,tenantId:7,providerReady:true,loggingReady:true,enabled:true,now:afternoon};
 for(const [number,location] of [
  ['+15125550100',{region:'Texas'}],['+15125550100',{city:'Austin, TX'}],
  ['+13105550100',{address:'100 Main St, Los Angeles, CA 90001'}],
  ['+14155550100',{state:'CA'}],['+13055550100',{region:'FL'}],
  ['+14065550100',{state:'Montana'}]
 ]){
  const zones=v3.prospectTimeZones(number,location);
  assert.ok(zones.length,JSON.stringify(location));
  assert.equal(v3.evaluate({...opts,prospectTimeZone:zones}).allowed,true,JSON.stringify(location));
 }
 const early=new Date('2026-12-18T15:00:00Z');
 const ca=v3.prospectTimeZones('+13105550100',{region:'CA'});
 const tx=v3.prospectTimeZones('+15125550100',{region:'TX'});
 const hi=v3.prospectTimeZones('+18085550100',{region:'HI'});
 for(const now of [early,afternoon,new Date('2026-12-19T02:00:00Z')]){
  for(const prospectTimeZone of [ca,tx,hi,[],undefined,'Invalid/Zone']){
   const result=v3.evaluate({...opts,now,prospectTimeZone});
   assert.equal(result.allowed,true,JSON.stringify({now,prospectTimeZone,reasons:result.reasons}));
   assert.ok(!result.reasons.includes('OUTSIDE_CALL_WINDOW'));
  }
 }
 assert.equal(v3.evaluate({...opts,now:early,prospectTimeZone:[],suppressed:true}).allowed,false);
 assert.equal(v3.evaluate({...opts,now:early,prospectTimeZone:[],revoked:true}).allowed,false);
 assert.equal(v3.evaluate({...opts,prospectTimeZone:ca,suppressed:true}).allowed,false);
 assert.equal(v3.evaluate({...opts,prospectTimeZone:ca,revoked:true}).allowed,false);
 assert.deepEqual(v3.prospectTimeZones('+15125550100',{region:'TX',prospectTimeZone:'America/Chicago'}),['America/Chicago']);
 assert.deepEqual(v3.prospectTimeZones('+15125550100',{country:'CA',region:'CA'}),[]);
});

test('31005 displays transport loss; precise auth codes remain visible',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const source=fs.readFileSync(path.join(__dirname,'../public/sbc-call-command-live-v3.js'),'utf8');
 const anchor='statusText,readableReason,checkMicrophone});';assert.ok(source.includes(anchor));
 const ctx={module:{exports:{}}};vm.runInNewContext(source.replace(anchor,'statusText,readableReason,checkMicrophone,voiceErrorMessage});'),ctx);
 const ui=ctx.module.exports;
 assert.match(ui.voiceErrorMessage({code:31005,message:'Connection error'}),/31005.*signaling.*retry manually/i);
 assert.match(ui.voiceErrorMessage({twilioError:{code:31205}}),/31205.*fresh access token/i);
 assert.match(ui.voiceErrorMessage(Error('offline device')),/offline device/);
});
