'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ROOT=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');

test('account manager role policy denies all privileged or unrecognized endpoints',()=>{
 const {allowed}=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 for(const [method,route] of [
  ['GET','/api/me'],['GET','/api/v9/time/status'],['GET','/api/training'],['GET','/api/training/courses/role-account_manager-v1'],
  ['POST','/api/v9/time/clock'],['POST','/api/training/progress'],['GET','/api/account-social/v1/portfolio'],
  ['GET','/api/account-social/v1/research/queue'],
  ['GET','/api/account-social/v1/accounts/abc-123/channels'],
  ['GET','/api/account-social/v1/accounts/abc-123/posts'],
  ['GET','/api/account-social/v1/posts/post-123'],
  ['POST','/api/account-social/v1/accounts/abc-123/interactions'],
  ['POST','/api/account-social/v1/posts'],
  ['POST','/api/account-social/v1/posts/post-123/submit'],
  ['POST','/api/account-social/v1/research/handoffs/abc-123/return'],
  ['POST','/api/sbc/design-briefs'],['GET','/api/sbc/design-briefs/customer/cust_1'],['POST','/api/sbc/design-briefs/brief_abc/review'],['POST','/api/sbc/design-briefs/brief_abc/revoke'],
  ['POST','/api/logout']
 ])assert(allowed(method,route),'needed manager endpoint denied: '+method+' '+route);
 for(const [method,route] of [
  ['GET','/api/sbc/design-briefs/customer/%2e%2e'],['POST','/api/sbc/design-briefs/brief_abc/delete'],['GET','/api/sbc/design-briefs/customer/cust_1/private'],
  ['GET','/api/users'],['POST','/api/users'],['GET','/api/customers'],
  ['GET','/api/v566/crm/customer-360/abc-123'],
  ['POST','/api/account-social/v1/research/handoffs'],
  ['POST','/api/account-social/v1/research/handoffs/abc-123/assign'],
  ['GET','/api/account-social/v1/research/feedback'],
  ['POST','/api/account-social/v1/accounts/abc-123/channels'],
  ['POST','/api/account-social/v1/channels/ch-123/verify'],
  ['POST','/api/account-social/v1/posts/post-123/approve'],
  ['POST','/api/account-social/v1/posts/post-123/schedule'],
  ['PUT','/api/account-social/v1/accounts/abc-123/manager'],
  ['GET','/api/orders'],['POST','/api/payments/square'],['GET','/api/marketing/content'],
  ['GET','/api/voice/token'],['GET','/api/account-social/v1/accounts/abc-123/posts/../owner'],
  ['GET','/api/account-social/v1/portfolio/extra'],['DELETE','/api/account-social/v1/posts'],
  ['GET','/api/account-social/v1/accounts/abc-123/channels/secret'],
  ['GET','/api/account-social/v1/accounts/%2e%2e/channels']
 ])assert(!allowed(method,route),'privileged/invalid endpoint allowed: '+method+' '+route);
});

test('role gate rejects inactive or expired workers and rejects non-manager role',()=>{
 const {allowAccountManager}=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 assert(allowAccountManager({role:'account_manager',active:true},'GET','/api/account-social/v1/portfolio'));
 assert(!allowAccountManager({role:'account_manager',active:false},'GET','/api/account-social/v1/portfolio'));
 assert(!allowAccountManager({role:'account_manager',expiresAt:'2020-01-01T00:00:00Z'},'GET','/api/account-social/v1/portfolio',new Date('2026-11-14T00:00:00Z')));
 assert(!allowAccountManager({role:'caller'},'GET','/api/account-social/v1/portfolio'));
 assert(!allowAccountManager({role:'account_manager'},'POST','/api/account-social/v1/posts/p-1/approve'));
});

