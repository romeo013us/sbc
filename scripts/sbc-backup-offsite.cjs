'use strict';
// Independent worker; not invoked by the application or GitHub CI against a real bucket.
// Transfers only the pinned encrypted envelope and its metadata. No key or database credentials needed.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const {verify}=require('../enterprise/sbc-backup-integrity.cjs');
const MAX=128*1024*1024+34,DAY=86400000,sha=b=>createHash('sha256').update(b).digest('hex');
function settings(env){
 if(env.SBC_OFFSITE_BACKUP_ENABLED!=='1')throw Error('OFFSITE_DISABLED');
 const bucket=env.SBC_OFFSITE_BUCKET,owner=env.SBC_OFFSITE_EXPECTED_OWNER,region=env.SBC_OFFSITE_REGION,pin=env.SBC_BACKUP_MANIFEST_SHA256,days=Number(env.SBC_OFFSITE_RETENTION_DAYS);
 if(!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket||'')||!/^\d{12}$/.test(owner||'')||!/^([a-z]{2}-[a-z]+-\d)$/.test(region||'')||!Number.isSafeInteger(days)||days<30||days>365||!(/^[a-f0-9]{64}$/).test(pin||''))throw Error('OFFSITE_CONFIGURATION_REQUIRED');
 return {bucket,owner,region,pin,days};
}
function cli(config,env){
 return (op,args)=>{
  try{
   const out=execFileSync('aws',['--region',config.region,'--output','json','--no-cli-pager','--no-cli-auto-prompt','s3api',op,...args],{env:{...env,AWS_MAX_ATTEMPTS:'1',AWS_IGNORE_CONFIGURED_ENDPOINT_URLS:'true'},encoding:'utf8',timeout:300000,maxBuffer:1024*1024,stdio:['ignore','pipe','pipe']});
   return JSON.parse(out);
  }catch(e){
   if(op==='head-object'&&/\(404\).*HeadObject/.test(String(e.stderr||'')))return null;
   throw Error('OFFSITE_PROVIDER_UNVERIFIED');
  }
 };
}
function snapshot(src,dst,max){
 const fd=fs.openSync(src,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{
  const before=fs.fstatSync(fd);if(!before.isFile()||before.size<1||before.size>max||(before.mode&0o077)!==0)throw Error('OFFSITE_EVIDENCE_UNVERIFIED');
  const b=Buffer.alloc(before.size);let at=0;
  while(at<b.length){const n=fs.readSync(fd,b,at,b.length-at,at);if(!n)throw Error('OFFSITE_EVIDENCE_UNVERIFIED');at+=n;}
  const after=fs.fstatSync(fd);if(after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs)throw Error('OFFSITE_EVIDENCE_UNVERIFIED');
  fs.writeFileSync(dst,b,{flag:'wx',mode:0o600});return {bytes:b.length,sha256:sha(b)};
 }finally{fs.closeSync(fd);}
}
async function replicate({root,env=process.env,clock=Date.now,aws}={}){
 const c=settings(env),now=clock();
 if(!Number.isSafeInteger(now)||now<0||typeof root!=='string'||!path.isAbsolute(root))throw Error('OFFSITE_CONFIGURATION_REQUIRED');
 const st=fs.lstatSync(root);if(!st.isDirectory()||st.isSymbolicLink()||(st.mode&0o077)!==0||fs.realpathSync(root)!==path.resolve(root))throw Error('OFFSITE_EVIDENCE_UNVERIFIED');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sbc-offsite-'));
 try{
  const manifest=snapshot(path.join(root,'manifest.json'),path.join(dir,'manifest.json'),16384);
  const artifact=snapshot(path.join(root,'backup.sql.enc'),path.join(dir,'backup.sql.enc'),MAX);
  const e=await verify({root:dir,manifestSha256:c.pin,clock});
  if(e.integrityVerified!==true)throw Error('OFFSITE_EVIDENCE_UNVERIFIED');
  const m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
  const fd=fs.openSync(path.join(dir,'backup.sql.enc'),'r');let header=Buffer.alloc(6);try{fs.readSync(fd,header,0,6,0);}finally{fs.closeSync(fd);}
  if(m.artifact!=='backup.sql.enc'||m.encrypted!==true||artifact.bytes<=34||!header.equals(Buffer.from('SBCBK1'))||m.sha256!==artifact.sha256)throw Error('OFFSITE_EVIDENCE_UNVERIFIED');
  const until=Date.parse(m.completedAt)+c.days*DAY;
  if(!Number.isFinite(until)||until<=now)throw Error('OFFSITE_RETENTION_WINDOW_EXPIRED');
  const call=aws||cli(c,env),common=['--bucket',c.bucket,'--expected-bucket-owner',c.owner];
  if(call('get-object-lock-configuration',common)?.ObjectLockConfiguration?.ObjectLockEnabled!=='Enabled'||call('get-bucket-versioning',common)?.Status!=='Enabled')throw Error('OFFSITE_BUCKET_UNVERIFIED');
  const objects={};
  // Publish artifact first; a manifest is not a complete remote receipt on its own.
  for(const [name,meta] of [['backup.sql.enc',artifact],['manifest.json',manifest]]){
   const key='sbc-backups/v1/'+c.pin+'/'+name,base=[...common,'--key',key];
   let head=call('head-object',base);
   if(head===null){
    const p=call('put-object',[...base,'--body',path.join(dir,name),'--if-none-match','*','--server-side-encryption','AES256','--checksum-algorithm','SHA256','--checksum-sha256',Buffer.from(meta.sha256,'hex').toString('base64'),'--object-lock-mode','COMPLIANCE','--object-lock-retain-until-date',new Date(until).toISOString()]);
    if(!p?.VersionId||p.VersionId==='null')throw Error('OFFSITE_VERSION_UNVERIFIED');
    head=call('head-object',[...base,'--version-id',p.VersionId]);
    if(head?.VersionId!==p.VersionId)throw Error('OFFSITE_VERSION_UNVERIFIED');
   }
   const version=head?.VersionId;if(typeof version!=='string'||!version||version==='null'||head.ContentLength!==meta.bytes)throw Error('OFFSITE_VERSION_UNVERIFIED');
   const pinned=[...base,'--version-id',version];
   const lock=call('get-object-retention',pinned)?.Retention;
   if(lock?.Mode!=='COMPLIANCE'||!Number.isFinite(Date.parse(lock.RetainUntilDate))||Date.parse(lock.RetainUntilDate)<until)throw Error('OFFSITE_RETENTION_UNVERIFIED');
   const dest=path.join(dir,'readback-'+name),got=call('get-object',[...pinned,dest]);
   const back=fs.lstatSync(dest);
   if(got?.VersionId!==version||!back.isFile()||back.isSymbolicLink()||back.size!==meta.bytes||sha(fs.readFileSync(dest))!==meta.sha256)throw Error('OFFSITE_READBACK_MISMATCH');
   objects[name]={key,versionId:version,bytes:meta.bytes,sha256:meta.sha256,retainUntil:lock.RetainUntilDate};
  }
  return {status:'OFFSITE_ENCRYPTED_READBACK_VERIFIED',manifestSha256:c.pin,offsiteVerified:true,restoreVerified:false,coverageVerified:false,checkedAt:new Date(clock()).toISOString(),objects};
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
if(require.main===module)replicate({root:process.argv[2]}).then(x=>console.log(JSON.stringify(x))).catch(e=>{console.error(/^OFFSITE_[A-Z_]+$/.test(e.message)?e.message:'OFFSITE_UNVERIFIED');process.exitCode=1;});
module.exports={replicate};
