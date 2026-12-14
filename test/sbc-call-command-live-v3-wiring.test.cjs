'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');

test('production server mounts the bounded Account Manager Twilio V3 routes with authoritative context',()=>{
 const code=src('server.js');
 // Split this asserted source string so the static dependency inventory does not
 // mistake test fixture text for a module import relative to /test.
 const marker='require('+"\'./routes/sbc-call-command-live-v3.cjs\').register(app,{";
 assert(code.includes(marker),'AM Call Command V3 was implemented but never mounted in server.js');
 const mount=code.indexOf(marker),end=code.indexOf('});',mount);
 assert(mount>=0&&end>mount);
 const init=code.slice(mount,end);
 assert.match(init,/auth,/,'route must use standard authenticated session');
 assert.match(init,/mysqlPool/,'route must use authoritative MySQL');
 assert.match(init,/recoveryRequired/,'route must refuse recovery-locked writes');
 assert.match(init,/SBC_AM_ACADEMY_GATES\.hasCurrentClearance/,'route must require current Academy clearance for employee calls');
 assert.match(code,/await SBC_AM_ACADEMY_GATES\.hasCurrentClearance\(db,u\.id,mysqlPool\)/,'authenticated workspace must use the same live authority');
});
test('Account Manager access permits only dedicated per-account calling endpoints, not owner voice token',()=>{
 const gate=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 for(const route of ['/api/v6606/crm/account-portfolios/acc_1/call-readiness',
 '/api/v6606/crm/account-portfolios/acc_1/call-history'])
 assert(gate.allowed('GET',route),route);
 assert(gate.allowed('POST','/api/v6606/crm/account-portfolios/acc_1/call-start'));
 for(const [verb,route] of [['GET','/api/voice/token'],['POST','/api/voice/log'],['POST','/api/v6606/crm/account-portfolios/acc_1/call-authorization'],
 ['POST','/api/v6606/crm/account-portfolios/acc_1/call-revoke'],['POST','/api/v6606/crm/call-command/provider-setup']])
 assert(!gate.allowed(verb,route),'privileged route must remain denied: '+route);
});
test('dedicated Twilio V3 preserves emergency stop, signed one-use permit and owner attestation',()=>{
 const route=src('routes/sbc-call-command-live-v3.cjs'),adapter=src('enterprise/sbc-call-command-live-v3.cjs');
 assert.match(adapter,/flag==='0'\?'PAUSED_BY_OWNER'/);
 assert.match(route,/!cfg.enabled\|\|!cfg.configured/);
 assert.match(route,/!signed\(req,cfg\)/);
 assert.match(route,/CALL_PERMISSION_CHANGED/);
 assert.match(route,/ACCOUNT_NOT_ASSIGNED/);
 assert.match(route,/ANOTHER_CALL_SESSION_ACTIVE/);
 assert.match(route,/AUTHORIZED|CALL_AUTHORIZATION_EVIDENCE_REQUIRED/);
});

test('provider setup uses owner-only writer, tenant-pinned encrypted vault and separate legacy credential',()=>{
 const route=src('routes/sbc-call-command-live-v3.cjs'),server=src('server.js');
 const start=route.indexOf("app.post(WEB+'/provider-setup'"),end=route.indexOf('// Owner-only system check',start);
 assert(start>=0&&end>start);const setup=route.slice(start,end);
 assert.match(setup,/req.user\?\.role!=='owner'/);
 assert.match(setup,/selectedContext\(req,res,getContext,true\)/);
 assert.match(setup,/x.tenant!==x.ctx.callCommandSetupTenant/);
 assert.match(setup,/req.body\?\.confirm!==true/);
 assert.match(setup,/sbc-call-command-v3-app-setup/);
 assert.match(setup,/readCallCommandAppSid\(conn\)!==sid/);
 assert.match(setup,/liveProviderVerified:false,callingAuthorized:false/);
 assert.doesNotMatch(setup,/voiceToken\(|dialXml\(/);
 assert.match(server,/callCommandSetupTenant:TENANT_DEFAULT_ID/);
 assert.match(server,/vaultSecret\('SBC_CALL_COMMAND_TWIML_APP_SID',TENANT_DEFAULT_ID/);
 assert.match(server,/vaultSecret\('TWILIO_TWIML_APP_SID',TENANT_DEFAULT_ID/);
 assert.match(server,/'SBC_CALL_COMMAND_TWIML_APP_SID',encryptVault\(sid\)/);
 assert.equal(src('public/sbc-call-command-live-v3.js'),src('browser_public/sbc-call-command-live-v3.js'));
});

test('owner provider setup classifies database, vault and audit exceptions without raw error text',async()=>{
 const vm=require('node:vm'),route=src('routes/sbc-call-command-live-v3.cjs');
 const start=route.indexOf("app.post(WEB+'/provider-setup'"),end=route.indexOf('// Owner-only system check',start);
 const fixtureDetail='private diagnostic detail';let handler,stage='',stored='';
 const ctx={callCommandSetupTenant:1,recoveryRequired:()=>false,readCallCommandAppSid:async()=>{if(stage==='read')throw Error(fixtureDetail);return stored;},readLegacyCallAppSid:async()=>{if(stage==='legacy')throw Error(fixtureDetail);return '';},saveCallCommandAppSid:async(_conn,sid)=>{if(stage==='write')throw Error(fixtureDetail);stored=sid;}};
 const conn={query:async()=>{if(stage==='audit')throw Error(fixtureDetail);return [{affectedRows:1}]}};
 const env={app:{post(_p,_a,fn){handler=fn}},WEB:'/api/v6606/crm/call-command',auth(){},selectedContext:()=>({tenant:1,ctx}),getContext:()=>ctx,process:{env:{}},V3:{settings:()=>({origin:'https://sbc.example'}),ensureDedicatedApp:async()=>{if(stage==='network')throw Error('PROVIDER_APP_NETWORK_UNAVAILABLE');return 'AP'+'1'.repeat(32)}},transaction:async(_pool,fn)=>{if(stage==='transaction')throw Error(fixtureDetail);const v=await fn(conn);if(stage==='commit')throw Error(fixtureDetail);return v;},appendActivitySql:()=>'',randomUUID:()=> 'test',stamp:()=>'',fail:(res,status,code)=>res.status(status).json({ok:false,code})};
 vm.runInNewContext(route.slice(start,end),env);
 async function run(failure){stage=failure;stored='';const res={statusCode:200,setHeader(){},status(n){this.statusCode=n;return this},json(b){this.body=b;return this}};await handler({user:{id:'owner',role:'owner'},body:{confirm:true,webhookUrl:'https://sbc.example/api/v6606/crm/call-command/twiml'}},res);return res;}
 for(const [failure,code] of Object.entries({transaction:'PROVIDER_DATABASE_TRANSACTION_UNAVAILABLE',read:'PROVIDER_VAULT_READ_UNAVAILABLE',legacy:'PROVIDER_LEGACY_VAULT_READ_UNAVAILABLE',network:'PROVIDER_APP_NETWORK_UNAVAILABLE',write:'PROVIDER_VAULT_WRITE_UNCONFIRMED',audit:'PROVIDER_SETUP_AUDIT_UNCONFIRMED',commit:'PROVIDER_DATABASE_COMMIT_UNCONFIRMED'})){
  const r=await run(failure);assert.equal(r.statusCode,503);assert.equal(r.body.code,code);assert(!JSON.stringify(r.body).includes(fixtureDetail));
 }
 const r=await run('');assert.equal(r.body.durable,true);assert.equal(r.body.callingAuthorized,false);assert.equal(r.body.liveProviderVerified,false);
});
