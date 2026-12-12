'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const M=require('../browser_public/sbc-owner-executive-360-v1.js');
const good={ok:true,productionReady:true,writerLeaseReady:true,recoveryEvaluated:true,recoveryRequired:false,database:'connected'};
const ready={ok:true,schemaReady:true,writeReady:true,missingTables:[]};
const commercial={ok:true,result:{asOf:'2026-12-07T15:00:00Z',revenue:{todayCents:19900,dailyTargetCents:60000,dailyGapCents:40100},leads:{eligibleTotal:624,unassignedPool:100,assignedToActiveManagers:20,dueFollowUps:4},workforce:{activeManagers:1,activeResearchers:1},fulfillment:{capturedOrdersWithoutRecordedDelivery:2}}};
test('unavailable is distinct from a measured zero; missing evidence is never readiness',()=>{const m=M.model({});assert.equal(m.today,null);assert.equal(m.automation.verified,null);assert.equal(m.health,'Unavailable');assert(m.actions.some(a=>a.key==='workforce'));});
test('cash and gap are recorded separately from monthly credited sales',()=>{const m=M.model({health:good,commercial,workforce:ready,sales:ready,overview:{ok:true,month:'2026-12',teamRevenueCents:10000,teamGrossProfitCents:7000,commissionLiabilityCents:900,managers:[]}});assert.equal(m.today,19900);assert.equal(m.gap,40100);assert.equal(m.credited,10000);assert.equal(m.profit,null);assert.equal(m.commission,900);});
test('recovery and missing workforce tables are prioritized without claiming activation',()=>{const m=M.model({health:{...good,recoveryRequired:true,productionReady:false},commercial,workforce:{ok:true,schemaReady:false,writeReady:false,missingTables:['sbc_am_trial_member_v2']},sales:ready});assert.equal(m.actions[0].key,'runtime');assert.equal(m.actions[1].key,'workforce');assert.deepEqual(m.workforceMissing,['sbc_am_trial_member_v2']);assert.notEqual(m.health,'Ready');});
test('automation counts only explicit ledger proof, retains missing coverage and escalates failed jobs',()=>{const m=M.model({health:good,commercial,workforce:ready,sales:ready,automation:{ok:true,jobs:{VERIFIED:2,DEAD_LETTER:1,QUEUED:3}},events:{ok:true,events:{VERIFIED:1}}});assert.equal(m.automation.verified,2);assert.equal(m.automation.dead,1);assert.equal(m.automation.queued,3);assert.equal(m.automation.coverageComplete,false);assert(m.actions.some(a=>a.key==='automation'));});
test('team cohort rejects ambiguous tenant and inactive/non-AM records',()=>{const rows=[{id:'a',name:'JM',role:'account_manager',tenantId:1},{id:'b',role:'account_manager',tenantId:2},{id:'c',role:'account_manager'},{id:'d',role:'account_manager',tenantId:1,active:false},{id:'e',role:'lead_researcher',tenantId:1}];assert.deepEqual(M.team(rows,{id:'o',role:'owner',tenantId:1}).map(x=>x.id),['a']);assert.deepEqual(M.team(rows,{role:'account_manager',tenantId:1}),[]);});
test('owner and recovery guard prevents employee mounting; assets match',()=>{assert.equal(M.eligible({me:{role:'owner'},view:'dashboard',data:{recovery:{required:false}}}),true);assert.equal(M.eligible({me:{role:'account_manager'},view:'dashboard',data:{recovery:{required:false}}}),false);assert.equal(M.eligible({me:{role:'owner'},view:'dashboard',data:{recovery:{required:true}}}),false);assert.equal(fs.readFileSync(path.join(__dirname,'../browser_public/sbc-owner-executive-360-v1.js'),'utf8'),fs.readFileSync(path.join(__dirname,'../public/sbc-owner-executive-360-v1.js'),'utf8'));});

test('native worker evidence distinguishes disabled, never-run, stale, and partial from fresh completion',()=>{
 const at=Date.parse('2026-12-08T01:00:00Z');
 const status={ok:true,mode:'enabled',running:false,lastCompletedAt:new Date(at-1000).toISOString(),lastOutcome:'completed',lanes:{receipts:{status:'completed'},assignments:{status:'completed'}}};
 assert.equal(M.runtimeEvidence(null,at).status,'Unavailable');
 assert.equal(M.runtimeEvidence({...status,mode:'disabled'},at).status,'Disabled');
 assert.equal(M.runtimeEvidence({...status,lastCompletedAt:null},at).status,'Not yet verified');
 assert.equal(M.runtimeEvidence({...status,lastCompletedAt:new Date(at-300000).toISOString()},at).status,'Stale');
 assert.equal(M.runtimeEvidence({...status,lastOutcome:'partial'},at).status,'Partial');
 assert.equal(M.runtimeEvidence(status,at).status,'Cycle completed');
 assert.equal(M.runtimeEvidence(status,at).coverageComplete,false);
});

