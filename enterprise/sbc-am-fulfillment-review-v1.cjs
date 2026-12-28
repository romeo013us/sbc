'use strict';
// Read-side review of existing customer journey records; never a release or payment gate.
const keys=['intake','build','qa','approval','release','delivery'];
const scoped=(x,t)=>x&&Number(x.tenantId??x.tenant_id)===t&&(x.tenantId==null||x.tenant_id==null||Number(x.tenantId)===Number(x.tenant_id));
const closed=t=>/^(completed|closed|canceled|cancelled)$/i.test(String(t?.status||''));
function review({order,tenantId,paid,qa,plan,tasks,now=Date.now(),intakeNotice}={}){
 const base={schema:'SBC_AM_FULFILLMENT_REVIEW_V1',readOnly:true,deliveryAuthorized:false,deliveryCertified:false,providerVerified:false,contactAuthorized:false,tasksCreated:0,nextStep:null,followupStatus:'UNVERIFIED',intakeNotice:intakeNotice==='DELIVERED'?'RECORDED_SENT':intakeNotice==='BLOCKED_REQUIRES_HUMAN'?'DELIVERY_REVIEW':'UNVERIFIED'};
 const result=(status,extra={})=>({...base,status,...extra});
 if(!Number.isSafeInteger(tenantId)||tenantId<1||!scoped(order,tenantId)||!order.id||!order.customerId||!Number.isFinite(now))return result('SCOPE_HOLD');
 if(qa!==false)return result('QA_EXCLUDED');
 if(paid!==true)return result('PAYMENT_HOLD');
 // The legacy boolean is not evidence. Keep fulfillment blocked until a trusted,
 // tenant/order/amount-bound provider-evidence verifier is wired into this review.
 return result('PAYMENT_EVIDENCE_REQUIRED');
 if(!plan)return result('CHECKLIST_MISSING');
 if(plan.version!==1||!Number.isSafeInteger(plan.revision)||plan.revision<1||!['website','print','service'].includes(plan.playbook)||!['Needs information','In progress','Awaiting customer approval','Awaiting owner release','Changes requested','Delivered'].includes(plan.status)||!Array.isArray(plan.steps)||plan.steps.length!==keys.length)return result('CHECKLIST_REVIEW');
 let incomplete=false,last=0;
 for(let i=0;i<keys.length;i++){
  const s=plan.steps[i];if(s?.key!==keys[i]||typeof s.completed!=='boolean')return result('CHECKLIST_REVIEW');
  if(!s.completed){incomplete=true;continue;}
  const at=Date.parse(s.at);if(incomplete||!Number.isFinite(at)||at<last||at>now)return result('CHECKLIST_REVIEW');last=at;
 }
 const nextStep=plan.steps.find(s=>!s.completed)?.key??null,delivered=plan.status==='Delivered';
 if(delivered!==(nextStep===null)||(!delivered&&plan.deliveryUrl)|| (delivered&&!/^https:\/\/[^\s]+$/i.test(String(plan.deliveryUrl||''))))return result('CHECKLIST_REVIEW');
 if(!Array.isArray(tasks)||tasks.length>50000)return result('HANDOFF_REVIEW',{nextStep});
 const matched=key=>tasks.filter(t=>scoped(t,tenantId)&&t.journeyTaskKey===key+':'+order.id);
 const valid=t=>t&&String(t.customerId)===String(order.customerId)&&typeof t.assignedTo==='string'&&!!t.assignedTo.trim();
 const work=matched('delivery');
 if(delivered){
  // A single task can carry both markers. Distinct reviews for one order need reconciliation.
  const follow=tasks.filter(t=>scoped(t,tenantId)&&(t.journeyTaskKey==='handoff:'+order.id||
   String(t.productionFollowUp?.orderId||'')===String(order.id)));
  const followupStatus=follow.length===0?'MISSING':follow.length!==1||!valid(follow[0])?'REVIEW':String(follow[0].status).toLowerCase()==='completed'?'RECORDED_COMPLETE':closed(follow[0])?'REVIEW':!Number.isFinite(Date.parse(follow[0].dueAt))?'REVIEW':Date.parse(follow[0].dueAt)<=now?'OVERDUE':'OPEN';return result('DELIVERY_EVIDENCE_REVIEW',{nextStep,followupStatus,workTaskStatus:work.length===1&&valid(work[0])&&String(work[0].status).toLowerCase()==='completed'?'RECORDED_COMPLETE':'REVIEW'});}
 if(work.length!==1||!valid(work[0])||closed(work[0]))return result('HANDOFF_REVIEW',{nextStep});
 return result(({intake:'ONBOARDING',build:'PRODUCTION',qa:'QUALITY_REVIEW',approval:'CUSTOMER_APPROVAL',release:'OWNER_RELEASE',delivery:'DELIVERY_PENDING'})[nextStep],{nextStep,workTaskStatus:'RECORDED_OPEN'});
}
module.exports={review};
