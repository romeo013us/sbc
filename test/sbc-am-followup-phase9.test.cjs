'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {build,completion,day}=require('../enterprise/sbc-am-followup-v1.cjs');
const now=Date.parse('2026-12-15T02:00:00Z'),tenantId=1;
const users=[{id:'m',role:'account_manager',tenantId:1,active:true},{id:'n',role:'account_manager',tenantId:1,active:true}];
const row=(id,due,extra={})=>({id,tenant_id:1,assigned_to:'m',business_name:id,status:'Lead',follow_up:due,...extra});
const cache=r=>({id:r.id,tenantId:1,assignedTo:r.assigned_to,status:r.status});
const rows=[row('today','2026-12-14'),row('late','2026-12-12'),row('future','2026-12-15'),row('blocked','2026-12-11',{status:'Do Not Call'}),row('quote','2026-12-13',{status:'Quote Sent'})];
test('Miami due dates, one commitment per account, overdue before today, restrictions held',()=>{
 const r=build({rows,customers:rows.map(cache),users,tenantId,managerId:'m',now});
 assert.equal(day(now),'2026-12-14');
 assert.deepEqual(r.items.map(x=>x.id),['late','quote','today','future']);
 assert.equal(r.counts.overdue,2);assert.equal(r.counts.dueToday,1);assert.equal(r.counts.upcoming,1);assert.equal(r.counts.held,1);
 assert.equal(r.items[1].quoteStage,true);assert.equal(r.contactAuthorized,false);
 assert.throws(()=>build({rows:[rows[0],rows[0]],customers:rows.map(cache),users,tenantId,managerId:'m',now}));
 assert.throws(()=>build({rows:[row('foreign','2026-12-14',{tenant_id:2})],customers:[],users,tenantId,managerId:'m',now}));
});
test('missing cache or mismatched assignment holds instead of generating outreach',()=>{
 const r=build({rows:[rows[0],rows[1]],customers:[{...cache(rows[0]),assignedTo:'n'}],users,tenantId,managerId:'m',now});
 assert.equal(r.items.length,0);assert.equal(r.counts.held,2);
});
test('explicit completion guards stale dates and restricted accounts; does not send a message',()=>{
 const input={row:rows[0],customer:cache(rows[0]),actor:{id:'m',role:'account_manager'},tenantId,body:{expectedDate:'2026-12-14',note:'Customer request resolved.'},now};
 const result=completion(input);assert.equal(result.previousDate,'2026-12-14');assert.equal(result.contactSent,false);
 assert.throws(()=>completion({...input,body:{...input.body,expectedDate:'2026-12-13'}}));
 assert.throws(()=>completion({...input,actor:{id:'n',role:'account_manager'}}));
 assert.throws(()=>completion({...input,customer:{...input.customer,doNotContact:true}}));
});

test('callback brief preserves requested time and unknown contact without implying owner appointment',()=>{
 const {callbackBrief,build}=require('../enterprise/sbc-am-followup-v1.cjs');
 const brief=callbackBrief({time:'17:30',contactName:'',contactRole:'unknown',responsibility:'owner_help',product:'website',nextAction:'Ask for owner and confirm website needs'},'2026-12-15');
 assert.equal(brief.time,'17:30');assert.equal(brief.timeZone,'America/New_York');assert.equal(brief.contactName,'');assert.equal(brief.responsibility,'owner_help');
 const a=row('a','2026-12-15',{account_notes_json:JSON.stringify([{id:'note-a',authorId:'m',createdAt:'2026-12-14T19:00:00Z',outcome:'FOLLOW_UP_REQUESTED',note:'Employee said owner might be available.',followUp:'2026-12-15',callbackBrief:brief}])});
 const b=row('b','2026-12-15',{account_notes_json:JSON.stringify([{id:'note-b',authorId:'m',createdAt:'2026-12-14T19:00:00Z',outcome:'FOLLOW_UP_REQUESTED',note:'Business reports flower shop.',followUp:'2026-12-15',callbackBrief:callbackBrief({time:'17:00',contactRole:'unknown',responsibility:'owner_help',nextAction:'Introduce SBC and verify industry'},'2026-12-15')}])});
 const result=build({rows:[a,b],customers:[a,b].map(cache),users,tenantId,now});
 assert.deepEqual(result.items.map(x=>x.id),['b','a']);assert.equal(result.items[1].callbackBrief.summary,'Employee said owner might be available.');assert.equal(result.items[1].managerId,'m');assert.equal(result.contactAuthorized,false);
 assert.equal(build({rows:[a],customers:[cache(a)],users,tenantId,managerId:'m',now}).items[0].callbackBrief.time,'17:30');
 assert.throws(()=>callbackBrief({time:'25:00'},'2026-12-15'),/CALLBACK_BRIEF_INVALID/);
 assert.throws(()=>callbackBrief({responsibility:'arbitrary_closer'},'2026-12-15'),/CALLBACK_BRIEF_INVALID/);
 assert.throws(()=>callbackBrief({contactRole:'confirmed_sale'},'2026-12-15'),/CALLBACK_BRIEF_INVALID/);
 assert.equal(build({rows:[{...a,follow_up:'2026-12-16'}],customers:[cache(a)],users,tenantId,now}).items[0].callbackBrief,null);
});

test('date-only reschedule on the same date invalidates the older exact-time briefing',()=>{
 const {callbackBrief,lastCallbackBrief}=require('../enterprise/sbc-am-followup-v1.cjs');
 const due='2026-12-15',old={followUp:due,outcome:'FOLLOW_UP_REQUESTED',callbackBrief:callbackBrief({time:'17:30'},due)};
 assert.equal(lastCallbackBrief({account_notes_json:JSON.stringify([old])},due).time,'17:30');
 assert.equal(lastCallbackBrief({account_notes_json:JSON.stringify([{followUp:due,outcome:'FOLLOW_UP_SCHEDULED'},old])},due),null);
 assert.equal(lastCallbackBrief({account_notes_json:JSON.stringify([{outcome:'FOLLOW_UP_COMPLETED'},old])},due),null);
});

test('callback queue flags uncovered commitments and records completion actor without granting sale credit',()=>{
 const due='2026-12-15',brief=require('../enterprise/sbc-am-followup-v1.cjs').callbackBrief({time:'18:30',responsibility:'manager'},due);
 const a=row('a',due,{account_notes_json:JSON.stringify([{followUp:due,outcome:'FOLLOW_UP_REQUESTED',callbackBrief:brief,note:'Requested evening callback.'}])});
 const data=build({rows:[a],customers:[cache(a)],users,tenantId,managerId:'m',now});
 assert.equal(data.items[0].callbackCoverage.status,'COVERAGE_REQUIRED');
 assert.equal(data.items[0].callbackCoverage.extraWorkApproved,false);
 const receipt=completion({row:a,customer:cache(a),actor:{id:'owner',role:'owner'},tenantId,body:{expectedDate:due,note:'Callback resolved.'},now});
 assert.equal(receipt.assignedManagerId,'m');assert.equal(receipt.callbackCompletedBy,'owner');assert.equal(receipt.commissionAwarded,false);
});
