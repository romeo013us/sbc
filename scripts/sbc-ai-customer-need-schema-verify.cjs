'use strict';
const REQUIRED_UNIQUE_INDEX=Object.freeze(['tenant_id','customer_id','need_code','idempotency_key']);
const REQUIRED=Object.freeze([
 'tenant_id','customer_id','need_code','event_type','source_ref','source_type',
 'evidence_summary','evidence_hash','idempotency_key','request_hash','actor_id','created_at'
]);
async function verifyCustomerNeedSchema(pool){
 if(!pool||typeof pool.execute!=='function')throw new TypeError('read-only MySQL-compatible pool is required');
 const dbResult=await pool.execute('SELECT DATABASE() AS databaseName');
 const dbRows=Array.isArray(dbResult)?dbResult[0]:dbResult;
 const database=String(dbRows?.[0]?.databaseName||'');
 if(!database)throw new Error('staging database is not selected');
 const tableResult=await pool.execute("SELECT ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME='sbc_ai_customer_need_events'",[database]);
 const tables=Array.isArray(tableResult)?tableResult[0]:tableResult;
 const columnResult=await pool.execute("SELECT COLUMN_NAME AS columnName FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME='sbc_ai_customer_need_events'",[database]);
 const columns=Array.isArray(columnResult)?columnResult[0]:columnResult;
 const indexResult=await pool.execute("SELECT INDEX_NAME AS indexName,NON_UNIQUE AS nonUnique,SEQ_IN_INDEX AS sequenceNumber,COLUMN_NAME AS columnName FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=? AND TABLE_NAME='sbc_ai_customer_need_events' ORDER BY INDEX_NAME,SEQ_IN_INDEX",[database]);
 const indexes=Array.isArray(indexResult)?indexResult[0]:indexResult;
 const found=new Set((Array.isArray(columns)?columns:[]).map(row=>row.columnName));
 const missingColumns=REQUIRED.filter(name=>!found.has(name));
 const uniqueRows=(Array.isArray(indexes)?indexes:[]).filter(row=>row.indexName==='uq_sbc_ai_customer_need_idempotency');
 const uniqueColumns=uniqueRows.slice().sort((a,b)=>Number(a.sequenceNumber)-Number(b.sequenceNumber)).map(row=>row.columnName);
 const uniqueIdempotencyIndex=uniqueRows.length===REQUIRED_UNIQUE_INDEX.length&&uniqueRows.every(row=>Number(row.nonUnique)===0)&&REQUIRED_UNIQUE_INDEX.every((name,index)=>uniqueColumns[index]===name);
 const engineOk=String(tables?.[0]?.engine||'').toUpperCase()==='INNODB';
 return Object.freeze({ok:engineOk&&missingColumns.length===0&&uniqueIdempotencyIndex,database,engineOk,missingColumns:Object.freeze(missingColumns),uniqueIdempotencyIndex,readOnly:true});
}
async function main(){
 const env=process.env;
 for(const key of ['SBC_AI_STAGING_DB_HOST','SBC_AI_STAGING_DB_USER','SBC_AI_STAGING_DB_PASSWORD','SBC_AI_STAGING_DB_NAME'])if(!env[key])throw new Error('Missing required staging setting: '+key);
 const mysql=require('mysql2/promise');
 const pool=mysql.createPool({host:env.SBC_AI_STAGING_DB_HOST,user:env.SBC_AI_STAGING_DB_USER,password:env.SBC_AI_STAGING_DB_PASSWORD,database:env.SBC_AI_STAGING_DB_NAME,port:Number(env.SBC_AI_STAGING_DB_PORT||3306),connectionLimit:1,waitForConnections:true,connectTimeout:10000});
 try{const result=await verifyCustomerNeedSchema(pool);console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;}
 finally{await pool.end();}
}
if(require.main===module)main().catch(error=>{console.error('SBC AI customer need schema verification failed:',String(error?.message||error));process.exitCode=1;});
module.exports=Object.freeze({REQUIRED,REQUIRED_UNIQUE_INDEX,verifyCustomerNeedSchema});
