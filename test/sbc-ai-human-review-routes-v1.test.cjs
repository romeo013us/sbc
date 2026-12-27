'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHandlers,registerSbcAiHumanReviewRoutes}=require('../enterprise/sbc-ai-human-review-routes-v1.cjs');
const events=require('../enterprise/sbc-automation-events.cjs');
function response(){return{statusCode:200,headers:{},body:null,status(n){this.statusCode=n;return this;},setHeader(k,v){this.headers[k]=v;},json(value){this.body=value;return this;}};}
function setup({store,crm={customerId:'verified-customer'},pool=null}={}){
 const context={tenantId:7,writerLeaseReady:true,reviewStore:store,pool};
 return{handlers:createHandlers({getRuntimeContext:()=>context,loadCustomerContext:async(_req,id)=>id==='requested-customer'?crm:null}),context};
}
test('status reports disabled state without enabling execution',async()=>{
 const {handlers}=setup({store:{enabled:false}});
 const res=response();await handlers.status({},res);
 assert.equal(res.body.enabled,false);assert.equal(res.body.approvalExecutesActions,false);
});
test('list uses verified CRM customer and server tenant, not client scope',async()=>{
 let args;
 const store={enabled:true,async list(value){args=value;return[];}};
 const {handlers}=setup({store});
 const req={query:{customerId:'requested-customer',status:'pending',limit:'500',tenantId:'999'},user:{id:'owner',role:'owner'}};
 const res=response();await handlers.list(req,res);
 assert.equal(res.statusCode,200);assert.equal(args.tenantId,7);assert.equal(args.customerId,'verified-customer');assert.equal(args.limit,100);
});
test('decision scope is server-derived and returns the review store result',async()=>{
 let args;
 const store={enabled:true,async decide(value){args=value;return{reviewId:'12',status:'approved',actionExecuted:false,requiresSeparateAuthorization:true};}};
 const {handlers}=setup({store});
 const req={body:{customerId:'requested-customer',tenantId:999,reviewId:'12',decision:'approved'},user:{id:'owner',role:'owner'}};
 const res=response();await handlers.decide(req,res);
 assert.equal(res.statusCode,200);assert.equal(args.tenantId,7);assert.equal(args.customerId,'verified-customer');assert.equal(args.reviewId,'12');
 assert.equal(res.body.actionExecuted,false);
});
test('missing or unverified CRM scope fails closed before store access',async()=>{
 let calls=0;const store={enabled:true,async list(){calls++;return[];}};
 const {handlers}=setup({store,crm:null});
 const res=response();await handlers.list({query:{customerId:'requested-customer'},user:{id:'owner',role:'owner'}},res);
 assert.equal(res.statusCode,503);assert.equal(calls,0);
});
test('route registration requires auth and owner middleware on every endpoint',()=>{
 const routes=[];
 const app={get(path,...handlers){routes.push({method:'GET',path,handlers});},post(path,...handlers){routes.push({method:'POST',path,handlers});}};
 const auth=()=>{},ownerOnly=()=>{};
 registerSbcAiHumanReviewRoutes(app,{auth,ownerOnly,getRuntimeContext:()=>({})});
 assert.equal(routes.length,4);assert.ok(routes.every(r=>r.handlers[0]===auth&&r.handlers[1]===ownerOnly));
});

test('tenant queue listing works without client customer scope and uses request tenant',async()=>{
 let args;
 const store={enabled:true,async listTenant(value){args=value;return[];}};
 const {handlers}=setup({store});
 const res=response();await handlers.list({query:{status:'pending'},user:{id:'owner',role:'owner'}},res);
 assert.equal(res.statusCode,200);assert.equal(args.tenantId,7);assert.equal(args.customerId,undefined);
 assert.equal(res.body.scope,'tenant');
});

test('owner can plan a bounded automation batch into review items without executing actions',async()=>{
 const envelope=events.envelope(7,'lead.stale','requested-customer');
 const row={id:envelope.key,tenant_id:7,entity_type:'sbc_automation',event_type:'lead.stale',entity_id:'requested-customer',payload_json:JSON.stringify({v:1,department:envelope.department})};
 let submitted=0;
 const store={enabled:true,async submit(value){submitted++;assert.equal(value.customerId,'verified-customer');return{reviewId:'55',reviewStatus:'pending'};}};
 const pool={async query(_sql,args){assert.equal(args[0],7);assert.equal(args[1],20);return[[row]];}};
 const {handlers}=setup({store,pool});
 const res=response();await handlers.planAutomation({body:{limit:99},user:{id:'owner',role:'owner'}},res);
 assert.equal(res.statusCode,200);assert.equal(res.body.queued,1);assert.equal(submitted,1);
 assert.equal(res.body.results[0].executionEnabled,false);
});
test('automation review planning fails closed when queue access is unavailable',async()=>{
 const {handlers}=setup({store:{enabled:true},pool:null});
 const res=response();await handlers.planAutomation({body:{},user:{id:'owner',role:'owner'}},res);
 assert.equal(res.statusCode,503);assert.equal(res.body.error,'AUTOMATION_QUEUE_READER_UNAVAILABLE');
});
