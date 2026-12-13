#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {runGate,databaseInspector}=require('./sbc-production-gate.cjs');
const groups={facebook:['META_PAGE_ID','META_PAGE_ACCESS_TOKEN'],instagram:['META_PAGE_ID','META_PAGE_ACCESS_TOKEN','META_INSTAGRAM_BUSINESS_ACCOUNT_ID'],google:['GOOGLE_BUSINESS_PROFILE_CLIENT_ID','GOOGLE_BUSINESS_PROFILE_CLIENT_SECRET','GOOGLE_BUSINESS_PROFILE_REFRESH_TOKEN','GOOGLE_BUSINESS_PROFILE_ACCOUNT_ID','GOOGLE_BUSINESS_PROFILE_LOCATION_ID']};
const present=(env,k)=>typeof env[k]==='string'&&env[k].trim().length>0&&!/^(placeholder|changeme|xxx|your[_ -].*)$/i.test(env[k].trim());
function socialCheck(env){
 const channels=Object.fromEntries(Object.entries(groups).map(([name,keys])=>{const missing=keys.filter(k=>!present(env,k));return [name,{configured:missing.length===0,missing,status:'PROVIDER_UNVERIFIED'}];}));
 channels.linkedin={configured:false,status:'NATIVE_ADAPTER_UNVERIFIED'};
 return {ready:false,channels,corporatePublishing:'EXTERNAL_PUBLISHER_OWNS_SBC_CHANNELS',vaultInspected:false,providerCalls:0};
}
async function auditGate({env}){return runGate({env,verifyArtifact:()=>require('./v66-deployment-artifact-gate.cjs').verifyDeploymentArtifact(path.resolve(env.SBC_GATE_ARTIFACT_ROOT||path.join(__dirname,'..'))),inspectDatabase:databaseInspector(env)});}
// This is an explicitly opted-in, local encrypted export. It is not a writer
// lease, not an independently pinned backup, and never runs an SQL restore.
async function exportLocal(env){
 const keys=['SBC_GATE_DB_HOST','SBC_GATE_EXPECTED_DB_NAME','SBC_GATE_DB_CA_FILE','SBC_BACKUP_DB_USER','SBC_BACKUP_DB_PASSWORD','SBC_BACKUP_EXPECTED_SERVER_UUID','SBC_SCHEDULED_BACKUP_ROOT','SBC_BACKUP_ENCRYPTION_KEY'];
 if(!keys.every(k=>present(env,k))||env.SBC_BACKUP_DB_USER===env.DB_USER||env.SBC_BACKUP_DB_USER===env.SBC_GATE_DB_USER||!present(env,'DB_USER'))return {status:'BACKUP_CONFIGURATION_REQUIRED'};
 const {writeBackup,keyFromEnv}=require('./mysql-backup.js');const {createProducer}=require('../enterprise/sbc-scheduled-backup.cjs');
 const key=keyFromEnv(env);if(!key)return {status:'BACKUP_CONFIGURATION_REQUIRED'};
 const mysql=require('mysql2/promise');let db;
 try{
  db=await mysql.createConnection({host:env.SBC_GATE_DB_HOST,database:env.SBC_GATE_EXPECTED_DB_NAME,user:env.SBC_BACKUP_DB_USER,password:env.SBC_BACKUP_DB_PASSWORD,ssl:{ca:fs.readFileSync(env.SBC_GATE_DB_CA_FILE),rejectUnauthorized:true},dateStrings:true,supportBigNumbers:true,bigNumberStrings:true,connectTimeout:10000,multipleStatements:false});
  const [[identity]]=await db.query('SELECT DATABASE() AS db, @@server_uuid AS serverUuid');
  if(identity?.db!==env.SBC_GATE_EXPECTED_DB_NAME||identity?.serverUuid!==env.SBC_BACKUP_EXPECTED_SERVER_UUID)return {status:'BACKUP_SOURCE_UNVERIFIED'};
  await db.query('SET SESSION TRANSACTION READ ONLY');
  const [[mode]]=await db.query('SELECT @@session.transaction_read_only AS readOnly');
  if(Number(mode?.readOnly)!==1)return {status:'BACKUP_SOURCE_UNVERIFIED'};
  // Producer's canWrite is local filesystem export authorization here, not application writer authority.
  return await createProducer()({root:env.SBC_SCHEDULED_BACKUP_ROOT,encryptionKey:key,enabled:true,canWrite:()=>true,exportBackup:(file,options)=>writeBackup(db,file,{...options,escape:mysql.escape})});
 }finally{key.fill(0);if(db)await db.end();}
}
async function run({env=process.env,createBackup=false,audit=auditGate,backup=exportLocal}={}){
 let gate;try{gate=await audit({env});}catch{gate={checks:{},readyForProduction:false,productionCertified:false,error:'GATE_EXECUTION_FAILED'};}
 let backupResult={status:'NOT_REQUESTED',localIntegrityVerified:false,independentEvidence:false};
 if(createBackup){
  if(!/^[a-f0-9]{40}$/.test(env.SBC_GATE_EXPECTED_SOURCE_COMMIT||'')||gate.checks?.release?.status!=='PASS'||gate.checks?.mysql?.status!=='PASS')backupResult.status='BLOCKED_PREFLIGHT';
  else try{const r=await backup(env);backupResult={status:/^[A-Z_]+$/.test(r?.status||'')?r.status:'BACKUP_FAILED',localIntegrityVerified:r?.localIntegrityVerified===true,independentEvidence:false};}catch{backupResult.status='BACKUP_FAILED';}
 }
 const social=socialCheck(env);
 return {schema:1,mode:createBackup?'LOCAL_ENCRYPTED_EXPORT_OPT_IN':'READ_ONLY',gate,backup:backupResult,social,readyForProduction:gate.readyForProduction===true&&gate.productionCertified===true&&social.ready===true,productionCertified:false};
}
if(require.main===module){const args=process.argv.slice(2);if(args.some(x=>x!=='--create-backup')||args.length>1){console.error('P0_INVALID_ARGUMENT');process.exitCode=1;}else run({createBackup:args.length===1}).then(r=>{console.log(JSON.stringify(r,null,2));process.exitCode=r.readyForProduction?0:1;}).catch(()=>{console.error('P0_UNEXPECTED_FAILURE');process.exitCode=1;});}
module.exports={run,socialCheck,exportLocal};