test('owner briefing reports each native service lane from fresh evidence only',()=>{
 const now=Date.parse('2026-12-11T16:00:00Z'),runtime={ok:true,mode:'enabled',lastCompletedAt:new Date(now-1000).toISOString(),lastOutcome:'completed',lanes:{academy:{status:'completed',created:2,held:1,remaining:3},support:{status:'completed',created:0,held:0,remaining:0},finance:{status:'blocked'}}};
 const r=M.runtimeEvidence(runtime,now);
 assert.deepEqual(r.services,{academy:{status:'completed',created:2,held:1,remaining:3},support:{status:'completed',created:0,held:0,remaining:0},finance:{status:'blocked',created:null,held:null,remaining:null}});
 const stale=M.runtimeEvidence(runtime,now+300000);
 assert.equal(stale.services.academy.status,'Unavailable');assert.equal(stale.services.academy.created,null);
 assert.equal(M.runtimeEvidence(null,now).services.finance.status,'Unavailable');
});
test('owner queue elevates service-lane exceptions and revenue gap without claiming payment or outreach',()=>{
 const now=Date.parse('2026-12-11T16:00:00Z');
 const runtime={ok:true,mode:'enabled',lastCompletedAt:new Date(now-1000).toISOString(),lastOutcome:'completed',lanes:{academy:{status:'completed',created:1,held:1,remaining:2},support:{status:'completed',created:0,held:0,remaining:0},finance:{status:'blocked'}}};
 const m=M.model({health:good,commercial,workforce:ready,sales:ready,runtime},now);
 assert(m.actions.some(a=>a.key==='academy-lane'&&a.route==='training'));
 assert(m.actions.some(a=>a.key==='finance-lane'&&a.route==='sales'));
 assert(!m.actions.some(a=>a.key==='support-lane'));
 assert(m.actions.some(a=>a.key==='revenue-gap'&&a.route==='sales'));
 const unavailable=M.model({},now);assert(!unavailable.actions.some(a=>a.key==='revenue-gap'));
});

test('owner briefing distinguishes signed Office Box capability from transport only or no evidence',()=>{
 const proof={ok:true,authenticated:true,readOnly:true,chargeAmount:0,ack:'ACTIVATION_NOT_FOUND'};
 assert.equal(M.model({}).officeBox,'Unavailable');
 assert.equal(M.model({officeBox:proof}).officeBox,'Signed transport only');
 assert.equal(M.model({officeBox:{...proof,briefingCapability:'advertised_v1'}}).officeBox,'Briefing v1 advertised');
 assert.equal(M.model({officeBox:{...proof,briefingCapability:'advertised_v1',dailyReviewAction:'advertised_owner_confirmed'}}).officeBox,'Briefing + owner-confirmed task advertised');
 assert.equal(M.model({officeBox:{...proof,briefingCapability:'advertised_v1',dailyReviewAction:'advertised_owner_confirmed',dailyReviewSchedule:'advertised_opt_in'}}).officeBox,'Briefing + opt-in daily review advertised');
 assert.equal(M.model({officeBox:{...proof,dailyReviewAction:'advertised_owner_confirmed'}}).officeBox,'Signed transport only');
 assert.equal(M.model({officeBox:{...proof,authenticated:false,briefingCapability:'advertised_v1'}}).officeBox,'Unavailable');
 assert.equal(M.model({officeBox:{...proof,chargeAmount:100,briefingCapability:'advertised_v1'}}).officeBox,'Unavailable');
});

