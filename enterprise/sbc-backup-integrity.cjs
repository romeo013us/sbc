'use strict';
// A backup artifact is not a restore drill. Verify bytes, provenance pin and age;
// never load SQL, change the active database, or publish backup contents.
const fs=require('node:fs/promises'),{constants}=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const digest=/^[a-f0-9]{64}$/;
const MAX=1024*1024*1024,MAX_MANIFEST=16384,DAY=86400000;
const result=(status,details={})=>({schema:1,status,integrityVerified:false,fresh:false,restoreVerified:false,offsiteVerified:false,coverageVerified:false,...details,held:1,externalCalls:0});
async function readVerifiedFile(root,name,max,consume){
 const filename=path.join(root,name);
 const original=await fs.lstat(filename);
 if(!original.isFile()||original.isSymbolicLink()||original.size<1||original.size>max)throw Error('BACKUP_FILE_UNSAFE');
 const fd=await fs.open(filename,constants.O_RDONLY|constants.O_NOFOLLOW);
 try{
  const before=await fd.stat();if(!before.isFile()||before.dev!==original.dev||before.ino!==original.ino||before.size!==original.size)throw Error('BACKUP_FILE_CHANGED');
  const value=await consume(fd,before.size);
  const after=await fd.stat(),current=await fs.lstat(filename);
  if(after.dev!==before.dev||after.ino!==before.ino||after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs||current.dev!==after.dev||current.ino!==after.ino||current.mtimeMs!==after.mtimeMs||current.ctimeMs!==after.ctimeMs)throw Error('BACKUP_FILE_CHANGED');
  return value;
 }finally{await fd.close();}
}
async function verify({root,manifestSha256,clock=Date.now,canRead=()=>true}={}){
 if(typeof root!=='string'||!path.isAbsolute(root)||!digest.test(manifestSha256||''))return result('BACKUP_EVIDENCE_REQUIRED');
 const now=clock();if(!Number.isSafeInteger(now)||now<0)throw Error('INVALID_BACKUP_CLOCK');
 try{
  if(canRead()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
  const base=await fs.realpath(root);
  if(base!==path.resolve(root))return result('BACKUP_ROOT_UNSAFE');
  const bytes=await readVerifiedFile(base,'manifest.json',MAX_MANIFEST,async(fd,size)=>{const b=Buffer.alloc(size);const {bytesRead}=await fd.read(b,0,size,0);if(bytesRead!==size)throw Error('BACKUP_FILE_CHANGED');return b;});
  if(createHash('sha256').update(bytes).digest('hex')!==manifestSha256)return result('MANIFEST_DIGEST_MISMATCH');
  let m;try{m=JSON.parse(bytes.toString('utf8'));}catch{return result('MANIFEST_INVALID');}
  const completed=Date.parse(m?.completedAt);
  if(m?.schema!==1||m.scope!=='SBC_MYSQL_FULL_DATABASE'||typeof m.artifact!=='string'||!(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,160}\.sql(?:\.gz|\.zip|\.enc)?$/i).test(m.artifact)||!Number.isSafeInteger(m.bytes)||m.bytes<1||m.bytes>MAX||!digest.test(m.sha256||'')||!Number.isFinite(completed)||completed>now)return result('MANIFEST_INVALID');
  const actual=await readVerifiedFile(base,m.artifact,MAX,async(fd,size)=>{
   if(size!==m.bytes)return null;
   const h=createHash('sha256'),buf=Buffer.alloc(1024*1024);let pos=0;
   while(pos<size){
    if(canRead()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
    const {bytesRead}=await fd.read(buf,0,Math.min(buf.length,size-pos),pos);
    if(!bytesRead)throw Error('BACKUP_FILE_CHANGED');
    h.update(buf.subarray(0,bytesRead));pos+=bytesRead;
   }
   return h.digest('hex');
  });
  if(actual!==m.sha256)return result('BACKUP_DIGEST_MISMATCH');
  const fresh=now-completed<=DAY;
  return result(fresh?'RESTORE_DRILL_REQUIRED':'BACKUP_STALE',{integrityVerified:true,fresh,completedAt:new Date(completed).toISOString(),artifactBytes:m.bytes,manifestSha256});
 }catch(e){if(e?.message==='AUTONOMY_WRITER_CLOSED')throw e;return result('BACKUP_FILE_UNAVAILABLE_OR_UNSAFE');}
}
async function cycle({pool,tenant,canWrite,verifyBackup=verify,...options}){
 const gate=()=>{if(typeof canWrite!=='function'||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');};
 gate();if(!Number.isSafeInteger(tenant)||tenant<1||!pool)throw Error('AGENT_EVIDENCE_UNVERIFIED');
 const report=await verifyBackup({...options,canRead:()=>canWrite()===true});gate();
 if(report?.schema!==1||report.restoreVerified!==false||report.coverageVerified!==false||report.offsiteVerified!==false||report.held!==1||report.externalCalls!==0)throw Error('AGENT_EVIDENCE_UNVERIFIED');
 const read=async()=>{gate();const [rows]=await pool.query("SELECT value_json FROM sbc_agent_memory WHERE tenant_id=? AND scope_type='backup_integrity' AND scope_id='system' AND memory_key='evidence_v1' LIMIT 1",[tenant]);gate();if(!Array.isArray(rows)||rows.length>1)throw Error('AGENT_EVIDENCE_UNVERIFIED');return rows.length?typeof rows[0].value_json==='string'?JSON.parse(rows[0].value_json):rows[0].value_json:null;};
 const prior=await read();let created=0;
 if(!isDeepStrictEqual(prior,report)){
  gate();const id='backup_'+createHash('sha256').update(String(tenant)).digest('hex');
  await pool.query("INSERT INTO sbc_agent_memory (memory_id,tenant_id,scope_type,scope_id,memory_key,value_json,sensitivity,source_agent,created_at,updated_at) VALUES (?,?,'backup_integrity','system','evidence_v1',?,'PRIVATE','GUARDIAN',UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE value_json=VALUES(value_json),updated_at=UTC_TIMESTAMP()",[id,tenant,JSON.stringify(report)]);
  if(!isDeepStrictEqual(await read(),report))throw Error('BACKUP_READBACK_FAILED');created=1;
 }
 return {created,eligible:1,held:1,remaining:0,integrityVerified:report.integrityVerified,fresh:report.fresh,restoreVerified:false,backupStatus:report.status,externalCalls:0};
}
// Bound full-file I/O to once per 15 minutes per configured evidence pin.
function createVerifier({interval=900000,verifyBackup=verify}={}){
 if(!Number.isSafeInteger(interval)||interval<60000||interval>900000)throw Error('INVALID_BACKUP_INTERVAL');
 let last=null;
 return async options=>{
  const clock=options.clock||Date.now,now=clock(),key=JSON.stringify([options.root,options.manifestSha256]);
  if(options.canRead&&options.canRead()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
  if(!Number.isSafeInteger(now)||now<0)throw Error('INVALID_BACKUP_CLOCK');
  if(!last||last.key!==key||now<last.at||now-last.at>=interval){
   const report=await verifyBackup(options);last={key,at:now,report};
  }
  const report=last.report,expired=report.fresh===true&&now-Date.parse(report.completedAt)>DAY;
  return {...report,...(expired?{fresh:false,status:'BACKUP_STALE'}:{}),checkedAt:new Date(last.at).toISOString()};
 };
}
module.exports={verify,cycle,createVerifier};
