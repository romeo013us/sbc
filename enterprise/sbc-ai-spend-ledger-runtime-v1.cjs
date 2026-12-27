'use strict';
const {createMysqlSpendLedgerRepository}=require('./sbc-ai-spend-ledger-mysql-v1.cjs');
const {createSpendLedger}=require('./sbc-ai-spend-ledger-v1.cjs');
function createRuntimeSpendLedger({pool,writerLeaseReady,readOnly=false}={}){
 if(readOnly===true||writerLeaseReady!==true)throw new Error('SBC AI spend ledger is available to the exclusive writer runtime only');
 if(!pool||typeof pool.getConnection!=='function'||typeof pool.execute!=='function')throw new TypeError('MySQL pool required');
 const repository=createMysqlSpendLedgerRepository(pool);
 return createSpendLedger({repository,weeklyCapUsd:100});
}
module.exports=Object.freeze({createRuntimeSpendLedger});
