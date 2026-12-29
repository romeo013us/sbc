'use strict';
const REQUIRED=Object.freeze({
 sbc_ai_human_reviews:['tenant_id','customer_id','idempotency_key','request_hash','status','task_type','source_ref','title','recommendation','rationale','risk','missing_information','evidence','proposed_plan','decision_note','decided_by','decided_at','expires_at','created_at','updated_at'],
 sbc_ai_human_review_audit:['review_id','tenant_id','customer_id','actor_id','event_type','decision_note','created_at']
});
async function rows(pool,sql,params=[]){const result=await pool.execute(sql,params);const value=Array.isArray(result)?result[0]:result;return Array.isArray(value)?value:[];}
async function verifyHumanReviewSchema(pool){
 if(!pool||typeof pool.execute!=='function')throw new TypeError('read-only MySQL-compatible pool is required');
 const dbRows=await rows(pool,'SELECT DATABASE() AS databaseName'),database=String(dbRows[0]?.databaseName||'');
 if(!database)throw new Error('staging database is not selected');
 const tables=await rows(pool,'SELECT TABLE_NAME AS tableName,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME IN (?,?)',[database,...Object.keys(REQUIRED)]);
 const columns=await rows(pool,'SELECT TABLE_NAME AS tableName,COLUMN_NAME AS columnName FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME IN (?,?)',[database,...Object.keys(REQUIRED)]);
 const missing={};for(const [table,names] of Object.entries(REQUIRED)){const found=new Set(columns.filter(x=>x.tableName===table).map(x=>x.columnName));missing[table]=names.filter(name=>!found.has(name));}
 const indexes=await rows(pool,'SELECT TABLE_NAME AS tableName,INDEX_NAME AS indexName,NON_UNIQUE AS nonUnique,SEQ_IN_INDEX AS seq,COLUMN_NAME AS columnName,SUB_PART AS subPart FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=? AND TABLE_NAME IN (?,?)',[database,...Object.keys(REQUIRED)]);
 const indexGroups=new Map();
 for(const item of indexes){
  const key=String(item.tableName)+'|'+String(item.indexName);
  if(!indexGroups.has(key))indexGroups.set(key,{tableName:String(item.tableName),indexName:String(item.indexName),nonUnique:Number(item.nonUnique),columns:[]});
  const group=indexGroups.get(key);group.columns[Number(item.seq)-1]=String(item.columnName);
  if(item.subPart!==null&&item.subPart!==undefined)group.prefix=true;
 }
 const hasIndex=(tableName,columns,unique,indexName)=>[...indexGroups.values()].some(group=>group.tableName===tableName&&(!indexName||group.indexName===indexName)&&(!unique||group.nonUnique===0)&&!group.prefix&&JSON.stringify(group.columns)===JSON.stringify(columns));
 const requiredIndexes=[
  ['sbc_ai_human_reviews',['id'],false,'PRIMARY','PRIMARY(id)'],
  ['sbc_ai_human_reviews',['tenant_id','customer_id','idempotency_key'],true,null,'UNIQUE(tenant_id,customer_id,idempotency_key)'],
  ['sbc_ai_human_review_audit',['id'],false,'PRIMARY','PRIMARY(id)']
 ];
 const missingIndexes=requiredIndexes.filter(([tableName,columns,unique,indexName])=>!hasIndex(tableName,columns,unique,indexName)).map(([tableName,,,,label])=>tableName+':'+label);
 const engineOk=Object.keys(REQUIRED).every(name=>String(tables.find(t=>t.tableName===name)?.engine||'').toUpperCase()==='INNODB');
 const indexOk=missingIndexes.length===0;
 const ok=engineOk&&indexOk&&Object.values(missing).every(list=>list.length===0);
 return Object.freeze({ok,database,tableCount:tables.length,engineOk,indexOk,missingIndexes:Object.freeze(missingIndexes),missingColumns:Object.freeze(missing),readOnly:true});
}
async function main(){
 const env=process.env;for(const key of ['SBC_AI_STAGING_DB_HOST','SBC_AI_STAGING_DB_USER','SBC_AI_STAGING_DB_PASSWORD','SBC_AI_STAGING_DB_NAME'])if(!env[key])throw new Error('Missing required staging setting: '+key);
 const mysql=require('mysql2/promise'),pool=mysql.createPool({host:env.SBC_AI_STAGING_DB_HOST,user:env.SBC_AI_STAGING_DB_USER,password:env.SBC_AI_STAGING_DB_PASSWORD,database:env.SBC_AI_STAGING_DB_NAME,port:Number(env.SBC_AI_STAGING_DB_PORT||3306),connectionLimit:1,waitForConnections:true,connectTimeout:10000});
 try{const result=await verifyHumanReviewSchema(pool);console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;}finally{await pool.end();}
}
if(require.main===module)main().catch(error=>{console.error('SBC AI human review schema verification failed:',String(error?.message||error));process.exitCode=1;});
module.exports=Object.freeze({REQUIRED,verifyHumanReviewSchema});
