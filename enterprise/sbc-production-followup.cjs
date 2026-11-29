'use strict';
// Internal task only. Never sends a message, authorizes outreach, or creates a sale.
const {createHash}=require('node:crypto');
function plan({task,owner,manager,now=new Date().toISOString()}={}){
 if(!task?.customerId||!task.production?.orderId)return null;
 const tenant=Number(task.tenantId);
 if(!Number.isSafeInteger(tenant)||tenant<1||owner?.role!=='owner'||owner.active===false||Number(owner.tenantId??owner.tenant_id)!==tenant)throw Error('PRODUCTION_FOLLOWUP_OWNER_REQUIRED');
 const assigned=manager?.role==='account_manager'&&manager.active!==false&&Number(manager.tenantId??manager.tenant_id)===tenant?manager:owner;
 const orderId=String(task.production.orderId),customerId=String(task.customerId),stamp=new Date(now).toISOString();
 const id='postdelivery_'+createHash('sha256').update(JSON.stringify([tenant,orderId])).digest('hex').slice(0,40);
 return {id,tenantId:tenant,customerId,title:'Post-delivery customer satisfaction & growth review',type:'Post-delivery Review',priority:'Normal',status:'Open',dueAt:new Date(Date.parse(stamp)+48*3600000).toISOString(),notes:'Review delivery satisfaction, outstanding issues, renewal and suitable service opportunities. Check suppression and contact authority separately. No customer contact is authorized by this task.',assignedTo:String(assigned.id),assignedToName:String(assigned.name||assigned.id),createdBy:String(owner.id),createdAt:stamp,updatedAt:stamp,productionFollowUp:{orderId,sourceTaskId:String(task.id),contactAuthorized:false,assignmentBasis:assigned===owner?'OWNER_REVIEW':'CURRENT_ACCOUNT_MANAGER'}};
}
function forAccount(tasks,tenant,customer,manager){
 return (Array.isArray(tasks)?tasks:[]).filter(t=>t.productionFollowUp&&Number(t.tenantId)===tenant&&String(t.customerId)===String(customer)&&String(t.assignedTo)===String(manager)&&t.status==='Open').slice(0,10).map(t=>({id:String(t.id),orderId:String(t.productionFollowUp.orderId),dueAt:String(t.dueAt),contactAuthorized:false}));
}
module.exports={plan,forAccount};
