'use strict';
// Internal assignment workflow. Evidence references are human attestations, not
// uploads, verified customer communications, vendor orders, or financial proof.
const STEPS=Object.freeze({
 link_order:['ASSIGNED','ASSIGNED','owner',true],
 accept:['ASSIGNED','ACCEPTED','fulfillment',false],
 progress:[['ACCEPTED','IN_PRODUCTION','REVISION_REQUIRED'],'IN_PRODUCTION','fulfillment',false],
 submit_proof:['IN_PRODUCTION','PROOF_SUBMITTED','fulfillment',true],
 request_revision:[['PROOF_SUBMITTED','QA_PASSED','APPROVED'],'REVISION_REQUIRED','owner',false],
 qa_pass:['PROOF_SUBMITTED','QA_PASSED','owner',true],
 approve:['QA_PASSED','APPROVED','owner',true],
 customer_revision:['APPROVED','REVISION_REQUIRED','owner',true],
 record_delivery:['APPROVED','DELIVERY_RECORDED','owner',true],
 record_followup:['DELIVERY_RECORDED','FOLLOWUP_RECORDED','owner',true],
 complete:['FOLLOWUP_RECORDED','COMPLETED','owner',false]
});
function fail(code,status=409){throw Object.assign(Error(code),{status});}
function clean(v,min,max){return typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(v)?v.trim():null;}
function phase(t){return t.production?.phase||'ASSIGNED';}
function view(t,actor){
 const p=phase(t),revision=t.production?.revision||0;
 return {id:String(t.id),title:String(t.title||''),notes:String(t.notes||''),dueAt:String(t.dueAt||''),type:String(t.type||''),priority:String(t.priority||''),status:String(t.status||'Open'),assignedTo:String(t.assignedTo||''),phase:p,revision,orderId:t.production?.orderId||null,followupTaskId:t.production?.followupTaskId||null,customerLinked:Boolean(t.customerId),events:(t.production?.events||[]).map(e=>({action:e.action,at:e.at,actorId:e.actorId,note:e.note,reference:e.reference})),actions:['Completed','Cancelled','Canceled'].includes(t.status)?[]:Object.entries(STEPS).filter(([,v])=>v[2]===actor.role&&[].concat(v[0]).includes(p)&&(v!==STEPS.link_order||Boolean(t.customerId)&&!t.production?.orderId)&&(v!==STEPS.accept||!t.customerId||Boolean(t.production?.orderId))).map(([action,v])=>({action,referenceRequired:v[3]}))};
}
function transition(task,actor,body,{now=new Date().toISOString()}={}){
 const tenant=Number(task?.tenantId??task?.tenant_id);
 if(!Number.isSafeInteger(tenant)||tenant<1||Number(actor?.tenantId??actor?.tenant_id)!==tenant)fail('PRODUCTION_TENANT_REQUIRED',403);
 if(!actor||actor.active===false||!['owner','fulfillment'].includes(actor.role))fail('PRODUCTION_ROLE_DENIED',403);
 if(actor.role==='fulfillment'&&String(task.assignedTo)!==String(actor.id))fail('PRODUCTION_ASSIGNMENT_REQUIRED',403);
 if(!body||Object.keys(body).some(k=>!['action','expectedRevision','note','reference','requestId'].includes(k)))fail('PRODUCTION_INPUT_INVALID',422);
 const {action,expectedRevision,requestId}=body,step=STEPS[action];
 if(!Object.hasOwn(STEPS,action)||!step||step[2]!==actor.role)fail('PRODUCTION_ROLE_OR_ACTION_DENIED',403);
 const note=clean(body.note,12,1500),reference=body.reference===''||body.reference==null?'':clean(body.reference,3,250);
 if(!note||reference===null||(reference&&!/^[a-zA-Z0-9][a-zA-Z0-9_.: /-]{2,249}$/.test(reference))||(step[3]&&!reference))fail('PRODUCTION_EVIDENCE_REQUIRED',422);
 if(!/^[a-f0-9]{32}$/.test(String(requestId||''))||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)fail('PRODUCTION_REQUEST_INVALID',422);
 const events=task.production?.events||[],revision=task.production?.revision||0;
 const event={action,expectedRevision,requestId,note,reference,actorId:String(actor.id)};
 const prior=events.find(e=>e.requestId===requestId);
 if(prior){if(Object.entries(event).some(([k,v])=>prior[k]!==v))fail('PRODUCTION_REQUEST_CONFLICT');return {task,replayed:true};}
 if(expectedRevision!==revision)fail('PRODUCTION_REVISION_MISMATCH');
 if(action==='link_order'&&(!task.customerId||task.production?.orderId))fail('PRODUCTION_ORDER_LINK_DENIED');
 if(['completed','cancelled','canceled'].includes(String(task.status||'').toLowerCase())||![].concat(step[0]).includes(phase(task)))fail('PRODUCTION_TRANSITION_DENIED');
 if(events.length>=200)fail('PRODUCTION_HISTORY_LIMIT');
 const next={...task,tenantId:tenant,status:action==='complete'?'Completed':'In Progress',updatedAt:now,production:{...task.production,...(action==='link_order'?{orderId:reference}:{}),phase:step[1],revision:revision+1,events:[...events,{...event,at:now}]}};
 if(action==='complete')Object.assign(next,{completedAt:now,completedBy:String(actor.id),completionBasis:'owner_attested_production_lifecycle'});
 return {task:next,replayed:false};
}
module.exports={view,transition,phase};
