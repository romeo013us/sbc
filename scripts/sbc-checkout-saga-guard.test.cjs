'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const Worker=require('../workers/checkout-event-worker');
function fixture({amount=199,status='QUEUED',revenue=true,drift=false,kill=false,failWrite=false}={}){
 const checkout={id:25,tenant_id:'1',status,sku:'STARTER',order_id:'order_1',customer_id:'customer_1',lead_id:null,amount,currency:'USD',vendor_cost:amount/2,margin_pct:.5,contribution_margin:amount/2,payload_json:'{}',revenue_event_id:26,idempotency_key:'a'.repeat(64)};
 const r={id:26,checkout_ledger_id:25,event_type:'CHECKOUT_PAID',order_id:'order_1',customer_id:'customer_1',lead_id:null,sku:'STARTER',amount:drift?amount+1:amount,currency:'USD',idempotency_key:'a'.repeat(64)};
 const state={jobs:0,tasks:0,commits:0,rollbacks:0,destroyed:0,released:0,updates:[]};let snapshot;
 const tx={async beginTransaction(){snapshot=structuredClone(state)},async commit(){state.commits++},async rollback(){Object.assign(state,snapshot);state.rollbacks++},release(){state.released++},destroy(){state.destroyed++},async query(sql,args=[]){
  if(sql.includes('FROM sbc_global_settings'))return [[{setting_value:kill?'1':'0'}]];
  if(sql.includes('FROM sbc_checkout_event_ledger'))return [[checkout]];
  if(sql.includes('FROM sbc_revenue_event_ledger'))return [revenue?[r]:[]];
  if(sql.includes('FROM sbc_product_catalog'))return [[{sku:'STARTER',product_name:'Starter',product_type:'service',metadata:'{"fulfillmentVendor":"internal"}'}]];
  if(sql.includes('FROM sbc_fulfillment_tasks'))return [[]];
  if(sql.includes('FROM sbc_tenants'))return [[{id:1}]];
  if(sql.includes('INSERT INTO sbc_fulfillment_tasks')){state.tasks++;return [{insertId:2}]}
  if(sql.includes('INSERT INTO sbc_fulfillment_jobs')){state.jobs++;if(failWrite)throw Error('SIMULATED_WRITE_FAILURE');return [{affectedRows:1}]}
  if(sql.includes('UPDATE sbc_checkout_event_ledger')){state.updates.push(sql);return [{affectedRows:1}]}
  throw Error('Unexpected SQL '+sql);
 }};return {state,worker:new Worker({pool:{getConnection:async()=>tx}}),job:{payload:{tenant_id:'1',checkout_ledger_id:25}}};
}
test('a linked, consistent queued checkout stages internal work',async()=>{const f=fixture();const r=await f.worker.process(f.job);assert.equal(r.status,'FULFILLMENT_QUEUED');assert.equal(f.state.jobs,1);assert.equal(f.state.commits,1)});
test('missing or mismatched revenue evidence cannot create work',async()=>{for(const options of [{revenue:false},{drift:true}]){const f=fixture(options);const r=await f.worker.process(f.job);assert.equal(r.status,'CHECKOUT_EVIDENCE_HELD');assert.equal(f.state.jobs,0);assert.equal(f.state.tasks,0);}});
test('owner firewall blocks new jobs at exactly 10000 and above',async()=>{for(const amount of [10000,10001]){const f=fixture({amount});const r=await f.worker.process(f.job);assert.equal(r.status,'OWNER_APPROVAL_REQUIRED');assert.equal(f.state.jobs,0);assert.equal(f.state.tasks,0);}});
test('held or unaccepted state never enters fulfillment',async()=>{for(const status of ['RECEIVED','FROZEN_ECONOMIC_GUARD','REFUNDED','FROZEN_OWNER_APPROVAL']){const f=fixture({status});assert.equal((await f.worker.process(f.job)).status,'CHECKOUT_STATE_HELD');assert.equal(f.state.jobs,0)}});
test('emergency stop prevents new work',async()=>{const f=fixture({kill:true});assert.equal((await f.worker.process(f.job)).status,'FROZEN_GLOBAL_KILL_SWITCH');assert.equal(f.state.jobs,0)});
test('a local staging failure rolls back the task and job together',async()=>{const f=fixture({failWrite:true});await assert.rejects(f.worker.process(f.job),/SIMULATED_WRITE_FAILURE/);assert.equal(f.state.jobs,0);assert.equal(f.state.tasks,0);assert.equal(f.state.rollbacks,1)});
