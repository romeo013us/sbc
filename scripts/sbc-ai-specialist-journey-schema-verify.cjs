'use strict';
const REQUIRED=Object.freeze({
 sbc_ai_specialist_journey_events:['tenant_id','customer_id','correlation_id','idempotency_key','request_hash','event_type','specialist_id','source_specialist_id','target_specialist_id','review_id','trust_level','source_refs','missing_inputs','actor_id','created_at']
});
async function rows(pool,sql,params=[]){const result=await pool.execute(sql,params);const value=Array.isArray(result)?result[0]:result;return Array.isArray(value)?value:[];}
async function verifySpecialistJourneySchema(pool){
 if(!pool||typeof pool.execute!=='function')throw new TypeError('read-only MySQL-compatible pool is required');
 const dbRows=await rows(pool,'SELECT DATABASE() AS databaseName'),database=String(dbRows[0]?.databaseName||'');
 if(!database)throw new Error('staging database is not selected');
 const tableName='sbc_ai_specialist_journey_events';
 const tables=await rows(pool,'SELECT TABLE_NAME AS tableName,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME=?',[database,tableName]);
 const columns=await rows(pool,'SELECT TABLE_NAME AS tableName,COLUMN_NAME AS columnName FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=?',[database,tableName]);
 const found=new Set(columns.filter(x=>x.tableName===tableName).map(x=>x.columnName));
 const missingColumns=REQUIRED[tableName].filter(name=>!found.has(name));
 const indexes=await rows(pool,'SELECT INDEX_NAME AS indexName,NON_UNIQUE AS nonUnique,SEQ_IN_INDEX AS seq,COLUMN_NAME AS columnName,SUB_PART AS subPart FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=? AND TABLE_NAME=?',[database,tableName]);
 const groups=new Map();
 for(const item of indexes){
  const key=String(item.indexName);
  if(!groups.has(key))groups.set(key,{indexName:key,nonUnique:Number(item.nonUnique),columns:[]});
  const group=groups.get(key);group.columns[Number(item.seq)-1]=String(item.columnName);
  if(item.subPart!==null&&item.subPart!==undefined)group.prefix=true;
 }
 const hasIndex=(name,columns,unique)=>[...groups.values()].some(group=>group.indexName===name&&(!unique||group.nonUnique===0)&&!group.prefix&&JSON.stringify(group.columns)===JSON.stringify(columns));
 const missingIndexes=[];
 if(!hasIndex('PRIMARY',['id'],false))missingIndexes.push('PRIMARY(id)');
 if(![...groups.values()].some(group=>group.nonUnique===0&&!group.prefix&&JSON.stringify(group.columns)===JSON.stringify(['tenant_id','customer_id','correlation_id','idempotency_key'])))missingIndexes.push('UNIQUE(tenant_id,customer_id,correlation_id,idempotency_key)');
 const engineOk=String(tables[0]?.engine||'').toUpperCase()==='INNODB';
 const indexOk=missingIndexes.length===0;
 const ok=engineOk&&indexOk&&missingColumns.length===0;
 return Object.freeze({ok,database,tableCount:tables.length,engineOk,indexOk,missingColumns:Object.freeze(missingColumns),missingIndexes:Object.freeze(missingIndexes),readOnly:true});
}
async function main(){
 const env=process.env;
 for(const key of ['SBC_AI_STAGING_DB_HOST','SBC_AI_STAGING_DB_USER','SBC_AI_STAGING_DB_PASSWORD','SBC_AI_STAGING_DB_NAME'])if(!env[key])throw new Error('Missing required staging setting: '+key);
 const mysql=require('mysql2/promise'),pool=mysql.createPool({host:env.SBC_AI_STAGING_DB_HOST,user:env.SBC_AI_STAGING_DB_USER,password:env.SBC_AI_STAGING_DB_PASSWORD,database:env.SBC_AI_STAGING_DB_NAME,port:Number(env.SBC_AI_STAGING_DB_PORT||3306),connectionLimit:1,waitForConnections:true,connectTimeout:10000});
 try{const result=await verifySpecialistJourneySchema(pool);console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;}finally{await pool.end();}
}
if(require.main===module)main().catch(error=>{console.error('SBC specialist journey schema verification failed:',String(error?.message||error));process.exitCode=1;});
module.exports=Object.freeze({REQUIRED,verifySpecialistJourneySchema});
