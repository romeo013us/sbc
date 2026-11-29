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

test('proof upload/download is assignment-scoped, requires writer and eligible phase, and proof references must exist',async()=>{
 const R=require('../routes/sbc-production-lifecycle.cjs'),routes={};
 const worker={id:'p1',role:'fulfillment',tenantId:1,active:true},other={id:'p2',role:'fulfillment',tenantId:1,active:true},owner={id:'owner',role:'owner',tenantId:1,active:true},foreign={id:'p3',role:'fulfillment',tenantId:2,active:true};
 const task={id:'task1',tenantId:1,assignedTo:'p1',status:'In Progress',production:{phase:'IN_PRODUCTION',revision:2,events:[]}};
 const db={users:[worker,other,owner,foreign],tasks:[task]};let writable=true,rows=[],writes=0;
 const pool={query:async(sql,args)=>{
  assert.equal(args[0],1);assert.equal(args[1],'task1');
  if(sql.startsWith('SELECT sha256,filename,mime_type,byte_size,created_at'))return [rows.map(({content,...r})=>r)];
  if(sql.startsWith('SELECT sha256,filename,mime_type,byte_size,content'))return [rows.filter(r=>r.sha256===args[2])];
  if(sql.startsWith('SELECT COUNT'))return [[{n:rows.length,bytes:rows.reduce((n,r)=>n+r.byte_size,0)}]];
  if(sql.startsWith('INSERT')){writes++;rows.push({sha256:args[2],filename:args[3],mime_type:args[4],byte_size:args[5],content:args[6],created_at:'2026-11-29'});return [{affectedRows:1}];}
  throw Error(sql);
 }};
 R.register({get:(p,a,h)=>routes['GET '+p]=h,post:(p,a,h)=>routes['POST '+p]=h},{auth(){},getDb:()=>db,tenantForRead:req=>req.user.tenantId,ownership:t=>t.tenantId,unique:(rows,id)=>rows.find(x=>x.id===id),writerReady:()=>writable,readReady:()=>true,serialize:async fn=>fn(),save:async()=>{},getPool:()=>pool});
 const req=async(method,suffix,user,body={},sha='')=>{let code=200,out;const headers={};await routes[method+' /api/production-workstation/lifecycle/:id'+suffix]({user,params:{id:'task1',sha},body},{setHeader(k,v){headers[k]=v},status(v){code=v;return this},json(v){out=v;return this},send(v){out=v;return this}});return {code,out,headers};};
 const upload={name:'proof.png',mime:'image/png',base64:png.toString('base64')};
 assert.equal((await req('POST','/artifacts',other,upload)).code,404);
 assert.equal((await req('POST','/artifacts',foreign,upload)).code,404);
 assert.equal((await req('POST','/artifacts',owner,upload)).code,403);
 writable=false;assert.equal((await req('POST','/artifacts',worker,upload)).code,423);writable=true;
 const saved=await req('POST','/artifacts',worker,upload);assert.equal(saved.code,200);assert.equal(writes,1);
 const digest=saved.out.artifact.sha;
 assert.equal((await req('GET','/artifacts/:sha',other,{},digest)).code,404);
 assert.equal((await req('GET','/artifacts/:sha',foreign,{},digest)).code,404);
 const file=await req('GET','/artifacts/:sha',owner,{},digest);assert.equal(file.code,200);assert.deepEqual(file.out,png);assert.match(file.headers['Content-Disposition'],/^attachment;/);assert.equal(file.headers['Content-Type'],'application/octet-stream');
 const proof={action:'submit_proof',expectedRevision:2,note:'Owner review requested for the supplied proof.',reference:'artifact:'+'0'.repeat(64),requestId:'a'.repeat(32)};
 assert.equal((await req('POST','',worker,proof)).code,409);
 assert.equal((await req('POST','',worker,{...proof,reference:'artifact:'+digest})).code,200);
 assert.equal(db.tasks[0].production.phase,'PROOF_SUBMITTED');
 assert.equal((await req('POST','/artifacts',worker,upload)).code,403);
});
