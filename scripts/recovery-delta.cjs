'use strict';
const norm=v=>String(v??'').trim().toLowerCase();
const identity=r=>[['business',norm(r.business_name).replace(/\s+/g,' ')],['email',norm(r.email)],['phone',String(r.phone??'').replace(/\D/g,'')]].filter(([kind,v])=>v&&(kind!=='phone'||v.length>=7)).map(([kind,v])=>kind+':'+v);
function validateRows(rows,tenant,error){
 if(!Array.isArray(rows))throw Error(error);
 const ids=new Set();for(const r of rows){if(!r||typeof r.id!=='string'||!r.id.trim()||r.id!==r.id.trim()||Number(r.tenant_id)!==tenant||!norm(r.status)||ids.has(r.id))throw Error(error);ids.add(r.id)}return ids;
}
function plan(snapshot,current,cutoff){
 const t=Number(snapshot?.tenantId),s=Date.parse(snapshot?.capturedAt),c=Date.parse(current?.capturedAt),limit=Date.parse(cutoff);
 if(!Number.isSafeInteger(t)||t<=0||!Number.isFinite(s)||!Number.isFinite(limit)||s>limit)throw Error('INVALID_SOURCE_TIME');
 if(Number(current?.tenantId)!==t||current?.includesDeleted!==true||!Number.isFinite(c)||c<=limit)throw Error('CURRENT_EXPORT_INCOMPLETE');
 const before=snapshot?.tables?.sbc_customers,after=current?.rows;
 const sourceIds=validateRows(before,t,'INVALID_SOURCE_ROWS');if(Number(snapshot?.counts?.customers)!==sourceIds.size)throw Error('INVALID_SOURCE_ROWS');
 const existingIds=validateRows(after,t,'INVALID_CURRENT_ROWS');
 const signals=new Set(after.flatMap(identity));const sourceSignals=new Map();for(const r of before)for(const k of identity(r))sourceSignals.set(k,(sourceSignals.get(k)||0)+1);
 let existing=0,sourceDeleted=0;const candidates=[],conflicts=[];
 for(const r of before){if(existingIds.has(r.id)){existing++;continue}if(norm(r.status)==='deleted'){sourceDeleted++;continue}const keys=identity(r);if(!keys.length||keys.some(k=>signals.has(k)||sourceSignals.get(k)>1)){conflicts.push({id:r.id,reason:'IDENTITY_REVIEW_REQUIRED'});continue}candidates.push({...r})}
 return {tenantId:t,sourceAt:snapshot.capturedAt,currentAt:current.capturedAt,existing,sourceDeleted,candidates,conflicts,writes:0,ownerReviewRequired:true,note:'Missing IDs are candidates, not proof of accidental deletion. Review authoritative audit and tombstones before any insert.'};
}
if(require.main===module){const fs=require('node:fs');try{const [src,cur,cutoff,out]=process.argv.slice(2);if(!src||!cur||!cutoff||!out)throw Error('Usage: node recovery-delta.cjs <snapshot.json> <all-current-rows.json> <incident-ISO-cutoff> <private-plan.json>');const result=plan(JSON.parse(fs.readFileSync(src,'utf8')),JSON.parse(fs.readFileSync(cur,'utf8')),cutoff);fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify({tenantId:result.tenantId,candidateCount:result.candidates.length,conflictCount:result.conflicts.length,existing:result.existing,sourceDeleted:result.sourceDeleted,writes:0}));}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={plan};
