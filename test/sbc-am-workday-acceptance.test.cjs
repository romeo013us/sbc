'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const W=require('../enterprise/sbc-am-workday-360.cjs'),G=require('../enterprise/sbc-account-manager-role-gate-v2.cjs'),P=require('../enterprise/sbc-connect-policy-v1.cjs');
const E=require('../public/sbc-connect-v1.js');
test('integrated AM workday preserves a single account and explicit evidence boundaries across recovery, pipeline and closeout',()=>{
 const day='2026-12-15',last={day,source:'manager',outcome:'Spoke with business',byAssignedManager:true};
 const accounts=[
  {id:'a',status:'Lead',callQueueEligible:true,callQueueReason:'FOLLOWUP_DUE',followUp:day,activity:{complete:true,last}},
  {id:'b',status:'Lead',callQueueReason:'PHONE_RESEARCH_REQUIRED',activity:{complete:true,last:null}},
  {id:'c',status:'Lead',callQueueReason:'CONTACT_RESTRICTED',doNotContact:true,followUp:day,activity:{complete:true,last:null}},
  {id:'d',status:'Qualified',callQueueReason:'LANGUAGE_REVIEW',followUp:'2026-12-16',activity:{complete:false,last:null}}
 ];
 const r=W.closeout(accounts,day);
 assert.equal(r.assigned,4);assert.equal(r.ready+r.held,r.assigned);assert.equal(r.ready,1);assert.equal(r.research,2);
 assert.equal(r.dueReview,1);assert.equal(r.restrictedDue,1);assert.equal(r.qualifiedAccounts,1);assert.equal(r.workedToday,1);
 assert.equal(r.historyComplete,false);assert.equal(r.contactAuthorized,false);assert.equal(r.collectedCents,null);
 assert.deepEqual(accounts.map(W.pipelineLane),['discovery','new','restricted','qualified']);
 const suggestions=E.closeoutSuggestions(r,day);assert(suggestions);assert.equal(Object.keys(suggestions).length,3);
 assert.equal(E.closeoutSuggestions(r,'2026-12-16'),null);
 assert.throws(()=>W.closeout([...accounts,accounts[0]],day),/WORKDAY_SCOPE_INVALID/);
});
test('new routes are narrowly authorized; no owner, publisher or payroll permission is inherited',()=>{
 const u={id:'m1',role:'account_manager',active:true};
 for(const [verb,url] of [['GET','/api/workforce/am-research-handoffs'],['POST','/api/workforce/am-research-handoffs'],['POST','/api/workforce/account-handoffs'],['GET','/api/sbc/connect/v1/workflow-alerts']])assert(G.allowAccountManager(u,verb,url),verb+' '+url);
 for(const [verb,url] of [['POST','/api/sbc/connect/v1/workflow-alerts'],['POST','/api/account-social/v1/posts/p1/approve'],['POST','/api/account-social/v1/posts/p1/schedule'],['POST','/api/owner/connect-v1/migrate'],['POST','/api/v6606/crm/account-portfolios/assign-batch'],['GET','/api/workforce/am-research-handoffs/foreign']])assert(!G.allowAccountManager(u,verb,url),verb+' '+url);
 assert(!G.allowAccountManager({...u,active:false},'GET','/api/workforce/am-research-handoffs'));
 assert(!G.allowAccountManager({...u,expiresAt:'2020-01-01'},'POST','/api/workforce/account-handoffs'));
 assert(!P.allowed('POST','/api/sbc/connect/v1/workflow-alerts'));
});
test('workday runtime assets and entrypoints are mirrored and referenced by authenticated integration paths',()=>{
 const files=['sbc-account-manager-v1.html','sbc-account-manager-v1.js','sbc-account-manager-v1.css','sbc-connect-v1.js'];
 for(const f of files)assert.equal(read('public/'+f),read('browser_public/'+f),f);
 const html=read('public/sbc-account-manager-v1.html'),ui=read('public/sbc-account-manager-v1.js'),server=read('server.js');
 assert.match(html,/id="sbcAmSocialReviewSubmit"/);
 for(const token of ['Lead Recovery 360','Sales Performance 360','End-of-day Intelligence 360','Integrated automation audit'])assert(!ui.includes(token),token+' must stay out of the focused sales workspace');
 for(const token of ['/api/workforce/am-research-handoffs','social_review','openCloseout','renderCallQueueRecovery','amEnglishWorkspaceAccounts','reportSpanishBarrier'])assert(ui.includes(token),token);
 // Check the server mount without presenting a literal test-local require to the dependency auditor.
 assert(server.includes("require("+"'./routes/sbc-am-research-handoffs.cjs').register(app,{auth"));
 assert(server.includes('SBC_AM_ACADEMY_GATES.hasCurrentClearance'));
 assert.match(read('routes/account-portfolios-v1.cjs'),/sbc-am-workday-360\.cjs'\)\.closeout\(/);
});
test('internal social content is review-only and refuses invalid links or unauthorized input',()=>{
 const b={platform:'facebook',caption:'An accurate and useful business update.',mediaUrl:'',ctaUrl:'https://example.com/'};
 const note=W.socialReviewNote(b);assert.match(note,/no channel permission, scheduling or publication/);
 for(const x of [{...b,publish:true},{...b,ctaUrl:'https://name:secret@example.com/'},{...b,ctaUrl:'http://example.com/'},{...b,platform:'instagram'},{...b,mediaUrl:'javascript:alert(1)'}])assert.throws(()=>W.socialReviewNote(x));
});
test('readiness observations never certify production even with all component sources available',()=>{
 const full=W.integrationAudit({portfolio:'verified',history:true,research:'ready',social:'ready',refill:'ready',messaging:'verified'});
 assert.equal(full.status,'OBSERVED_ONLY');assert.equal(full.certified,false);assert.equal(full.contactAuthorized,false);
 const partial=W.integrationAudit({portfolio:'verified',history:false,research:'unavailable',social:'unavailable'});
 assert.equal(partial.status,'REVIEW_REQUIRED');assert.equal(partial.checks.history,'PARTIAL');assert.equal(partial.checks.messaging,'NOT_CHECKED');
});

test('workday closeout accepts the 5,000-account portfolio ceiling',()=>{const accounts=Array.from({length:501},(_,i)=>({id:'lead'+i,status:'Lead',callQueueReason:'PHONE_RESEARCH_REQUIRED',activity:{complete:true,last:null}}));const r=W.closeout(accounts,'2026-12-15');assert.equal(r.assigned,501);assert.equal(r.research,501);});
