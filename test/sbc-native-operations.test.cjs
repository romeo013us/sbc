'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const briefing=require('../enterprise/sbc-native-briefing.cjs');
const {createSupervisor}=require('../enterprise/revenue-autopilot-supervisor-v552.js');
const {classify}=require('../enterprise/sbc-inbound-rules.cjs');
const clock=()=>Date.parse('2026-12-13T03:30:00Z');
const now=()=>new Date(clock()).toISOString();
const item=(id,patch={})=>({id,tenantId:7,assignedTo:'am',status:'Lead',...patch});
function fixture({getDb,verifyInbound=async()=>true,saveData=async()=>({ok:true}),canWrite=()=>true,routinesAllowed=()=>true}={}){
 const db={customers:[item('l1',{email:'lead@example.test',phone:'3055550123',businessName:'Example',followUp:'2026-12-12'})],
  tasks:[],orders:[],customerMessages:[],users:[item('am',{role:'account_manager'})],quotes:[],renewals:[]};
 let tail=Promise.resolve(),seq=0,external=0;
 function serialize(fn){const call=tail.then(fn);tail=call.catch(()=>{});return call;}
 const deny=async()=>{external++;throw Error('NETWORK_FORBIDDEN');};
 const svc=createSupervisor({tenant:7,serialize,db,getDb,verifyInbound,saveData,id:()=>String(++seq),now,canWrite,routinesAllowed,
  createSquarePaymentLinkForOrder:deny,sendEmail:deny,sendSms:deny});
 const send=(message,opts={})=>svc.handleInbound({message,email:'Lead <lead@EXAMPLE.test>',externalId:'evt',...opts});
 return {db,svc,send,calls:()=>external};
}
test('reply classification runs locally with a configured key, including Spanish, rejection and ambiguous replies',async t=>{
 const before=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='fake-test-only';
 t.after(()=>{if(before===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=before;});
 const network=t.mock.method(globalThis,'fetch',async()=>{throw Error('NETWORK_FORBIDDEN');});
 const {svc,db,send,calls}=fixture();
 for(const [message,intent] of [
  ['stop, send me the link','OPT_OUT'],['Please don’t call me','OPT_OUT'],['No me contacten más','OPT_OUT'],
  ['No thanks, already have one','REJECTION'],['Not ready to pay','UNCLEAR'],['We already paid','UNCLEAR'],
  ['Can we do a payment plan?','NEGOTIATION'],['¿Cuánto cuesta?','PRICING_QUESTION'],
  ['Llámame mañana','CALLBACK_REQUEST'],['I want to buy\n> Reply STOP to unsubscribe','PURCHASE_INTENT'],
  ['Do you work weekends?','GENERAL_QUESTION'],['Sounds good','UNCLEAR']
 ])assert.equal((await svc.classify(message)).intent,intent,message);
 const r=await send('Send me the payment link');
 assert.equal(r.record.action,'OWNER_APPROVAL');assert.equal(db.tasks.length,1);assert.equal(db.orders.length,0);
 assert.equal(db.tasks[0].contactAuthorized,false);assert.equal(db.customers[0].sbcOwnerApprovalRequired,true);
 for(const daily of [true,false]){
  const result=briefing.build({tenant:7,user:item('owner',{role:'owner'}),db,daily,clock});
  assert.equal(result.aiCostCents,0);assert.equal(result.externalCalls,0);assert.equal(result.metrics.openTasks,1);
 }
 assert.equal(calls(),0);assert.equal(network.mock.callCount(),0);
});
test('callbacks serialize, keep tenant and assignee, deduplicate replays and reject event identifier conflicts',async()=>{
 const {db,send,calls}=fixture();
 const replies=await Promise.all(Array.from({length:12},()=>send('Call me tomorrow')));
 assert.equal(replies.filter(x=>x.duplicate===true).length,11);assert.equal(db.tasks.length,1);
 const task=db.tasks[0];assert.equal(task.assignedTo,'am');assert.equal(task.tenantId,7);assert.equal(task.type,'Sales Callback');
 assert.equal((await send('I have a question')).status,'EVENT_CONFLICT');
 assert.equal(db.tasks.length,1);assert.equal(calls(),0);
});
test('an uncertain save is retried with one internal task and no provider calls',async()=>{
 let tries=0;const {send,db,calls}=fixture({saveData:async()=>{if(++tries===1)throw Error('private error');}});
 await assert.rejects(send('how much?'),/INBOUND_SAVE_UNVERIFIED/);
 assert.equal((await send('how much?')).ok,true);assert.equal(tries,2);
 assert.equal((await send('how much?')).duplicate,true);assert.equal(db.tasks.length,1);assert.equal(calls(),0);
});
test('a paused worker still records opt-outs and a closed writer changes nothing',async()=>{
 const f=fixture({routinesAllowed:()=>false});
 await assert.rejects(f.send('How much?'),/PAUSED/);
 assert.equal((await f.send('STOP',{channel:'sms',phone:'+13055550123'})).record.action,'SUPPRESS');
 assert.equal(f.db.customers[0].doNotContact,true);assert.equal(f.db.tasks.length,0);
 const g=fixture({canWrite:()=>false});await assert.rejects(g.send('Call me'),/WRITER_REQUIRED/);
 assert.equal(g.db.tasks.length,0);assert.equal(g.db.revenueSupervisor.inbound.length,0);
});
test('foreign, conflicting and ambiguous senders never inherit another account or revive suppression',async()=>{
 const {db,send,svc,calls}=fixture();
 db.customers.push(item('other',{tenantId:8,email:'lead@example.test'}));
 assert.equal((await send('Call me',{leadId:'other'})).ok,false);
 await send('remove me');
 assert.equal(db.customers[1].doNotContact,undefined);
 assert.equal((await send('Call me',{externalId:'new'})).record.action,'SUPPRESSED_REVIEW');
 db.orders.push(item('o',{paymentStatus:'Failed',paymentUrl:'https://example.test',customerId:'l1'}));
 await svc.maintenance();assert.equal(calls(),0);
 db.customers.push(item('second',{email:'lead@example.test'}));
 assert.equal((await send('email me')).status,'UNMATCHED');assert.equal(db.tasks.length,0);
});
test('role briefings use the Miami day, valid dates, tenant and current assignment only',()=>{
 const {db}=fixture();
 db.customers.push(item('x',{tenantId:8}),item('y',{tenant_id:3}),item('a',{assignedTo:'someone',followUp:'2026-12-11'}),
  item('b',{salesSuppressed:true}),item('c',{isTestRecord:true}));
 db.tasks=[item('t',{status:'Open',dueAt:'2026-12-12T04:00:00Z'}),item('t2',{assignedTo:'someone',status:'Open'}),item('t3',{status:'Completed'})];
 db.orders=[item('o',{status:'Paid'}),item('o2',{status:'Paid',tenantId:9})];
 db.quotes=[item('q',{status:'Sent',validUntil:'2026-12-11'})];
 db.renewals=[item('r',{status:'Due',dueDate:'2027-01-11'}),item('r2',{status:'Due',dueDate:'2027-01-12'})];
 const report=role=>briefing.build({tenant:7,user:item('am',{role}),db,clock,daily:true});
 const staff=report('account_manager');assert.equal(staff.snapshot.day,'2026-12-12');
 assert.deepEqual(staff.metrics,{myOpenTasks:1,overdueTasks:1,assignedLeads:1,overdueFollowUps:0,dueToday:1});
 const owner=report('owner');assert.equal(owner.metrics.openTasks,2);assert.equal(owner.metrics.overdueFollowUps,1);
 assert.equal(owner.metrics.paidAwaitingDelivery,1);assert.equal(owner.metrics.expiredQuotes,1);assert.equal(owner.metrics.renewals30,1);
 assert.doesNotMatch(JSON.stringify(owner),/example.test|305555|someone/);
 delete db.quotes;assert.equal(report('owner').metrics.pendingQuotes,null);
 assert.throws(()=>report('unknown'),/ACCESS_DENIED/);
});
test('both authenticated endpoints use only the local handler, reject tenant mismatch and do not cache reports',()=>{
 const source=fs.readFileSync('server.js','utf8');
 for(const name of ['daily-report','briefing']){
  const lines=source.split('\n').filter(l=>l.includes("app.get('/api/ai/"+name+"'"));
  assert.equal(lines.length,1);assert.match(lines[0],/auth,SBC_NATIVE_BRIEFING\.handler/);
 }
 const handler=briefing.handler({getDb:()=>({}),tenantOf:()=>7,clock});
 const res={setHeader(k,v){this[k]=v;},status(n){this.code=n;return this;},json(d){return d;}};
 const r=handler({user:item('wrong',{tenantId:2,role:'owner'})},res);
 assert.equal(res.code,403);assert.equal(r.ok,false);assert.match(res['Cache-Control'],/no-store/);
 assert.equal(classify('I am not interested').intent,'REJECTION');
});
test('current hydrated workspace wins over the startup seed, with durable proof and a restart-safe reply hold',async()=>{
 const snapshot=require('../enterprise/integration/sbc-snapshot-tenants.cjs');
 const live=fixture().db;let active=live,proof=false,reads=0;
 const f=fixture({getDb:()=>active,verifyInbound:async evidence=>{reads++;assert.equal(evidence.tenant,7);assert.equal(evidence.customerId,'l1');return proof;}});
 await assert.rejects(f.send('Call me'),/SAVE_UNVERIFIED/);
 assert.equal(live.tasks.length,1);assert.equal(f.db.tasks.length,0);
 proof=true;assert.equal((await f.send('Call me')).ok,true);assert.equal(reads,2);
 assert.equal(live.tasks.length,1);
 const disk=JSON.parse(JSON.stringify(snapshot.captureCallRouting(live)));
 assert.doesNotMatch(JSON.stringify(disk),/Call me|lead@example|305555/);
 const next=fixture().db;next.tasks=structuredClone(live.tasks);
 snapshot.restoreCallRouting(next,disk);
 assert.equal(next.customers[0].sbcInboundAt,now());
 const after=fixture({getDb:()=>next,saveData:async()=>assert.fail('duplicate write')});
 assert.equal((await after.send('Call me')).duplicate,true);
 assert.equal((await after.send('Send me a link')).status,'EVENT_CONFLICT');
 const changed=fixture({getDb:()=>active,saveData:async()=>{active=next;}});
 await assert.rejects(changed.send('Price?',{externalId:'next'}),/SAVE_UNVERIFIED/);
});
test('opt-out takes priority over a reused event ID, stays suppressed on restart and does not authorize new contact',async()=>{
 const f=fixture(),sms={channel:'sms',phone:'+13055550123',storeSms:true};
 await f.send('Call me tomorrow',sms);
 assert.equal((await f.send('STOP',sms)).record.action,'SUPPRESS');
 assert.equal((await f.send('STOP',sms)).duplicate,true);
 assert.equal(f.db.tasks.length,1);assert.equal(f.db.customerMessages.length,2);
 const snapshot=require('../enterprise/integration/sbc-snapshot-tenants.cjs');
 const next=fixture().db;
 snapshot.restoreCallRouting(next,snapshot.captureCallRouting(f.db));
 assert.equal(next.customers[0].smsOptOut,true);assert.equal(next.customers[0].salesSuppressed,true);
 assert.equal(next.customers[0].doNotContact,true);
 assert.equal((await f.send('START',{...sms,externalId:'different'})).record.action,'SUPPRESSED_REVIEW');
 assert.equal(f.db.customers[0].smsOptIn,false);assert.equal(f.calls(),0);
});
test('signed SMS adapters use an empty response, deduplicate matched and unmatched replies and fail closed',async t=>{
 const inbox=require('../routes/v56131-twilio-inbox.js');
 const net=t.mock.method(globalThis,'fetch',async()=>{throw Error('NETWORK_FORBIDDEN');});
 const f=fixture();
 const res={type(){return this;},status(n){this.code=n;return this;},send(x){this.xml=x;return this;}};
 const req={get:()=>'',body:{MessageSid:'SM'+'1'.repeat(32),Body:'Call me',From:'+13055550123'}};
 let signed;
 inbox({post:(path,fn)=>{signed=fn;}},{getContext:()=>({REVENUE_SUPERVISOR:f.svc})});
 await signed(req,res);assert.equal(res.code,403);assert.equal(f.db.tasks.length,0);
 const run=async(svc=f.svc)=>{await inbox.receiveVerified(req,res,svc);assert.equal(res.xml,'<Response></Response>');return res.code;};
 assert.equal(await run(),200);assert.equal(await run(),200);assert.equal(f.db.tasks.length,1);assert.equal(f.db.customerMessages.length,1);
 assert.equal(f.db.customerMessages[0].direction,'inbound');
 req.body={MessageSid:'SM'+'2'.repeat(32),Body:'STOP',From:'+13055550191'};
 assert.equal(await run(),200);assert.equal(await run(),200);assert.equal(f.db.tasks.length,2);
 const hold=f.db.tasks[0];assert.equal(hold.customerId,'');assert.equal(hold.priority,'High');assert.equal(hold.contactAuthorized,false);
 assert.equal(f.db.customers[0].doNotContact,undefined);assert.doesNotMatch(hold.notes,/3055550191/);
 assert.equal(await run(fixture({verifyInbound:async()=>false}).svc),503);
 assert.equal(await run(fixture({canWrite:()=>false}).svc),503);
 assert.equal(net.mock.callCount(),0);assert.equal(f.calls(),0);
});
test('email and generic SMS retry when the persisted result cannot be verified',async()=>{
 const {httpError}=require('../enterprise/sbc-inbound-rules.cjs');
 const r={status(n){this.code=n;return this;},json(data){return data;}};
 assert.equal(httpError(r,new Error('private connection detail')).error,'INBOUND_PROCESSING_UNVERIFIED');
 assert.equal(r.code,503);httpError(r,new Error('INBOUND_MESSAGE_REQUIRED'));assert.equal(r.code,400);
 const svc=fixture({verifyInbound:async()=>false}).svc;
 const handler=require('../routes/sbc-twilio-webhooks-v1.cjs').createTwilioWebhooks(()=>({inboundWebhookAuthorized:()=>true,REVENUE_SUPERVISOR:svc}));
 await handler.inbound({body:{MessageSid:'test',Body:'STOP',From:'+13055550123'}},r);
 assert.equal(r.code,503);
});
test('a routing receipt without its required task is held until reviewed',async()=>{
 const f=fixture();await f.send('Call me');f.db.tasks.length=0;
 await assert.rejects(f.send('Call me'),/INBOUND_SAVE_UNVERIFIED/);
 assert.equal(f.calls(),0);
});
test('dashboard renders a local report, shares one read, discards stale results and clears on account change',async()=>{
 const vm=require('node:vm');
 const src=fs.readFileSync('public/app.js','utf8');
 assert.equal(src,fs.readFileSync('browser_public/app.js','utf8'));
 assert.match(src,/state\.view==='dashboard'.{0,120}loadRoleBriefing\(\)/);
 const block=src.slice(src.indexOf('let sbcBriefingSlot='),src.indexOf('// V55.10.1 KIM CLIENT'));
 assert.doesNotMatch(block,/\/api\/ai\/|localStorage|sessionStorage/);
 const db=fixture().db,user=item('owner',{role:'owner'}),state={me:user,data:{},view:'dashboard'};
 const handle=briefing.handler({getDb:()=>db,tenantOf:()=>7,daily:true,clock});
 const report=handle({user},{setHeader(){},json(x){return x;}});
 const events={},box={replaceChildren(){this.innerHTML='';},querySelector(){return null;}};
 let respond,calls=0;
 const ctx={window:{addEventListener:(k,v)=>events[k]=v},document:{getElementById:()=>box},$:()=>box,esc:String,state,
  api:async url=>{assert.equal(url,'/api/operations/briefing');calls++;return new Promise(resolve=>respond=resolve);}};
 vm.runInNewContext(block,ctx);
 const a=ctx.loadRoleBriefing(),b=ctx.loadRoleBriefing();
 await Promise.resolve();assert.equal(calls,1);
 respond(report);await Promise.all([a,b]);assert.match(box.innerHTML,/Owner daily briefing/);assert.match(box.innerHTML,/Open tasks/);
 assert.match(box.innerHTML,/Local rules · No AI calls/);await ctx.loadRoleBriefing();assert.equal(calls,1);
 const pending=ctx.loadRoleBriefing(true);await Promise.resolve();
 state.me=item('other',{role:'owner'});events['sbc:authenticated']();assert.equal(box.innerHTML,'');
 respond(report);await pending;assert.equal(box.innerHTML,'');
 const mismatch=ctx.loadRoleBriefing();await Promise.resolve();respond(report);await mismatch;
 assert.match(box.innerHTML,/Retry briefing/);assert.doesNotMatch(box.innerHTML,/Open tasks/);
 state.me=user;const failed=ctx.loadRoleBriefing(true);await Promise.resolve();respond({...report,externalCalls:1});await failed;
 assert.match(box.innerHTML,/Retry briefing/);
 state.data.recovery={required:true};await ctx.loadRoleBriefing();assert.equal(calls,4);
});
