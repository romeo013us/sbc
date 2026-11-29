'use strict';
// Account Manager compensation belongs exclusively to Sales Command.
function usesSalesCommand(record,users=[]){
 if(!record||typeof record!=='object')return false;
 let notes={};try{notes=typeof record.notes==='string'?JSON.parse(record.notes):record.notes||{};}catch{}
 if(notes?.smartCheckoutOwnerApproved===true)return true;
 const ids=[record.salesRepId,record.assignedTo,record.employeeId,notes?.salesRepId].filter(x=>x!==null&&x!==undefined&&String(x).trim()).map(String);
 // IDs are globally allocated; missing historical tenant data must not reopen a legacy payout.
 const tenant=Number(record.tenantId??record.tenant_id);
 return (Array.isArray(users)?users:[]).some(u=>u?.role==='account_manager'&&ids.includes(String(u.id))&&(!Number.isSafeInteger(tenant)||tenant<=0||Number(u.tenantId??u.tenant_id)===tenant));
}
module.exports=Object.freeze({usesSalesCommand});
