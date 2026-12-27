'use strict';
const REQUIRED=Object.freeze(['tenant_id','customer_id','conversation_id','turn_id','speaker','message_text','content_hash','created_at']);
const REQUIRED_UNIQUE_INDEX=Object.freeze(['tenant_id','customer_id','conversation_id','turn_id','speaker']);
async function rows(pool,sql,params=[]){const result=await pool.execute(sql,params);const value=Array.isArray(result)?result[0]:result;return Array.isArray(value)?value:[];}
async function verifyConversationSchema(pool){
 if(!pool||typeof pool.execute!=='function')throw new TypeError('read-only MySQL-compatible pool is required');
 const dbRows=await rows(pool,'SELECT DATABASE() AS databaseName');
 const database=String(dbRows[0]?.databaseName||'');
 if(!database)throw new Error('staging database is not selected');
 const tables=await rows(pool,'SELECT TABLE_NAME AS tableName,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME=?',[database,'sbc_ai_conversations']);
 const columns=await rows(pool,'SELECT COLUMN_NAME AS columnName FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=?',[database,'sbc_ai_conversations']);
 const indexes=await rows(pool,'SELECT INDEX_NAME AS indexName,NON_UNIQUE AS nonUnique,SEQ_IN_INDEX AS sequenceNumber,COLUMN_NAME AS columnName FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? ORDER BY INDEX_NAME,SEQ_IN_INDEX',[database,'sbc_ai_conversations']);
 const table=tables[0]||null,columnSet=new Set(columns.map(x=>x.columnName));
 const uniqueRows=indexes.filter(x=>x.indexName==='uq_sbc_ai_conversation_turn');
 const uniqueColumns=uniqueRows.slice().sort((a,b)=>Number(a.sequenceNumber)-Number(b.sequenceNumber)).map(x=>x.columnName);
 const uniqueTurnIndex=uniqueRows.length===REQUIRED_UNIQUE_INDEX.length&&uniqueRows.every(x=>Number(x.nonUnique)===0)&&REQUIRED_UNIQUE_INDEX.every((name,index)=>uniqueColumns[index]===name);
 const missingColumns=REQUIRED.filter(x=>!columnSet.has(x));
 const ok=Boolean(table)&&String(table.engine||'').toUpperCase()==='INNODB'&&missingColumns.length===0&&uniqueTurnIndex;
 return Object.freeze({ok,database,tableExists:Boolean(table),engine:table?.engine||null,missingColumns:Object.freeze(missingColumns),uniqueTurnIndex,readOnly:true});
}
async function main(){
 const env=process.env;
 for(const key of ['SBC_AI_STAGING_DB_HOST','SBC_AI_STAGING_DB_USER','SBC_AI_STAGING_DB_PASSWORD','SBC_AI_STAGING_DB_NAME'])if(!env[key])throw new Error('Missing required staging setting: '+key);
 const mysql=require('mysql2/promise');
 const pool=mysql.createPool({host:env.SBC_AI_STAGING_DB_HOST,user:env.SBC_AI_STAGING_DB_USER,password:env.SBC_AI_STAGING_DB_PASSWORD,database:env.SBC_AI_STAGING_DB_NAME,port:Number(env.SBC_AI_STAGING_DB_PORT||3306),connectionLimit:1,waitForConnections:true,connectTimeout:10000});
 try{const result=await verifyConversationSchema(pool);console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;}finally{await pool.end();}
}
if(require.main===module)main().catch(error=>{console.error('SBC AI conversation schema verification failed:',String(error?.message||error));process.exitCode=1;});
module.exports=Object.freeze({REQUIRED,REQUIRED_UNIQUE_INDEX,verifyConversationSchema});
