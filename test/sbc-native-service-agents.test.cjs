'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {supportPlan,financeReport,financeCycle}=require('../enterprise/sbc-native-service-agents-v1.cjs');
const now=Date.parse('2026-12-08T14:00:00Z'),customer={id:'c',tenantId:1},msg={id:'m',customerId:'c',senderType:'customer',body:'Where can I view my orders?',createdAt:new Date(now-1000).toISOString()};
test('support answers an exact approved navigation question, not a financial or credential request',()=>{assert.equal(supportPlan(msg,customer,1,now).state,'ANSWER');for(const body of ['refund me','reset my password','Where can I view my orders? Also refund me'])assert.equal(supportPlan({...msg,body},customer,1,now).state,'REVIEW');});
test('support excludes other tenants, stale messages and suppressed accounts',()=>{assert.equal(supportPlan(msg,{...customer,tenantId:2},1,now),null);assert.equal(supportPlan({...msg,createdAt:new Date(now-172800000).toISOString()},customer,1,now),null);assert.equal(supportPlan(msg,{...customer,doNotContact:true},1,now).state,'REVIEW');});
const order=(id,patch={})=>({id,tenant_id:1,price:'199.00',status:'New',notes:JSON.stringify({squareOrderId:'sq-'+id,squarePaymentId:'pay-'+id,squarePaymentStatus:'COMPLETED',squarePaymentCompletedAt:'2026-12-08T13:00:00Z'}),...patch});
test('finance distinguishes recorded capture from cash, status-only and duplicate evidence',()=>{const r=financeReport([order('a'),order('b',{status:'Paid',notes:'{}'}),order('c',{notes:order('a').notes}),order('d'),order('e',{tenant_id:2}),order('f',{customer_name:'SBC SYSTEM TEST — DO NOT SERVICE'})],1);assert.equal(r.recordedCaptureCount,1);assert.equal(r.recordedOrderValueCents,19900);assert.equal(r.duplicateEvidenceCount,2);assert.equal(r.statusOnlyCount,1);assert.equal(r.bankVerified,false);});
test('finance writes an evidence snapshot once and verifies readback',async()=>{let stored=null,writes=0;const pool={query:async(sql,args)=>{if(sql.includes('FROM sbc_orders'))return [[order('a')]];if(sql.startsWith('SELECT'))return [stored?[{value_json:stored}]:[]];writes++;stored=args[3];return [{affectedRows:1}];}};const opts={pool,tenant:1,canWrite:()=>true};assert.equal((await financeCycle(opts)).created,1);assert.equal((await financeCycle(opts)).created,0);assert.equal(writes,1);});
test('finance fails closed when the writer is held',async()=>{await assert.rejects(financeCycle({pool:{query:()=>{throw Error('unexpected query');}},tenant:1,canWrite:()=>false}),/WRITER_CLOSED/);});

test('support persists an in-portal answer and does not duplicate on replay',async()=>{
 const {supportCycle}=require('../enterprise/sbc-native-service-agents-v1.cjs');
 const db={customers:[customer],customerAccounts:[{customerId:'c',active:true,passwordHash:'fixture'}],customerMessages:[msg],tasks:[]};let saved=JSON.parse(JSON.stringify(db)),commits=0;
 const pool={query:async()=>[[{payload:JSON.stringify(saved)}]]};
 const service={db,transaction:async(work,keys,verify,shouldCommit)=>{const v=work();if(shouldCommit(v)){commits++;saved=JSON.parse(JSON.stringify(db));}await verify(v);return v;}};
 const opts={service,pool,tenant:1,canWrite:()=>true,clock:()=>now};
 assert.equal((await supportCycle(opts)).created,1);assert.equal(saved.customerMessages.length,2);assert.match(saved.customerMessages[1].body,/Open Orders/);
 assert.equal((await supportCycle(opts)).created,0);assert.equal(commits,1);
});
test('ambiguous support requests become existing journey tasks without a customer response',async()=>{
 const {supportCycle}=require('../enterprise/sbc-native-service-agents-v1.cjs');
 const db={customers:[customer],customerAccounts:[{customerId:'c',active:true,passwordHash:'fixture'}],customerMessages:[{...msg,body:'Please refund my payment'}],tasks:[]};let saved=JSON.parse(JSON.stringify(db));
 const pool={query:async()=>[[{payload:JSON.stringify(saved)}]]};
 const service={db,ownerFor:()=>({id:'owner'}),task:(c,title,key)=>{const task={id:'t',tenantId:1,customerId:c.id,title,journeyTaskKey:key};db.tasks.push(task);return task;},transaction:async(work,keys,verify,shouldCommit)=>{const v=work();if(shouldCommit(v))saved=JSON.parse(JSON.stringify(db));await verify(v);return v;}};
 const opts={service,pool,tenant:1,canWrite:()=>true,clock:()=>now};
 assert.equal((await supportCycle(opts)).held,1);assert.equal(saved.tasks.length,1);assert.equal(saved.tasks[0].receivingDepartment,'Billing');assert.equal(Date.parse(saved.tasks[0].dueAt),Date.parse(msg.createdAt)+1800000);assert.equal(saved.customerMessages.length,1);assert.equal((await supportCycle(opts)).created,0);
});
test('support never reports a reply verified when workspace persistence is absent',async()=>{
 const {supportCycle}=require('../enterprise/sbc-native-service-agents-v1.cjs');
 const db={customers:[customer],customerAccounts:[{customerId:'c',active:true,passwordHash:'fixture'}],customerMessages:[msg],tasks:[]},saved=JSON.stringify(db);
 const service={db,transaction:async(work,keys,verify)=>{const v=work();await verify(v);return v;}};
 await assert.rejects(supportCycle({service,pool:{query:async()=>[[{payload:saved}]]},tenant:1,canWrite:()=>true,clock:()=>now}),/SUPPORT_READBACK_FAILED/);
});
test('native supervisor runs service agents independently and surfaces held work',async()=>{
 const {createRuntime}=require('../enterprise/sbc-autonomy-runtime-v1.cjs');const pool={};let finance=0;
 const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>true,receiptStore:()=>({cycle:async()=>({observedSlots:0,outcomes:[]})}),assignments:async()=>({processed:0,outcomes:{}}),support:async()=>{throw Error('SUPPORT_READBACK_FAILED');},finance:async()=>{finance++;return {created:1,eligible:1,held:1,remaining:0};}});
 await runtime.tick();assert.equal(finance,1);assert.equal(runtime.status().lanes.support.reason,'SUPPORT_READBACK_FAILED');assert.equal(runtime.status().lanes.finance.created,1);assert.equal(runtime.status().businessOutcome,'review_required');
});

