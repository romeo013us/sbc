'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Q=require('../enterprise/sbc-crm-phone-repair-queue.cjs');
const actor={id:'boss',role:'owner',tenantId:1,active:true};
const db={users:[actor]};
const body={customerId:'a1',managerId:'jm',expectedPhone:'+13055550199',evidence:'Owner confirmed original current business source.',requestId:'11111111-1111-4111-8111-111111111111',approve:true};
function fixture(){
 let row=null,applied=0,allowed=true,now=Date.parse('2026-12-12T15:00:00Z');
 const pool={query:async(sql,args)=>{
  if(sql.startsWith('INSERT')){if(!row)row={id:args[0],tenant_id:args[1],owner_id:args[2],payload_json:args[3],fingerprint:args[4],status:'QUEUED',attempts:0,expires_ms:now+86400000};return [{affectedRows:1}];}
  if(sql.startsWith('SELECT')&&sql.includes('GROUP BY'))return [row?[{status:row.status,total:1}]:[]];
  if(sql.startsWith('SELECT')&&sql.includes('ORDER BY'))return [row?.status==='QUEUED'?[{...row}]:[]];
  if(sql.startsWith('SELECT'))return [row?[{...row}]:[]];
  if(sql.includes('attempts=attempts+1')){if(row.status!=='QUEUED'||row.attempts!==args[2])return [{affectedRows:0}];row.attempts++;return [{affectedRows:1}];}
  if(sql.startsWith('UPDATE')){if(row.status!=='QUEUED'||row.attempts!==args[5])return [{affectedRows:0}];row.status=args[0];row.last_error=args[1];return [{affectedRows:1}];}
  throw Error('unexpected query');
 }};
 const opts={pool,tenant:1,canWrite:()=>allowed,clock:()=>now};
 return {opts,db,enqueue:(b=body)=>Q.enqueue({...opts,db,actor,body:b}),run:(extra={})=>Q.cycle({...opts,getDb:()=>db,restore:async()=>{applied++;return {restored:true,receiptId:'phone_repair_'+ 'a'.repeat(64),callingAuthorized:false,phoneVerified:false};},...extra}),row:()=>row,applied:()=>applied,pause:()=>{allowed=false;},resume:()=>{allowed=true;},advance:()=>{now+=90000000;}};
}
test('durable approval is not a repair, duplicate submit is safe, worker executes once',async()=>{
 const f=fixture(),q=await f.enqueue();assert.equal(q.status,'QUEUED');assert.equal(q.restored,false);assert.equal(f.applied(),0);
 assert.equal((await f.enqueue()).id,q.id);
 await assert.rejects(f.enqueue({...body,evidence:'A different owner confirmation for the same request.'}),/APPROVAL_CONFLICT/);
 f.pause();await assert.rejects(f.run(),/WRITER_CLOSED/);assert.equal(f.applied(),0);
 f.resume();const r=await f.run();assert.equal(r.created,1);assert.equal(r.remaining,0);assert.equal(f.row().status,'VERIFIED');
 await f.run();assert.equal(f.applied(),1);
});
test('expired approval holds without execution; deterministic source conflict is held',async()=>{
 const f=fixture();await f.enqueue();f.advance();const r=await f.run();assert.equal(r.held,1);assert.equal(f.applied(),0);assert.equal(f.row().last_error,'APPROVAL_EXPIRED');
 const g=fixture();await g.enqueue();const h=await g.run({restore:async()=>{throw Error('SOURCE_CHANGED')}});assert.equal(h.held,1);assert.equal(g.row().last_error,'SOURCE_CHANGED');
});
test('unconfirmed writes remain retryable with the same request identity; no duplicate repair',async()=>{
 const f=fixture();await f.enqueue();let first=true;
 const restore=async options=>{assert.equal(options.body.requestId,body.requestId);if(first){first=false;throw Error('connection lost');}return {restored:true,duplicate:true,receiptId:'phone_repair_'+ 'b'.repeat(64),callingAuthorized:false,phoneVerified:false};};
 const a=await f.run({restore});assert.equal(a.remaining,1);assert.equal(f.row().status,'QUEUED');
 const b=await f.run({restore});assert.equal(b.created,1);assert.equal(f.row().status,'VERIFIED');
});
