'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const crypto=require('node:crypto');
const server=fs.readFileSync(require('node:path').join(__dirname,'../server.js'),'utf8');
function setup({failAt=0,readFail=false}={}){
 const handlers={},customers=[],logs=[];let calls=0,commits=0,rollbacks=0,released=0;
 const missing=()=>Object.assign(Error('private database schema details'),{code:'ER_NO_SUCH_TABLE'});
 const conn={beginTransaction:async()=>{},query:async()=>{if(++calls===failAt)throw missing();return [{affectedRows:1}]},commit:async()=>{commits++},rollback:async()=>{rollbacks++},release:()=>{released++}};
 const mysqlPool={getConnection:async()=>conn,query:async(sql)=>{if(sql.startsWith('SELECT')){if(readFail)throw missing();return [[]]}return conn.query(sql)}};
 const env={app:{get:(p,...f)=>handlers.GET=f.at(-1),post:(p,...f)=>handlers.POST=f.at(-1)},auth:()=>{},requireCapability:()=>()=>{},mysqlPool,crypto,id:p=>p+'-id',now:()=>new Date().toISOString(),requireRequestTenant:()=>1,sqlDateTime:x=>x,safeJsonParse:JSON.parse,db:{customers},V452:{appendRecord:async()=>{},telemetry:()=>{}},enqueueLeadAssist:()=>{},saveData:async()=>{},audit:()=>{},console:{error:(...a)=>logs.push(a.join(' ')),warn:()=>{}}};
 for(const method of ['post','get']){const line=server.split('\n').find(s=>s.startsWith("app."+method+"('/api/kim/lead-submissions',"));assert.ok(line);vm.runInNewContext(line,env);}
 const req={body:{businessName:'Synthetic test business'},user:{id:'am1',name:'Test'},requestId:'r1'};
 const res={statusCode:200,status(n){this.statusCode=n;return this},json(x){this.body=x;return this}};
 return {handlers,req,res,customers,logs,stats:()=>({commits,rollbacks,released})};
}
test('missing lead table returns controlled 503 rather than rejecting the request or creating a customer',async()=>{
 const f=setup({failAt:1});await f.handlers.POST(f.req,f.res);assert.equal(f.res.statusCode,503);assert.equal(f.res.body.code,'LEAD_SUBMISSION_UNCONFIRMED');assert.equal(f.customers.length,0);assert.equal(f.stats().rollbacks,1);assert.equal(f.stats().released,1);assert.doesNotMatch(JSON.stringify(f.res.body),/private database/);
});
test('missing ingress log rolls back both SQL writes and does not create a customer',async()=>{
 const f=setup({failAt:2});await f.handlers.POST(f.req,f.res);assert.equal(f.res.statusCode,503);assert.equal(f.customers.length,0);assert.equal(f.stats().commits,0);assert.equal(f.stats().rollbacks,1);assert.equal(f.stats().released,1);
});
test('successful submission commits both SQL writes before creating the customer',async()=>{
 const f=setup();await f.handlers.POST(f.req,f.res);assert.equal(f.res.statusCode,201);assert.equal(f.res.body.ok,true);assert.equal(f.customers.length,1);assert.equal(f.stats().commits,1);assert.equal(f.stats().released,1);
});
test('missing table on GET reports unavailability, not an empty successful result',async()=>{
 const f=setup({readFail:true});await f.handlers.GET(f.req,f.res);assert.equal(f.res.statusCode,503);assert.equal(f.res.body.code,'LEAD_SUBMISSIONS_UNAVAILABLE');assert.doesNotMatch(JSON.stringify(f.res.body),/private database/);
});
