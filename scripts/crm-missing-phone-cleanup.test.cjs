'use strict';
const assert=require('node:assert/strict');
const {register}=require('../routes/crm-missing-phone-cleanup.cjs');
const handlers={};
const app={get:(path,auth,fn)=>handlers['GET '+path]=fn,post:(path,auth,fn)=>handlers['POST '+path]=fn};
const tenantForRead=()=>7;
function response(){return {code:200,body:null,headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(v){this.body=v;return this;}};}
function fixture({rows,expectedCount,failUpdate=false}){
 const state={rows:rows.map(x=>({...x})),activities:[],committed:false,rolledBack:false};
 const conn={
  async beginTransaction(){},
  async rollback(){state.rolledBack=true;},
  async commit(){state.committed=true;},
  release(){},
  async query(sql,args){
   if(sql.startsWith('SELECT id,business_name'))return [state.rows.filter(r=>r.tenant_id===args[0]&&String(r.status||'').trim().toLowerCase()!=='customer'&&String(r.status||'').trim().toLowerCase()!=='deleted'&&(!String(r.phone||'').trim()))];
   if(sql.startsWith("UPDATE sbc_customers")){if(failUpdate)throw Error('db');const r=state.rows.find(x=>x.id===args[2]&&x.tenant_id===args[1]);if(!r)return [{affectedRows:0}];r.status='Deleted';return [{affectedRows:1}];}
   if(sql.startsWith('INSERT INTO sbc_activities')){state.activities.push(args);return [{affectedRows:1}];}
   if(sql.startsWith('SELECT COUNT(*)')){return [[{n:state.rows.filter(r=>r.tenant_id===args[0]&&String(r.status||'').toLowerCase()!=='customer'&&String(r.status||'').toLowerCase()!=='deleted'&&!String(r.phone||'').trim()).length}]];}
   throw Error('unexpected query '+sql);
  }
 };
 const ctx={recoveryRequired:()=>false,mysqlPool:{getConnection:async()=>conn,query:async(sql,args)=>[[{n:state.rows.filter(r=>r.tenant_id===args[0]&&String(r.status||'').toLowerCase()!=='customer'&&String(r.status||'').toLowerCase()!=='deleted'&&!String(r.phone||'').trim()).length}]]},db:{customers:state.rows.map(r=>({...r}))}};
 register(app,{auth:()=>{},getContext:()=>ctx,tenantForRead});
 return {state,ctx};
}
(async()=>{
 const records=[{id:'blank',tenant_id:7,status:'Lead',phone:''},{id:'null',tenant_id:7,status:'Prospect',phone:null},{id:'space',tenant_id:7,status:'Contacted',phone:'  '},{id:'customer',tenant_id:7,status:'Customer',phone:''},{id:'hasphone',tenant_id:7,status:'Lead',phone:'3055550100'},{id:'foreign',tenant_id:8,status:'Lead',phone:''}];
 let f=fixture({rows:records});
 let res=response();await handlers['POST /api/owner/crm/missing-phone-cleanup']({user:{role:'owner'},body:{confirm:true,expectedCount:3}},res);
 assert.equal(res.code,200);assert.equal(res.body.softDeleted,3);assert.equal(res.body.remainingMissingPhoneLeads,0);
 assert.equal(f.state.rows.find(r=>r.id==='customer').status,'Customer');
 assert.equal(f.state.rows.find(r=>r.id==='hasphone').status,'Lead');
 assert.equal(f.state.rows.find(r=>r.id==='foreign').status,'Lead');
 assert.equal(f.ctx.db.customers.some(r=>r.id==='blank'),false);
 assert.equal(f.state.activities.length,3);assert.equal(f.state.committed,true);
 f=fixture({rows:records});res=response();await handlers['POST /api/owner/crm/missing-phone-cleanup']({user:{role:'owner'},body:{confirm:true,expectedCount:2}},res);
 assert.equal(res.code,409);assert.equal(f.state.committed,false);assert.equal(f.state.rolledBack,true);
 f=fixture({rows:records,failUpdate:true});res=response();await handlers['POST /api/owner/crm/missing-phone-cleanup']({user:{role:'owner'},body:{confirm:true,expectedCount:3}},res);
 assert.equal(res.code,503);assert.equal(f.state.rolledBack,true);
 res=response();await handlers['POST /api/owner/crm/missing-phone-cleanup']({user:{role:'account_manager'},body:{confirm:true,expectedCount:3}},res);assert.equal(res.code,403);
 console.log('PASS: missing-phone cleanup is tenant-scoped, owner-only, count-confirmed, soft-delete-only, preserves customers and rolls back failures.');
})().catch(e=>{console.error(e);process.exitCode=1;});
