'use strict';
// Shared by the existing briefing and daily report endpoints. No credentials,
// network dependencies, prompts, ledger reservations or generated predictions.
const {businessDate,validDay}=require('./sbc-marketing-readback.cjs');
const {isSuppressed}=require('./sbc-call-command-live-v3.cjs');
const {isQaCustomer,isQaOrder}=require('./sbc-revenue-reporting-truth-v66142.cjs');
const titles=Object.freeze({owner:'Owner',manager:'Manager',lead_researcher:'Lead research',
 account_manager:'Account manager',caller:'Sales',fulfillment:'Fulfillment'});
function scoped(row,tenant){
 const ids=[row?.tenantId,row?.tenant_id].filter(x=>x!=null);
 return ids.length>0&&ids.every(id=>id===tenant||id===String(tenant));
}
const clean=x=>String(x??'').trim().toLowerCase();
const activeLead=x=>['lead','new','qualified','prospect','contacted','sales ready'].includes(clean(x.status))&&
 !isSuppressed(x,x)&&!x._recoveryProjection&&!x.isTestRecord&&!x.test&&!isQaCustomer(x);
function build({tenant,user,db,clock=Date.now,daily=false}){
 const role=user?.role,uid=user?.id;
 if(!Number.isSafeInteger(tenant)||tenant<1||!uid||user.active===false||!Object.hasOwn(titles,role)||
   ((user.tenantId!=null||user.tenant_id!=null)&&!scoped(user,tenant)))throw Error('BRIEFING_ACCESS_DENIED');
 const now=clock(),day=businessDate(now),end=new Date(Date.parse(day+'T00:00:00Z')+30*86400000).toISOString().slice(0,10);
 const owner=role==='owner';
 const mine=row=>String(row.assignedTo??row.assigned_to??'')===String(uid);
 const rows=k=>Array.isArray(db?.[k])?db[k].filter(r=>scoped(r,tenant)&&(owner||mine(r))):null;
 const customers=rows('customers')?.filter(activeLead);
 const tasks=rows('tasks')?.filter(t=>['open','pending','in progress','blocked','overdue'].includes(clean(t.status)));
 const orders=rows('orders')?.filter(o=>!isQaOrder(o)&&!o.test&&!o.isTestRecord&&
  ['new','pending','processing','in progress','paid','awaiting payment','payment pending','pending payment'].includes(clean(o.status)));
 const quotes=rows('quotes')?.filter(q=>['sent','proposal sent'].includes(clean(q.status)));
 const renewals=rows('renewals')?.filter(r=>['upcoming','due','overdue','contacted','follow_up','needs_approval'].includes(clean(r.status)));
 const count=(list,predicate)=>list?.filter(predicate).length??null;
 const dated=(v,from,to)=>typeof v==='string'&&validDay(v)&&v>=from&&v<=to;
 const facts=[],metrics={};
 function fact(key,label,n){metrics[key]=n;facts.push(label+' — '+(n===null?'unavailable':n.toLocaleString('en-US')));}
 fact(owner?'openTasks':'myOpenTasks',owner?'Open tasks':'My open tasks',tasks?.length??null);
 fact('overdueTasks','Past the task deadline',count(tasks,t=>Date.parse(t.dueAt)<now));
 if(owner||['account_manager','caller','lead_researcher'].includes(role)){
  fact(owner?'newLeads':'assignedLeads',owner?'New or lead status':'My active leads',owner?count(customers,c=>['lead','new'].includes(clean(c.status))):customers?.length??null);
  fact('overdueFollowUps','Past follow-up date',count(customers,c=>dated(c.followUp??c.follow_up,'0001-01-01',day)&&(c.followUp??c.follow_up)<day));
  fact('dueToday','Follow-ups today',count(customers,c=>(c.followUp??c.follow_up)===day));
  if(owner||role==='lead_researcher'){
   fact('missingPhone','Missing phone',count(customers,c=>!clean(c.phone)));
   fact('missingEmail','Missing email',count(customers,c=>!clean(c.email)));
  }
 }
 if(owner||role==='fulfillment'){
  fact('openOrders',owner?'Open order records':'My open orders',orders?.length??null);
  fact('paidAwaitingDelivery','Marked paid without recorded delivery',count(orders,o=>clean(o.status)==='paid'&&
   !['fulfilled','completed','delivered'].includes(clean(o.fulfillmentStatus??o.fulfillment_status))));
 }
 if(owner){
  fact('pendingQuotes','Sent quotes',quotes?.length??null);
  fact('expiredQuotes','Sent quotes past validity',count(quotes,q=>dated(q.validUntil??q.valid_until,'0001-01-01',day)&&(q.validUntil??q.valid_until)<day));
  fact('renewals30','Renewals due today through 30 days',count(renewals,r=>dated(r.dueDate??r.due_date,day,end)));
  fact('overdueRenewals','Renewals past due',count(renewals,r=>dated(r.dueDate??r.due_date,'0001-01-01',day)&&(r.dueDate??r.due_date)<day));
 }
 const actions=[];
 if(Object.values(metrics).includes(null))actions.push('Refresh missing workspace data before relying on these counts.');
 if(metrics.paidAwaitingDelivery)actions.push('Check payment evidence and outstanding delivery steps in Orders.');
 if(metrics.overdueRenewals)actions.push('Reconcile overdue renewals with provider records.');
 if(metrics.overdueTasks)actions.push('Review overdue items in Tasks.');
 if(metrics.expiredQuotes)actions.push('Check expired proposals before reissuing quotes.');
 if(['owner','caller','account_manager'].includes(role)&&(metrics.overdueFollowUps||metrics.dueToday))actions.push('Review follow-ups and current contact permissions in Sales.');
 if(metrics.missingPhone||metrics.missingEmail)actions.push('Verify missing contact details in Research.');
 if(!actions.length)actions.push(tasks?.length?'Start with the next assigned task.':'Check the latest handoffs before taking on new work.');
 const generatedAt=new Date(now).toISOString(),title=titles[role];
 const text=[title+' · '+day+' ET',...facts,...actions.slice(0,3)].join('\n');
 return {ok:true,mode:'local_rules',externalCalls:0,aiCostCents:0,generatedAt,role,profile:{title},metrics,text,
  ...(daily?{snapshot:{generatedAt,day,scope:owner?'tenant':'assigned',metrics,actions:actions.slice(0,3)}}:{})};
}
function handler({getDb,tenantOf,daily=false,clock=Date.now}){
 return (req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  try{
   const tenant=tenantOf(req);
   const result=build({tenant,user:req.user,db:getDb(),daily,clock});
   return res.json({...result,viewerId:String(req.user.id),tenantId:tenant});
  }
  catch(e){const denied=e?.message==='BRIEFING_ACCESS_DENIED';return res.status(denied?403:503).json({ok:false,error:denied?'BRIEFING_ACCESS_DENIED':'BRIEFING_UNAVAILABLE'});}
 };
}
module.exports={build,handler,scoped};
