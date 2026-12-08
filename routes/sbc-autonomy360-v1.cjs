'use strict';
const {createStore}=require('../enterprise/sbc-autonomy-ledger-v1.cjs');
const EVENTS=require('../enterprise/sbc-autonomy-business-events-v1.cjs');
const {businessDate,validDay}=require('../enterprise/sbc-marketing-readback.cjs');
const {createRuntime}=require('../enterprise/sbc-autonomy-runtime-v1.cjs');
const ACADEMY_DIRECTOR=require('../enterprise/sbc-academy-director-v1.cjs');
const AM_GATES=require('../enterprise/sbc-am-academy-gates-v1.cjs');
function register(app,{auth,ownerOnly,tenantOf,corporateTenant,getPool,canWrite,reconcilePaidOrders,reconcileInquiryTasks,getDb,clock=Date.now,backgroundRuntime=process.env.NODE_ENV==='production'&&process.env.SBC_RUNTIME_ROLE==='writer'&&process.env.SBC_AUTONOMY_RUNTIME_ENABLED!=='false'}){
 const runtime=createRuntime({tenant:corporateTenant,getPool,canWrite,clock,inquiries:reconcileInquiryTasks,delivery:reconcilePaidOrders,academy:typeof getDb==='function'?(tenant,options)=>{const pool=getPool();return ACADEMY_DIRECTOR.cycle({db:getDb(),pool,tenant,canWrite:()=>canWrite()===true&&getPool()===pool,amGates:AM_GATES,limit:options.limit});}:undefined,log:e=>console.info('[SBC_AUTONOMY360] '+JSON.stringify(e))});
 if(backgroundRuntime===true)runtime.start();
 app.get('/api/sbc/academy-director/v1/my-guidance',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{const tenant=tenantOf(req),db=typeof getDb==='function'?getDb():null;const user=(db?.users||[]).find(u=>String(u.id)===String(req.user?.id)&&Number(u.tenantId)===tenant&&u.role===req.user?.role&&u.active!==false);
   const expected=ACADEMY_DIRECTOR.plan(db,user,tenant,{amGates:AM_GATES});if(!expected)return res.status(403).json({ok:false,error:'ACADEMY_GUIDANCE_DENIED'});
   const pool=getPool();if(!pool)return res.status(503).json({ok:false,error:'ACADEMY_GUIDANCE_UNAVAILABLE'});
   const stored=await ACADEMY_DIRECTOR.read(pool,tenant,user.id);if(!ACADEMY_DIRECTOR.matches(stored,expected))return res.json({ok:true,state:'PENDING_REFRESH',guidance:null});
   return res.json({ok:true,state:'VERIFIED_GUIDANCE',guidance:expected});
  }catch{return res.status(503).json({ok:false,error:'ACADEMY_GUIDANCE_UNAVAILABLE'});}
 });
 app.get('/api/owner/autonomy360/runtime',auth,ownerOnly,(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{if(tenantOf(req)!==corporateTenant)return res.status(403).json({ok:false,error:'SBC_BUSINESS_ACCOUNT_REQUIRED'});res.json({ok:true,...runtime.status()});}catch{return res.status(503).json({ok:false,error:'AUTONOMY_RUNTIME_UNAVAILABLE'});}
 });
 function mount(method,path,handler){app[method](path,auth,ownerOnly,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{const tenant=tenantOf(req);if(tenant!==corporateTenant)return res.status(403).json({ok:false,error:'SBC_BUSINESS_ACCOUNT_REQUIRED'});
   const day=req.query.day??businessDate(clock());if(!validDay(day)||day>businessDate(clock())||Date.parse(day+'T00:00:00Z')<clock()-32*86400000)return res.status(400).json({ok:false,error:'INVALID_REPORT_DATE'});
   const pool=getPool();if(!pool)return res.status(503).json({ok:false,error:'AUTONOMY_MYSQL_UNAVAILABLE'});
   if(method==='post'&&canWrite()!==true)return res.status(423).json({ok:false,error:'AUTONOMY_WRITER_CLOSED'});
   const store=createStore(pool,{canWrite});res.json({ok:true,day,...await handler(store,tenant,day)});
  }catch(e){res.status(503).json({ok:false,error:'AUTONOMY_LEDGER_UNAVAILABLE'});}
 });}
 mount('get','/api/owner/autonomy360/status',async(store,tenant,day)=>({jobs:await store.summary(tenant,day),coverageComplete:false,score:null,externalCalls:0,publicationPerformed:false,runtime:runtime.status()}));
 mount('post','/api/owner/autonomy360/reconcile',async(store,tenant,day)=>store.cycle(tenant,day));
 mount('get','/api/owner/autonomy360/business-events',async(_store,tenant)=>({events:await EVENTS.summary(getPool(),tenant),coverageComplete:false,score:null,externalCalls:0}));
 mount('post','/api/owner/autonomy360/business-events/reconcile',async(_store,tenant)=>EVENTS.reconcileAssignments(getPool(),tenant,{canWrite}));
 return {stop:()=>runtime.stop()};
}
module.exports={register};
