#!/usr/bin/env node
'use strict';
// Read-only preflight. Never certifies production from configuration or synthetic evidence.
const fs=require('node:fs');
const path=require('node:path');
const {inspectOperational,backupObservation}=require('./sbc-production-gate-evidence.cjs');
const SHA=/^[a-f0-9]{40}$/;
const check=(status,reason)=>({status,reason});
async function runGate({env=process.env,expectedCommit=env.SBC_GATE_EXPECTED_SOURCE_COMMIT,expectedSchema=env.SBC_GATE_EXPECTED_DB_NAME,verifyArtifact,inspectDatabase,inspectBackup=backupObservation,inspectHosted=require('./sbc-am-release-guardian-v1.cjs').checkRelease}={}){
 const checks={};
 let operational=null;
 if(!SHA.test(expectedCommit||''))checks.release=check('UNVERIFIED','INDEPENDENT_SOURCE_PIN_REQUIRED');
 else{
  try{
   const proof=await verifyArtifact();
   checks.release=proof?.sourceCommit===expectedCommit&&proof.receipt==='VERIFIED'&&Number.isInteger(proof.checked)&&proof.checked>=100
    ?check('PASS','EXACT_STAGED_ARTIFACT_VERIFIED'):check('FAIL','ARTIFACT_IDENTITY_MISMATCH');
  }catch{checks.release=check('FAIL','ARTIFACT_VERIFICATION_FAILED');}
 }
 // Distinct hosted identity evidence is never inferred from the staged artifact.
 checks.hostedPreview=check('UNVERIFIED','INDEPENDENT_HOSTED_IDENTITY_REQUIRED');
 checks.hostedPublished=check('UNVERIFIED','INDEPENDENT_HOSTED_IDENTITY_REQUIRED');
 if(SHA.test(expectedCommit||'')){
  try{
   const v=await inspectHosted({expectedCommit,previewUrl:env.SBC_PREVIEW_URL,previewHost:env.SBC_PREVIEW_ALLOWED_HOST,publishedUrl:env.SBC_PUBLISHED_URL,publishedHost:env.SBC_PUBLISHED_ALLOWED_HOST});
   if(v?.schema==='SBC_AM_RELEASE_GUARDIAN_V1'&&v.readOnly===true&&v.productionCertified===false&&['MATCH','HOLD'].includes(v.status)){
    for(const [name,key] of [['hostedPreview','preview'],['hostedPublished','published']]){
     const state=v.checks?.[key];
     checks[name]=state==='MATCH'?check('PASS','HOSTED_SOURCE_PIN_MATCH'):state==='MISMATCH'?check('FAIL','HOSTED_SOURCE_PIN_MISMATCH'):check('UNVERIFIED','HOSTED_IDENTITY_UNAVAILABLE');
    }
   }
  }catch{}
 }
 checks.twimlConfiguration=/^AP[0-9a-f]{32}$/i.test(env.SBC_CALL_COMMAND_TWIML_APP_SID||'')
  ?check('PASS','SID_FORMAT_VALID_NOT_PROVIDER_VERIFIED'):check('FAIL','TWIML_APP_SID_MISSING_OR_INVALID');
 if(!expectedSchema||!inspectDatabase)checks.mysql=check('UNVERIFIED','DEDICATED_READONLY_DATABASE_ACCESS_REQUIRED');
 else{
  try{
   const d=await inspectDatabase();
   const mode=String(d?.mode||'').split(',');
   checks.mysql=/^8\./.test(String(d?.version||''))&&!/mariadb/i.test(String(d?.version||''))&&
    (mode.includes('STRICT_TRANS_TABLES')||mode.includes('STRICT_ALL_TABLES'))&&d.schemaName===expectedSchema&&Number(d.readOnly)===1
    ?check('PASS','MYSQL8_STRICT_SCHEMA_READONLY_SESSION'):check('FAIL','DATABASE_CONTRACT_MISMATCH');
   if(checks.mysql.status==='PASS')operational=d.operational||null;
  }catch{checks.mysql=check('FAIL','DATABASE_READONLY_INSPECTION_FAILED');}
 }
 // These are independent operational gates. Never infer their success from
 // a passing source test, a configured secret or a database connection.
 for(const [name,reason] of Object.entries({
  writer:'AUTHENTICATED_SINGLE_WRITER_LEASE_EVIDENCE_REQUIRED',
  watchdog:'FRESH_DURABLE_CYCLE_AND_INCIDENT_EVIDENCE_REQUIRED',
  connectIndexes:'ACTUAL_SCHEMA_AND_CONNECT_READBACK_REQUIRED',
  outboxHolds:'AUTHENTICATED_AMBIGUOUS_AND_DEAD_LETTER_COUNTS_REQUIRED',
  backupRestore:'PINNED_ENCRYPTED_BACKUP_AND_ISOLATED_RESTORE_EVIDENCE_REQUIRED',
  square:'INDEPENDENT_PROVIDER_RECONCILIATION_REQUIRED',
  liveDial:'CONTROLLED_PROVIDER_ACCEPTANCE_AND_SUPPRESSION_REVOCATION_REQUIRED',
  social:'AUTHORIZED_NATIVE_CHANNEL_HISTORY_AND_DELIVERY_EVIDENCE_REQUIRED',
  research:'OWNER_APPROVED_DUAL_SOURCE_PERSISTENCE_EVIDENCE_REQUIRED',
  ownerWorkstation:'AUTHENTICATED_OWNER_BROWSER_ACCEPTANCE_REQUIRED',
  managerWorkstation:'AUTHENTICATED_MANAGER_WORKFLOW_ACCEPTANCE_REQUIRED',
  researchWorkstation:'AUTHENTICATED_RESEARCHER_WORKFLOW_ACCEPTANCE_REQUIRED',
  fulfillment:'CONTROLLED_CUSTOMER_FULFILLMENT_ACCEPTANCE_REQUIRED',
  recurringBilling:'INDEPENDENT_SUBSCRIPTION_PERIOD_EVIDENCE_REQUIRED',
  scalability:'ISOLATED_CONCURRENT_WORKSTATION_AND_DATABASE_LOAD_EVIDENCE_REQUIRED'
 }))checks[name]=check('UNVERIFIED',reason);
 if(operational)for(const k of ['writer','writerLock','watchdog','outboxSchema','outboxHolds'])if(operational[k])checks[k]=operational[k];
 for(const k of ['writerLock','outboxSchema'])if(!checks[k])checks[k]=check('UNVERIFIED','SCOPED_READBACK_REQUIRED');
 try{Object.assign(checks,await inspectBackup({root:env.SBC_BACKUP_VERIFICATION_ROOT,manifestSha256:env.SBC_BACKUP_MANIFEST_SHA256}));}
 catch{checks.backupIntegrity=check('FAIL','BACKUP_VERIFICATION_FAILED');}
 return {schema:1,mode:'READ_ONLY',checkedAt:new Date().toISOString(),checks,readyForProduction:Object.values(checks).every(c=>c.status==='PASS'),productionCertified:false};
}
function databaseInspector(env){
 const keys=['SBC_GATE_DB_HOST','SBC_GATE_DB_USER','SBC_GATE_DB_PASSWORD','SBC_GATE_EXPECTED_DB_NAME','SBC_GATE_DB_CA_FILE'];
 if(!keys.every(k=>typeof env[k]==='string'&&env[k].trim()))return undefined;
 return async()=>{
  const mysql=require('mysql2/promise');
  const connection=await mysql.createConnection({host:env.SBC_GATE_DB_HOST,user:env.SBC_GATE_DB_USER,password:env.SBC_GATE_DB_PASSWORD,database:env.SBC_GATE_EXPECTED_DB_NAME,ssl:{ca:fs.readFileSync(env.SBC_GATE_DB_CA_FILE),rejectUnauthorized:true},connectTimeout:5000,multipleStatements:false});
  try{
   await connection.query('SET SESSION TRANSACTION READ ONLY');
   await connection.query('START TRANSACTION READ ONLY');
   const [[d]]=await connection.query('SELECT VERSION() AS version, @@session.sql_mode AS mode, DATABASE() AS schemaName, @@session.transaction_read_only AS readOnly');
   const tenant=/^[1-9]\d*$/.test(env.SBC_GATE_TENANT_ID||'')?Number(env.SBC_GATE_TENANT_ID):null;
   if(/^8\./.test(String(d.version||''))&&String(d.mode||'').split(',').some(m=>['STRICT_TRANS_TABLES','STRICT_ALL_TABLES'].includes(m))&&d.schemaName===env.SBC_GATE_EXPECTED_DB_NAME&&Number(d.readOnly)===1)
    d.operational=await inspectOperational(connection,tenant);
   return d;
  }finally{try{await connection.rollback();}finally{await connection.end();}}
 };
}
async function main(){
 const env=process.env;
 const report=await runGate({env,verifyArtifact:()=>require('./v66-deployment-artifact-gate.cjs').verifyDeploymentArtifact(path.resolve(env.SBC_GATE_ARTIFACT_ROOT||path.join(__dirname,'..'))),inspectDatabase:databaseInspector(env)});
 console.log(JSON.stringify(report,null,2));
 process.exitCode=report.readyForProduction?0:1;
}
if(require.main===module)main().catch(()=>{console.error('SBC_GATE_UNEXPECTED_FAILURE');process.exitCode=1;});
module.exports={runGate,databaseInspector};
