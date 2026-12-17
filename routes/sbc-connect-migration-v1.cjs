'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {requireTenantContext}=require('../enterprise/tenant-context.cjs');
const {directory}=require('../enterprise/sbc-connect-policy-v1.cjs');
const TABLE='sbc_connect_messages_v1',FILE='20261130_001_sbc_connect_messages.sql';
const SHA='82148656470d1fc2643efe555834945f81d3ec47c8b5d1660ac23161c9df23d7',LOCK='sbc:connect:migration:v1';
const deny=(status,code)=>Object.assign(Error(code),{status});
const columns=[['tenant_id','bigint','NO'],['id','char(36)','NO'],['sender_id','varchar(80)','NO'],['recipient_id','varchar(80)','NO'],['message','text','NO'],['priority','varchar(12)','NO'],['created_at','datetime(3)','NO'],['read_at','datetime(3)','YES']];
async function inspect(conn){
 try{
 const [tables]=await conn.query('SELECT ENGINE,TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?',[TABLE]);
 if(!tables.length)return {exists:false,schemaVerified:false};
 const [cols]=await conn.query('SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION',[TABLE]);
 const [indexes]=await conn.query('SELECT INDEX_NAME,NON_UNIQUE,SEQ_IN_INDEX,COLUMN_NAME,SUB_PART FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY INDEX_NAME,SEQ_IN_INDEX',[TABLE]);
 const expected=[['PRIMARY',0,1,'tenant_id'],['PRIMARY',0,2,'sender_id'],['PRIMARY',0,3,'id'],['idx_connect_recipient',1,1,'tenant_id'],['idx_connect_recipient',1,2,'recipient_id'],['idx_connect_recipient',1,3,'created_at'],['idx_connect_unread',1,1,'tenant_id'],['idx_connect_unread',1,2,'recipient_id'],['idx_connect_unread',1,3,'read_at'],['idx_connect_unread',1,4,'priority'],['idx_connect_unread',1,5,'created_at']];
 const order=a=>a.map(x=>JSON.stringify(x)).sort();
 const good=tables.length===1&&tables[0].ENGINE==='InnoDB'&&tables[0].TABLE_COLLATION==='utf8mb4_bin'&&JSON.stringify(cols.map(x=>[x.COLUMN_NAME,String(x.COLUMN_TYPE).toLowerCase().replace(/^bigint\(\d+\)$/,'bigint'),x.IS_NULLABLE]))===JSON.stringify(columns)&&cols.every(x=>x.COLLATION_NAME===null||x.COLLATION_NAME==='utf8mb4_bin')&&indexes.every(x=>x.SUB_PART===null)&&JSON.stringify(order(indexes.map(x=>[x.INDEX_NAME,Number(x.NON_UNIQUE),Number(x.SEQ_IN_INDEX),x.COLUMN_NAME])))===JSON.stringify(order(expected));
 return {exists:true,schemaVerified:good};
 }catch{throw deny(503,'CONNECT_SCHEMA_INSPECTION_UNAVAILABLE');}
}
// A metadata absence plus the exact missing-table error is required. Permission,
// connectivity and decryption failures never authorize creating or replacing a vault.
async function inspectVaultPresence(conn){
 try{
  const [tables]=await conn.query('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?',['sbc_secret_vault']);
  if(!Array.isArray(tables)||tables.length>1)return 'UNKNOWN';
  try{await conn.query('SELECT 1 FROM sbc_secret_vault LIMIT 1');return tables.length===1?'PRESENT':'UNKNOWN';}
  catch(e){return tables.length===0&&e?.code==='ER_NO_SUCH_TABLE'?'MISSING':'UNKNOWN';}
 }catch{return 'UNKNOWN';}
}
async function recoverMissingVault(conn,ctx,writer,tenant){
 if(tenant!==1||typeof ctx.connectActivation?.verifyKey!=='function'||ctx.connectActivation.verifyKey()!==true)throw deny(423,'CONNECT_RECOVERY_KEY_OR_OWNER_REQUIRED');
 await writer();
 if(await inspectVaultPresence(conn)!=='MISSING')throw deny(409,'CONNECT_VAULT_ABSENCE_NOT_CONFIRMED');
 await writer();
 // No IF NOT EXISTS: a competing creator must stop this attempt, not silently
 // attach to a different table. Never ALTER, DROP, TRUNCATE or restore old data.
 await conn.query('CREATE TABLE sbc_secret_vault (id VARCHAR(100) PRIMARY KEY,tenant_id BIGINT NOT NULL DEFAULT 1,secret_name VARCHAR(120) NOT NULL,secret_ciphertext LONGTEXT NOT NULL,created_at DATETIME NOT NULL,updated_at DATETIME NOT NULL,UNIQUE KEY uq_vault_tenant_name(tenant_id,secret_name)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
 await writer();
 if(await inspectVaultPresence(conn)!=='PRESENT'||await ctx.connectActivation.read(tenant)!==false)throw deny(409,'CONNECT_VAULT_RECOVERY_UNCONFIRMED');
}

async function migrate(ctx,onVerified,{recoverVault=false,tenant=null}={}){
 if(ctx.connectWriterReady?.()!==true||typeof ctx.connectMigrationWriterReady!=='function')throw deny(423,'PUBLISHED_WRITER_REQUIRED');
 let conn;try{conn=await ctx.mysqlPool.getConnection()}catch{throw deny(503,'CONNECT_DATABASE_CONNECTION_UNAVAILABLE')}
 let locked=false,broken=false;
 const writer=async()=>{if(ctx.connectWriterReady()!==true||await ctx.connectMigrationWriterReady(conn)!==true)throw deny(423,'PUBLISHED_WRITER_REQUIRED');};
 try{
  await writer();
  const [[lock]]=await conn.query('SELECT GET_LOCK(?,0) AS acquired',[LOCK]);if(Number(lock.acquired)!==1)throw deny(409,'MIGRATION_BUSY');locked=true;
  const [[session]]=await conn.query('SELECT @@session.autocommit AS enabled');if(Number(session.enabled)!==1)throw deny(423,'AUTOCOMMIT_REQUIRED');
  const old=await inspect(conn);if(old.exists&&!old.schemaVerified)throw deny(409,'CONNECT_SCHEMA_MISMATCH');
  if(recoverVault)await recoverMissingVault(conn,ctx,writer,tenant);
  if(old.exists){await writer();if(onVerified){await onVerified(conn);await writer();}return {created:false,schemaVerified:true};}
  const bytes=fs.readFileSync(path.join(__dirname,'../migrations',FILE));
  if(crypto.createHash('sha256').update(bytes).digest('hex')!==SHA)throw deny(409,'MIGRATION_CHECKSUM_MISMATCH');
  const sql=bytes.toString('utf8').replace(/^--[^\n]*\n/,'').trim().replace(/;$/,'');
  if(!sql.startsWith('CREATE TABLE IF NOT EXISTS '+TABLE+' (')||sql.includes(';'))throw deny(409,'MIGRATION_SQL_INVALID');
  await writer();try{await conn.query(sql)}catch{throw deny(503,'CONNECT_TABLE_CREATION_UNAVAILABLE')}await writer();if(!(await inspect(conn)).schemaVerified)throw deny(409,'CONNECT_SCHEMA_MISMATCH');
  if(onVerified){await writer();await onVerified(conn);await writer();}
  return {created:true,schemaVerified:true};
 }catch(e){broken=true;throw e;}finally{if(locked&&!broken)try{const [[r]]=await conn.query('SELECT RELEASE_LOCK(?) AS released',[LOCK]);if(Number(r.released)!==1)broken=true;}catch{broken=true;}if(broken)conn.destroy();else conn.release();}
}
function register(app,{auth,getContext,tenantForRead,requireActivation=false}){
 function owner(req){const id=requireTenantContext(),tenant=tenantForRead(req),ctx=getContext();
  if(req.user?.role!=='owner'||req.user.active===false||id.role!=='owner'||Number(id.tenantId)!==tenant||id.actorId!==String(req.user.id)||!directory(ctx.db?.users,tenant).some(u=>u.id===id.actorId&&u.role==='owner'))throw deny(403,'OWNER_REQUIRED');
  if(!ctx.mysqlPool?.getConnection)throw deny(503,'CONNECT_STORAGE_UNAVAILABLE');return ctx;}
 function handler(fn){return async(req,res)=>{res.setHeader('Cache-Control','private, no-store');try{return res.json({ok:true,...await fn(owner(req),req)});}catch(e){const denied=['TENANT_CONTEXT_MISSING','VALID_TENANT_CONTEXT_REQUIRED','TENANT_CONTEXT_MISMATCH','TENANT_DATABASE_ID_INVALID'].includes(e.code);return res.status(e.status||(denied?403:503)).json({ok:false,error:e.status?e.message:denied?'OWNER_REQUIRED':'CONNECT_MIGRATION_UNCONFIRMED'});}};}
 app.get('/api/owner/connect-v1/migrate',auth,handler(async(ctx,req)=>{const storage=await inspect(ctx.mysqlPool);let enabled=false,activationReadable=true;
  if(requireActivation){try{if(typeof ctx.connectActivation?.read!=='function')throw Error('unavailable');enabled=await ctx.connectActivation.read(tenantForRead(req))===true;}catch{activationReadable=false;}}
  const vaultPresence=activationReadable?'PRESENT':await inspectVaultPresence(ctx.mysqlPool);
  return {...storage,enabled,activationReadable,vaultPresence,missingVaultRepairAvailable:requireActivation&&tenantForRead(req)===1&&vaultPresence==='MISSING'&&typeof ctx.connectActivation?.verifyKey==='function',writerReady:ctx.connectWriterReady?.()===true&&typeof ctx.connectMigrationWriterReady==='function'&&(!requireActivation||typeof ctx.connectActivation?.activate==='function')};}));
 app.post('/api/owner/connect-v1/migrate',auth,handler(async(ctx,req)=>{
  if(req.headers?.['sec-fetch-site']!=='same-origin'||req.headers?.['x-sbc-connect-migration']!=='1'||!/^application\/json(?:;|$)/i.test(req.headers?.['content-type']||''))throw deny(403,'SAME_ORIGIN_REQUIRED');
  const repair=req.body?.confirmation==='REPAIR MISSING CONNECT STORAGE';
  if(req.body?.backupConfirmed!==true||(!repair&&req.body?.confirmation!=='CREATE CONNECT TABLE')||(repair&&req.body?.historyRecoveryReviewed!==true))throw deny(422,'BACKUP_CONFIRMATION_REQUIRED');
  if(repair&&(!requireActivation||tenantForRead(req)!==1))throw deny(403,'CONNECT_RECOVERY_OWNER_REQUIRED');
  if(requireActivation&&(typeof ctx.connectActivation?.activate!=='function'||typeof ctx.connectActivation?.read!=='function'))throw deny(503,'CONNECT_ACTIVATION_STORAGE_UNAVAILABLE');
  const tenant=tenantForRead(req);
  // Do not change the table or overwrite an activation record if its vault is unreadable.
  if(requireActivation&&!repair){try{await ctx.connectActivation.read(tenant)}catch{throw deny(503,'CONNECT_VAULT_READ_UNAVAILABLE');}}
  if(repair&&await inspectVaultPresence(ctx.mysqlPool)!=='MISSING')throw deny(409,'CONNECT_VAULT_ABSENCE_NOT_CONFIRMED');
  const result=await migrate(ctx,requireActivation?async conn=>{try{if(await ctx.connectActivation.activate(conn,tenant)!==true)throw Error('activation not confirmed')}catch{throw deny(503,'CONNECT_VAULT_ACTIVATION_UNAVAILABLE');}}:undefined,{recoverVault:repair,tenant});
  if(repair){result.vaultCreated=true;result.historicalDataRestored=false;}
  if(requireActivation){try{if(await ctx.connectActivation.read(tenant)!==true)throw Error('activation not confirmed')}catch{throw deny(503,'CONNECT_VAULT_ACTIVATION_UNAVAILABLE');}result.enabled=true;}
  console.info('[SBC CONNECT MIGRATION]',JSON.stringify({actor:String(req.user.id),tenant:tenantForRead(req),created:result.created,schemaVerified:true}));return result;
 }));
}
module.exports={register,inspect,migrate,inspectVaultPresence,recoverMissingVault};
