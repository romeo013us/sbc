'use strict';
const REQUIRED=Object.freeze({
 sbc_ai_spend_weeks:['week_start','committed_usd','reserved_usd','frozen'],
 sbc_ai_spend_reservations:['reservation_id','idempotency_key','provider','category','week_start','max_charge_usd','status'],
 sbc_ai_spend_events:['event_id','idempotency_key','provider','category','week_start','reservation_id','provider_event_id','actual_cost_usd','status'],
 sbc_ai_spend_adjustments:['adjustment_id','idempotency_key','provider','category','week_start','amount_usd','actor_id','approval_id','status']
});
const UNIQUE_INDEXES=Object.freeze({
 sbc_ai_spend_reservations:'uq_sbc_ai_spend_reservation_idempotency',
 sbc_ai_spend_events:'uq_sbc_ai_spend_event_idempotency',
 sbc_ai_spend_adjustments:'uq_sbc_ai_spend_adjustment_idempotency'
});
async function rows(pool,sql,params){const result=await pool.execute(sql,params);const value=Array.isArray(result)?result[0]:result;return Array.isArray(value)?value:[];}
async function verifySpendLedgerSchema(pool){
 if(!pool||typeof pool.execute!=='function')throw new TypeError('read-only MySQL-compatible pool is required');
 const dbRows=await rows(pool,'SELECT DATABASE() AS databaseName',[]);
 const database=String(dbRows[0]?.databaseName||'');
 if(!database)throw new Error('staging database is not selected');
 const names=Object.keys(REQUIRED);
 const placeholders=names.map(()=>'?').join(',');
 const tables=await rows(pool,'SELECT TABLE_NAME AS tableName, ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME IN ('+placeholders+')',[database,...names]);
 const columns=await rows(pool,'SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME IN ('+placeholders+')',[database,...names]);
 const indexes=await rows(pool,'SELECT TABLE_NAME AS tableName, INDEX_NAME AS indexName, NON_UNIQUE AS nonUnique FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=? AND TABLE_NAME IN ('+placeholders+')',[database,...names]);
 const tableMap=new Map(tables.map(t=>[t.tableName,t]));
 const columnSet=new Set(columns.map(c=>c.tableName+'.'+c.columnName));
 const indexMap=new Map(indexes.map(i=>[i.tableName+'.'+i.indexName,i]));
 const missingTables=names.filter(name=>!tableMap.has(name));
 const nonInnoDb=names.filter(name=>tableMap.has(name)&&String(tableMap.get(name).engine||'').toUpperCase()!=='INNODB');
 const missingColumns=[];
 for(const [table,required] of Object.entries(REQUIRED))for(const column of required)if(!columnSet.has(table+'.'+column))missingColumns.push(table+'.'+column);
 const missingUniqueIndexes=Object.entries(UNIQUE_INDEXES).filter(([table,index])=>!indexMap.has(table+'.'+index)||Number(indexMap.get(table+'.'+index).nonUnique)!==0).map(([table,index])=>table+'.'+index);
 return Object.freeze({ok:missingTables.length===0&&nonInnoDb.length===0&&missingColumns.length===0&&missingUniqueIndexes.length===0,database,expectedTables:names,missingTables:Object.freeze(missingTables),nonInnoDb:Object.freeze(nonInnoDb),missingColumns:Object.freeze(missingColumns),missingUniqueIndexes:Object.freeze(missingUniqueIndexes),readOnly:true});
}
async function main(){
 const env=process.env;
 for(const key of ['SBC_AI_STAGING_DB_HOST','SBC_AI_STAGING_DB_USER','SBC_AI_STAGING_DB_PASSWORD','SBC_AI_STAGING_DB_NAME'])if(!env[key])throw new Error('Missing required staging setting: '+key);
 const mysql=require('mysql2/promise');
 const pool=mysql.createPool({host:env.SBC_AI_STAGING_DB_HOST,user:env.SBC_AI_STAGING_DB_USER,password:env.SBC_AI_STAGING_DB_PASSWORD,database:env.SBC_AI_STAGING_DB_NAME,port:Number(env.SBC_AI_STAGING_DB_PORT||3306),connectionLimit:1,waitForConnections:true,connectTimeout:10000});
 try{
  const result=await verifySpendLedgerSchema(pool);
  console.log(JSON.stringify(result,null,2));
  if(!result.ok)process.exitCode=1;
 }finally{await pool.end();}
}
if(require.main===module)main().catch(error=>{console.error('SBC AI staging schema verification failed:',String(error?.message||error));process.exitCode=1;});
module.exports=Object.freeze({REQUIRED,UNIQUE_INDEXES,verifySpendLedgerSchema});
