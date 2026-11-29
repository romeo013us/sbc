'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../enterprise/sbc-production-artifacts.cjs');
const png=Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000','hex');
test('proof upload accepts bounded canonical bytes, safe filename and matching type only',()=>{
 const v=A.decode({name:'proof-v1.png',mime:'image/png',base64:png.toString('base64')});
 assert.equal(v.name,'proof-v1.png');assert.equal(v.bytes.length,png.length);assert.match(v.sha,/^[a-f0-9]{64}$/);
 for(const input of [{name:'../proof.png',mime:'image/png',base64:png.toString('base64')},{name:'proof.html',mime:'text/html',base64:png.toString('base64')},{name:'proof.pdf',mime:'application/pdf',base64:png.toString('base64')},{name:'proof.png',mime:'image/png',base64:png.toString('base64')+'!'},{name:'proof.png',mime:'image/png',base64:Buffer.alloc(A.MAX_BYTES+1).toString('base64')}])assert.throws(()=>A.decode(input),/PRODUCTION_ARTIFACT_/);
});
test('artifact repository scopes every SQL operation, deduplicates and refuses oversized task quotas',async()=>{
 let rows=[],writes=0;
 const pool={query:async(sql,args)=>{
  assert.equal(args[0],1);assert.equal(args[1],'task1');
  if(sql.startsWith('SELECT sha256,filename,mime_type,byte_size,created_at'))return [rows.map(({content,...r})=>r)];
  if(sql.startsWith('SELECT sha256,filename,mime_type,byte_size,content'))return [rows.filter(r=>r.sha256===args[2])];
  if(sql.startsWith('SELECT COUNT'))return [[{n:rows.length,bytes:rows.reduce((n,r)=>n+r.byte_size,0)}]];
  if(sql.startsWith('INSERT')){writes++;rows.push({sha256:args[2],filename:args[3],mime_type:args[4],byte_size:args[5],content:args[6],created_at:'2026-11-29'});return [{affectedRows:1}]}
  throw Error(sql);
 }};
 const store=A.createStore(pool),v=A.decode({name:'proof.png',mime:'image/png',base64:png.toString('base64')});
 const first=await store.put(1,'task1','worker',v);assert.equal(first.reference,'artifact:'+v.sha);
 assert.equal((await store.put(1,'task1','worker',v)).replayed,true);assert.equal(writes,1);
 assert.deepEqual((await store.get(1,'task1',v.sha)).content,png);
 assert.equal((await store.list(1,'task1')).length,1);
 rows=Array.from({length:A.MAX_FILES},(_,i)=>({sha256:String(i).padStart(64,'0'),filename:'x.png',mime_type:'image/png',byte_size:1,content:Buffer.from([1])}));
 await assert.rejects(store.put(1,'task1','worker',v),/PRODUCTION_ARTIFACT_QUOTA/);
});