test('opted out and protected QA customers cannot receive automated answers',()=>{
 for(const patch of [{optedOut:true},{isTestRecord:true},{status:'Archived'}])assert.equal(supportPlan(msg,{...customer,...patch},1,now).state,'REVIEW');
});
test('refunded and charged-back orders are never counted as current recorded captures',()=>{
 const r=financeReport([order('a',{status:'Refunded'}),order('b',{status:'Chargeback'}),order('c')],1);assert.equal(r.recordedCaptureCount,1);assert.equal(r.recordedOrderValueCents,19900);
});


test('support review backlog remains held until existing task is actually completed, including older requests',async()=>{
 const {supportCycle}=require('../enterprise/sbc-native-service-agents-v1.cjs');
 const db={customers:[customer],customerAccounts:[{customerId:'c',active:true,passwordHash:'fixture'}],customerMessages:[{...msg,body:'Please refund my payment'}],tasks:[{id:'old',tenantId:1,journeyTaskKey:'support:old',status:'Open'},{id:'current',tenantId:1,journeyTaskKey:'support:m',status:'Open'},{id:'closed',tenantId:1,journeyTaskKey:'support:closed',status:'Completed'},{id:'foreign',tenantId:2,journeyTaskKey:'support:foreign',status:'Open'}]};
 const pool={query:async()=>[[{payload:JSON.stringify(db)}]]};const service={db,transaction:async()=>{throw Error('Existing support reviews must not duplicate')}};
 const opts={service,pool,tenant:1,canWrite:()=>true,clock:()=>now};
 let r=await supportCycle(opts);assert.equal(r.created,0);assert.equal(r.held,2);
 db.tasks[0].status='Completed';db.tasks[1].status='Completed';r=await supportCycle(opts);assert.equal(r.created,0);assert.equal(r.held,0);
});

