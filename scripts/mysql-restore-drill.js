'use strict';
// V66.83: destructive SQL restore is permitted ONLY into this isolated local
// schema through a schema-scoped account. Never run on GoDaddy.
// This is a small SBC logical-backup rehearsal, not a production restore tool.
const fs=require('node:fs');
const crypto=require('node:crypto');
const path=require('node:path'),os=require('node:os');
const {performance}=require('node:perf_hooks');
const {verify}=require('../enterprise/sbc-backup-integrity.cjs');
const {decryptBackup,keyFromEnv}=require('./mysql-backup.js');
const mysql=require('mysql2/promise');
const MAX_BYTES=128*1024*1024;
const REQUIRED=['sbc_customers','sbc_quotes','sbc_orders','sbc_renewals','sbc_activities'];
const EXPECT={
  SBC_RESTORE_CONFIRM:'YES',
  SBC_RESTORE_DISPOSABLE:'YES',
  SBC_RESTORE_DB_HOST:'127.0.0.1',
  SBC_RESTORE_DB_PORT:'3306',
  SBC_RESTORE_DB_NAME:'sbc_ci_restore_target',
  SBC_RESTORE_DB_USER:'sbc_ci_restore'
};
function authorize(env){
  for(const [k,v] of Object.entries(EXPECT))
    if(String(env[k]||'')!==v)throw Error('RESTORE_REFUSE_NON_DISPOSABLE_TARGET:'+k);
  if(!String(env.SBC_RESTORE_DB_PASSWORD||''))throw Error('RESTORE_REFUSE_PASSWORD_REQUIRED');
  if(env.DB_HOST||env.DB_NAME||env.MYSQL_HOST||env.MYSQL_DATABASE)
    throw Error('RESTORE_REFUSE_MIXED_LIVE_DB_ENV');
  return true;
}
function validateSql(file){
  const stat=fs.statSync(file);
  if(!stat.isFile()||stat.size===0||stat.size>MAX_BYTES)throw Error('RESTORE_REFUSE_FILE_SIZE_OR_TYPE');
  const bytes=fs.readFileSync(file);
  const sql=bytes.toString('utf8');
  if(!/^-- SBC logical backup \d{4}-\d\d-\d\dT/.test(sql))
    throw Error('RESTORE_REFUSE_UNRECOGNIZED_BACKUP');
  if(/(?:^|\n)\s*(?:USE\s+|(?:CREATE|DROP|ALTER)\s+(?:DATABASE|SCHEMA|USER)\b|(?:GRANT|REVOKE)\b|SET\s+GLOBAL\b|FLUSH\s+PRIVILEGES\b|LOAD\s+DATA\b)/im.test(sql))
    throw Error('RESTORE_REFUSE_CROSS_SCHEMA_SQL');
  if(/(?:^|\n)\s*--\s*mysql(?:dump)?/im.test(sql))
    throw Error('RESTORE_REFUSE_UNSUPPORTED_DUMP_FORMAT');
  const tick=String.fromCharCode(96);
  for(const table of REQUIRED){
    if(!new RegExp('(?:^|\\n)CREATE TABLE\\s+'+tick+table+tick+'\\s*\\(','i').test(sql))
      throw Error('RESTORE_REFUSE_MISSING_CORE_TABLE:'+table);
  }
  return {sql,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),bytes:stat.size};
}
async function restore(file,env=process.env){
  authorize(env); // MUST run before opening the input or the database.
  if(!file||!fs.existsSync(file))throw Error('RESTORE_REFUSE_BACKUP_FILE_REQUIRED');
  const {sql,sha256,bytes}=validateSql(file);
  const db=await mysql.createConnection({
    host:EXPECT.SBC_RESTORE_DB_HOST,port:3306,
    user:EXPECT.SBC_RESTORE_DB_USER,password:env.SBC_RESTORE_DB_PASSWORD,
    database:EXPECT.SBC_RESTORE_DB_NAME,multipleStatements:true,connectTimeout:10000
  });
  try {
    const [[identity]]=await db.query('SELECT DATABASE() AS name, CURRENT_USER() AS account');
    if(identity.name!==EXPECT.SBC_RESTORE_DB_NAME||!String(identity.account).startsWith(EXPECT.SBC_RESTORE_DB_USER+'@'))
      throw Error('RESTORE_REFUSE_DATABASE_IDENTITY');
    const [[existing]]=await db.query('SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema=DATABASE()');
    if(Number(existing.c)!==0)throw Error('RESTORE_REFUSE_NONEMPTY_TARGET');
    await db.query(sql);
    const [tables]=await db.query('SELECT table_name AS name FROM information_schema.tables WHERE table_schema=DATABASE() ORDER BY table_name');
    const names=new Set(tables.map(x=>x.name));
    for(const required of REQUIRED)if(!names.has(required))throw Error('RESTORE_CORE_TABLE_MISSING:'+required);
    // Count metadata only; never print restored names, emails or records.
    const counts={};
    for(const name of names){
      if(!/^sbc_[a-z0-9_]+$/i.test(name))throw Error('RESTORE_REFUSE_UNEXPECTED_TABLE_NAME');
      const tick=String.fromCharCode(96);
      const [[count]]=await db.query('SELECT COUNT(*) AS c FROM '+tick+name+tick);
      counts[name]=Number(count.c);
    }
    return {status:'PASS_DISPOSABLE_SQL_IMPORT',tables:names.size,rows:Object.values(counts).reduce((a,b)=>a+b,0),counts,sha256,bytes,productionRestore:false};
  } finally {await db.end()}
}
// Copy only bounded private regular files. Verify the independent pin against the
// exact private snapshot that will be decrypted, not a mutable source path.
function copyPrivate(src,dst,max){
 const fd=fs.openSync(src,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{
  const st=fs.fstatSync(fd);
  if(!st.isFile()||(st.mode&0o077)!==0||st.size<1||st.size>max)throw Error('RESTORE_EVIDENCE_UNVERIFIED');
  const bytes=Buffer.alloc(st.size);let offset=0;
  while(offset<bytes.length){const n=fs.readSync(fd,bytes,offset,bytes.length-offset,offset);if(!n)throw Error('RESTORE_EVIDENCE_UNVERIFIED');offset+=n;}
  const after=fs.fstatSync(fd);if(after.size!==st.size||after.mtimeMs!==st.mtimeMs||after.ctimeMs!==st.ctimeMs)throw Error('RESTORE_EVIDENCE_UNVERIFIED');
  fs.writeFileSync(dst,bytes,{flag:'wx',mode:0o600});
 }finally{fs.closeSync(fd);}
}
async function restoreEncrypted(root,env=process.env){
 authorize(env);
 const start=performance.now(),asOf=Date.now(),pin=env.SBC_BACKUP_MANIFEST_SHA256;
 if(typeof root!=='string'||!path.isAbsolute(root)||!(/^[a-f0-9]{64}$/).test(pin||''))throw Error('RESTORE_EVIDENCE_UNVERIFIED');
 const real=fs.realpathSync(root),st=fs.lstatSync(root);
 if(real!==path.resolve(root)||!st.isDirectory()||st.isSymbolicLink()||(st.mode&0o077)!==0)throw Error('RESTORE_EVIDENCE_UNVERIFIED');
 const key=keyFromEnv(env);
 if(!key)throw Error('BACKUP_ENCRYPTION_KEY_INVALID');
 let dir;
 try{
  dir=fs.mkdtempSync(path.join(os.tmpdir(),'sbc-encrypted-drill-'));
  fs.chmodSync(dir,0o700);
  copyPrivate(path.join(real,'manifest.json'),path.join(dir,'manifest.json'),16384);
  copyPrivate(path.join(real,'backup.sql.enc'),path.join(dir,'backup.sql.enc'),MAX_BYTES+34);
  const evidence=await verify({root:dir,manifestSha256:pin});
  if(evidence.integrityVerified!==true)throw Error('RESTORE_EVIDENCE_UNVERIFIED');
  const m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
  if(m.artifact!=='backup.sql.enc'||m.encrypted!==true||!Number.isSafeInteger(m.tables)||m.tables<1||!Number.isSafeInteger(m.rows)||m.rows<0)throw Error('RESTORE_EVIDENCE_UNVERIFIED');
  const snapshotStart=Date.parse(m.startedAt),completed=Date.parse(m.completedAt);
  if(m.startedAt!==undefined&&(!Number.isFinite(snapshotStart)||snapshotStart>completed||snapshotStart>asOf))throw Error('RESTORE_EVIDENCE_UNVERIFIED');
  const sql=path.join(dir,'restore.sql');
  decryptBackup(path.join(dir,'backup.sql.enc'),sql,key);
  let report;
  try{report=await restore(sql,env);}catch(e){
   // SQL errors can contain restored customer data; retain only known safe codes.
   if(/^RESTORE_(?:REFUSE|CORE_TABLE_MISSING)_[A-Z_]+$/.test(e?.message||''))throw e;
   throw Error('RESTORE_IMPORT_UNVERIFIED');
  }
  if(report.tables!==m.tables||report.rows!==m.rows)throw Error('RESTORE_COUNT_MISMATCH');
  return {status:'PASS_DISPOSABLE_ENCRYPTED_RESTORE',manifestSha256:pin,restoreVerified:true,coverageVerified:false,offsiteVerified:false,productionRestore:false,tables:report.tables,rows:report.rows,drillDurationMs:Math.ceil(performance.now()-start),snapshotAgeUpperBoundMs:Number.isFinite(snapshotStart)?asOf-snapshotStart:null,backupFreshAtVerification:evidence.fresh};
 }finally{key.fill(0);if(dir)fs.rmSync(dir,{recursive:true,force:true});}
}
if(require.main===module){
  const encrypted=process.argv[2]==='--encrypted';
  (encrypted?restoreEncrypted(process.argv[3]):restore(process.argv[2])).then(r=>console.log(JSON.stringify(r,null,2)))
    .catch(e=>{console.error('RESTORE DRILL FAIL:',encrypted&&!/^(RESTORE_[A-Z_]+|BACKUP_[A-Z_]+)(?::[A-Z_]+)?$/.test(e.message)?'RESTORE_DRILL_UNVERIFIED':e.message);process.exitCode=1});
}
module.exports={authorize,validateSql,restore,restoreEncrypted,REQUIRED};
