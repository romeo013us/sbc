'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {register,projectActions,reminderCandidates}=require('../enterprise/sbc-sales-p0p1.cjs');
const ACCESS=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
const base='2026-11-20T15:00:00.000Z';
const actors={owner:{id:'boss',role:'owner',tenantId:1,active:true},am:{id:'am1',role:'account_manager',tenantId:1,active:true},other:{id:'am2',role:'account_manager',tenantId:1,active:true},foreign:{id:'amX',role:'account_manager',tenantId:2,active:true},researcher:{id:'research',role:'lead_researcher',tenantId:1,active:true}};
const customer=(id,extra={})=>({id,tenantId:1,assignedTo:'am1',businessName:'Synthetic '+id,verificationStatus:'Sales Ready',phone:'+13055550123',email:'synthetic@example.com',status:'Lead',leadIntelligence:{researchBrief:{websitePresence:'not_found',googleBusinessPresence:'found'}},...extra});
function model(){return {customers:[customer('one'),customer('blocked',{doNotContact:true}),customer('other',{assignedTo:'am2'}),customer('foreign',{tenantId:2,assignedTo:'amX'})],appointments:[],callLogs:[]}}
const agent=()=>({agents:[],called:0});
async function harness({duringSave,economicPreview,createCheckout,checkoutEnabled}={}){
 const db=model(),routes=[],saves=[];let writer=true;
 const app={};for(const method of ['get','post','put','delete'])app[method]=(path,...handlers)=>routes.push({method:method.toUpperCase(),path,handlers});
 const auth=(req,res,next)=>req.user?next():res.status(401).json({code:'LOGIN_REQUIRED'});
 register(app,{auth,requireTenant:req=>req.tenantId,db,economicPreview,createCheckout,checkoutEnabled,save:async()=>{if(duringSave)duringSave(db);saves.push(structuredClone(db.appointments));return {ok:true,persisted:true}},writerReady:()=>writer,id:()=>`appt_${db.appointments.length+1}`,now:()=>base});
 const call=async(method,url,user,body)=>{
  const [pathname,queryString]=url.split('?');const query=Object.fromEntries(new URLSearchParams(queryString||''));
  let found=routes.find(r=>r.method===method&&r.path===pathname),params={};
  if(!found){found=routes.find(r=>{if(r.method!==method||!r.path.includes(':id'))return false;const prefix=r.path.split(':id')[0];if(!pathname.startsWith(prefix))return false;params={id:pathname.slice(prefix.length)};return Boolean(params.id)&&!params.id.includes('/')});}
  if(!found)throw Error('ROUTE_NOT_REGISTERED '+method+' '+url);
  const req={user:actors[user]||null,tenantId:actors[user]?.tenantId,body,query,params,headers:{}};
  const res={statusCode:200,data:null,sent:false,status(n){this.statusCode=n;return this},set(){return this},json(data){this.data=data;this.sent=true;return this}};
  for(const fn of found.handlers){if(res.sent)break;if(fn.length>=3){let done=false;await fn(req,res,()=>{done=true});if(!done&&res.sent)break}else await fn(req,res)}
  return {status:res.statusCode,body:res.data};
 };
 return {db,call,saves,close:async()=>{},setWriter:x=>writer=x};
}
const booking=(id='one')=>({customerId:id,title:'10-minute SBC website preview',startAt:'2026-11-23T15:00:00.000Z',endAt:'2026-11-23T15:10:00.000Z',location:'Zoom link to be confirmed'});
test('global AM gate admits only scoped appointment writes/read actions, not deletes',()=>{
 assert.equal(ACCESS.allowed('POST','/api/appointments'),true);
 assert.equal(ACCESS.allowed('PUT','/api/appointments/appt_1'),true);
 assert.equal(ACCESS.allowed('GET','/api/sbc/sales/actions/today'),true);
 assert.equal(ACCESS.allowed('GET','/api/sbc/sales/reminders/preview'),true);
 assert.equal(ACCESS.allowed('DELETE','/api/appointments/appt_1'),false);
 assert.equal(ACCESS.allowed('POST','/api/appointments/%2e%2e'),false);
});
test('Account Manager can book assigned prospect without prebuilt or approved website',async()=>{
 const s=await harness();try{
  const ok=await s.call('POST','/api/appointments','am',booking());
  assert.equal(ok.status,201);assert.equal(ok.body.ok,true);assert.equal(ok.body.durable,true);
  assert.equal(s.db.appointments[0].tenantId,1);assert.equal(s.db.appointments[0].createdBy,'am1');
  assert.equal(s.db.appointments[0].status,'Scheduled');assert.equal(s.saves.length,1);
 }finally{await s.close()}
});
test('cannot book someone else’s account, foreign tenant, suppressed, or unauthenticated',async()=>{
 const s=await harness();try{
  for(const [user,which,code] of [['am','other',404],['am','foreign',404],['am','blocked',403],['researcher','one',403],[null,'one',401]]){
   const r=await s.call('POST','/api/appointments',user,booking(which));assert.equal(r.status,code,[user,which].join('/'));
  }
  assert.equal(s.db.appointments.length,0);
 }finally{await s.close()}
});
test('appointment validation rejects invalid clock times and payload injection',async()=>{
 const s=await harness();try{
  const d=booking();
  assert.equal((await s.call('POST','/api/appointments','am',{...d,startAt:'nope'})).status,400);
  assert.equal((await s.call('POST','/api/appointments','am',{...d,endAt:d.startAt})).status,400);
  assert.equal((await s.call('POST','/api/appointments','am',{...d,startAt:'2025-01-01T00:00:00Z',endAt:'2025-01-01T00:10:00Z'})).status,400);
  assert.equal((await s.call('POST','/api/appointments','am',{...d,tenantId:2,createdBy:'boss',status:'Completed'})).status,400);
  assert.equal(s.db.appointments.length,0);
 }finally{await s.close()}
});
test('AM can reschedule own account; cannot edit other AM or another tenant appointment',async()=>{
 const s=await harness();try{
  const a=await s.call('POST','/api/appointments','am',booking());assert.equal(a.status,201);
  const id=a.body.appointment.id;
  const updated=await s.call('PUT',`/api/appointments/${id}`,'am',{...booking(),startAt:'2026-11-24T15:00:00Z',endAt:'2026-11-24T15:10:00Z',status:'Scheduled'});
  assert.equal(updated.status,200);assert.equal(updated.body.appointment.startAt,'2026-11-24T15:00:00.000Z');
  assert.equal((await s.call('PUT',`/api/appointments/${id}`,'other',{...booking(),status:'Cancelled'})).status,404);
  assert.equal((await s.call('PUT',`/api/appointments/${id}`,'foreign',{...booking(),status:'Cancelled'})).status,404);
  assert.equal(s.db.appointments[0].status,'Scheduled');
 }finally{await s.close()}
});
test('read-only writer gate blocks all booking mutations',async()=>{
 const s=await harness();try{s.setWriter(false);const r=await s.call('POST','/api/appointments','am',booking());assert.equal(r.status,423);assert.equal(s.saves.length,0);assert.equal(s.db.appointments.length,0)}finally{await s.close()}
});
test('daily action queue sorts meeting review, due callback, meeting prep, verified leads and never leaks assignments',()=>{
 const d=model();d.customers.push(customer('callback',{followUp:'2026-11-19'}));
 d.appointments.push({id:'old',tenantId:1,customerId:'one',title:'10-minute SBC website preview',status:'Scheduled',startAt:'2026-11-19T15:00:00Z',endAt:'2026-11-19T15:10:00Z'});
 const r=projectActions({...d,actor:actors.am,tenantId:1,now:base});
 assert.equal(r.rows[0].type,'MEETING_REVIEW');
 assert(r.rows.some(x=>x.type==='DUE_CALLBACK'&&x.customerId==='callback'));
 assert(!r.rows.some(x=>x.customerId==='other'||x.customerId==='blocked'||x.customerId==='foreign'));
 assert.match(r.rows.find(x=>x.type==='MEETING_REVIEW').nextAction,/verify|confirm|review/i);
});
test('meeting reminders are draft-only with explicit consent and meeting link, never sent',()=>{
 const c=customer('one',{appointmentReminderConsent:{email:{verified:true,source:'Customer opted in on booking form',timestamp:'2026-11-20T14:00:00Z'}}});
 const a={id:'a',tenantId:1,customerId:'one',status:'Scheduled',title:'10-minute SBC website preview',startAt:'2026-11-21T15:30:00Z',endAt:'2026-11-21T15:40:00Z',location:'https://zoom.us/j/123456789'};
 const r=reminderCandidates({customers:[c],appointments:[a],actor:actors.am,tenantId:1,now:'2026-11-20T15:30:00Z'});
 assert.equal(r.sendEnabled,false);assert.equal(r.rows.length,1);assert.equal(r.rows[0].channel,'email');assert.equal(r.rows[0].status,'DRAFT_ONLY');assert.match(r.rows[0].idempotencyKey,/^[a-f0-9]{64}$/);
 const blocked=reminderCandidates({customers:[{...c,doNotContact:true}],appointments:[a],actor:actors.am,tenantId:1,now:'2026-11-20T15:30:00Z'});
 assert.equal(blocked.rows.length,0);
});
test('source package connects API, AM UI, mirrors and preserves the owner calling hook',()=>{
 const root=path.join(__dirname,'..');const src=fs.readFileSync(path.join(root,'server.js'),'utf8');
 assert.match(src,/SBC_SALES_P0P1\.register\(/);
 const ui=fs.readFileSync(path.join(root,'public/sbc-account-manager-v1.js'),'utf8');
 assert.match(ui,/Revenue Actions/);assert.match(ui,/api\/sbc\/sales\/actions\/today/);
 assert.match(ui,/Book 10-minute Zoom/);
 assert.equal(ui,fs.readFileSync(path.join(root,'browser_public/sbc-account-manager-v1.js'),'utf8'));
 const call=fs.readFileSync(path.join(root,'public/sbc-website-sales-script-v1.js'),'utf8');
 assert.match(call,/WELL, THE THING IS, I BUILT YOU ONE!/);
 assert.match(fs.readFileSync(path.join(root,'public/sbc-website-call-desk-v1.js'),'utf8'),/SBC_REVENUE_TODAY/);
});


test('latest declined or bad-number call excludes the account from recommended outreach',()=>{
 const d=model();
 d.callLogs=[{customerId:'one',tenantId:1,createdAt:'2026-11-20T14:00:00Z',outcome:'Not interested'},
             {customerId:'other',tenantId:1,createdAt:'2026-11-20T14:00:00Z',outcome:'Bad number'}];
 const p=projectActions({...d,actor:actors.am,tenantId:1,now:base});
 assert(!p.rows.some(x=>x.customerId==='one'));
});
test('two different businesses assigned to one AM cannot occupy the same Zoom slot',async()=>{
 const s=await harness();try{
  s.db.customers.push(customer('same-manager'));
  const first=await s.call('POST','/api/appointments','am',booking('one'));
  assert.equal(first.status,201);
  const collision=await s.call('POST','/api/appointments','am',booking('same-manager'));
  assert.equal(collision.status,409);assert.equal(collision.body.code,'APPOINTMENT_SLOT_CONFLICT');
  assert.equal(s.db.appointments.length,1);
 }finally{await s.close()}
});

 test('booking save failure preserves an independently recorded meeting',async()=>{
 const s=await harness({duringSave(db){db.appointments.push({id:'independent',tenantId:1,customerId:'other',status:'Scheduled'});throw Error('synthetic storage failure')}});
 const r=await s.call('POST','/api/appointments','am',booking());assert.equal(r.status,503);assert.deepEqual(s.db.appointments.map(a=>a.id),['independent']);
 });

test('daily priorities honor callback times, routing holds and verified contact evidence',()=>{
 const customers=[
  customer('later',{salesQueueState:'callback',salesNextAttemptAt:'2026-11-20T20:00:00Z',followUp:'2026-11-19'}),
  customer('due',{salesQueueState:'callback',salesNextAttemptAt:'2026-11-20T14:00:00Z'}),
  customer('spanish',{salesQueueState:'callback_assigned',followUp:'2026-11-19'}),
  customer('phone-hold',{salesQueueState:'phone_hold',followUp:'2026-11-19'}),
  customer('retry',{salesQueueState:'retry',salesNextAttemptAt:'2026-11-21T15:00:00Z'}),
  customer('aaa-unverified-contact'),
  customer('zzz-verified-contact',{salesQueueState:'new',leadIntelligence:{researchBrief:{
   websitePresence:'not_found',googleBusinessPresence:'found',ownerContactVerified:true
  }}})
 ];
 const actions=projectActions({customers,actor:actors.am,tenantId:1,now:base});
 assert.deepEqual(actions.rows.map(row=>[row.customerId,row.type]),[
  ['due','DUE_CALLBACK'],['zzz-verified-contact','RESEARCHED_LEAD'],['aaa-unverified-contact','RESEARCHED_LEAD']
 ]);
 const later=projectActions({customers,actor:actors.am,tenantId:1,now:'2026-11-20T20:00:00Z'});
 assert.equal(later.rows.find(row=>row.customerId==='later')?.type,'DUE_CALLBACK');
});

test('revenue cockpit recommends an evidence-backed offer but never promises intent or profit',()=>{
 const c=customer('ready',{leadIntelligence:{researchBrief:{websitePresence:'not_found',googleBusinessPresence:'found',ownerContactVerified:true}}});
 const result=projectActions({customers:[c],actor:actors.am,tenantId:1,now:base});
 const row=result.rows[0];
 assert.equal(row.offer.play,'website');
 assert.equal(row.offer.suggestedPackage,'Custom');
 assert.equal(row.offer.indicativePriceCents,49900);
 assert.equal(row.offer.requiresScopeAndPriceReview,true);
 assert.equal(row.offer.buyingIntentConfirmed,false);
 assert.equal(row.offer.profitVerified,false);
 assert.equal(result.safety.paidTransactions,false);
});
test('revenue cockpit does not recommend a website without a verified research gap',()=>{
 const c=customer('unknown',{followUp:'2026-11-19',leadIntelligence:{researchBrief:{websitePresence:'found',googleBusinessPresence:'found'}}});
 const result=projectActions({customers:[c],actor:actors.am,tenantId:1,now:base});
 assert.equal(result.rows[0].offer.play,'review');
 assert.equal(result.rows[0].offer.indicativePriceCents,null);
});
test('revenue cockpit projects accurate queue counts even when its display is capped',()=>{
 const result=projectActions({customers:[customer('a'),customer('b'),customer('c')],actor:actors.am,tenantId:1,now:base,limit:1});
 assert.equal(result.total,3);
 assert.equal(result.rows.length,1);
 assert.equal(result.counts.newResearchLeads,3);
});

test('Sales DNA counts only scoped non-test call records within the trailing 14 days',()=>{
 const customers=[customer('one'),customer('other',{assignedTo:'am2'}),customer('qa',{isTestRecord:true}),customer('foreign',{tenantId:2})];
 const callLogs=[
  {id:'1',tenantId:1,customerId:'one',createdAt:'2026-11-20T14:00:00Z',outcome:'Connected'},
  {id:'2',tenantId:1,customerId:'one',createdAt:'2026-11-19T14:00:00Z',outcome:'No answer'},
  {id:'2',tenantId:1,customerId:'one',createdAt:'2026-11-19T14:00:00Z',outcome:'No answer'},
  {id:'3',tenantId:1,customerId:'one',createdAt:'2026-10-01T14:00:00Z',outcome:'Connected'},
  {id:'4',tenantId:1,customerId:'other',createdAt:'2026-11-20T14:00:00Z',outcome:'Connected'},
  {id:'5',tenantId:1,customerId:'qa',createdAt:'2026-11-20T14:00:00Z',outcome:'Connected'},
  {id:'6',tenantId:2,customerId:'one',createdAt:'2026-11-20T14:00:00Z',outcome:'Connected'},
  {id:'7',tenantId:1,customerId:'one',createdAt:'2026-11-21T14:00:00Z',outcome:'Connected'}
 ];
 const d=projectActions({customers,callLogs,actor:actors.am,tenantId:1,now:base}).salesDna;
 assert.equal(d.callRecords,2);
 assert.equal(d.outcomes.CONNECTED,1);
 assert.equal(d.outcomes.NO_ANSWER,1);
 assert.equal(d.revenueVerified,false);
});
test('closing cockpit retains source mirror, permissioned journey, and no inferred checkout',()=>{
 const root=path.join(__dirname,'..');
 const ui=fs.readFileSync(path.join(root,'public/sbc-account-manager-v1.js'),'utf8');
 assert.match(ui,/sbcAMCloseDesk/);
 assert.match(ui,/api\/sbc\/journey\/accounts\//);
 assert.match(ui,/paymentVerified===true/);
 assert.match(ui,/d\.account\?\.customerId/);
 assert.match(ui,/No checkout, charge, message or order is created here/);
 assert.equal(ui,fs.readFileSync(path.join(root,'browser_public/sbc-account-manager-v1.js'),'utf8'));
});

test('closing offers match the canonical public catalog and owner-supplied opt-in care links',()=>{
 const r=projectActions({customers:[customer('one')],actor:actors.am,tenantId:1,now:base});
 const catalog=require('../enterprise/sbc-website-checkout-offers.cjs');
 const app=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');
 assert.equal(r.closingOffers.length,8);
 for(const item of r.closingOffers){
  assert(app.includes(item.url),'must reuse an existing owner storefront or care checkout URL');
  assert.equal(item.autoCharge,false);
  assert.equal(item.paymentVerified,false);
  if(item.catalogId){assert.equal(item.priceCents,catalog.offer(item.catalogId).price*100);}
  if(item.kind==='subscription')assert.equal(item.explicitOptInRequired,true);
  if(item.kind==='quote')assert.equal(item.requiresOwnerScopeReview,true);
 }
 assert.throws(()=>projectActions({customers:[],actor:actors.researcher,tenantId:1,now:base}),/NOT_AUTHORIZED/);
});

test('inbound quote and checkout requests outrank researched leads without assuming consent',()=>{
 const inbound=(id,intent)=>customer(id,{leadIntelligence:{customerJourney:{inquiries:[{id:'inq_'+id,intent,status:'Needs review',at:'2026-11-20T14:00:00Z'}]}}});
 const r=projectActions({customers:[customer('cold'),inbound('quote','quote'),inbound('checkout','checkout'),{...inbound('foreign','checkout'),tenantId:2},{...inbound('dnc','checkout'),doNotContact:true}],actor:actors.am,tenantId:1,now:base});
 assert.deepEqual(r.rows.map(x=>x.customerId),['checkout','quote','cold']);
 assert.equal(r.rows[0].type,'INBOUND_REVIEW');assert.equal(r.rows[0].outboundTriggered,false);
 assert.equal(r.rows[0].offer.buyingIntentConfirmed,false);assert.equal(r.counts.inboundReviews,2);
});
test('payment reconciliation is internal and duplicate receipts never inflate portfolio capture totals',()=>{
 const customers=[customer('one'),customer('other',{assignedTo:'am2'}),customer('held',{doNotContact:true}),customer('qa',{testOnly:true})];
 const paid=(id,cid,paymentId,extra={})=>({id,tenantId:1,customerId:cid,price:499,paymentStatus:'Paid',notes:JSON.stringify({squareOrderId:'sq_'+id,squarePaymentId:paymentId,squarePaymentStatus:'PAID',squarePaymentCompletedAt:'2026-11-20T14:00:00Z'}),...extra});
 const orders=[paid('valid','one','pay1'),paid('dup1','one','dup'),paid('dup2','other','dup'),paid('held','held','pay2'),paid('qa','qa','pay3'),paid('refund','one','pay4',{paymentStatus:'Refunded'}),{id:'status-only',tenantId:1,customerId:'one',price:199,paymentStatus:'Paid'}];
 const r=projectActions({customers,orders,actor:actors.am,tenantId:1,now:base});
 assert.equal(r.rows[0].type,'PAYMENT_REVIEW');assert.equal(r.rows[0].outboundTriggered,false);
 assert.equal(r.rows[0].paymentReviewCount,2);
 assert.equal(r.captureSummary.orderCount,2);assert.equal(r.captureSummary.capturedCents,99800);
 assert.equal(r.captureSummary.bankSettlementVerified,false);assert.equal(r.captureSummary.profitVerified,false);
 assert(!r.rows.some(x=>['qa','other','held'].includes(x.customerId)));
});

test('radar UI labels recorded captures honestly and holds new checkout during unresolved order review',()=>{
 const root=path.join(__dirname,'..');
 const ui=fs.readFileSync(path.join(root,'public/sbc-account-manager-v1.js'),'utf8');
 assert.match(ui,/PAYMENT_REVIEW:'Payment evidence review'/);
 assert.match(ui,/INBOUND_REVIEW:'Inbound customer request'/);
 assert.match(ui,/Not bank settlement, profit, or individual commission/);
 assert.match(ui,/dataset\.paymentHold=review\.length/);
 assert.match(ui,/Checkout options held: review existing payment records/);
 assert.equal(ui,fs.readFileSync(path.join(root,'browser_public/sbc-account-manager-v1.js'),'utf8'));
});

test('profit preview uses canonical offer price, assignment and tenant scope without authorizing payment',async()=>{
 const calls=[];
 const h=await harness({economicPreview:async args=>{calls.push(args);return {status:'ESTIMATE_MEETS_FLOOR',priceCents:args.price*100,requiredMarginPct:0.2,marginCents:10000,marginPct:0.5,authorizationGranted:false,estimated:true}}});
 const url='/api/sbc/sales/profit-preview?customerId=one&offer=website-custom';
 const r=await h.call('GET',url,'am');assert.equal(r.status,200);assert.equal(r.body.assessment.status,'ESTIMATE_MEETS_FLOOR');
 assert.equal(r.body.assessment.authorizationGranted,false);assert.equal(r.body.assessment.marginCents,undefined);
 assert.deepEqual(calls[0],{tenantId:1,items:[{id:'website-custom',qty:1}],price:499});
 for(const [user,id,status] of [['am','other',404],['am','foreign',404],['am','blocked',403],['researcher','one',403],[null,'one',401]]){
  assert.equal((await h.call('GET','/api/sbc/sales/profit-preview?customerId='+id+'&offer=website-custom',user)).status,status);
 }
 assert.equal((await h.call('GET',url+'&price=1','am')).status,400);
 assert.equal((await h.call('GET','/api/sbc/sales/profit-preview?customerId=one&offer=unknown','am')).status,400);
 assert.equal(calls.length,1);assert.equal(h.saves.length,0);
 assert.equal(ACCESS.allowed('GET','/api/sbc/sales/profit-preview'),true);
 assert.equal(ACCESS.allowed('POST','/api/sbc/sales/profit-preview'),false);
 const unconfigured=await harness();assert.equal((await unconfigured.call('GET',url,'am')).status,503);
});

test('approved quote checkout handoff is account scoped, durable and idempotent without creating payments',async()=>{
 const h=await harness();
 h.db.users=[actors.owner,actors.am];
 h.db.quotes=[{id:'q1',tenantId:1,customerId:'one',status:'Sent',total:499,quoteNumber:'SBC-42'},{id:'draft',tenantId:1,customerId:'one',status:'Draft',total:199},{id:'otherq',tenantId:1,customerId:'other',status:'Won',total:499},{id:'expired',tenantId:1,customerId:'one',status:'Sent',total:499,validUntil:'2026-11-19'}];
 h.db.orders=[];h.db.tasks=[];
 const get='/api/sbc/sales/checkout-handoff?customerId=one',post='/api/sbc/sales/checkout-handoff';
 const view=await h.call('GET',get,'am');assert.equal(view.status,200);assert.deepEqual(view.body.quotes.map(q=>q.quoteId),['q1']);assert.equal(view.body.quotes[0].checkoutCreated,false);assert.equal(view.body.quotes[0].linkedOrderId,'');
 const body={customerId:'one',quoteId:'q1'};
 const a=await h.call('POST',post,'am',body);assert.equal(a.status,201);assert.equal(a.body.durable,true);assert.equal(a.body.checkoutCreated,false);
 const b=await h.call('POST',post,'am',body);assert.equal(b.status,200);assert.equal(b.body.existing,true);assert.equal(h.db.tasks.length,1);assert.equal(h.db.tasks[0].assignedTo,'boss');assert.equal(h.db.orders.length,0);assert.equal(h.saves.length,1);
 assert.equal((await h.call('POST',post,'am',{...body,price:1})).status,400);
 assert.equal((await h.call('POST',post,'am',{customerId:'other',quoteId:'otherq'})).status,404);
 assert.equal((await h.call('POST',post,'am',{...body,quoteId:'draft'})).status,409);
 h.db.orders.push({id:'o1',tenantId:1,customerId:'one',quoteId:'q1',price:499,paymentStatus:'Pending'});
 assert.equal((await h.call('GET',get,'am')).body.quotes[0].linkedOrderId,'o1');
 assert.equal((await h.call('POST',post,'am',body)).status,409);
 h.setWriter(false);assert.equal((await h.call('POST',post,'am',body)).status,423);
 assert.equal(ACCESS.allowed('GET',post),true);assert.equal(ACCESS.allowed('POST',post),true);assert.equal(ACCESS.allowed('DELETE',post),false);
});
test('checkout handoff storage failure cannot leave a phantom owner task',async()=>{
 const h=await harness({duringSave(){throw Error('synthetic storage failure')}});
 h.db.users=[actors.owner];h.db.quotes=[{id:'q1',tenantId:1,customerId:'one',status:'Won',total:499}];h.db.tasks=[];
 const r=await h.call('POST','/api/sbc/sales/checkout-handoff','am',{customerId:'one',quoteId:'q1'});
 assert.equal(r.status,503);assert.equal(h.db.tasks.length,0);
});

test('owner-approved fixed quote creates a single pending order using the existing guarded checkout adapter',async()=>{
 let calls=0;let h;
 h=await harness({checkoutEnabled:()=>true,economicPreview:async a=>({status:'ESTIMATE_MEETS_FLOOR',estimated:true,authorizationGranted:false,priceCents:a.price*100}),createCheckout:async o=>{
  calls++;assert.equal(h.db.orders.length,1);assert.equal(o.price,499);assert.equal(o.salesRepId,'am1');assert.equal(o.paymentStatus,'Pending');
  assert.ok(h.saves.length>=2,'order must be saved before provider call');
  const parsed=JSON.parse(o.notes);
  Object.assign(parsed,{squareOrderId:'fake-square-order',squarePaymentLinkId:'fake-link-id',squarePaymentStatus:'PENDING',squarePaymentLinkUrl:'https://square.link/u/SYNTHETIC',squarePaymentEnvironment:'production'});
  o.notes=JSON.stringify(parsed);o.paymentUrl=parsed.squarePaymentLinkUrl;
  h.db.squarePayments.push({sbcOrderId:o.id,customerId:o.customerId,squareOrderId:parsed.squareOrderId,squarePaymentLinkId:parsed.squarePaymentLinkId,paymentUrl:o.paymentUrl,amount:499,currency:'USD',status:'PENDING'});
  return {url:o.paymentUrl};
 }});
 h.db.users=[actors.owner,actors.am];
 h.db.quotes=[{id:'q1',tenantId:1,customerId:'one',status:'Won',total:499,items:[{name:'Business Custom',qty:1,unitPrice:499}],tax:0,discount:0}];
 h.db.tasks=[];h.db.orders=[];h.db.squarePayments=[];
 const req={customerId:'one',quoteId:'q1'};
 await h.call('POST','/api/sbc/sales/checkout-handoff','am',req);
 const url='/api/sbc/sales/checkout-approve',approve={...req,confirmCustomerAcceptance:true};
 assert.equal((await h.call('POST',url,'am',approve)).status,403);
 assert.equal((await h.call('POST',url,'owner',{...approve,price:1})).status,400);
 assert.equal((await h.call('POST',url,'owner',req)).status,400);
 const r=await h.call('POST',url,'owner',approve);assert.equal(r.status,201);assert.equal(r.body.paymentVerified,false);assert.equal(r.body.checkoutRecorded,true);assert.equal(calls,1);
 assert.equal((await h.call('POST',url,'owner',approve)).status,409);assert.equal(calls,1);
 const view=await h.call('GET','/api/sbc/sales/checkout-handoff?customerId=one','am');
 assert.equal(view.body.quotes[0].state,'CHECKOUT_RECORDED');assert.equal(view.body.quotes[0].checkoutUrl,'https://square.link/u/SYNTHETIC');assert.equal(view.body.quotes[0].linkedOrderId,h.db.orders[0].id);
 assert.equal(h.db.orders[0].paymentStatus,'Pending');
 assert.equal(ACCESS.allowed('POST',url),false);
});
test('provider uncertainty leaves a single recorded pending order, not another checkout attempt',async()=>{
 let calls=0;
 const h=await harness({checkoutEnabled:()=>true,economicPreview:async a=>({status:'ESTIMATE_MEETS_FLOOR',estimated:true,authorizationGranted:false,priceCents:a.price*100}),createCheckout:async()=>{calls++;throw Error('synthetic network uncertainty')}});
 h.db.users=[actors.owner,actors.am];h.db.quotes=[{id:'q1',tenantId:1,customerId:'one',status:'Won',total:199,items:[{name:'Business Starter',qty:1,unitPrice:199}]}];h.db.tasks=[];h.db.orders=[];
 const body={customerId:'one',quoteId:'q1'};
 await h.call('POST','/api/sbc/sales/checkout-handoff','am',body);
 const approve={...body,confirmCustomerAcceptance:true};
 const first=await h.call('POST','/api/sbc/sales/checkout-approve','owner',approve);assert.equal(first.status,409);assert.equal(first.body.requiresReconciliation,true);
 assert.equal((await h.call('POST','/api/sbc/sales/checkout-approve','owner',approve)).status,409);
 assert.equal(calls,1);assert.equal(h.db.orders.length,1);assert.equal(h.db.orders[0].paymentStatus,'Pending');
});

test('final cockpit ranks existing checkout, quote recovery and renewals above cold research',()=>{
 const customers=['cold','quote','checkout','renew','foreign','suppressed'].map(x=>customer(x));
 customers[4].assignedTo='am2';customers[5].doNotContact=true;
 const quotes=[{id:'q1',tenantId:1,customerId:'quote',status:'Sent',total:499,updatedAt:'2026-11-18T15:00:00Z'},{id:'q2',tenantId:1,customerId:'checkout',status:'Won',total:199,updatedAt:'2026-11-18T15:00:00Z'},{id:'q3',tenantId:2,customerId:'cold',status:'Sent',total:499,updatedAt:'2026-11-18T15:00:00Z'}];
 const orders=[{id:'o1',tenantId:1,customerId:'checkout',quoteId:'q2',price:199,paymentStatus:'Pending',notes:JSON.stringify({squareOrderId:'sq1',squarePaymentLinkId:'l1',squarePaymentStatus:'PENDING'}),createdAt:'2026-11-18T15:00:00Z'}];
 const renewals=[{id:'r1',tenantId:1,customerId:'renew',status:'Upcoming',service:'Hosting',amount:99,dueDate:'2026-11-25'},{id:'r2',tenantId:1,customerId:'foreign',status:'Upcoming',amount:99,dueDate:'2026-11-25'},{id:'r3',tenantId:1,customerId:'suppressed',status:'Upcoming',amount:99,dueDate:'2026-11-25'}];
 const r=projectActions({customers,quotes,orders,renewals,actor:actors.am,tenantId:1,now:base});
 assert.deepEqual(r.rows.map(x=>x.type),['CHECKOUT_RECOVERY','QUOTE_RECOVERY','RENEWAL_REVIEW','RESEARCHED_LEAD']);
 assert.equal(r.counts.checkoutRecovery,1);assert.equal(r.counts.quoteRecovery,1);assert.equal(r.counts.renewalReview,1);
 assert.ok(r.rows.every(x=>x.outboundTriggered===false));
 assert.equal(r.rows[0].paymentVerified,false);
});
test('meeting preparation supplies an evidence-bound brief without claiming website is built',()=>{
 const c=customer('demo');
 const r=projectActions({customers:[c],appointments:[{id:'a1',tenantId:1,customerId:'demo',status:'Scheduled',startAt:'2026-11-21T15:00:00Z',endAt:'2026-11-21T15:10:00Z'}],actor:actors.am,tenantId:1,now:base});
 assert.equal(r.rows[0].type,'MEETING_PREP');assert.equal(r.rows[0].demoBrief.previewVerified,false);
 assert.equal(r.rows[0].demoBrief.suggestedPriceCents,49900);
 assert.ok(r.rows[0].demoBrief.checklist.length>=3);
});
test('product capture intelligence excludes test and duplicate receipts and does not infer profit',()=>{
 const c=customer('one');
 const make=(id,receipt,product)=>({id,tenantId:1,customerId:'one',price:499,product,paymentStatus:'Paid',notes:JSON.stringify({squareOrderId:'sq_'+id,squarePaymentId:receipt,squarePaymentStatus:'PAID',squarePaymentCompletedAt:'2026-11-20T14:00:00Z'})});
 const r=projectActions({customers:[c],orders:[make('a','p1','Business Custom'),make('b','dup','Business Starter'),make('c','dup','Business Starter'),{...make('qa','p2','Business Growth'),testOnly:true}],actor:actors.am,tenantId:1,now:base});
 assert.deepEqual(r.captureSummary.products,[{product:'Business Custom',orderCount:1,capturedCents:49900}]);
 assert.equal(r.captureSummary.profitVerified,false);
});


test('research-backed website opportunity presents canonical alternatives for scope discovery, not an automatic upsell',()=>{
 const r=projectActions({customers:[customer('ready'),customer('unknown',{followUp:'2026-11-19',verificationStatus:'Needs Review'}),customer('blocked',{doNotContact:true}),customer('other',{assignedTo:'am2'})],actor:actors.am,tenantId:1,now:base});
 const ready=r.rows.find(x=>x.customerId==='ready'),unknown=r.rows.find(x=>x.customerId==='unknown');
 assert.deepEqual(ready.offer.scopeOptions.map(x=>[x.catalogId,x.priceCents]),[['starter',19900],['website-custom',49900]]);
 assert.equal(ready.offer.scopeOptions.every(x=>x.requiresScopeReview===true),true);
 assert.equal(ready.offer.discoveryQuestions.length,4);assert.equal(ready.offer.buyingIntentConfirmed,false);assert.equal(ready.offer.profitVerified,false);
 assert.equal(unknown.offer.scopeOptions,undefined);assert(!r.rows.some(x=>['blocked','other'].includes(x.customerId)));
 assert.equal(r.safety.automaticOutreach,false);assert.equal(r.safety.paidTransactions,false);
});


test('accepted quotes and uncertain checkout records outrank cold prospecting without granting payment authority',()=>{
 const customers=['won','uncertain','recent','paid','cold','other','foreign','expired'].map(x=>customer(x));
 customers.find(x=>x.id==='other').assignedTo='am2';customers.find(x=>x.id==='foreign').tenantId=2;
 const quotes=[{id:'q-won',tenantId:1,customerId:'won',status:'Won',total:499,createdAt:'2026-11-20T14:00:00Z'},
 {id:'q-other',tenantId:1,customerId:'other',status:'Won',total:199},
 {id:'q-expired',tenantId:1,customerId:'expired',status:'Won',total:199,validUntil:'2026-11-19'}];
 const orders=[
 {id:'o-uncertain',tenantId:1,customerId:'uncertain',price:199,paymentStatus:'Pending',notes:JSON.stringify({smartCheckoutOwnerApproved:true,checkoutLinkStatus:'RECONCILIATION_REQUIRED'}),createdAt:'2026-11-20T14:30:00Z'},
 {id:'o-recent',tenantId:1,customerId:'recent',price:199,paymentStatus:'Pending',notes:JSON.stringify({squareOrderId:'sq-recent',squarePaymentLinkId:'link-recent',squarePaymentStatus:'PENDING'}),createdAt:'2026-11-20T14:30:00Z'},
 {id:'o-paid',tenantId:1,customerId:'paid',price:499,paymentStatus:'Paid',notes:JSON.stringify({squareOrderId:'sq-paid',squarePaymentId:'p-paid',squarePaymentStatus:'PAID',squarePaymentCompletedAt:'2026-11-20T14:00:00Z'})}
 ];
 const r=projectActions({customers,quotes,orders,actor:actors.am,tenantId:1,now:base});
 assert.deepEqual(r.rows.map(x=>[x.customerId,x.type]),[['uncertain','CHECKOUT_RECOVERY'],['won','QUOTE_RECOVERY'],['cold','RESEARCHED_LEAD']]);
 assert(r.rows[0].nextAction.includes('Never create a second checkout'));
 assert(r.rows[1].nextAction.includes('owner'));
 assert(r.rows.slice(0,2).every(x=>x.paymentVerified===false&&x.outboundTriggered===false));
 assert.equal(r.counts.checkoutRecovery,1);assert.equal(r.counts.quoteRecovery,1);
 assert.equal(r.safety.paidTransactions,false);
});


test('renewal recovery retains overdue, contacted and unpriced services within the approved 90-day review policy',()=>{
 const customers=['old','contacted','unpriced','invalid','future','closed','foreign','other','cold'].map(x=>customer(x));
 customers.find(x=>x.id==='foreign').tenantId=2;customers.find(x=>x.id==='other').assignedTo='am2';
 const renewals=[
 {id:'r1',tenantId:1,customerId:'old',status:'Overdue',amount:99,dueDate:'2026-08-01'},
 {id:'r2',tenantId:1,customerId:'contacted',status:'Contacted',amount:79,dueDate:'2026-12-01'},
 {id:'r3',tenantId:1,customerId:'unpriced',status:'Upcoming',amount:0,dueDate:'2027-02-10'},
 {id:'r4',tenantId:1,customerId:'invalid',status:'Upcoming',amount:99,dueDate:'2026-02-30'},
 {id:'r5',tenantId:1,customerId:'future',status:'Upcoming',amount:99,dueDate:'2027-05-01'},
 {id:'r6',tenantId:1,customerId:'closed',status:'Renewed',amount:99,dueDate:'2026-11-21'},
 {id:'r7',tenantId:2,customerId:'foreign',status:'Due',amount:99,dueDate:'2026-11-21'},
 {id:'r8',tenantId:1,customerId:'other',status:'Due',amount:99,dueDate:'2026-11-21'}];
 const r=projectActions({customers,renewals,actor:actors.am,tenantId:1,now:base});
 const reviews=r.rows.filter(x=>x.type==='RENEWAL_REVIEW');
 assert.deepEqual(reviews.map(x=>x.customerId).sort(),['contacted','invalid','old','unpriced']);
 assert.match(reviews.find(x=>x.customerId==='unpriced').nextAction,/price/);
 assert.match(reviews.find(x=>x.customerId==='invalid').nextAction,/date/);
 assert(reviews.every(x=>x.paymentVerified===false&&x.outboundTriggered===false&&x.renewalReview.automaticCharge===false&&x.renewalReview.amountVerified===false));
 assert(!r.rows.some(x=>['foreign','other','future','closed'].includes(x.customerId)));
 assert.equal(r.rows.find(x=>x.customerId==='cold').type,'RESEARCHED_LEAD');
});

test('revenue lifecycle surfaces qualified accounts without an agreed next action before cold research',()=>{
 const qualified=(id,extra={})=>customer(id,{status:'Qualified',leadIntelligence:{researchBrief:{websitePresence:'found',googleBusinessPresence:'found'}},...extra});
 const customers=[qualified('warm'),qualified('interested',{status:'Interested'}),qualified('scheduled',{followUp:'2026-11-23'}),qualified('callback',{followUp:'2026-11-20'}),qualified('opted',{optedOut:true}),qualified('other',{assignedTo:'am2'}),qualified('foreign',{tenantId:2}),qualified('qa',{isTestRecord:true}),qualified('held',{salesQueueState:'phone_hold'}),customer('cold')];
 const quotes=[{id:'sent',tenantId:1,customerId:'interested',status:'Sent',total:199,createdAt:'2026-11-20T14:00:00Z'}];
 const r=projectActions({customers,quotes,actor:actors.am,tenantId:1,now:base});
 assert.deepEqual(r.rows.map(x=>[x.customerId,x.type]),[['callback','DUE_CALLBACK'],['warm','QUALIFIED_REVIEW'],['cold','RESEARCHED_LEAD']]);
 assert.equal(r.counts.qualifiedReview,1);
 assert.equal(r.rows[1].outboundTriggered,false);
 assert.equal(r.rows[1].offer.buyingIntentConfirmed,false);
 assert.equal(r.safety.paidTransactions,false);
});

test('verified visibility gaps are surfaced as scoped advisory offers; unknown research, customers and suppressed accounts never become cold leads',()=>{
 const lead=(id,websitePresence,googleBusinessPresence,extra={})=>customer(id,{leadIntelligence:{researchBrief:{websitePresence,googleBusinessPresence}},...extra});
 const r=projectActions({actor:actors.am,tenantId:1,now:base,customers:[
  lead('visibility','found','not_found'),lead('both','not_found','not_found'),
  lead('unknown','found','not_checked'),lead('unchecked','not_checked','not_found'),
  lead('unverified','found','not_found',{verificationStatus:'Unverified'}),
  lead('customer','found','not_found',{status:'Customer'}),
  lead('blocked','found','not_found',{doNotContact:true}),
  lead('foreign','found','not_found',{tenantId:2})
 ]});
 assert.deepEqual(r.rows.map(x=>x.customerId),['both','visibility']);
 for(const row of r.rows){
  assert.equal(row.offer.play,'visibility');
  assert.equal(row.offer.indicativePriceCents,9900);
  assert.equal(row.offer.scopeOptions[0].catalogId,'quickstart');
  assert.equal(row.offer.buyingIntentConfirmed,false);
  assert.equal(row.offer.profitVerified,false);
  assert.equal(row.outboundTriggered,false);
 }
 assert.equal(r.counts.newResearchLeads,2);
 assert.equal(Object.values(r.counts).reduce((a,b)=>a+b,0),r.total);
});

test('revenue-first UI reuses permitted actions, prioritizes evidence, and mirrors both browser trees',()=>{
 const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
 for(const file of ['sbc-account-manager-v1.html','sbc-account-manager-v1.js','sbc-sales-command.html','sbc-sales-hiring-v1.js'])assert.equal(read('public/'+file),read('browser_public/'+file));
 const html=read('public/sbc-account-manager-v1.html'),ui=read('public/sbc-account-manager-v1.js');
 assert(html.indexOf('id="sbcAmTodayRevenueHost"')<html.indexOf('id="sbcAmTodaySummary"'));
 assert.match(html,/id="sbcRevenueLifecycleGuide"/);
 const method=ui.slice(ui.indexOf(' function renderExecutionDesk('),ui.indexOf(' function runExecutionAction('));
 assert.match(method,/QUALIFIED_REVIEW/);assert.match(method,/PAYMENT_REVIEW:\['Review payment with owner','support'\]/);
 assert.match(method,/CHECKOUT_RECOVERY:\['Review existing checkout','checkout'\]/);
 assert.match(method,/restricted\?\['Contact restricted — internal review only','support'\]/);
 assert(!method.includes('fetch('));assert(!method.includes('localStorage'));
 const owner=read('public/sbc-sales-hiring-v1.js');
 assert.match(owner,/api\/sbc\/sales\/actions\/today\?limit=1/);
 assert.match(owner,/metrics\.reduce/);
 assert.match(owner,/Missing values are not zero/);
 assert.match(read('public/sbc-sales-command.html'),/id="commercialLifecycleRows"/);
});

test('checkout handoff never exposes a mismatched or ambiguous linked order ID',async()=>{
 const h=await harness();
 h.db.quotes=[{id:'q1',tenantId:1,customerId:'one',status:'Won',total:499}];
 const get='/api/sbc/sales/checkout-handoff?customerId=one';
 for(const orders of [
  [{id:'foreign',tenantId:1,customerId:'other',quoteId:'q1',price:499}],
  [{id:'wrongprice',tenantId:1,customerId:'one',quoteId:'q1',price:199}],
  [{id:'a',tenantId:1,customerId:'one',quoteId:'q1',price:499},{id:'b',tenantId:1,customerId:'one',quoteId:'q1',price:499}]
 ]){
  h.db.orders=orders;const d=await h.call('GET',get,'am');
  assert.equal(d.body.quotes[0].linkedOrderId,'');assert.equal(d.body.quotes[0].checkoutUrl,'');assert.equal(d.body.quotes[0].state,'ORDER_REVIEW_REQUIRED');
 }
});
test('checkout copy requires a fresh, unchanged account-linked pending link and live writer evidence',()=>{
 const ui=fs.readFileSync(path.join(__dirname,'../public/sbc-account-manager-v1.js'),'utf8');
 const helpers=ui.slice(ui.indexOf(' function linkedPaidQuote('),ui.indexOf(' // Existing approved quotes only.'));
 const {confirmedCheckoutUrl,linkedPaidQuote}=new Function(helpers+';return {confirmedCheckoutUrl,linkedPaidQuote};')();
 const q={quoteId:'q1',linkedOrderId:'o1',state:'CHECKOUT_RECORDED',checkoutCreated:true,priceCents:49900,checkoutUrl:'https://square.link/u/SYNTHETIC'};
 const response={ok:true,customerId:'one',createsPayment:false,readOnly:false,quotes:[{...q}]};
 assert.equal(confirmedCheckoutUrl(response,q,'one'),q.checkoutUrl);
 for(const d of [
  {...response,customerId:'other'},{...response,readOnly:true},{...response,createsPayment:true},{...response,ok:false},
  {...response,quotes:[]},{...response,quotes:[q,q]},
  ...[{state:'ORDER_REVIEW_REQUIRED'},{checkoutCreated:false},{linkedOrderId:'wrong'},{priceCents:19900},{checkoutUrl:'https://square.link/u/OTHER'}].map(changes=>({...response,quotes:[{...q,...changes}]}))
 ])assert.equal(confirmedCheckoutUrl(d,q,'one'),'');
 const evil={...q,checkoutUrl:'https://square.link.example.com/u/SYNTHETIC'};
 assert.equal(confirmedCheckoutUrl({...response,quotes:[evil]},evil,'one'),'');
 const paid={id:'o1',price:499,protectedQa:false,paymentVerified:true};
 assert.equal(linkedPaidQuote(q,[paid]),true);
 for(const orders of [[],[paid,paid],[{...paid,id:'other'}],[{...paid,protectedQa:true}],[{...paid,paymentVerified:false}],[{...paid,price:499.001}],[{...paid,price:199}]])assert.equal(linkedPaidQuote(q,orders),false);
 assert.match(ui,/Verify & copy checkout link/);
 assert.match(ui,/Refresh payment & delivery evidence/);
 assert.match(ui,/if\(linkedPaidQuote\(q,orders\)\)/);
 assert.match(ui,/navigator\.clipboard\.writeText\(verified\)/);
 assert.match(ui,/No message was sent/);
 assert.equal(ui,fs.readFileSync(path.join(__dirname,'../browser_public/sbc-account-manager-v1.js'),'utf8'));
});

test('recovery focus is ranked and scoped before pagination, preserving global priorities and counts',async()=>{
 const h=await harness();
 h.db.customers=[...Array.from({length:42},(_,i)=>customer('cold'+String(i).padStart(2,'0'))),
  ...Array.from({length:35},(_,i)=>customer('warm'+String(i).padStart(2,'0'),{status:'Qualified',leadIntelligence:{}})),
  customer('blockedwarm',{status:'Qualified',doNotContact:true}),customer('otherwarm',{status:'Qualified',assignedTo:'am2'}),customer('foreignwarm',{status:'Qualified',tenantId:2}),
  customer('callback',{followUp:'2026-11-19'}),customer('future',{status:'Qualified',followUp:'2026-11-23'})];
 const endpoint='/api/sbc/sales/actions/today';
 const all=await h.call('GET',endpoint+'?limit=30','am');
 assert.equal(all.status,200);assert.equal(all.body.total,78);assert.equal(all.body.rows[0].customerId,'callback');
 const page1=(await h.call('GET',endpoint+'?limit=30&focus=callbacks&offset=0','am')).body;
 const page2=(await h.call('GET',endpoint+'?limit=30&focus=callbacks&offset=30','am')).body;
 assert.equal(page1.selection.matched,36);assert.equal(page1.selection.hasMore,true);assert.equal(page2.selection.returned,6);assert.equal(page2.selection.hasMore,false);
 assert.equal(page1.primaryRows[0].customerId,'callback');assert.deepEqual(page1.counts,all.body.counts);
 assert.equal(new Set([...page1.rows,...page2.rows].map(x=>x.customerId)).size,36);
 assert.ok([...page1.rows,...page2.rows].every(x=>['DUE_CALLBACK','QUALIFIED_REVIEW'].includes(x.type)&&!['blockedwarm','otherwarm','foreignwarm','future'].includes(x.customerId)));
 const cold=(await h.call('GET',endpoint+'?limit=30&focus=research&offset=30','am')).body;
 assert.equal(cold.selection.matched,42);assert.equal(cold.selection.returned,12);assert.equal(cold.primaryRows[0].customerId,'callback');
 const changed=(await h.call('GET',endpoint+'?limit=30&focus=research&offset=100','am')).body;
 assert.equal(changed.selection.offset,42);assert.equal(changed.rows.length,0);assert.equal(changed.selection.hasMore,false);
 for(const query of ['focus=constructor','focus=invalid','offset=-1','limit=0','limit=201','offset=1.5','offset=2000000']){
  const bad=await h.call('GET',endpoint+'?'+query,'am');assert.equal(bad.status,400,query);
 }
 assert.equal((await h.call('GET',endpoint+'?focus=callbacks','researcher')).status,403);
 assert.equal(h.saves.length,0);
});
test('future callback commitment accompanies internal recovery only; a recent pending order blocks competing quote recovery',()=>{
 const customers=[customer('warmquote',{status:'Interested',followUp:'2026-11-23'}),customer('recentorder'),customer('oldorder')];
 const quotes=[{id:'q1',tenantId:1,customerId:'warmquote',status:'Sent',total:499,createdAt:'2026-11-18T12:00:00Z'},{id:'q2',tenantId:1,customerId:'recentorder',status:'Sent',total:499,createdAt:'2026-11-18T12:00:00Z'},{id:'q3',tenantId:1,customerId:'oldorder',status:'Won',total:199,createdAt:'2026-11-18T12:00:00Z'}];
 const orders=['recentorder','oldorder'].map((id,i)=>({id:'o'+i,tenantId:1,customerId:id,price:199,paymentStatus:'Pending',notes:JSON.stringify({squareOrderId:'sq'+i,squarePaymentLinkId:'ln'+i,squarePaymentStatus:'PENDING'}),createdAt:i?'2026-11-18T12:00:00Z':'2026-11-20T14:00:00Z'}));
 const d=projectActions({customers,quotes,orders,actor:actors.am,tenantId:1,now:base,focus:'checkout'});
 assert.deepEqual(d.rows.map(r=>r.customerId),['oldorder','warmquote']);
 const warm=d.rows.find(r=>r.customerId==='warmquote');
 assert.equal(warm.scheduledFollowUp,'2026-11-23');assert.equal(warm.contactBeforeCommitmentAuthorized,false);assert.match(warm.nextAction,/Internal review only before/);
 assert.equal(warm.outboundTriggered,false);
});
test('recovery UI refuses missing, stale, foreign-focus or internally inconsistent page evidence',()=>{
 const ui=fs.readFileSync(path.join(__dirname,'../public/sbc-account-manager-v1.js'),'utf8');
 const helpers=ui.slice(ui.indexOf(' const recoveryGroups='),ui.indexOf(' let revenueActionsRequest='));
 const {recoveryPageEvidence,recoveryTiming}=new Function('escapeHtml',helpers+';return {recoveryPageEvidence,recoveryTiming};')(x=>String(x));
 const d=projectActions({customers:[customer('a',{status:'Qualified'}),customer('b')],actor:actors.am,tenantId:1,now:base,focus:'callbacks',limit:30});
 assert.equal(recoveryPageEvidence(d,'callbacks',0,30),true);
 for(const bad of [{...d,generatedAt:'bad'},{...d,selection:{...d.selection,matched:12}},{...d,primaryRows:[]},{...d,rows:[{...d.rows[0],outboundTriggered:true}]},{...d,rows:[{...d.rows[0],type:'RESEARCHED_LEAD'}]},{...d,counts:{...d.counts,qualifiedReview:0}},{...d,safety:{...d.safety,automaticOutreach:true}}])assert.equal(recoveryPageEvidence(bad,'callbacks',0,30),false);
 assert.equal(recoveryPageEvidence(d,'checkout',0,30),false);
 assert.match(recoveryTiming({type:'QUOTE_RECOVERY',scheduledFollowUp:'2026-11-23',contactBeforeCommitmentAuthorized:false}),/Internal review only before scheduled commitment/);
 assert.match(ui,/Sales Recovery 360/);assert.match(ui,/Next page/);assert.match(ui,/All scheduled callbacks/);
 assert.equal(ui,fs.readFileSync(path.join(__dirname,'../browser_public/sbc-account-manager-v1.js'),'utf8'));
});

const deliveredAccount=(id,extras={})=>customer(id,{status:'Customer',...extras});
function deliveredFixture(id,playbook='website'){
 const orderId='order_'+id,deliveredAt='2026-11-12T14:00:00Z',dueAt='2026-11-19T14:00:00Z';
 const plan={version:1,revision:1,playbook,status:'Delivered',deliveryUrl:'https://example.com/deliverable',steps:['intake','build','qa','approval','release','delivery'].map(key=>({key,completed:true,at:deliveredAt}))};
 return {o:{id:orderId,tenantId:1,customerId:id,product:playbook==='print'?'Business Cards':'Business Custom',price:499,paymentStatus:'Paid',notes:JSON.stringify({squareOrderId:'sq_'+id,squarePaymentId:'pay_'+id,squarePaymentStatus:'COMPLETED',squarePaymentCompletedAt:'2026-11-12T12:00:00Z',customerJourney:plan})},t:{id:'task_'+id,tenantId:1,customerId:id,assignedTo:'am1',journeyTaskKey:'handoff:'+orderId,status:'Open',dueAt},plan};
}
test('Customer Retention 360 surfaces only due recorded aftercare, preserves priority, and never creates tasks or charges',async()=>{
 const h=await harness(),a=deliveredFixture('aftercare'),b=deliveredFixture('print','print'),c=deliveredFixture('later');
 h.db.customers=[deliveredAccount('aftercare',{followUp:'2026-11-23'}),deliveredAccount('print'),deliveredAccount('later'),customer('callback',{followUp:'2026-11-20'}),customer('cold')];
 h.db.orders=[a.o,b.o,c.o];h.db.tasks=[a.t,b.t,{...c.t,dueAt:'2026-11-22T14:00:00Z'}];
 const before=structuredClone(h.db),result=await h.call('GET','/api/sbc/sales/actions/today?focus=retention&limit=1','am');
 assert.equal(result.status,200);const d=result.body;assert.equal(d.counts.retentionReview,2);assert.equal(d.selection.matched,2);assert.equal(d.selection.hasMore,true);assert.equal(d.primaryRows[0].type,'DUE_CALLBACK');
 const row=d.rows[0];assert.equal(row.type,'CUSTOMER_AFTERCARE');assert.equal(row.aftercare.orderId,a.o.id);assert.equal(row.aftercare.taskId,a.t.id);assert.equal(row.aftercare.satisfactionVerified,false);assert.equal(row.aftercare.contactAuthorized,false);assert.equal(row.aftercare.automaticCharge,false);assert.equal(row.outboundTriggered,false);assert.equal(row.contactBeforeCommitmentAuthorized,false);assert.match(row.nextAction,/website care/);assert.match(row.nextAction,/resolve outstanding issues first/);
 const second=(await h.call('GET','/api/sbc/sales/actions/today?focus=retention&limit=1&offset=1','am')).body;assert.equal(second.rows[0].customerId,'print');assert.match(second.rows[0].nextAction,/repeat print order/);
 assert.deepEqual(h.db,before);assert.equal(h.saves.length,0);
});
test('aftercare excludes missing or conflicting receipt, task, and delivery evidence, QA, foreign and suppressed accounts',()=>{
 const ids=['valid','missing','duplicate','wrongtask','taskheld','closed','unknown','unpaid','refund','qa','testmode','future','chronology','incomplete','invalidurl','dupsquare','foreign','other','blocked','notes','wrongassignment','duptaskid','owner','bothmarkers'];
 const f=Object.fromEntries(ids.map(id=>[id,deliveredFixture(id)]));
 const customers=ids.map(id=>deliveredAccount(id,id==='foreign'?{tenantId:2}:id==='other'?{assignedTo:'am2'}:id==='blocked'?{doNotContact:true}:id==='notes'?{notes:'Please do not contact again'}:{}));
 const orders=Object.values(f).map(x=>x.o),tasks=Object.values(f).filter(x=>x!==f.missing).map(x=>x.t);
 const update=(id,fn)=>{const o=f[id].o,n=JSON.parse(o.notes);fn(n);o.notes=JSON.stringify(n);};
 tasks.push({...f.duplicate.t,id:'another_task'});
 f.wrongtask.t.customerId='valid';
 f.taskheld.t.status='Cancelled';f.closed.t.status='Completed';f.unknown.t.status='unknown';
 update('unpaid',n=>{delete n.squarePaymentId;});f.refund.o.paymentStatus='Refunded';f.qa.o.testOnly=true;f.testmode.o.testMode=true;
 update('future',n=>n.customerJourney.steps.at(-1).at='2026-11-21T14:00:00Z');
 update('chronology',n=>n.squarePaymentCompletedAt='2026-11-13T12:00:00Z');
 update('incomplete',n=>n.customerJourney.steps[3].completed=false);
 update('invalidurl',n=>n.customerJourney.deliveryUrl='https://user:secret@example.com');
 orders.push({...f.dupsquare.o,id:'other_order',testOnly:true,notes:JSON.stringify({...JSON.parse(f.dupsquare.o.notes),squarePaymentId:'other_receipt'})});
 f.foreign.o.tenantId=2;f.foreign.t.tenantId=2;f.other.t.assignedTo='am2';f.wrongassignment.t.assignedTo='am2';f.owner.t.assignedTo='boss';
 tasks.push({...f.duptaskid.t,journeyTaskKey:'unrelated',customerId:'missing'});
 f.bothmarkers.t.productionFollowUp={orderId:'unrelated',contactAuthorized:false};
 const result=projectActions({customers,orders,tasks,actor:actors.am,tenantId:1,now:base,focus:'retention'});
 assert.deepEqual(result.rows.map(x=>x.customerId),['valid']);
 const owner=projectActions({customers,orders,tasks,actor:actors.owner,tenantId:1,now:base,focus:'retention'});
 assert.deepEqual(owner.rows.map(x=>x.customerId).sort(),['other','owner','valid','wrongassignment']);
});
test('aftercare uses one account priority for multiple delivered orders, supports existing production review, and yields to payment checks',()=>{
 const a=deliveredFixture('first'),b=deliveredFixture('second','print');b.o.customerId='first';b.t.customerId='first';delete b.t.journeyTaskKey;b.t.productionFollowUp={orderId:b.o.id,contactAuthorized:false};b.t.dueAt='2026-11-18T14:00:00Z';
 const customers=[deliveredAccount('first')],orders=[a.o,b.o],tasks=[a.t,b.t];
 const d=projectActions({customers,orders,tasks,actor:actors.am,tenantId:1,now:base,focus:'retention'});
 assert.equal(d.total,1);assert.equal(d.rows[0].aftercare.openReviews,2);assert.equal(d.rows[0].aftercare.orderId,b.o.id);
 const held=projectActions({customers,orders:[...orders,{id:'unverified',tenantId:1,customerId:'first',price:199,paymentStatus:'Paid'}],tasks,actor:actors.am,tenantId:1,now:base});
 assert.equal(held.rows[0].type,'PAYMENT_REVIEW');assert.equal(held.counts.retentionReview,0);
 const ui=fs.readFileSync(path.join(__dirname,'../public/sbc-account-manager-v1.js'),'utf8'),helpers=ui.slice(ui.indexOf(' const recoveryGroups='),ui.indexOf(' let revenueActionsRequest='));
 const {recoveryPageEvidence,recoveryTiming}=new Function('escapeHtml',helpers+';return {recoveryPageEvidence,recoveryTiming};')(String);
 assert.equal(recoveryPageEvidence(d,'retention',0,80),true);assert.equal(recoveryPageEvidence({...d,rows:[{...d.rows[0],aftercare:{...d.rows[0].aftercare,contactAuthorized:true}}]},'retention',0,80),false);assert.match(recoveryTiming(d.rows[0]),/Existing aftercare task due/);
 assert.equal(recoveryPageEvidence({...d,counts:{...d.counts,retentionReview:0}},'retention',0,80),false);
 const ownerUi=fs.readFileSync(path.join(__dirname,'../public/sbc-sales-hiring-v1.js'),'utf8');
 assert.match(ownerUi,/\['retentionReview','Customer aftercare reviews'\]/);
 for(const name of ['sbc-account-manager-v1.js','sbc-account-manager-v1.html','sbc-sales-hiring-v1.js','sbc-sales-command.html'])assert.equal(fs.readFileSync(path.join(__dirname,'../public',name),'utf8'),fs.readFileSync(path.join(__dirname,'../browser_public',name),'utf8'));
});