test('finance reports equal elapsed rolling 24h windows and month-to-date recorded order values without claiming cash or MRR',()=>{
 const at=Date.parse('2026-12-08T14:37:00Z');
 const captured=(id,iso,patch={})=>order(id,{notes:JSON.stringify({squareOrderId:'sq-'+id,squarePaymentId:'pay-'+id,squarePaymentStatus:'COMPLETED',squarePaymentCompletedAt:iso}),...patch});
 const rows=[
  captured('current','2026-12-08T13:59:59Z'),captured('boundary','2026-12-07T14:00:00Z',{price:'50.00'}),
  captured('prior','2026-12-06T14:00:00Z',{price:'100.00'}),captured('older','2026-12-01T00:00:00Z',{price:'25.00'}),
  captured('last-month','2026-11-30T23:59:59Z'),captured('future','2026-12-08T15:00:00Z'),
  captured('refund','2026-12-08T12:00:00Z',{status:'Refunded'}),
  captured('foreign','2026-12-08T12:00:00Z',{tenant_id:2}),
  captured('qa','2026-12-08T12:00:00Z',{customer_name:'SBC SYSTEM TEST — DO NOT SERVICE'}),
  captured('duplicate-a','2026-12-08T11:00:00Z'),order('duplicate-b',{notes:captured('duplicate-a','2026-12-08T11:00:00Z').notes}),
  captured('invalid','2026-12-08T12:00:00Z',{price:'9.999'})
 ];
 const r=financeReport(rows,1,at);
 const w=r.recordedValueWindows;
 assert.equal(w.asOf,'2026-12-08T14:00:00.000Z');
 assert.deepEqual([w.last24h.orderCount,w.last24h.orderValueCents],[2,24900]);
 assert.deepEqual([w.previous24h.orderCount,w.previous24h.orderValueCents],[1,10000]);
 assert.equal(w.deltaCents,14900);
 assert.equal(w.monthToDate.orderValueCents,37400);
 assert.equal(w.atOrAfterCutoffCount,1);
 assert.equal(w.mrrCents,null);assert.equal(w.bankCashCollectedCents,null);
 assert.equal(w.executionAllowed,false);assert.equal(r.ledgerChanged,false);
 assert.throws(()=>financeReport(rows,1,NaN),/FINANCE_SOURCE_UNAVAILABLE/);
});
test('finance rollup is stable within an hour, refreshes at the next cutoff and respects zero previous values',async()=>{
 let stored=null,writes=0,clock=Date.parse('2026-12-08T14:10:00Z');
 const pool={query:async(sql,args)=>{if(sql.includes('FROM sbc_orders'))return [[order('a')]];if(sql.startsWith('SELECT'))return [stored?[{value_json:stored}]:[]];writes++;stored=args[3];return [{affectedRows:1}];}};
 const opts={pool,tenant:1,canWrite:()=>true,clock:()=>clock};
 assert.equal((await financeCycle(opts)).created,1);
 assert.equal(JSON.parse(stored).recordedValueWindows.previous24h.orderValueCents,0);
 assert.equal(JSON.parse(stored).recordedValueWindows.deltaPct,null);
 clock+=20*60000;assert.equal((await financeCycle(opts)).created,0);
 clock+=40*60000;assert.equal((await financeCycle(opts)).created,1);
 assert.equal(writes,2);
});

test('finance flags shared checkout links and duplicated local order identities before recognizing captured order values',()=>{
 const withLink=(id,link,patch={})=>order(id,{notes:JSON.stringify({squareOrderId:'sq-'+id,squarePaymentId:'pay-'+id,squarePaymentStatus:'COMPLETED',squarePaymentCompletedAt:'2026-12-08T13:00:00Z',squarePaymentLinkId:link}),...patch});
 const pending=(id,link)=>order(id,{notes:JSON.stringify({squareOrderId:'sq-'+id,squarePaymentStatus:'PENDING',squarePaymentLinkId:link})});
 const r=financeReport([withLink('captured','shared-link'),pending('pending','shared-link'),
  pending('p1','pending-link'),pending('p2','pending-link'),
  withLink('local-duplicate','link-a'),withLink('local-duplicate','link-b'),
  withLink('valid','valid-link'),withLink('other','valid-link',{tenant_id:2}),
  withLink('qa','valid-link',{customer_name:'SBC SYSTEM TEST — DO NOT SERVICE'}),
  withLink('refund-local','refund-link',{status:'Refunded'})],1,now);
 assert.equal(r.recordedCaptureCount,1);
 assert.equal(r.recordedOrderValueCents,19900);
 assert.equal(r.checkoutIdentityReviewCount,6);
 assert.equal(r.sharedCheckoutLinkCount,2);
 assert.equal(r.duplicateLocalOrderIdCount,1);
 assert.equal(r.exceptions.filter(e=>e.reason==='CHECKOUT_IDENTITY_CONFLICT').length,6);
 assert.equal(r.exceptions.some(e=>JSON.stringify(e).includes('shared-link')),false);
 assert.equal(r.recordedValueWindows.last24h.orderValueCents,19900);
 assert.equal(r.ledgerChanged,false);
});
test('finance review lane retains pending checkout identity conflicts without invoking payment or outreach',async()=>{
 const p=id=>order(id,{notes:JSON.stringify({squareOrderId:'sq-'+id,squarePaymentStatus:'PENDING',squarePaymentLinkId:'same'})});
 let stored=null;
 const pool={query:async(sql,args)=>{if(sql.includes('FROM sbc_orders'))return [[p('a'),p('b')]];if(sql.startsWith('SELECT'))return [stored?[{value_json:stored}]:[]];if(!sql.includes('INSERT INTO sbc_agent_memory'))throw Error('Unexpected write');stored=args[3];return [{affectedRows:1}];}};
 const result=await financeCycle({pool,tenant:1,canWrite:()=>true,clock:()=>now});
 assert.equal(result.held,2);
 assert.equal(JSON.parse(stored).checkoutIdentityReviewCount,2);
 assert.equal(JSON.parse(stored).recordedCaptureCount,0);
});
