'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createSquareWebhook}=require('../routes/sbc-square-webhook-v1.cjs');
function fixture(){
 const records=[],jobs=[];let writes=0,ready=true,save=async()=>{};
 const context={squareSignatureValid:()=>true,safeJsonParse:JSON.parse,squareWebhookRecords:()=>records,processPendingSquareWebhooks:async()=>{},now:()=>new Date().toISOString(),saveData:()=>{writes++;return save();},MONETIZATION_QUEUE:{enqueue:async job=>{jobs.push(job);}},mysqlPool:{},writerReady:()=>ready};
 const route=createSquareWebhook(()=>context);
 const request=(id='evt_fixture')=>({body:{event_id:id,type:'payment.updated'},headers:{'x-square-hmacsha256-signature':'fixture'}});
 const response=()=>({code:null,status(n){this.code=n;return this;},json(v){this.body=v;return this;}});
 return {records,jobs,context,route,request,response,writes:()=>writes,save:f=>save=f,close:()=>ready=false};
}
test('concurrent duplicate webhook waits for the original durable receipt and enqueues once',async()=>{
 const f=fixture();let release;f.save(()=>new Promise(r=>release=r));
 const a=f.response(),b=f.response(),one=f.route(f.request(),a),two=f.route(f.request(),b);
 await Promise.resolve();assert.equal(a.code,null);assert.equal(b.code,null);assert.equal(f.writes(),1);
 release();await Promise.all([one,two]);assert.equal(a.code,200);assert.equal(b.code,200);assert.equal(b.body.duplicate,true);assert.equal(f.records.length,1);assert.equal(f.jobs.length,1);
});
test('failed receipt persistence rejects both concurrent requests and allows a later retry',async()=>{
 const f=fixture();let reject;f.save(()=>new Promise((_,r)=>reject=r));const a=f.response(),b=f.response();
 const one=f.route(f.request(),a),two=f.route(f.request(),b);reject(Error('fixture failure'));await Promise.all([one,two]);
 assert.equal(a.code,503);assert.equal(b.code,503);assert.equal(f.records.length,0);assert.equal(f.jobs.length,0);
 f.save(async()=>{});const retry=f.response();await f.route(f.request(),retry);assert.equal(retry.code,200);assert.equal(f.jobs.length,1);
});
test('read-only, skipped persistence and unavailable database do not acknowledge or enqueue payment receipts',async()=>{
 for(const mode of ['closed','skipped','missing']){
  const f=fixture();if(mode==='closed')f.close();if(mode==='skipped')f.save(async()=>({skipped:true}));if(mode==='missing')f.context.mysqlPool=null;
  const res=f.response();await f.route(f.request(),res);assert.equal(res.code,503);assert.equal(f.records.length,0);assert.equal(f.jobs.length,0);
 }
});
test('a full receipt queue never silently discards unresolved events',async()=>{
 const f=fixture();for(let i=0;i<5000;i++)f.records.push({eventId:'old'+i,status:'RETRY'});
 const res=f.response();await f.route(f.request(),res);assert.equal(res.code,503);assert.equal(f.records.length,5000);assert.equal(f.jobs.length,0);
});
test('an in-flight or stored event id cannot be reused with different payment details',async()=>{
 const f=fixture();let release;f.save(()=>new Promise(r=>release=r));
 const first=f.response(),other=f.response(),later=f.response(),changed=f.request();
 changed.body.data={object:{payment:{id:'different'}}};
 const a=f.route(f.request(),first),b=f.route(changed,other);
 release();await Promise.all([a,b]);await f.route(changed,later);
 assert.equal(first.code,200);assert.equal(other.code,409);assert.equal(later.code,409);
 assert.equal(f.writes(),1);assert.equal(f.jobs.length,1);
});
test('loss of the writer during persistence cannot acknowledge a receipt',async()=>{
 const f=fixture();f.save(async()=>{f.close();});
 const res=f.response();await f.route(f.request(),res);assert.equal(res.code,503);
 assert.equal(f.records.length,0);assert.equal(f.jobs.length,0);
});
test('a denied Square signature cannot parse, write or enqueue even a valid-looking event',async()=>{
 const f=fixture(),res=f.response();
 f.context.squareSignatureValid=()=>false;
 f.context.safeJsonParse=()=>assert.fail('signature must precede parsing');
 await f.route(f.request(),res);
 assert.equal(res.code,403);assert.equal(f.writes(),0);
 assert.equal(f.records.length,0);assert.equal(f.jobs.length,0);
});
