'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {record}=require('../enterprise/sbc-autonomy-recovery-receipts.cjs');
test('recovery receipts are tenant scoped, durable, redacted and deduplicated',async()=>{
 let value=null,writes=0;
 const pool={query:async(sql,args)=>{if(sql.startsWith('SELECT')){assert.deepEqual(args,[1]);return [value===null?[]:[{value_json:value}]];}assert.match(sql,/autonomy_recovery/);assert.equal(args[1],1);value=args[2];writes++;return [{affectedRows:1}];}};
 const report={held:1,counts:{CUSTOMER_LINK_MISSING:1,CUSTOMER_LINK_UNUSABLE:0,CHECKLIST_MISSING:0,CHECKLIST_INVALID:0},issues:[{orderRef:'a'.repeat(64),reason:'CUSTOMER_LINK_MISSING'}],truncated:false,liveProviderVerified:false,deliveryAuthorized:false};
 const run=()=>record({pool,tenant:1,report,canWrite:()=>true});
 assert.equal((await run()).created,1);assert.equal((await run()).created,0);assert.equal(writes,1);
 assert.equal(JSON.parse(value).held,1);assert.equal(JSON.parse(value).deliveryAuthorized,false);
 await assert.rejects(record({pool,tenant:1,report,canWrite:()=>false}),/WRITER_CLOSED/);
});