test('lead readiness distinguishes matched SQL counts, mismatches and missing evidence',()=>{
 const source={ok:true,readOnly:true,readiness:'REVIEW_ONLY',recoveryRequired:false,sqlEvidence:'SELECT_ONLY',totalTenantRecords:12,sqlVisibleTenantRecords:12,tenantHydrationDelta:0,verifiedHumanCallReady:3,verifiedEmailReviewReady:4,needsRecordVerification:5,invalidOrMissingContact:1};
 const model=leadReadiness=>M.model({health:good,commercial,workforce:ready,sales:ready,leadReadiness});
 const matched=model(source);
 assert.equal(matched.leadReview.status,'Counts matched');
 assert.equal(matched.leadReview.humanCall,3);
 assert(matched.actions.some(a=>a.key==='lead-verification'&&a.route==='pipeline'));
 assert(matched.actions.some(a=>a.key==='verified-lead-review'&&a.route==='sales'));
 for(const patch of [{tenantHydrationDelta:2},{sqlVisibleTenantRecords:13},{sqlEvidence:'unavailable'},{recoveryRequired:true},{verifiedHumanCallReady:-1}]){
  const m=model({...source,...patch});assert.equal(m.leadReview.humanCall,null);assert(!m.actions.some(a=>a.key==='verified-lead-review'));assert(m.actions.some(a=>a.key==='lead-evidence'));
 }
 assert.equal(model(undefined).leadReview.status,'Unavailable');
});

test('renewal priorities require bounded aggregate evidence and never treat unverified amounts as revenue',()=>{
 const summary={recordCount:8,openCount:7,overdue:1,dueToday:1,dueNext7:1,dueNext30:1,dueNext90:1,needsReconciliation:2,providerAutoRenewUnknown:5,amountUnverified:5,coverage:'COMPLETE_WINDOW'};
 const data={ok:true,readOnly:true,ownerApprovalRequired:true,noAutomaticCharges:true,asOf:'2026-12-11',summary};
 const m=M.model({renewals:data});assert.equal(m.renewalReview.overdue,1);assert.equal(m.renewalReview.dueNext7,1);assert(m.actions.some(a=>a.key==='renewal-urgent'&&a.route==='renewals'));assert(m.actions.some(a=>a.key==='renewal-evidence'));
 assert.equal(M.model({renewals:{...data,summary:{...summary,coverage:'LIMIT_REACHED'}}}).renewalReview.status,'Partial window');
 assert.equal(M.model({renewals:{...data,summary:{...summary,overdue:-1}}}).renewalReview.overdue,null);
 assert.equal(M.model({renewals:{...data,noAutomaticCharges:false}}).renewalReview.overdue,null);
 assert.equal(M.model({}).renewalReview.status,'Unavailable');
});

test('communications evidence never promotes configured transport or queued messages to delivery',()=>{
 const now=Date.parse('2026-12-11T18:00:00Z'),at=new Date(now-60000).toISOString();
 const source={ok:true,channels:{email:{configured:true},sms:{configured:true}},lastResult:{email:{ok:true,at,messageId:'PRIVATE_EMAIL'},sms:{ok:true,at,status:'queued',sid:'PRIVATE_SMS'},briefing:{ok:true,at}}};
 const m=M.model({notifications:source},now);
 assert.equal(m.communication.email,'Provider accepted — delivery unverified');
 assert.equal(m.communication.sms,'Provider queued — delivery unverified');
 assert.equal(m.communication.briefing,'Submission reported — delivery unverified');
 assert.doesNotMatch(JSON.stringify(m.communication),/PRIVATE_/);
 const absent=M.model({notifications:{ok:true,channels:source.channels}},now);
 assert.equal(absent.communication.email,'Configured — no recorded attempt');
 assert.equal(M.model({notifications:{...source,lastResult:{email:{ok:false,at},sms:{ok:true,at,status:'delivered'}}}},now).communication.sms,'Provider reported delivered — unverified');
 assert.equal(M.model({notifications:{...source,lastResult:{email:{ok:true,at:'invalid'}}}},now).communication.email,'Attempt timestamp unavailable');
 assert.equal(M.model({},now).communication.email,'Unavailable');
});

test('owner runtime view surfaces stale or stalled evidence and unresolved business outcomes',()=>{
 const now=Date.parse('2026-12-11T16:00:00Z'),runtime={ok:true,mode:'enabled',lastCompletedAt:new Date(now-1000).toISOString(),lastOutcome:'completed',lanes:{support:{status:'completed',created:0,held:2,remaining:0}}};
 const held=M.runtimeEvidence({...runtime,heartbeatState:'FRESH',businessOutcome:'review_required'},now);assert.equal(held.status,'Review required');assert.equal(held.services.support.held,2);
 for(const [heartbeatState,status] of [['STALE','Stale'],['STALLED','Stalled'],['DISABLED','Disabled']]){
  const v=M.runtimeEvidence({...runtime,mode:heartbeatState==='DISABLED'?'disabled':'enabled',heartbeatState},now);
  assert.equal(v.status,status);assert.equal(v.services.support.held,null);
 }
});


