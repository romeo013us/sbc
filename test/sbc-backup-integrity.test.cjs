'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const V=require('../enterprise/sbc-backup-integrity.cjs');
const now=Date.parse('2026-12-12T15:00:00Z'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
async function fixture(t){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sbc-backup-test-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const data=Buffer.from('synthetic backup bytes, not production data'),name='backup.sql';
 await fs.writeFile(path.join(dir,name),data);
 const manifest={schema:1,scope:'SBC_MYSQL_FULL_DATABASE',artifact:name,bytes:data.length,sha256:sha(data),completedAt:new Date(now-3600000).toISOString()};
 const write=async(m=manifest)=>{const b=Buffer.from(JSON.stringify(m));await fs.writeFile(path.join(dir,'manifest.json'),b);return {root:dir,manifestSha256:sha(b),clock:()=>now};};
 return {dir,data,manifest,write};
}
test('pinned fresh complete artifact is byte-verified but never called a tested restore',async t=>{
 const f=await fixture(t),opts=await f.write();const r=await V.verify(opts);
 assert.equal(r.integrityVerified,true);assert.equal(r.fresh,true);assert.equal(r.restoreVerified,false);assert.equal(r.held,1);assert.equal(r.status,'RESTORE_DRILL_REQUIRED');assert.equal(r.externalCalls,0);
 assert.doesNotMatch(JSON.stringify(r),/synthetic backup|backup.sql|sbc-backup-test/);
});
test('missing pin, modified artifact, stale backup and untrusted manifest fail closed',async t=>{
 const f=await fixture(t),opts=await f.write();
 assert.equal((await V.verify({...opts,manifestSha256:''})).status,'BACKUP_EVIDENCE_REQUIRED');
 await fs.writeFile(path.join(f.dir,'backup.sql'),Buffer.alloc(f.data.length,65));assert.equal((await V.verify(opts)).status,'BACKUP_DIGEST_MISMATCH');
 await fs.writeFile(path.join(f.dir,'backup.sql'),f.data);
 const stale=await f.write({...f.manifest,completedAt:new Date(now-26*3600000).toISOString()});assert.equal((await V.verify(stale)).status,'BACKUP_STALE');
 assert.equal((await V.verify(opts)).status,'MANIFEST_DIGEST_MISMATCH');
});
test('manifest path traversal and symbolic links are not accepted',async t=>{
 const f=await fixture(t);
 assert.equal((await V.verify(await f.write({...f.manifest,artifact:'../backup.sql'}))).status,'MANIFEST_INVALID');
 await fs.rename(path.join(f.dir,'backup.sql'),path.join(f.dir,'real.sql'));await fs.symlink('real.sql',path.join(f.dir,'backup.sql'));
 assert.equal((await V.verify(await f.write())).integrityVerified,false);
});
test('disabled supervisor performs no verification or storage',async()=>{
 let touched=0;await assert.rejects(V.cycle({canWrite:()=>false,verifyBackup:async()=>{touched++;}}),/WRITER_CLOSED/);assert.equal(touched,0);
});

test('full backup hashing is throttled but expiry and pin changes cannot be concealed',async()=>{
 let at=now,calls=0;
 const check=V.createVerifier({verifyBackup:async()=>{calls++;return {status:'RESTORE_DRILL_REQUIRED',fresh:true,completedAt:new Date(now-86400000+60000).toISOString()};}});
 const options={root:'/synthetic',manifestSha256:'a'.repeat(64),clock:()=>at,canRead:()=>true};
 assert.equal((await check(options)).fresh,true);at+=120000;
 const cached=await check(options);assert.equal(cached.fresh,false);assert.equal(cached.status,'BACKUP_STALE');assert.equal(calls,1);
 await check({...options,manifestSha256:'b'.repeat(64)});assert.equal(calls,2);
 await assert.rejects(check({...options,canRead:()=>false}),/WRITER_CLOSED/);assert.equal(calls,2);
});

test('backup evidence is persisted only when changed and JSON object order is irrelevant',async()=>{
 let stored=null,writes=0;const pool={query:async(sql,args)=>{if(sql.startsWith('SELECT'))return [stored?[{value_json:Object.fromEntries(Object.entries(stored).reverse())}]:[]];assert.match(sql,/backup_integrity/);assert.equal(args[1],1);stored=JSON.parse(args[2]);writes++;return [{affectedRows:1}];}};
 const report={schema:1,status:'BACKUP_EVIDENCE_REQUIRED',integrityVerified:false,fresh:false,restoreVerified:false,offsiteVerified:false,coverageVerified:false,held:1,externalCalls:0};
 const run=()=>V.cycle({pool,tenant:1,canWrite:()=>true,verifyBackup:async()=>report});
 assert.equal((await run()).created,1);assert.equal((await run()).created,0);assert.equal(writes,1);
});
