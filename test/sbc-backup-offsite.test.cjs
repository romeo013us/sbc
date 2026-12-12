'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {replicate}=require('../scripts/sbc-backup-offsite.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex');
const now=Date.parse('2026-12-12T15:00:00Z');
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'sbc-offsite-test-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const artifact=Buffer.from('SBCBK1 synthetic encrypted artifact only');fs.writeFileSync(path.join(root,'backup.sql.enc'),artifact,{mode:0o600});
 const manifest=Buffer.from(JSON.stringify({schema:1,scope:'SBC_MYSQL_FULL_DATABASE',artifact:'backup.sql.enc',encrypted:true,bytes:artifact.length,sha256:sha(artifact),completedAt:new Date(now).toISOString(),tables:5,rows:10}));
 fs.writeFileSync(path.join(root,'manifest.json'),manifest,{mode:0o600});
 const env={SBC_OFFSITE_BACKUP_ENABLED:'1',SBC_OFFSITE_BUCKET:'sbc-test-vault',SBC_OFFSITE_EXPECTED_OWNER:'123456789012',SBC_OFFSITE_REGION:'us-east-1',SBC_OFFSITE_RETENTION_DAYS:'30',SBC_BACKUP_MANIFEST_SHA256:sha(manifest)};
 const stored=new Map(),calls=[];let corrupt=false,locked=true;
 const aws=(op,args)=>{
  calls.push(op);const arg=k=>args[args.indexOf(k)+1],key=arg('--key');
  if(op==='get-object-lock-configuration')return {ObjectLockConfiguration:{ObjectLockEnabled:'Enabled'}};
  if(op==='get-bucket-versioning')return {Status:'Enabled'};
  if(op==='head-object'){const o=stored.get(key);if(!o)return null;return {VersionId:'version-'+key,ContentLength:o.bytes.length};}
  if(op==='put-object'){assert.equal(arg('--if-none-match'),'*');assert.equal(arg('--object-lock-mode'),'COMPLIANCE');assert(!stored.has(key));stored.set(key,{bytes:fs.readFileSync(arg('--body')),until:arg('--object-lock-retain-until-date')});return {VersionId:'version-'+key};}
  if(op==='get-object-retention')return {Retention:{Mode:locked?'COMPLIANCE':'GOVERNANCE',RetainUntilDate:stored.get(key).until}};
  if(op==='get-object'){const b=Buffer.from(stored.get(key).bytes);if(corrupt)b[0]^=1;fs.writeFileSync(args.at(-1),b);return {VersionId:'version-'+key};}
  throw Error('UNEXPECTED_OPERATION');
 };
 return {root,env,aws,calls,stored,corrupt:()=>{corrupt=true;},unlock:()=>{locked=false;}};
}
test('disabled or unpinned offsite worker makes zero provider calls',async t=>{
 const f=fixture(t);
 await assert.rejects(replicate({...f,env:{...f.env,SBC_OFFSITE_BACKUP_ENABLED:'0'},clock:()=>now}),/OFFSITE_DISABLED/);
 await assert.rejects(replicate({...f,env:{...f.env,SBC_BACKUP_MANIFEST_SHA256:'0'.repeat(64)},clock:()=>now}),/OFFSITE_EVIDENCE_UNVERIFIED/);
 assert.equal(f.calls.length,0);
});
test('copies both objects immutably, verifies version retention and byte readback, then replays without PUT',async t=>{
 const f=fixture(t),opts={...f,clock:()=>now};const a=await replicate(opts);assert.equal(a.offsiteVerified,true);assert.equal(a.restoreVerified,false);assert.equal(f.stored.size,2);
 assert.equal(f.calls.filter(x=>x==='put-object').length,2);await replicate(opts);assert.equal(f.calls.filter(x=>x==='put-object').length,2);
 f.corrupt();await assert.rejects(replicate(opts),/OFFSITE_READBACK_MISMATCH/);
 assert.equal(f.calls.filter(x=>x==='put-object').length,2);
});
test('refuses weak retention on an existing version without overwriting it',async t=>{
 const f=fixture(t),opts={...f,clock:()=>now};await replicate(opts);f.unlock();
 await assert.rejects(replicate(opts),/OFFSITE_RETENTION_UNVERIFIED/);
 assert.equal(f.calls.filter(x=>x==='put-object').length,2);
});
