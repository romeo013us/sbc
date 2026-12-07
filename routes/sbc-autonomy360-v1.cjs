'use strict';
const {createStore}=require('../enterprise/sbc-autonomy-ledger-v1.cjs');
const EVENTS=require('../enterprise/sbc-autonomy-business-events-v1.cjs');
const {businessDate,validDay}=require('../enterprise/sbc-marketing-readback.cjs');
function register(app,{auth,ownerOnly,tenantOf,corporateTenant,getPool,canWrite,clock=Date.now}){
 function mount(method,path,handler){app[method](path,auth,ownerOnly,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{const tenant=tenantOf(req);if(tenant!==corporateTenant)return res.status(403).json({ok:false,error:'SBC_BUSINESS_ACCOUNT_REQUIRED'});
   const day=req.query.day??businessDate(clock());if(!validDay(day)||day>businessDate(clock())||Date.parse(day+'T00:00:00Z')<clock()-32*86400000)return res.status(400).json({ok:false,error:'INVALID_REPORT_DATE'});
   const pool=getPool();if(!pool)return res.status(503).json({ok:false,error:'AUTONOMY_MYSQL_UNAVAILABLE'});
   if(method==='post'&&canWrite()!==true)return res.status(423).json({ok:false,error:'AUTONOMY_WRITER_CLOSED'});
   const store=createStore(pool,{canWrite});res.json({ok:true,day,...await handler(store,tenant,day)});
  }catch(e){res.status(503).json({ok:false,error:'AUTONOMY_LEDGER_UNAVAILABLE'});}
 });}
 mount('get','/api/owner/autonomy360/status',async(store,tenant,day)=>({jobs:await store.summary(tenant,day),coverageComplete:false,score:null,externalCalls:0,publicationPerformed:false}));
 mount('post','/api/owner/autonomy360/reconcile',async(store,tenant,day)=>store.cycle(tenant,day));
 mount('get','/api/owner/autonomy360/business-events',async(_store,tenant)=>({events:await EVENTS.summary(getPool(),tenant),coverageComplete:false,score:null,externalCalls:0}));
 mount('post','/api/owner/autonomy360/business-events/reconcile',async(_store,tenant)=>EVENTS.reconcileAssignments(getPool(),tenant,{canWrite}));
}
module.exports={register};
