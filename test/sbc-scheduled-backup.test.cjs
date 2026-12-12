'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createProducer}=require('../enterprise/sbc-scheduled-backup.cjs');
const now=Date.parse('2026-12-12T15:00:00Z');
async function fixture(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'sbc-backup-producer-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 let exports=0,allowed=true,at=now;
 const opts={root,encryptionKey:Buffer.alloc(32,7),enabled:true,clock:()=>at,canWrite:()=>allowed,exportBackup:async(file,{encryptionKey,canRead})=>{assert.equal(encryptionKey.length,32);assert.equal(canRead(),true);exports++;await fs.writeFile(file,Buffer.from('SBCBK1 synthetic encrypted test artifact'),{flag:'wx',mode:0o600});return {bytes:(await fs.stat(file)).size,tables:6,rows:20};}};
 return {root,opts,exports:()=>exports,pause:()=>{allowed=false;},advance:()=>{at+=86400000;}};
}
test('encrypted daily export is immutable, verified on replay and retained across days',async t=>{
 const f=await fixture(t),run=createProducer();
 const a=await run(f.opts);assert.equal(a.status,'LOCAL_BACKUP_CREATED');assert.equal(a.created,1);assert.equal(a.restoreVerified,false);assert.equal(f.exports(),1);
 const b=await run(f.opts);assert.equal(b.status,'LOCAL_BACKUP_PRESENT');assert.equal(b.created,0);assert.equal(f.exports(),1);
 f.advance();assert.equal((await run(f.opts)).created,1);assert.equal(f.exports(),2);
 const dirs=await fs.readdir(f.root);assert.equal(dirs.length,2);
});
test('disabled, paused, or keyless producer cannot export',async t=>{
 const f=await fixture(t),run=createProducer();
 assert.equal((await run({...f.opts,enabled:false})).status,'BACKUP_PRODUCER_DISABLED');
 assert.equal((await run({...f.opts,encryptionKey:undefined})).status,'BACKUP_PRODUCER_CONFIGURATION_REQUIRED');
 f.pause();await assert.rejects(run(f.opts),/WRITER_CLOSED/);assert.equal(f.exports(),0);
});
test('interrupted export is held and not overwritten or silently certified',async t=>{
 const f=await fixture(t),run=createProducer();
 const bad={...f.opts,exportBackup:async(file)=>{await fs.writeFile(file,'partial',{mode:0o600});throw Error('connection lost');}};
 assert.equal((await run(bad)).status,'BACKUP_EXPORT_UNVERIFIED');
 assert.equal((await run(f.opts)).status,'BACKUP_EXPORT_UNVERIFIED');assert.equal(f.exports(),0);
});
