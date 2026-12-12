'use strict';
// Review authorization only; no provider refund, payment or ledger write.
const tenantOf=x=>Number(x?.tenantId??x?.tenant_id);
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
function scope(actor,tenant){
 if(!Number.isSafeInteger(tenant)||tenant<1||!actor?.id||tenantOf(actor)!==tenant)fail('REFUND_TENANT_REQUIRED',403);
}
function cents(value){
 if(!['number','string'].includes(typeof value)||!/^[0-9]{1,10}(?:\.[0-9]{1,2})?$/.test(String(value)))fail('INVALID_REFUND_AMOUNT');
 const [whole,fraction='']=String(value).split('.');
 const n=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 if(!Number.isSafeInteger(n)||n<=0)fail('INVALID_REFUND_AMOUNT');
 return n;
}
function reason(value){
 if(typeof value!=='string'||!value.trim()||value.trim().length>1000)fail('REFUND_REASON_REQUIRED');
 return value.trim();
}
function request({body={},customer,actor,tenant}){
 scope(actor,tenant);
 if(!customer||tenantOf(customer)!==tenant||String(customer.id)!==String(body.customerId||''))fail('REFUND_CUSTOMER_NOT_FOUND',404);
 if(!['owner','manager'].includes(actor.role)&&!(String(customer.assignedTo??customer.assigned_to??'')===String(actor.id)&&['caller','account_manager'].includes(actor.role)))fail('REFUND_CUSTOMER_ACCESS_DENIED',403);
 const amountCents=cents(body.amount);
 return {amountCents,amount:amountCents/100,reason:reason(body.reason)};
}
function decision({actor,tenant,record,body={}}){
 scope(actor,tenant);
 if(actor.role!=='owner')fail('REFUND_OWNER_REQUIRED',403);
 if(!record||record.type!=='refund'||tenantOf(record)!==tenant)fail('REFUND_NOT_FOUND',404);
 if(!['Pending Owner Approval','Needs More Information'].includes(record.status)||['Approved','Denied'].includes(record.ownerDecision))fail('REFUND_DECISION_FINAL',409);
 if(!record.customerId||cents(record.amount)!==record.amountCents)fail('REFUND_REQUEST_RECONCILIATION_REQUIRED',409);
 reason(record.reason);
 if(!['Approved','Denied','Needs More Information'].includes(body.decision))fail('REFUND_DECISION_REQUIRED');
 const notes=typeof body.notes==='string'?body.notes.trim():'';
 if(notes.length>1000||body.decision==='Approved'&&!notes)fail('REFUND_OWNER_REVIEW_NOTES_REQUIRED');
 return {decision:body.decision,status:body.decision==='Approved'?'Approved — Owner Authorization':body.decision,notes};
}
module.exports=Object.freeze({request,decision});
