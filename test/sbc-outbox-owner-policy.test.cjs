'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../enterprise/sbc-outbox-owner-policy.cjs');
const owner={id:'boss',tenantId:1,role:'owner',active:true},customer={id:'c1',tenantId:1,status:'Customer',email:'test@example.invalid',phone:'3055550123'};
const body={customerId:'c1',requestId:'11111111-1111-4111-8111-111111111111',channel:'email',subject:'Order update',text:'Synthetic message',approve:true};
function fixture(){
 let queries=0,rows=[{id:'c1',tenant_id:1,status:'Customer',email:customer.email,phone:customer.phone}],policy=[{contact_id:'c1',channel:'email',purpose:'marketing',suppressed:0,opt_in_proof:'recorded consent'}],db={users:[{...owner}],customers:[{...customer}]};
 const pool={query:async(sql,args)=>{queries++;assert.equal(args[0],1);if(sql.includes('FROM sbc_customers'))return [rows];if(sql.includes('sbc_revenue_touch_suppression'))return [policy];throw Error('unexpected query');}};
 return {pool,db,rows,policy,queries:()=>queries};
}
test('owner request binds exact customer, channel and stable request identity; no caller-supplied destination',async()=>{
 const f=fixture();const m=await P.prepare({pool:f.pool,db:f.db,tenant:1,actor:owner,body});
 assert.equal(m.recipient,customer.email);assert.equal(m.idempotencyKey,'owner:boss:c1:'+body.requestId);
 assert.deepEqual(await P.prepare({pool:f.pool,db:f.db,tenant:1,actor:owner,body}),m);
 await assert.rejects(P.prepare({pool:f.pool,db:f.db,tenant:1,actor:{...owner,role:'account_manager'},body}),/OWNER_REQUIRED/);
 await assert.rejects(P.prepare({pool:f.pool,db:f.db,tenant:1,actor:owner,body:{...body,recipient:'other@example.invalid'}}),/INVALID_OWNER_MESSAGE/);
});
test('dispatch rechecks cache, SQL, ownership and opt-in; ambiguity and opt-out block',async()=>{
 const f=fixture(),m=await P.prepare({pool:f.pool,db:f.db,tenant:1,actor:owner,body});
 const ctx={tenant:1,...m};
 assert.equal(await P.authorize({pool:f.pool,db:f.db,context:ctx}),true);
 f.policy[0].suppressed=1;assert.equal(await P.authorize({pool:f.pool,db:f.db,context:ctx}),false);
 f.policy[0].suppressed=0;f.db.customers[0].email='changed@example.invalid';assert.equal(await P.authorize({pool:f.pool,db:f.db,context:ctx}),false);
 f.db.customers[0].email=customer.email;f.rows.push({...f.rows[0],id:'c2'});assert.equal(await P.authorize({pool:f.pool,db:f.db,context:ctx}),false);
 f.rows.pop();f.db.users[0].active=false;assert.equal(await P.authorize({pool:f.pool,db:f.db,context:ctx}),false);
});

test('transport refuses a recipient or owner changed after queue authorization',async()=>{
 const f=fixture(),m=await P.prepare({pool:f.pool,db:f.db,tenant:1,actor:owner,body}),context={tenant:1,...m};
 assert.equal(P.currentCustomer(f.db,context).id,'c1');
 f.db.customers[0].email='changed@example.invalid';assert.equal(P.currentCustomer(f.db,context),null);
 f.db.customers[0].email=customer.email;f.db.users[0].active=false;assert.equal(P.currentCustomer(f.db,context),null);
});
