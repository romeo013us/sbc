'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const registerCRM = require('../routes/crm');
const {runWithTenantContext} = require('../enterprise/tenant-context.cjs');
// This test covers the default CRM mount. Optional account-social routes have their own contract.
delete process.env.SBC_ACCOUNT_SOCIAL_V1;
const root = path.resolve(__dirname, '..');
const routeSource = fs.readFileSync(path.join(root, 'routes/crm.js'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'public/app.js'), 'utf8');
const legacyV9 = fs.readFileSync(path.join(root, 'public/v9.js'), 'utf8');
const expected = [
  'GET /api/owner/renewals/overview',
  'GET /api/owner/crm/missing-phone-cleanup',
  'POST /api/owner/crm/missing-phone-cleanup',
  'POST /api/owner/renewals/enroll',
  'POST /api/owner/renewals/contact',
  'GET /api/owner/design-briefs/migrate',
  'POST /api/owner/design-briefs/migrate',
  'POST /api/sbc/design-briefs',
  'GET /api/sbc/design-briefs/customer/:customerId',
  'POST /api/sbc/design-briefs/:id/revoke',
  'POST /api/sbc/design-briefs/:id/review',
  'GET /request/:token',
  'GET /api/sbc/design-briefs/public/:token',
  'POST /api/sbc/design-briefs/public/:token',
  'GET /api/v6606/crm/account-portfolios/mine',
  'GET /api/v6606/crm/account-portfolios/research-supply',
  'GET /api/v6606/crm/account-portfolios/:id/call-preflight',
  'GET /api/v6606/crm/account-portfolios/launch-readiness',
  'GET /api/v6606/crm/account-portfolios/allocation-preview',
  'GET /api/v6606/crm/account-portfolios/smart-batch-preview',
  'GET /api/v6606/crm/account-portfolios/website-payment-preview',
  'GET /api/v6606/crm/account-portfolios/summary',
  'GET /api/v6606/crm/account-portfolios/call-system-readiness',
  'GET /api/v6606/crm/account-portfolios/workstation-parity/:managerId',
  'GET /api/v6606/crm/account-portfolios/batch-requests',
  'POST /api/v6606/crm/account-portfolios/batch-request',
  'POST /api/v6606/crm/account-portfolios/release-worked',
  'POST /api/v6606/crm/account-portfolios/assign-batch',
  'POST /api/v6606/crm/account-portfolios/replenish',
  'POST /api/v6606/crm/account-portfolios/:id/transfer',
  'POST /api/v6606/crm/account-portfolios/:id/follow-up',
  'POST /api/v6606/crm/account-portfolios/:id/follow-up-complete',
  'POST /api/v6606/crm/account-portfolios/:id/callback-coverage',
  'POST /api/v6606/crm/account-portfolios/callback-schedule',
  'GET /api/v6606/crm/account-portfolios/followup-queue',
  'GET /api/v6606/crm/account-portfolios/:id/history',
  'POST /api/v6606/crm/account-portfolios/:id/note',
  'POST /api/v6606/crm/account-portfolios/:id/stage',
  'POST /api/v6606/crm/account-portfolios/:id/interaction',
  'GET /api/sbc/free-actions/today',
  'GET /api/account-social/v1/research/queue',
  'GET /api/account-social/v1/research/feedback',
  'GET /api/account-social/v1/research/summary',
  'GET /api/v6606/crm/account-portfolios/:id/call-readiness',
  'POST /api/v6606/crm/account-portfolios/:id/call-authorization',
  'POST /api/v6606/crm/account-portfolios/:id/call-revoke',
  'POST /api/v6606/crm/account-portfolios/:id/call-start',
  'POST /api/v6606/crm/account-portfolios/:id/call-verification',
  'POST /api/v6606/crm/call-command/cancel-prepared',
  'POST /api/v6606/crm/call-command/manual/authorization',
  'POST /api/v6606/crm/call-command/manual/history',
  'POST /api/v6606/crm/call-command/manual/readiness',
  'POST /api/v6606/crm/call-command/manual/revoke',
  'POST /api/v6606/crm/call-command/manual/start',
  'POST /api/v6606/crm/call-command/provider-setup',
  'POST /api/v6606/crm/call-command/qa/:attemptId/consent',
  'POST /api/v6606/crm/call-command/qa/:attemptId/review',
  'GET /api/v6606/crm/call-command/owner/qa',
  'GET /api/v6606/crm/call-command/owner/production-readiness',
  'POST /api/v6606/crm/call-command/twiml',
  'POST /api/v6606/crm/call-command/status',
  'GET /api/v6606/crm/account-portfolios/:id/call-history',
  'GET /api/v6606/crm/call-command/supervisor',
  'GET /api/v6606/crm/call-command/owner/daily-report',
  'GET /api/v6606/crm/call-command/owner/daily-review',
  'GET /api/v566/crm/customer-360/:id',
  'GET /api/v566/crm/customer-360-relational/:id',
  'GET /api/v6519/crm/leads',
  'GET /api/v6519/crm/leads/:id',
  'POST /api/v65110/crm/leads'
];
function mockApp() {
  const routes = [];
  return { routes, get(path, ...handlers) { routes.push({ method: 'GET', path, handlers }); }, post(path, ...handlers) { routes.push({ method: 'POST', path, handlers }); } };
}
function mockResponse() {
  return { statusCode: 200, body: null, headers: {}, status(n) { this.statusCode = n; return this; }, json(v) { this.body = v; return this; }, setHeader(k,v) { this.headers[k]=v; } };
}
function findHandler(app, method, path) {
  const route = app.routes.find(r => r.method === method && r.path === path);
  assert.ok(route, `route must register during startup: ${method} ${path}`);
  return route.handlers.at(-1);
}
async function main() {
  // All endpoints must register immediately when the module is mounted.
  const bootApp = mockApp();
  let recoveryConnections = 0;
  registerCRM(bootApp, { auth: (req,res,next)=>next(), getContext: () => ({
    db: { customers: [] },
    mysqlPool: { getConnection: async () => { recoveryConnections++; throw new Error('must not connect while locked'); } },
    recoveryRequired: () => true
  }) });
  const actual = bootApp.routes.map(r => `${r.method} ${r.path}`);
  assert.deepEqual(actual.slice().sort(), expected.slice().sort(), 'exact default CRM route set; no duplicate or unexpected mounts');

  for(const endpoint of ['batch-request','release-worked']){
    const handler=findHandler(bootApp,'POST','/api/v6606/crm/account-portfolios/'+endpoint);
    const denied=mockResponse();
    await handler({user:{id:'manager',role:'account_manager',tenantId:1},body:{}},denied);
    assert.equal(denied.statusCode,403,'batch mutation requires tenant context');
    const locked=mockResponse();
    await runWithTenantContext({tenantId:1,actorId:'manager',role:'account_manager'},()=>handler({user:{id:'manager',role:'account_manager',tenantId:1},body:{}},locked));
    assert.equal(locked.statusCode,423,'batch mutation respects recovery lock');
  }
  assert.equal(recoveryConnections,0,'denied batch mutations never connect to SQL');

  const callbackRoute=findHandler(bootApp,'POST','/api/v6606/crm/account-portfolios/:id/callback-coverage');
  const cbUnscoped=mockResponse();
  await callbackRoute({user:{id:'owner',role:'owner',tenantId:1},params:{id:'acct'}},cbUnscoped);
  assert.equal(cbUnscoped.statusCode,403,'callback mutation requires tenant context');
  const cbLocked=mockResponse();
  await runWithTenantContext({tenantId:1,actorId:'manager',role:'account_manager'},()=>callbackRoute({user:{id:'manager',role:'account_manager',tenantId:1},params:{id:'acct'}},cbLocked));
  assert.equal(cbLocked.statusCode,423,'callback mutation respects recovery lock');
  assert.equal(recoveryConnections,0,'denied callback never connects to SQL');

  const allocationRoute=findHandler(bootApp,'GET','/api/v6606/crm/account-portfolios/allocation-preview');
  const noTenant=mockResponse();
  await allocationRoute({user:{role:'owner',tenantId:1},query:{}},noTenant);
  assert.equal(noTenant.statusCode,403,'allocation requires authenticated tenant context');
  const staffDenied=mockResponse();
  await runWithTenantContext({tenantId:1,actorId:'manager',role:'account_manager'},()=>allocationRoute({user:{role:'account_manager',tenantId:1},query:{}},staffDenied));
  assert.equal(staffDenied.statusCode,403,'allocation preview is owner only');
  assert.equal(recoveryConnections,0,'unauthorized preview must never connect to SQL');

  // New route inventory remains exact; verify tenant and role checks before any SQL.
  for(const name of ['smart-batch-preview','website-payment-preview']){
    const handler=findHandler(bootApp,'GET','/api/v6606/crm/account-portfolios/'+name);
    const missing=mockResponse();
    await handler({user:{role:'owner',active:true,tenantId:1},query:{}},missing);
    assert.equal(missing.statusCode,403,'new preview requires tenant context: '+name);
  }
  const smartRoute=findHandler(bootApp,'GET','/api/v6606/crm/account-portfolios/smart-batch-preview');
  const smartDenied=mockResponse();
  await runWithTenantContext({tenantId:1,actorId:'manager',role:'account_manager'},()=>smartRoute({user:{role:'account_manager',tenantId:1},query:{}},smartDenied));
  assert.equal(smartDenied.statusCode,403,'smart-batch preview is owner only');
  assert.equal(recoveryConnections,0,'denied new previews never connect to SQL');

  const supplyRoute=findHandler(bootApp,'GET','/api/v6606/crm/account-portfolios/research-supply');
  const supplyDenied=mockResponse();
  await runWithTenantContext({tenantId:1,actorId:'manager',role:'account_manager'},()=>supplyRoute({user:{role:'account_manager',tenantId:1},query:{}},supplyDenied));
  assert.equal(supplyDenied.statusCode,403,'research supply is owner only');
  const supplyRecovery=mockResponse();
  await runWithTenantContext({tenantId:1,actorId:'owner',role:'owner'},()=>supplyRoute({user:{role:'owner',tenantId:1},query:{}},supplyRecovery));
  assert.equal(supplyRecovery.statusCode,503,'research supply holds during recovery');
  assert.equal(recoveryConnections,0,'denied or recovery-locked supply never connects to SQL');

  const reviewRoute=bootApp.routes.find(r=>r.method==='GET'&&r.path==='/api/v6606/crm/call-command/owner/daily-review');
  assert.equal(reviewRoute.handlers.length,2,'daily review must mount authentication and handler');
  const deniedReview=mockResponse();
  await runWithTenantContext({tenantId:1,actorId:'manager',role:'account_manager'},()=>reviewRoute.handlers.at(-1)({user:{role:'account_manager',active:true,tenantId:1},query:{}},deniedReview));
  assert.equal(deniedReview.statusCode,403,'daily coaching review is owner only');
  const unscopedReview=mockResponse();
  await reviewRoute.handlers.at(-1)({user:{role:'owner',active:true,tenantId:1},query:{}},unscopedReview);
  assert.equal(unscopedReview.statusCode,403,'daily review requires tenant context');
  assert.equal(recoveryConnections,0,'unauthorized daily review never reaches SQL');

  const productionOwner=findHandler(bootApp,'GET','/api/v6606/crm/call-command/owner/production-readiness');
  const productionDenied=mockResponse();
  await runWithTenantContext({tenantId:1,actorId:'manager',role:'account_manager'},()=>productionOwner({user:{role:'account_manager',active:true,tenantId:1}},productionDenied));
  assert.equal(productionDenied.statusCode,403,'production readiness is owner only');
  const productionUnscoped=mockResponse();
  await productionOwner({user:{role:'owner',active:true,tenantId:1}},productionUnscoped);
  assert.equal(productionUnscoped.statusCode,403,'production readiness requires tenant scope');
  assert.equal(recoveryConnections,0,'denied production readiness cannot reach SQL');
  const qaOwner=findHandler(bootApp,'GET','/api/v6606/crm/call-command/owner/qa');
  const qaDenied=mockResponse();
  await runWithTenantContext({tenantId:1,actorId:'manager',role:'account_manager'},()=>qaOwner({user:{role:'account_manager',active:true,tenantId:1}},qaDenied));
  assert.equal(qaDenied.statusCode,403,'QA evidence is owner only');
  const qaConsent=findHandler(bootApp,'POST','/api/v6606/crm/call-command/qa/:attemptId/consent');
  const qaLocked=mockResponse();
  await runWithTenantContext({tenantId:1,actorId:'manager',role:'account_manager'},()=>qaConsent({user:{role:'account_manager',active:true,tenantId:1},params:{attemptId:'ccv3_'+'a'.repeat(32)},body:{action:'consent'}},qaLocked));
  assert.equal(qaLocked.statusCode,423,'consent writes blocked during recovery');
  assert.equal(recoveryConnections,0,'unauthorized or locked QA never reaches SQL');

  // Dedicated provider setup is an explicit owner-only write, not a public
  // webhook or staff operation. Keep the exact route inventory strict.
  const setupRoute = bootApp.routes.find(r => r.method === 'POST' && r.path === '/api/v6606/crm/call-command/provider-setup');
  assert.equal(setupRoute.handlers.length, 2, 'setup must mount authentication and handler');
  const setup = setupRoute.handlers.at(-1);
  const deniedSetup = mockResponse();
  await runWithTenantContext({tenantId:1,actorId:'manager',role:'account_manager'},()=>setup({user:{role:'account_manager',active:true,tenantId:1},body:{confirm:true}},deniedSetup));
  assert.equal(deniedSetup.statusCode,403,'provider setup is owner only');
  const unscopedSetup = mockResponse();
  await setup({user:{role:'owner',active:true,tenantId:1},body:{confirm:true}},unscopedSetup);
  assert.equal(unscopedSetup.statusCode,403,'provider setup requires authenticated tenant context');
  const lockedSetup = mockResponse();
  await runWithTenantContext({tenantId:1,actorId:'owner',role:'owner'},()=>setup({user:{role:'owner',active:true,tenantId:1},body:{confirm:true}},lockedSetup));
  assert.equal(lockedSetup.statusCode,423,'provider setup must reject recovery-locked writes');
  assert.equal(recoveryConnections,0,'denied provider setup must never reach SQL');

  // The new supervisor mount is read-only and rejects staff before SQL.
  const supervisorRoute=findHandler(bootApp,'GET','/api/v6606/crm/call-command/supervisor');
  const deniedSupervisor=mockResponse();
  await runWithTenantContext({tenantId:1,actorId:'manager',role:'account_manager'},()=>supervisorRoute({user:{role:'account_manager',active:true,tenantId:1}},deniedSupervisor));
  assert.equal(deniedSupervisor.statusCode,403,'supervisor status is owner only');
  assert.equal(recoveryConnections,0,'unauthorized supervisor must never connect to SQL');

  // Explicit allowlist expansion for the two read-only owner diagnostics.
  for(const endpoint of ['/api/v6606/crm/account-portfolios/call-system-readiness','/api/v6606/crm/account-portfolios/workstation-parity/:managerId']){
    const handler=findHandler(bootApp,'GET',endpoint);
    const denied=mockResponse();
    await runWithTenantContext({tenantId:1,actorId:'manager',role:'account_manager'},()=>handler({user:{role:'account_manager',active:true,tenantId:1},params:{managerId:'manager'}},denied));
    assert.equal(denied.statusCode,403,'diagnostic is owner only: '+endpoint);
    assert.equal(recoveryConnections,0,'staff diagnostic must never connect to SQL');
    const missing=mockResponse();
    await handler({user:{role:'owner',active:true,tenantId:1},params:{managerId:'manager'}},missing);
    assert.equal(missing.statusCode,403,'diagnostic requires tenant context: '+endpoint);
    assert.equal(recoveryConnections,0,'unscoped diagnostic must never connect to SQL');
  }

  // The owner workstation must work with the optional Social Studio disabled.
  const portfolioApp=mockApp(),calls=[];
  const ownerUser={id:'owner',role:'owner',active:true,tenantId:1},staffUser={id:'manager',role:'account_manager',active:true,tenantId:1};
  const tenantRows=[{id:'owner-test-1',business_name:'Synthetic business',phone:'3055550147',status:'Lead',assigned_to:'manager',tenant_id:1}];
  registerCRM(portfolioApp,{auth:(req,res,next)=>next(),getContext:()=>({
   db:{users:[ownerUser,staffUser],callLogs:[],customers:[{id:'owner-test-1',tenantId:1,assignedTo:'manager',phone:'3055550147',preferredContactLanguage:'en'}]},
   mysqlPool:{getConnection:async()=>({release(){},query:async(sql,params)=>{calls.push({sql,params});if(sql.includes('FROM sbc_activities')){assert.match(sql,/WHERE tenant_id=\? AND activity_type=\?/);assert.deepEqual(params,[1,'sbc_call_command_v3','owner-test-1']);return [[],[]];}return [tenantRows,[]];}})},recoveryRequired:()=>false
  })});
  const portfolio=findHandler(portfolioApp,'GET','/api/v6606/crm/account-portfolios/mine');
  const ownerView=mockResponse();
  await runWithTenantContext({tenantId:1,actorId:'owner',role:'owner'},()=>portfolio({user:ownerUser},ownerView));
  assert.equal(ownerView.statusCode,200,'owner canonical portfolio must work without optional social');
  assert.equal(ownerView.body.data.accounts[0].managerId,'manager');
  assert.deepEqual(calls[0].params,[1],'owner portfolio must stay tenant-scoped');
  const staffView=mockResponse();
  await runWithTenantContext({tenantId:1,actorId:'manager',role:'account_manager'},()=>portfolio({user:staffUser},staffView));
  assert.equal(staffView.statusCode,200);
  assert.deepEqual(calls[1].params,[1,'sbc_call_command_v3','owner-test-1'],'owner activity is limited to returned account IDs');
  assert.deepEqual(calls[2].params,[1,'manager'],'employee portfolio must stay assigned-only');
  assert.deepEqual(calls[3].params,[1,'sbc_call_command_v3','owner-test-1'],'employee activity is limited to assigned account IDs');
  assert.equal(staffView.body.data.accounts[0].activity.complete,true);
  assert.equal(staffView.body.data.accounts[0].activity.last,null);
  const deniedOwner=mockResponse();
  await portfolio({user:ownerUser},deniedOwner);
  assert.equal(deniedOwner.statusCode,403);assert.equal(calls.length,4);
  tenantRows[0].tenant_id=2;
  const wrongTenant=mockResponse();
  await runWithTenantContext({tenantId:1,actorId:'owner',role:'owner'},()=>portfolio({user:ownerUser},wrongTenant));
  assert.equal(wrongTenant.statusCode,503,'foreign tenant result must fail closed');
  const workspace=fs.readFileSync(path.join(root,'public/sbc-account-manager-v1.js'),'utf8');
  assert.ok(!workspace.includes("api('/api/account-social/v1/portfolio')"),'owner workspace must not depend on optional social portfolio');
  const ownerUI=fs.readFileSync(path.join(root,'public/sbc-account-portfolios-v1.js'),'utf8');
  assert.ok(ownerUI.includes('sbcCallProviderSetup')&&ownerUI.includes('/api/v6606/crm/call-command/provider-setup'),'owner diagnostic panel exposes real setup action');
  for(const name of ['sbc-account-manager-v1.js','sbc-account-portfolios-v1.js'])assert.equal(fs.readFileSync(path.join(root,'public',name),'utf8'),fs.readFileSync(path.join(root,'browser_public',name),'utf8'));

  const lockedRes = mockResponse();
  await findHandler(bootApp, 'POST', '/api/v65110/crm/leads')({ user: { role: 'owner', username: 'owner' }, tenantId: 1, body: { businessName: 'Locked Test Lead' } }, lockedRes);
  assert.equal(lockedRes.statusCode, 423, 'lead write must fail closed while recovery is active');
  assert.equal(lockedRes.body.code, 'MYSQL_RECOVERY_REQUIRED');
  assert.equal(recoveryConnections, 0, 'recovery guard rejects before opening a database connection');

  // Exercise a successful path against a fake connection; this is not a live database test.
  const statements = [];
  let committed = 0, rolledBack = 0, released = 0, auditCalls = 0, saveCalls = 0;
  const conn = {
    async ping() {}, async beginTransaction() {},
    async query(sql, params=[]) {
      statements.push({ sql, params });
      if (/^SELECT GET_LOCK\(/i.test(sql)) return [[{acquired:1}], []];
      if (/^SELECT RELEASE_LOCK\(/i.test(sql)) return [[{released:1}], []];
      if (/^\s*SELECT id, business_name FROM sbc_customers/i.test(sql)) return [[], []];
      if (/^\s*INSERT INTO sbc_customers/i.test(sql)) return [{ affectedRows: 1, insertId: 1 }, []];
      if (/^\s*SELECT id,business_name,contact_name,email,phone,status,source,tenant_id FROM sbc_customers/i.test(sql)) return [[{ id: params[1], business_name: 'Example Business', contact_name: 'Owner', email: 'owner@example.com', phone: '3055550100', status: 'Lead', source: 'SBC Lead Workspace', tenant_id: 1 }], []];
      if (/^\s*INSERT INTO sbc_activities/i.test(sql)) return [{ affectedRows: 1 }, []];
      throw new Error('Unexpected SQL in fake DB test: ' + sql);
    },
    async commit() { committed++; }, async rollback() { rolledBack++; }, release() { released++; }
  };
  const fakeDb = { customers: [] };
  const writeApp = mockApp();
  registerCRM(writeApp, { auth: (req,res,next)=>next(), getContext: () => ({
    db: fakeDb, mysqlPool: { getConnection: async () => conn },
    recoveryRequired: () => false,
    audit: () => { auditCalls++; },
    saveData: async () => { saveCalls++; }
  }) });
  const savedRes = mockResponse();
  const createLead = findHandler(writeApp, 'POST', '/api/v65110/crm/leads');
  const noContext = mockResponse();
  await createLead({user:{role:'owner'},tenantId:1,body:{businessName:'Untrusted'}},noContext);
  assert.equal(noContext.statusCode,403,'missing authenticated tenant context fails closed');
  assert.equal(statements.length,0,'untrusted tenant must not reach SQL');
  await runWithTenantContext({tenantId:1,actorId:'owner',role:'owner'},()=>createLead({
    user: { role: 'owner', username: 'owner' }, tenantId: 1, requestId: 'test-request',
    body: { businessName: 'Example Business', contactName: 'Owner', email: 'OWNER@example.com', phone: '(305) 555-0100', source: 'Integration Test' }
  }, savedRes));
  assert.equal(savedRes.statusCode, 201, 'successful verified fake-DB write returns 201');
  assert.equal(savedRes.body.durable, true);
  assert.equal(committed, 1, 'transaction commits after read-after-write verification');
  assert.equal(rolledBack, 0);
  assert.equal(released, 1);
  assert.equal(fakeDb.customers.length, 1, 'in-memory cache updates only after commit');
  assert.equal(auditCalls, 1);
  assert.equal(saveCalls, 0, 'lead save must not invoke broad snapshot writer');
  for (const entry of statements) assert.equal((entry.sql.match(/\?/g)||[]).length, entry.params.length, 'prepared SQL placeholder count must match bound values');

  assert.ok(routeSource.includes('REGEXP_REPLACE(COALESCE(phone'), 'duplicate check includes normalized phone matching');
  assert.ok(routeSource.includes('LEAD_PERSISTENCE_VERIFICATION_FAILED'), 'success requires read-after-write verification');
  assert.ok(!routeSource.includes('await ctx.saveData()'), 'direct lead write does not call broad snapshot replacement writer');
  assert.ok(appJs.includes('window.sbcPrimaryRender = render'), 'canonical renderer reference remains available');
  assert.ok(!/window\.render\s*=\s*renderV9/.test(legacyV9), 'legacy V55.10.2 renderer collision is not reintroduced');
  const ui = fs.readFileSync(path.join(root, 'public/sbc-lead-workspace-v6519.js'), 'utf8');
  assert.ok(ui.includes("fetch('/api/v65110/crm/leads'"), 'lead form calls guarded persistence endpoint');
  assert.ok(ui.includes('browser staging only'), 'lead form preserves fallback staging while blocked');
  console.log(`PASS V65.1.26 lead integration: ${expected.length} routes registered; recovery gate blocks writes; fake transaction save verifies; renderer guard retained`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