test('surgical opt-in staging patch adds employee provisioning, auth deny-by-default, and login shell',()=>{
 const {patch,MARK}=require('./stage-account-manager-role-v2.cjs');
 const before=read('server.js');
 const alreadyStaged=before.includes(MARK);
 const result=patch(before);
 assert.equal(result.changed,!alreadyStaged,'staging state should be detected without rewriting twice');
 assert.equal(patch(result.source).changed,false,'idempotence');
 assert(result.source.includes("'account_manager','lead_researcher'"),'owner must be able to create and edit manager role');
 assert(result.source.includes('SBC_ACCOUNT_MANAGER_ROLE_GATE.allowAccountManager(u,req.method,req.path)'),'authenticated API should be allowlisted');
 assert(result.source.includes("u?.role==='account_manager'"),'account manager gets dedicated shell');
 assert(result.source.includes("return res.redirect(302,'/sbc-account-manager-v1.html')"),'login route redirects to manager UI');
 assert(result.source.includes("function isWorkforceRole(role){return ['caller','account_manager','lead_researcher','fulfillment'].includes(role)}"));
 assert(result.source.includes('SBC_ACCOUNT_MANAGER_ROLE_GATE'),'role gate module loaded');
 assert(result.source.includes('SBC_V66101_CALLER_POLICY'),'existing caller policy unaffected');
 assert(result.source.includes("if(u?.role==='lead_researcher')return res.redirect(302,'/lead-research.html');"),'Lorna redirect unaffected');
 assert(result.source.includes('app.post(\'/api/login\''),'login unchanged');
 assert(result.source.length-before.length<1700,'patch must stay surgical');
});

test('staging patch refuses unexpected server source instead of installing permissive fallback',()=>{
 const {patch}=require('./stage-account-manager-role-v2.cjs');
 assert.throws(()=>patch('test'),/ACCOUNT_MANAGER_ROLE_PATCH_ANCHOR/);
});


test('repo module-inventory auditor accepts the source-only installer without false runtime imports',()=>{
 const audit=require('./predeploy-war-test.js');
 const report=audit.auditModules(ROOT);
 assert.equal(report.ok,true,report.missing.slice(0,10).join(' | '));
});

// Private concept production requires an assigned-account check in the route handler.
// This perimeter only permits the narrowly scoped handoff endpoints.
test('assigned account managers may reach private website concept handoff endpoints',()=>{
 const {allowed}=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 for(const methodPath of [
  ['GET','/api/website-production/call-desk?customerId=cust_123&limit=1'],
  ['GET','/api/website-production/customers/cust_123/ai-proposals'],
  ['PATCH','/api/website-production/customers/cust_123/ai-proposals'],
  ['GET','/api/website-production/customers/cust_123/ai-proposals/uploads'],
  ['POST','/api/website-production/customers/cust_123/ai-proposals/uploads/199'],
  ['GET','/api/website-production/customers/cust_123/ai-proposals/uploads/up_0123456789abcdef0123456789abcdef/qa']
 ])assert.equal(allowed(...methodPath),true,methodPath.join(' '));
 for(const methodPath of [
  ['POST','/api/website-production/customers/cust_123/ai-proposals/uploads/up_0123456789abcdef0123456789abcdef/select'],
  ['GET','/api/website-production/customers/cust_123/ai-proposals/uploads/recovery/export'],
  ['POST','/api/website-production/customers/cust_123/ai-proposals/publish'],
  ['POST','/api/website-production/customers/cust_123/ai-proposals/uploads/123']
 ])assert.equal(allowed(...methodPath),false,methodPath.join(' '));
});

test('uncertified managers may read their own policy, not owner diagnostics or live sales actions',()=>{
 const academy=require('../enterprise/sbc-am-academy-gates-v1.cjs'),role=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 const safe=['/api/sbc/workforce/policy-guide','/api/sbc/sales/workforce/academy/me','/api/sbc/sales/workforce/trial/me','/api/sbc/sales/workforce/awards/me','/api/sbc/sales/workstation/me','/api/sbc/sales/compensation/me'];
 for(const url of safe){assert(academy.isTrainingSafeRoute('GET',url),url);assert(role.allowed('GET',url),url);assert(!academy.isTrainingSafeRoute('POST',url),url);}
 for(const url of ['/api/owner/sales-command/workforce/readiness','/api/owner/sales-command/readiness','/api/sbc/sales/actions/today','/api/v6606/crm/account-portfolios/mine'])assert(!academy.isTrainingSafeRoute('GET',url),url);
 assert(!academy.isTrainingSafeRoute('POST','/api/v6606/crm/account-portfolios/test/call-start'));
});

test('a trainee may request their own graduation through both gates, but cannot approve or grant clearance',()=>{
 const academy=require('../enterprise/sbc-am-academy-gates-v1.cjs'),role=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 const user={id:'am',role:'account_manager',active:true};
 const request='/api/sbc/academy-am/v1/graduation/request';
 assert(academy.isTrainingSafeRoute('POST',request));
 assert(role.allowAccountManager(user,'POST',request));
 for(const path of [request+'/another', '/api/sbc/academy-am/v1/owner/production-clearance/am','/api/sbc/academy-am/v1/owner/certification/am']){
  assert(!role.allowAccountManager(user,'POST',path),path);
 }
 assert(!role.allowAccountManager(user,'GET',request));
 assert(!role.allowAccountManager({...user,active:false},'POST',request));
});


