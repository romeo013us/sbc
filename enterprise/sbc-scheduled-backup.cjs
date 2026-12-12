'use strict';
// Local encrypted backup creation. Never deletes old copies or performs a restore.
// The producer's own manifest is local evidence, not an independently trusted pin.
const fs=require('node:fs/promises'),path=require('node:path'),{constants}=require('node:fs'),{createHash}=require('node:crypto');
const {verify}=require('./sbc-backup-integrity.cjs');
const MAX=128*1024*1024+34,DAY=86400000;
const result=(status,extra={})=>({created:0,eligible:1,held:1,remaining:0,status,localIntegrityVerified:false,restoreVerified:false,offsiteVerified:false,externalCalls:0,...extra});
async function privateDirectory(dir){
 const st=await fs.lstat(dir);if(!st.isDirectory()||st.isSymbolicLink()||(st.mode&0o077)!==0||await fs.realpath(dir)!==dir)throw Error('BACKUP_DIRECTORY_UNSAFE');
}
async function hashArtifact(file,canRead){
 const fd=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW);
 try{
  const before=await fd.stat();if(!before.isFile()||before.size<35||before.size>MAX||(before.mode&0o077)!==0)throw Error('BACKUP_ARTIFACT_UNSAFE');
  const h=createHash('sha256'),buf=Buffer.alloc(1024*1024);let pos=0;
  while(pos<before.size){if(!canRead())throw Error('AUTONOMY_WRITER_CLOSED');const {bytesRead}=await fd.read(buf,0,Math.min(buf.length,before.size-pos),pos);if(!bytesRead)throw Error('BACKUP_ARTIFACT_CHANGED');if(pos===0&&!buf.subarray(0,6).equals(Buffer.from('SBCBK1')))throw Error('BACKUP_ARTIFACT_UNSAFE');h.update(buf.subarray(0,bytesRead));pos+=bytesRead;}
  const after=await fd.stat(),current=await fs.lstat(file);
  if(after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs||current.ino!==after.ino||current.dev!==after.dev||current.ctimeMs!==after.ctimeMs)throw Error('BACKUP_ARTIFACT_CHANGED');
  return {bytes:before.size,sha256:h.digest('hex')};
 }finally{await fd.close();}
}
function createProducer(){
 let busy=false,last=null;
 return async({root,encryptionKey,enabled=false,clock=Date.now,canWrite,exportBackup})=>{
  const gate=()=>{if(typeof canWrite!=='function'||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');};gate();
  if(enabled!==true)return result('BACKUP_PRODUCER_DISABLED');
  if(typeof root!=='string'||!path.isAbsolute(root)||!Buffer.isBuffer(encryptionKey)||encryptionKey.length!==32||typeof exportBackup!=='function')return result('BACKUP_PRODUCER_CONFIGURATION_REQUIRED');
  const base=path.resolve(root),app=path.resolve(__dirname,'..');
  if(base===app||base.startsWith(app+path.sep)||app.startsWith(base+path.sep))return result('BACKUP_PRODUCER_CONFIGURATION_REQUIRED');
  const now=clock();if(!Number.isSafeInteger(now)||now<0)throw Error('INVALID_BACKUP_CLOCK');
  const slot=new Date(now).toISOString().slice(0,10),dir=path.join(base,slot),file=path.join(dir,'backup.sql.enc'),mf=path.join(dir,'manifest.json');
  if(busy)return result('BACKUP_PRODUCER_BUSY');busy=true;
  try{
   await privateDirectory(base);gate();
   let newlyCreated=false;
   try{await fs.mkdir(dir,{mode:0o700});newlyCreated=true;}catch(e){if(e.code!=='EEXIST')throw e;}
   await privateDirectory(dir);
   if(newlyCreated){
    gate();const exported=await exportBackup(file,{encryptionKey,canRead:()=>canWrite()===true});
    gate();const meta=await hashArtifact(file,()=>canWrite()===true);
    if(exported?.bytes!==meta.bytes||!Number.isSafeInteger(exported.tables)||exported.tables<1||!Number.isSafeInteger(exported.rows)||exported.rows<0)throw Error('BACKUP_EXPORT_UNVERIFIED');
    const completedAt=new Date(clock()).toISOString(),manifest={schema:1,scope:'SBC_MYSQL_FULL_DATABASE',artifact:'backup.sql.enc',...meta,completedAt,tables:exported.tables,rows:exported.rows,encrypted:true};
    const fd=await fs.open(mf,'wx',0o600);
    try{await fd.writeFile(JSON.stringify(manifest)+'\n');await fd.sync();}finally{await fd.close();}
    const parent=await fs.open(dir,constants.O_RDONLY);try{await parent.sync();}finally{await parent.close();}
   }
   gate();const ms=await fs.lstat(mf);if(!ms.isFile()||ms.isSymbolicLink()||ms.size>16384||(ms.mode&0o077)!==0)throw Error('BACKUP_MANIFEST_UNSAFE');
   const fd=await fs.open(mf,constants.O_RDONLY|constants.O_NOFOLLOW);let raw;
   try{raw=await fd.readFile();}finally{await fd.close();}
   const pin=createHash('sha256').update(raw).digest('hex'),m=JSON.parse(raw);
   if(m.encrypted!==true||m.artifact!=='backup.sql.enc'||!Number.isSafeInteger(m.tables)||m.tables<1||!Number.isSafeInteger(m.rows)||m.rows<0)throw Error('BACKUP_MANIFEST_UNSAFE');
   // Full readback at least every 15 minutes; never claim an independent source pin.
   if(!last||last.dir!==dir||last.pin!==pin||now<last.at||now-last.at>=900000||newlyCreated){
    const verified=await verify({root:dir,manifestSha256:pin,clock,canRead:()=>canWrite()===true});
    if(verified.integrityVerified!==true||verified.fresh!==true)throw Error('BACKUP_EXPORT_UNVERIFIED');
    last={dir,pin,at:now,completedAt:verified.completedAt};
   }
   if(clock()-Date.parse(last.completedAt)>DAY)throw Error('BACKUP_EXPORT_UNVERIFIED');
   return result(newlyCreated?'LOCAL_BACKUP_CREATED':'LOCAL_BACKUP_PRESENT',{created:newlyCreated?1:0,localIntegrityVerified:true,completedAt:last.completedAt,checkedAt:new Date(last.at).toISOString(),manifestSha256:pin,retentionDeletionPerformed:false});
  }catch(e){if(e?.message==='AUTONOMY_WRITER_CLOSED'||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');return result('BACKUP_EXPORT_UNVERIFIED');}
  finally{busy=false;}
 };
}
module.exports={createProducer};
