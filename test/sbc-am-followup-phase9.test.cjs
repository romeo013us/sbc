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
