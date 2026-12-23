'use strict';
const assert=require('node:assert/strict');
const {register}=require('../routes/crm-missing-phone-cleanup.cjs');
const handlers={},missingPhone=value=>['','-','—','–','n/a','na','none','null'].includes(String(value??'').trim().toLowerCase());
const app={get:(path,auth,fn)=>handlers['GET '+path]=fn,post:(path,auth,fn)=>handlers['POST '+path]=fn};
const tenantForRead=()=>7;
function response(){return {code:200,body:null,headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(v){this.body=v;return this;}};}
function fixture({rows,failUpdate=false}){
 const state={rows:rows.map(x=>({...x})),activities:[],committed:false,rolledBack:false};
 const eligible=r=>r.tenant_id===7&&!['customer','deleted'].includes(String(r.status||'').trim().toLowerCase())&&missingPhone(r.phone);
 const conn={
  async beginTransaction(){},async rollback(){state.rolledBack=true;},async commit(){state.committed=true;},release(){},
  async query(sql,args){
   if(sql.startsWith('SELECT id,business_name'))return [state.rows.filter(eligible)];
   if(sql.startsWith('UPDATE sbc_customers')){if(failUpdate)throw Error('db');const r=state.rows.find(x=>x.id===args[2]&&x.tenant_id===args[1]);if(!r)return [{affectedRows:0}];r.status='Deleted';return [{affectedRows:1}];}
   if(sql.startsWith('INSERT INTO sbc_activities')){state.activities.push(args);return [{affectedRows:1}];}
   if(sql.startsWith('SELECT COUNT(*)'))return [[{n:state.rows.filter(eligible).length}]];
   throw Error('unexpected query '+sql);
  }
 };
 const ctx={recoveryRequired:()=>false,mysqlPool:{getConnection:async()=>conn,query:async()=>[[{n:state.rows.filter(eligible).length}]]},db:{customers:state.rows.map(r=>({...r}))}};
 register(app,{auth:()=>{},getContext:()=>ctx,tenantForRead});
 return {state,ctx};
}
(async()=>{
 const records=[{id:'blank',tenant_id:7,status:'Lead',phone:''},{id:'null',tenant_id:7,status:'Prospect',phone:null},{id:'space',tenant_id:7,status:'Contacted',phone:'  '},{id:'dash',tenant_id:7,status:'Lead',phone:'—'},{id:'customer',tenant_id:7,status:'Customer',phone:''},{id:'hasphone',tenant_id:7,status:'Lead',phone:'3055550100'},{id:'foreign',tenant_id:8,status:'Lead',phone:''}];
 let f=fixture({rows:records}),res=response();
 await handlers['POST /api/owner/crm/missing-phone-cleanup']({user:{role:'owner'},body:{confirm:true,expectedCount:4}},res);
 assert.equal(res.code,200);assert.equal(res.body.softDeleted,4);assert.equal(res.body.remainingMissingPhoneLeads,0);
 assert.equal(f.state.rows.find(r=>r.id==='customer').status,'Customer');
 assert.equal(f.state.rows.find(r=>r.id==='hasphone').status,'Lead');
 assert.equal(f.state.rows.find(r=>r.id==='foreign').status,'Lead');
 assert.equal(f.ctx.db.customers.some(r=>r.id==='blank'),false);
 assert.equal(f.state.activities.length,4);assert.equal(f.state.committed,true);
 f=fixture({rows:records});res=response();
 await handlers['POST /api/owner/crm/missing-phone-cleanup']({user:{role:'owner'},body:{confirm:true,expectedCount:3}},res);
 assert.equal(res.code,409);assert.equal(f.state.committed,false);assert.equal(f.state.rolledBack,true);
 f=fixture({rows:records,failUpdate:true});res=response();
 await handlers['POST /api/owner/crm/missing-phone-cleanup']({user:{role:'owner'},body:{confirm:true,expectedCount:4}},res);
 assert.equal(res.code,503);assert.equal(f.state.rolledBack,true);
 res=response();await handlers['POST /api/owner/crm/missing-phone-cleanup']({user:{role:'account_manager'},body:{confirm:true,expectedCount:4}},res);assert.equal(res.code,403);
 console.log('PASS: tenant-scoped owner cleanup soft-deletes blank/placeholder phone leads, preserves customers/numbered/foreign records, rejects count drift, and rolls back failures.');
})().catch(e=>{console.error(e);process.exitCode=1;});