test('owner financial reconciliation evidence is separated from revenue and exposes only bounded aggregate exceptions',()=>{
 const now=Date.parse('2026-12-11T18:00:00Z');
 const report={mode:'stored_order_evidence_reconciliation',orderCount:5,recordedCaptureCount:1,recordedOrderValueCents:19900,duplicateEvidenceCount:2,invalidAmountCount:0,statusOnlyCount:1,manualEvidenceCount:1,exceptions:[{orderId:'PRIVATE_ORDER',reason:'STATUS_WITHOUT_CAPTURE'}],bankVerified:false,providerLiveVerified:false,ledgerChanged:false};
 const source={ok:true,report,updatedAt:new Date(now-86400000).toISOString(),liveProviderVerified:false};
 const m=M.model({financeEvidence:source,commercial},now);
 assert.equal(m.financeReview.status,'Stored evidence only');assert.equal(m.financeReview.recordedValue,19900);assert.equal(m.financeReview.duplicateEvidence,2);assert.equal(m.financeReview.statusOnly,1);assert.equal(m.financeReview.manualEvidence,1);
 assert.equal(m.today,commercial.result.revenue.todayCents);assert(m.actions.some(a=>a.key==='finance-evidence-review'&&a.route==='sales'));assert.doesNotMatch(JSON.stringify(m.financeReview),/PRIVATE_ORDER/);
 for(const patch of [{recordedCaptureCount:6},{invalidAmountCount:-1},{providerLiveVerified:true},{ledgerChanged:true},{recordedOrderValueCents:'19900'}]){
  const x=M.model({financeEvidence:{...source,report:{...report,...patch}}},now);assert.equal(x.financeReview.recordedValue,null);assert.equal(x.financeReview.status,'Unverified evidence');}
 assert.equal(M.model({financeEvidence:{...source,updatedAt:new Date(now+1000).toISOString()}},now).financeReview.recordedValue,null);
 assert.equal(M.model({}).financeReview.recordedValue,null);
 const clean=M.model({financeEvidence:{...source,report:{...report,duplicateEvidenceCount:0,statusOnlyCount:0,manualEvidenceCount:0,exceptions:[]}}},now);assert(!clean.actions.some(a=>a.key==='finance-evidence-review'));
});


test('owner decision queue identifies persistent ledger exceptions without conflating them with current-cycle jobs',()=>{
 const now=Date.parse('2026-12-11T18:00:00Z');
 const r={ok:true,mode:'enabled',heartbeatState:'FRESH',lastCompletedAt:new Date(now-1000).toISOString(),lastOutcome:'completed',businessOutcome:'review_required',lanes:{receipts:{status:'completed',backlogStatus:'available',backlog:{pending:3,exceptions:2}},assignments:{status:'completed',backlogStatus:'available',backlog:{pending:0,exceptions:4}}}};
 const m=M.model({runtime:r},now);
 assert.deepEqual(m.runtime.backlogs.receipts,{status:'Available',pending:3,exceptions:2});
 assert.deepEqual(m.runtime.backlogs.assignments,{status:'Available',pending:0,exceptions:4});
 assert(m.actions.some(a=>a.key==='receipt-backlog'&&a.route==='automation'));
 assert(m.actions.some(a=>a.key==='assignment-backlog'&&a.route==='automation'));
 for(const patch of [{backlogStatus:'unavailable'},{backlog:{pending:-1,exceptions:2}},{backlog:{pending:1,exceptions:'2'}}]){
  const x=M.model({runtime:{...r,lanes:{...r.lanes,receipts:{...r.lanes.receipts,...patch}}}},now);
  assert.equal(x.runtime.backlogs.receipts.pending,null);assert.equal(x.runtime.backlogs.receipts.exceptions,null);
  assert(x.actions.some(a=>a.key==='receipt-backlog-evidence'));
 }
 const stale=M.model({runtime:r},now+300000);assert.equal(stale.runtime.backlogs.receipts.pending,null);
 const clear=M.model({runtime:{...r,businessOutcome:'local_cycle_only',lanes:{receipts:{status:'completed',backlogStatus:'available',backlog:{pending:0,exceptions:0}},assignments:{status:'completed',backlogStatus:'available',backlog:{pending:0,exceptions:0}}}}},now);
 assert(!clear.actions.some(a=>['receipt-backlog','assignment-backlog'].includes(a.key)));
 assert.equal(M.runtimeEvidence(null,now).backlogs.assignments.status,'Unavailable');
});