test('authorized account managers can read their own priority queue but trainees and write requests remain blocked',()=>{
 const role=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 const academy=require('../enterprise/sbc-am-academy-gates-v1.cjs');
 const user={id:'am1',role:'account_manager',active:true};
 const endpoint='/api/sbc/free-actions/today';
 assert.equal(role.allowAccountManager(user,'GET',endpoint+'?limit=12'),true);
 assert.equal(academy.isTrainingSafeRoute('GET',endpoint),false);
 for(const verb of ['POST','PUT','PATCH','DELETE'])assert.equal(role.allowAccountManager(user,verb,endpoint),false);
 for(const path of [endpoint+'/extra','/api/sbc/free-actions/owner','/api/sbc/free-actions/%74oday'])assert.equal(role.allowAccountManager(user,'GET',path),false);
 assert.equal(role.allowAccountManager({...user,active:false},'GET',endpoint),false);
 assert.equal(role.allowAccountManager({...user,expiresAt:'2020-01-01T00:00:00Z'},'GET',endpoint),false);
 assert.equal(role.allowAccountManager({...user,role:'caller'},'GET',endpoint),false);
});

test('independent number dialer allows employees to review and call, never approve or revoke',()=>{
 const {allowAccountManager}=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 const user={role:'account_manager',active:true},base='/api/v6606/crm/call-command/manual/';
 for(const op of ['readiness','start','history'])assert.equal(allowAccountManager(user,'POST',base+op),true);
 for(const op of ['authorization','revoke','unknown'])assert.equal(allowAccountManager(user,'POST',base+op),false);
 assert.equal(allowAccountManager({...user,active:false},'POST',base+'start'),false);
});

test('certified assigned manager can reach Spanish language report route without gaining owner approval routes',()=>{
 const {allowed,allowAccountManager}=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 const actor={id:'am1',role:'account_manager',active:true};
 const path='/api/sales/spanish-callbacks/cust_123/move';
 assert.equal(allowAccountManager(actor,'POST',path),true);
 assert.equal(allowed('GET',path),false);
 assert.equal(allowed('POST','/api/sales/spanish-callbacks/agents/am1/approval'),false);
 assert.equal(allowed('POST','/api/sales/spanish-callbacks/cust_123/move/extra'),false);
 assert.equal(allowed('POST','/api/sales/spanish-callbacks/%2e%2e/move'),false);
 assert.equal(allowAccountManager({...actor,active:false},'POST',path),false);
 assert.equal(allowAccountManager({...actor,expiresAt:'2020-01-01T00:00:00Z'},'POST',path),false);
 assert.equal(allowAccountManager({...actor,role:'caller'},'POST',path),false);
 const academy=require('../enterprise/sbc-am-academy-gates-v1.cjs');
 assert.equal(academy.isTrainingSafeRoute('POST',path),false);
 const source=read('server.js');
 const start=source.indexOf("app.post('/api/sales/spanish-callbacks/:id/move',auth");
 assert.ok(start>=0);
 const handler=source.slice(start,source.indexOf("if(!['owner','manager','caller'].includes",start));
 for(const safeguard of ['managerReportedLanguage','ownerConfirmedLanguage','assigned_to','tenant_id','hasDnc','reportLanguageBarrier','SPANISH_HANDOFF_READBACK_UNCONFIRMED']) assert.ok(handler.includes(safeguard),safeguard);
});

test('batch lifecycle routes are available to active certified managers without owner privileges',()=>{
 const role=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 const academy=require('../enterprise/sbc-am-academy-gates-v1.cjs');
 const user={id:'am1',role:'account_manager',active:true},root='/api/v6606/crm/account-portfolios';
 for(const [verb,path] of [['GET','/batch-requests'],['POST','/batch-request'],['POST','/release-worked']]){
  assert.equal(role.allowAccountManager(user,verb,root+path),true,path);
  assert.equal(role.allowAccountManager({...user,active:false},verb,root+path),false,path);
  assert.equal(role.allowAccountManager({...user,role:'caller'},verb,root+path),false,path);
  assert.equal(academy.isTrainingSafeRoute(verb,root+path),false,path);
  assert.equal(role.allowed(verb,root+path+'/other-manager'),false,path);
 }
 assert.equal(role.allowed('POST',root+'/batch-requests'),false);
 assert.equal(role.allowed('GET',root+'/release-worked'),false);
 assert.equal(role.allowed('POST',root+'/assign'),false);
});
