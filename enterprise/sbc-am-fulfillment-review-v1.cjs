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
 // A caller-provided boolean is not provider evidence. This reviewer has no trusted
 // Square evidence issuer/validator wired into it, so payment-dependent progression
 // must remain blocked until that server-side integration exists.
 return result('PAYMENT_EVIDENCE_REQUIRED');
}
module.exports={review};
