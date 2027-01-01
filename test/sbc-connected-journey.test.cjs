'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createService}=require('../enterprise/sbc-connected-journey.cjs');
const stamp='2026-11-20T15:00:00.000Z';
const owner={id:'boss',role:'owner',tenantId:1,active:true};
const manager={id:'am',role:'account_manager',tenantId:1,active:true};
const lead=()=>({requestId:'inquiry_0123456789abcdefghijklmnop',businessName:'Example Miami Garage',contactName:'Test Customer',email:'test@example.invalid',phone:'+13055550123',serviceSlug:'website-design',packageId:'starter',intent:'callback',preferredWindow:'Monday afternoon',timeZone:'America/New_York',message:'Please call about the starter website.',sourcePage:'https://sbcmia.com/contact.php?utm_source=facebook&utm_medium=organic_social&utm_campaign=super_sbc_growth&utm_content=starter'});
function fixture(){
 const db={users:[owner,manager],customers:[],tasks:[],orders:[],appointments:[],activities:[]};let seq=0,fail=false,writable=true;
 const service=createService({db,id:p=>p+'_'+(++seq),now:()=>stamp,writerReady:()=>writable,save:async()=>{if(fail)throw Error('synthetic storage failure');return {persisted:true}}});
 return {db,service,fail:()=>{fail=true},readOnly:()=>{writable=false}};
}
test('CRM detail projection retains trusted city, state, and industry for external research context',async()=>{
 const f=fixture();await f.service.intake(1,lead());
 Object.assign(f.db.customers[0],{city:'Miami',state:'FL',industry:'Roofing'});
 const detail=f.service.detail(f.db.customers[0].id,owner,1);
 assert.equal(detail.account.city,'Miami');
 assert.equal(detail.account.state,'FL');
 assert.equal(detail.account.industry,'Roofing');\n assert.equal(detail.account.businessIdentitySource,'crm_business_name');
});

test('marks contact-name display fallbacks as ineligible for external business research',async()=>{
 const f=fixture();const request=lead();delete request.businessName;request.contactName='Jane Doe';
 await f.service.intake(1,request);
 const detail=f.service.detail(f.db.customers[0].id,owner,1);
 assert.equal(detail.account.businessName,'Jane Doe');
 assert.equal(detail.account.businessIdentitySource,'contact_name_fallback');
});
test('signed website intake retains service context, returns an opaque receipt, and routes one task to owner',async()=>{
 const {db,service}=fixture();const receipt=await service.intake(1,lead());
 assert.equal(receipt.accepted,true);assert.notEqual(receipt.id,db.customers[0].id);
 assert.deepEqual(Object.keys(receipt).sort(),['accepted','durable','id','ok']);
 const queue=service.queue(owner,1);
 assert.equal(queue.rows[0].serviceSlug,'website-design');assert.equal(queue.rows[0].packageId,'starter');
 assert.equal(queue.rows[0].intent,'callback');assert.equal(queue.rows[0].assignedTo,'boss');
 assert.equal(db.tasks.length,1);assert.equal(db.tasks[0].assignedTo,'boss');
 assert.equal(db.customers[0].status,'Lead');
 const replay=await service.intake(1,lead());assert.equal(replay.id,receipt.id);assert.equal(db.customers.length,1);assert.equal(db.tasks.length,1);
});
test('repeat request keys cannot change payload and failed saves leave no phantom accounts or tasks',async()=>{
 const f=fixture();await f.service.intake(1,lead());
 await assert.rejects(f.service.intake(1,{...lead(),intent:'quote'}),/INQUIRY_KEY_CONFLICT/);
 const broken=fixture();broken.fail();await assert.rejects(broken.service.intake(1,lead()),/NOT_COMMITTED/);
 assert.equal(broken.db.customers.length,0);assert.equal(broken.db.tasks.length,0);
 const ro=fixture();ro.readOnly();await assert.rejects(ro.service.intake(1,lead()),/WRITER_UNAVAILABLE/);
});
test('matching keeps verified contacts, source history and active AM ownership; shared contacts never guess an identity',async()=>{
 const f=fixture();f.db.customers.push({id:'known',tenantId:1,assignedTo:'am',businessName:'Verified Business',email:'test@example.invalid',phone:'+13055550123',status:'Lead',leadIntelligence:{researchBrief:{evidence:'kept'}}});
 await f.service.intake(1,{...lead(),contactName:'Unverified visitor',businessName:'Different public spelling'});
 assert.equal(f.db.customers.length,1);assert.equal(f.db.customers[0].businessName,'Verified Business');assert.equal(f.db.tasks[0].assignedTo,'am');
 assert.equal(f.db.customers[0].leadIntelligence.researchBrief.evidence,'kept');
 assert.equal(f.service.queue({...manager,id:'other'},1).rows.length,0);
 assert.throws(()=>f.service.detail('known',{...manager,tenantId:2},2),/ACCOUNT_NOT_FOUND/);
 f.db.customers.push({id:'conflict',tenantId:1,phone:'+13055550123',email:'other@example.invalid',status:'Lead'});
 await f.service.intake(1,{...lead(),requestId:'inquiry_9999999999abcdefghijklmnop'});
 assert.equal(f.db.customers.length,3);
});
test('inactive AM assignment routes review to owner and suppression never becomes outbound permission',async()=>{
 const f=fixture();f.db.users[1]={...manager,active:false};f.db.customers.push({id:'held',tenantId:1,assignedTo:'am',email:'test@example.invalid',status:'Do Not Call',doNotContact:true});
 await f.service.intake(1,lead());assert.equal(f.db.tasks[0].assignedTo,'boss');assert.match(f.db.tasks[0].title,/restrictions/);
 assert.equal(f.db.customers[0].doNotContact,true);assert.equal(f.service.queue(owner,1).rows[0].ownerFallback,true);
});
const paidOrder=(customerId,extra={})=>({id:'order1',tenantId:1,customerId,product:'Business Starter Website',price:199,paymentStatus:'Paid',notes:JSON.stringify({squareOrderId:'sqorder1',squarePaymentId:'sqpay1',squarePaymentStatus:'PAID',squarePaymentCompletedAt:stamp}),...extra});
test('verified payment creates one checklist; current customer approval and owner release precede delivery',async()=>{
 const f=fixture();await f.service.intake(1,lead());const cid=f.db.customers[0].id;f.db.orders.push(paidOrder(cid));
 await f.service.reconcile(owner,1);await f.service.reconcile(owner,1);assert.equal(f.db.tasks.filter(t=>t.journeyTaskKey==='delivery:order1').length,1);
 const act=(step,extra={})=>{const rev=f.service.detail(cid,owner,1).orders[0].revision;return f.service.progress('order1',owner,1,{step,expectedRevision:rev,...extra})};
 await assert.rejects(act('delivery',{deliveryUrl:'https://example.invalid/site'}),/PREVIOUS_STEPS_REQUIRED/);
 await act('intake');await act('build');await act('preview',{previewUrl:'https://example.invalid/private-preview'});await act('qa');
 const req={portalCustomer:f.db.customers[0],portalAccount:{id:'portal1',customerId:cid,tenantId:1,active:true}};
 await assert.rejects(f.service.approve(req,'order1',{expectedRevision:1,decision:'approve'}),/PROOF_CHANGED_REFRESH_REQUIRED/);
 await f.service.approve(req,'order1',{expectedRevision:2,decision:'approve'});
 f.db.customers[0].assignedTo='am';
 await assert.rejects(f.service.progress('order1',manager,1,{step:'release',expectedRevision:2}),/OWNER_REQUIRED/);
 await act('release');await act('delivery',{deliveryUrl:'https://example.invalid/final-site'});
 const summary=f.service.portalSummary({...req,portalCustomer:f.db.customers[0]});assert.equal(summary.orders[0].status,'Delivered');assert.equal(summary.orders[0].deliveryUrl,'https://example.invalid/final-site');
 f.db.orders[0].paymentStatus='Refunded';assert.equal(f.service.portalSummary({...req,portalCustomer:f.db.customers[0]}).orders[0].deliveryUrl,'');
 await assert.rejects(act('delivery',{deliveryUrl:'https://example.invalid/final-site'}),/PAYMENT_VERIFICATION_REQUIRED/);
});
test('customer portal isolates tenants and reschedule requests preserve the original booked time',async()=>{
 const f=fixture();await f.service.intake(1,lead());const cid=f.db.customers[0].id;
 f.db.orders.push(paidOrder(cid),paidOrder(cid,{id:'foreign',tenantId:2}));
 const req={portalCustomer:f.db.customers[0],portalAccount:{id:'p1',customerId:cid,tenantId:1}};
 assert.equal(f.service.portalSummary(req).orders.length,1);
 assert.throws(()=>f.service.portalSummary({...req,portalAccount:{...req.portalAccount,tenantId:2}}),/CUSTOMER_LOGIN_REQUIRED/);
 f.db.appointments.push({id:'appt1',tenantId:1,customerId:cid,status:'Scheduled',startAt:'2026-11-23T15:00:00Z',endAt:'2026-11-23T15:10:00Z'});
 const r=await f.service.reschedule(req,'appt1',{preferredWindow:'Tuesday afternoon'});assert.equal(r.status,'Awaiting confirmation');assert.equal(f.db.appointments[0].startAt,'2026-11-23T15:00:00Z');
 assert.equal(f.db.tasks.filter(t=>t.journeyTaskKey==='reschedule:appt1').length,1);
});
test('a readback outage retains the committed idempotency receipt and verifies it on retry',async()=>{
 const db={users:[owner],customers:[],tasks:[],activities:[],orders:[],appointments:[]};let seq=0,available=false;
 const s=createService({db,id:p=>p+'_'+(++seq),now:()=>stamp,writerReady:()=>true,save:async()=>({persisted:true}),confirmInquiry:async(t,c,a)=>available&&!!a});
 await assert.rejects(s.intake(1,lead()),/WEBSITE_INQUIRY_UNCONFIRMED/);assert.equal(db.customers.length,1);
 available=true;const r=await s.intake(1,lead());assert.equal(r.accepted,true);assert.equal(db.customers.length,1);assert.equal(db.tasks.length,1);
});
test('published website checkout prices are fixed independently of legacy internal packages',()=>{
 const {offer,amountMatches}=require('../enterprise/sbc-website-checkout-offers.cjs');
 assert.equal(offer('website-custom').price,499);assert.equal(offer('starter').price,199);assert.equal(offer('quickstart').price,99);
 assert.equal(amountMatches(offer('website-custom'),34900),false);assert.equal(amountMatches(offer('website-custom'),49900),true);assert.equal(offer('__proto__'),null);
});
test('a failed save reverses only its own changes while preserving concurrent researcher and payment writes',async()=>{
 const db={users:[owner],customers:[{id:'existing',tenantId:1,status:'Lead',email:'test@example.invalid',assignedTo:'boss',leadIntelligence:{researchBrief:{evidence:'old'}}}],tasks:[],activities:[],orders:[],appointments:[]};let seq=0;
 const s=createService({db,id:p=>p+'_'+(++seq),now:()=>stamp,writerReady:()=>true,save:async()=>{
  db.orders.push({id:'independent-paid-order',tenantId:1,status:'Paid'});db.customers[0].leadIntelligence.researchBrief.evidence='new researcher evidence';db.customers.push({id:'new-researcher-lead',tenantId:1});throw Error('synthetic save failure');
 }});
 await assert.rejects(s.intake(1,lead()),/NOT_COMMITTED/);assert.equal(db.orders.length,1);assert.equal(db.customers.length,2);
 assert.equal(db.customers[0].leadIntelligence.researchBrief.evidence,'new researcher evidence');assert.equal(db.customers[0].leadIntelligence.customerJourney,undefined);assert.equal(db.tasks.length,0);
});
test('vendor work is blocked until customer approval and owner release; portal hides staff identities',async()=>{
 const {requireRelease}=require('../enterprise/sbc-connected-journey.cjs'),f=fixture();await f.service.intake(1,lead());const c=f.db.customers[0];f.db.orders.push(paidOrder(c.id));await f.service.reconcile(owner,1);
 assert.throws(()=>requireRelease(f.db.orders[0]),/CUSTOMER_APPROVAL_AND_OWNER_RELEASE_REQUIRED/);
 const p=JSON.parse(f.db.orders[0].notes);p.customerJourney.steps.find(s=>s.key==='intake').actor='internal-staff-id';f.db.orders[0].notes=JSON.stringify(p);
 const summary=f.service.portalSummary({portalCustomer:c,portalAccount:{id:'p',customerId:c.id,tenantId:1}});assert(!JSON.stringify(summary).includes('internal-staff-id'));
});
test('verified customer can activate exactly once using a tenant-scoped expiring invitation',async()=>{
 const {createAccess}=require('../enterprise/sbc-customer-activation.cjs'),f=fixture();await f.service.intake(1,lead());const cid=f.db.customers[0].id;
 const access=createAccess(f.service,{hashPassword:p=>'synthetic-hash:'+p.length}),testPassphrase=require('node:crypto').randomBytes(24).toString('hex');
 await assert.rejects(access.invite(cid,manager,1,{contactVerified:true}),/ACCOUNT_NOT_FOUND/);
 const invitation=await access.invite(cid,owner,1,{contactVerified:true}),token=new URL(invitation.activationUrl).hash.slice(7);
 assert(!JSON.stringify(f.db).includes(token));await assert.rejects(access.activate(2,{token,password:testPassphrase}),/INVALID_OR_EXPIRED/);
 await access.activate(1,{token,password:testPassphrase});assert.equal(f.db.customerAccounts.length,1);assert.equal(f.db.customerAccounts[0].customerId,cid);assert.notEqual(f.db.customerAccounts[0].passwordHash,testPassphrase);
 await assert.rejects(access.activate(1,{token,password:testPassphrase}),/INVALID_OR_EXPIRED/);
});
test('rollback preserves a concurrent microtask and only reverts its own fields within JSON order notes',async()=>{
 const db={customers:[],orders:[{id:'o',notes:JSON.stringify({release:false})}]};
 const s=createService({db,id:()=>'',writerReady:()=>true,save:async()=>{db.orders[0].notes=JSON.stringify({...JSON.parse(db.orders[0].notes),provider:'concurrent provider event'});throw Error('save failed')}});
 await assert.rejects(s.transaction(()=>{db.orders[0].notes=JSON.stringify({release:true});queueMicrotask(()=>db.customers.push({id:'unrelated',tenantId:1}));return {ok:true}},['customers','orders']),/NOT_COMMITTED/);
 assert.equal(db.customers[0].id,'unrelated');assert.deepEqual(JSON.parse(db.orders[0].notes),{release:false,provider:'concurrent provider event'});
});

test('duplicate capture quarantines both paid journey records and prevents approval, delivery and task creation',async()=>{
 const f=fixture();await f.service.intake(1,lead());const c=f.db.customers[0];const o=paidOrder(c.id);f.db.orders.push(o);
 await f.service.reconcile(owner,1);const req={portalCustomer:c,portalAccount:{id:'portal1',customerId:c.id,tenantId:1,active:true}};
 const act=(step,extra={})=>f.service.progress(o.id,owner,1,{step,expectedRevision:f.service.detail(c.id,owner,1).orders[0].revision,...extra});
 await act('intake');await act('build');await act('preview',{previewUrl:'https://example.invalid/private-preview'});await act('qa');
 f.db.orders.push(paidOrder(c.id,{id:'duplicate_capture'}));
 assert.equal((await f.service.reconcile(owner,1)).created,0);
 const detail=f.service.detail(c.id,owner,1);assert(detail.orders.every(x=>!x.paymentVerified&&!x.canApprove));
 assert.equal(f.service.queue(owner,1).rows[0].paidOrders,0);
 assert.equal(f.service.portalSummary(req).orders[0].previewUrl,'');assert.match(f.service.portalSummary(req).orders[0].customerMessage,/on hold/);
 await assert.rejects(f.service.approve(req,o.id,{expectedRevision:2,decision:'approve'}),/PAYMENT_VERIFICATION_REQUIRED/);
 await assert.rejects(act('release'),/PAYMENT_VERIFICATION_REQUIRED/);
 assert.equal(f.db.tasks.filter(t=>t.journeyTaskKey==='delivery:duplicate_capture').length,0);
});
test('synthetic and fractional-cent orders do not create customer work; valid unique order in another tenant does not suppress local capture',async()=>{
 const f=fixture();await f.service.intake(1,lead());const c=f.db.customers[0];
 f.db.orders.push(paidOrder(c.id),paidOrder(c.id,{id:'foreign',tenantId:2}),paidOrder(c.id,{id:'qaorder_example',notes:JSON.stringify({squareOrderId:'sq2',squarePaymentId:'pay2',squarePaymentStatus:'PAID',squarePaymentCompletedAt:stamp})}),paidOrder(c.id,{id:'fraction',price:1.001,notes:JSON.stringify({squareOrderId:'sq3',squarePaymentId:'pay3',squarePaymentStatus:'PAID',squarePaymentCompletedAt:stamp})}));
 assert.equal((await f.service.reconcile(owner,1)).created,1);
 assert.equal(f.service.queue(owner,1).rows[0].paidOrders,1);
 assert.equal(f.db.tasks.filter(t=>t.journeyTaskKey?.startsWith('delivery:')).length,1);
});

test('customer portal exposes proof only after current QA; staff retains private proof access',async()=>{
 const f=fixture();await f.service.intake(1,lead());const c=f.db.customers[0];f.db.orders.push(paidOrder(c.id));await f.service.reconcile(owner,1);
 const req={portalCustomer:c,portalAccount:{id:'portal1',customerId:c.id,tenantId:1,active:true}};
 const staff=()=>f.service.detail(c.id,owner,1).orders[0],portal=()=>f.service.portalSummary(req).orders[0];
 const act=(step,extra={})=>f.service.progress('order1',owner,1,{step,expectedRevision:staff().revision,...extra});
 const proof='https://example.invalid/private-proof';
 await act('intake');await act('build');await act('preview',{previewUrl:proof});
 assert.equal(staff().previewUrl,proof);assert.equal(portal().previewUrl,'');assert.equal(portal().canApprove,false);
 await act('qa');assert.equal(portal().previewUrl,proof);assert.equal(portal().canApprove,true);
 await f.service.approve(req,'order1',{expectedRevision:staff().revision,decision:'changes_requested',note:'Revise proof'});
 assert.equal(staff().previewUrl,proof);assert.equal(portal().previewUrl,'');assert.equal(portal().canApprove,false);
 const revised='https://example.invalid/revised-proof';await act('preview',{previewUrl:revised});
 assert.equal(portal().previewUrl,'');await act('qa');assert.equal(portal().previewUrl,revised);
 f.db.orders[0].paymentStatus='Refunded';assert.equal(portal().previewUrl,'');assert.equal(portal().canApprove,false);
});

test('native paid-order recovery creates only missing verified fulfillment plans and skips unchanged saves',async()=>{
 const db={users:[owner,manager],customers:[{id:'one',tenantId:1,assignedTo:'am',businessName:'Fixture',status:'Lead'}],orders:[],tasks:[],activities:[],appointments:[]};
 let seq=0,saves=0;const service=createService({db,id:p=>p+'_'+(++seq),now:()=>stamp,writerReady:()=>true,save:async()=>{saves++;return {persisted:true}}});
 db.orders.push(paidOrder('one'),paidOrder('one',{id:'unpaid',paymentStatus:'Pending',notes:'{}'}),paidOrder('one',{id:'foreign',tenantId:2}),paidOrder('one',{id:'qa',testMode:true,notes:JSON.stringify({sbcLaunchQa:true})}));
 const first=await service.reconcilePaidOrders(1);assert.equal(first.created,1);assert.equal(saves,1);
 assert.equal(db.tasks.filter(t=>t.journeyTaskKey==='delivery:order1').length,1);assert.equal(db.tasks[0].assignedTo,'am');
 const next=await service.reconcilePaidOrders(1);assert.equal(next.created,0);assert.equal(saves,1);assert.equal(db.tasks.length,1);
 assert.equal(JSON.parse(db.orders[0].notes).customerJourney.status,'Needs information');
 assert.equal(db.orders[1].notes,'{}');assert.equal(db.orders[2].tenantId,2);
});
test('initial fulfillment recovery holds existing conflicting or closed delivery tasks without rewriting them',async()=>{
 for(const tasks of [
  [{customerId:'other',status:'Open'}],
  [{status:'Completed'}],
  [{status:'Open'},{status:'Open'}],
  [{status:'Open',assignedTo:''}]
 ]){
  const f=fixture();await f.service.intake(1,lead());const c=f.db.customers[0];
  f.db.orders.push(paidOrder(c.id));
  f.db.tasks.push(...tasks.map((t,i)=>({id:'existing'+i,tenantId:1,customerId:c.id,assignedTo:'am',journeyTaskKey:'delivery:order1',...t})));
  const before=JSON.stringify(f.db.tasks);
  const automatic=await f.service.reconcilePaidOrders(1);
  assert.equal(automatic.created,0);assert.equal(automatic.held,1);
  assert.equal((await f.service.reconcile(owner,1)).created,0);
  assert.equal(JSON.stringify(f.db.tasks),before);
  assert.equal(JSON.parse(f.db.orders[0].notes).customerJourney,undefined);
  assert.equal(c.status,'Lead');
 }
});
test('initial fulfillment safely reuses a single correctly linked open task',async()=>{
 const f=fixture();await f.service.intake(1,lead());const c=f.db.customers[0];
 f.db.orders.push(paidOrder(c.id));
 f.db.tasks.push({id:'existing',tenantId:1,customerId:c.id,assignedTo:'boss',journeyTaskKey:'delivery:order1',status:'Open'});
 const r=await f.service.reconcilePaidOrders(1);assert.equal(r.created,1);
 assert.deepEqual(f.db.tasks.filter(t=>t.journeyTaskKey==='delivery:order1').map(t=>t.id),['existing']);
 assert.equal((await f.service.reconcilePaidOrders(1)).created,0);
});
test('native fulfillment recovery rolls back on failed save and honors writer gate',async()=>{
 const f=fixture();await f.service.intake(1,lead());const cid=f.db.customers[0].id;f.db.orders.push(paidOrder(cid));
 f.fail();await assert.rejects(f.service.reconcilePaidOrders(1),/NOT_COMMITTED/);
 assert.equal(f.db.tasks.filter(t=>t.journeyTaskKey==='delivery:order1').length,0);
 assert.equal(JSON.parse(f.db.orders[0].notes).customerJourney,undefined);
 f.readOnly();await assert.rejects(f.service.reconcilePaidOrders(1),/WRITER_UNAVAILABLE/);
});

test('website intake recovery restores only missing tasks for durable, pending inquiries',async()=>{
 const db={users:[owner,manager],customers:[],tasks:[],activities:[],orders:[],appointments:[]};
 let seq=0,saves=0,proof=true;
 const service=createService({db,id:p=>p+'_'+(++seq),now:()=>stamp,writerReady:()=>true,save:async()=>{saves++;return {persisted:true}},confirmInquiry:async()=>proof});
 await service.intake(1,lead());db.tasks=[];proof=false;
 let out=await service.reconcileInquiryTasks(1);assert.equal(out.created,0);assert.equal(out.held,1);assert.equal(saves,1);
 proof=true;out=await service.reconcileInquiryTasks(1);assert.equal(out.created,1);assert.equal(db.tasks.length,1);assert.equal(db.tasks[0].assignedTo,'boss');assert.equal(saves,2);
 out=await service.reconcileInquiryTasks(1);assert.equal(out.created,0);assert.equal(saves,2);
});

test('submitted design stays with the tenant inquiry across retries without creating a subscription',async()=>{
 const {db,service}=fixture();
 const request={...lead(),privacyAcknowledged:true,designConcept:'auto'};
 const first=await service.intake(1,request);
 assert.deepEqual(await service.intake(1,request),first);
 const detail=service.detail(db.customers[0].id,owner,1);
 assert.equal(detail.inquiries.length,1);
 assert.equal(detail.inquiries[0].designConcept,'auto');
 assert.equal(db.tasks.length,1);
 assert.equal(db.orders.length,0);
 for(const changes of [{designConcept:'unknown'},{privacyAcknowledged:false},{serviceSlug:'office-box'}]){
  await assert.rejects(service.intake(1,{...request,...changes}),/INVALID_DESIGN_CONCEPT/);
 }
});

test('case handoff routes once to the active department inside the account tenant',async()=>{
 const {db,service}=fixture();
 await service.intake(1,lead());const cid=db.customers[0].id;
 db.users.push({id:'other',tenantId:2,role:'lead_researcher'}, {id:'research1',tenantId:1,role:'lead_researcher'});
 const input={requestId:'fictional_handoff_0123456789',department:'research',priority:'High',followUpDate:'2026-12-10',
  problem:'Phone needs verification',evidence:'Shop requested a callback',recommendation:'Verify the main desk',
  action:'Check the public directory',nextStep:'Return verified contact to the account manager',context:'Fictional example'};
 const first=await service.handoff(cid,owner,1,input);
 assert.deepEqual(await service.handoff(cid,owner,1,input),first);
 const task=db.tasks.find(t=>t.id===first.id);assert.equal(task.assignedTo,'research1');assert.equal(task.caseHandoff.context,input.context);
 await assert.rejects(service.handoff(cid,owner,1,{...input,action:'Another action'}),/HANDOFF_KEY_CONFLICT/);
 assert.throws(()=>service.detail(cid,{...owner,tenantId:2},2),/ACCOUNT_NOT_FOUND/);
 await assert.rejects(service.handoff(cid,owner,1,{...input,followUpDate:'2026-02-31'}),/HANDOFF_DATE_REQUIRED/);
});

test('assigned CRM prospects have a private concept before their first inquiry',()=>{
 const {db,service}=fixture();
 const contact={id:'prospect',tenantId:1,assignedTo:'am',businessName:'Café José',industry:'Restaurant',email:'person@example.invalid',status:'Lead'};
 db.customers.push(contact);
 const current=()=>service.detail(contact.id,manager,1).prospectConcept;
 assert.deepEqual(current(),{businessName:'Café José',designConcept:'food'});
 contact.industry='Plumbing';assert.equal(current().designConcept,'service');
 assert.throws(()=>service.detail(contact.id,{...manager,id:'other'},1),/ACCOUNT_NOT_FOUND/);
 contact.doNotContact=true;assert.equal(current(),null);contact.doNotContact=false;
 contact.intakeDisposition='QUARANTINE';assert.equal(current(),null);delete contact.intakeDisposition;
 contact.businessName='Broken\uFFFD';assert.equal(current(),null);
 assert.equal(db.tasks.length,0);assert.equal(db.activities.length,0);
});

test('native delivery recovery restores a missing recent post-delivery review without reopening an existing receipt',async()=>{
 const f=fixture();await f.service.intake(1,lead());const c=f.db.customers[0];c.assignedTo='am';
 f.db.orders.push(paidOrder(c.id));await f.service.reconcile(owner,1);
 const act=(step,extra={})=>f.service.progress('order1',owner,1,{step,expectedRevision:f.service.detail(c.id,owner,1).orders[0].revision,...extra});
 await act('intake');await act('build');await act('preview',{previewUrl:'https://example.invalid/proof'});await act('qa');
 await f.service.approve({portalCustomer:c,portalAccount:{id:'p',customerId:c.id,tenantId:1,active:true}},'order1',{expectedRevision:f.service.detail(c.id,owner,1).orders[0].revision,decision:'approve'});
 await act('release');await act('delivery',{deliveryUrl:'https://example.invalid/final'});
 const original=f.db.tasks.find(t=>t.journeyTaskKey==='handoff:order1');assert(original);
 original.status='Completed';assert.equal((await f.service.reconcilePaidOrders(1)).created,0);
 f.db.tasks=f.db.tasks.filter(t=>t!==original);c.doNotContact=true;
 const r=await f.service.reconcilePaidOrders(1);assert.equal(r.created,1);assert.equal(r.externalCalls,0);
 const restored=f.db.tasks.find(t=>t.journeyTaskKey==='handoff:order1');assert.equal(restored.assignedTo,'am');assert.equal(restored.dueAt,original.dueAt);assert.equal(restored.contactAuthorized,false);
 assert.match(restored.title,/restrictions/);assert.equal((await f.service.reconcilePaidOrders(1)).created,0);
 f.db.tasks=f.db.tasks.filter(t=>t!==restored);f.db.orders[0].paymentStatus='Refunded';assert.equal((await f.service.reconcilePaidOrders(1)).created,0);
});
test('incomplete delivery evidence or previous production follow-up prevents duplicate recovery',async()=>{
 const f=fixture();await f.service.intake(1,lead());const c=f.db.customers[0],steps=['intake','build','qa','approval','release','delivery'].map(key=>({key,completed:true,at:stamp}));
 const o=paidOrder(c.id);const note=JSON.parse(o.notes);const p={status:'Delivered',playbook:'website',steps,deliveryUrl:'https://example.invalid/final'};o.notes=JSON.stringify({...note,customerJourney:p});f.db.orders.push(o);
 const set=patch=>{o.notes=JSON.stringify({...note,customerJourney:{...p,...patch}})};
 set({steps:steps.filter(x=>x.key!=='approval')});assert.equal((await f.service.reconcilePaidOrders(1)).created,0);
 set({steps:steps.map(x=>({...x,at:'2026-09-01T12:00:00Z'}))});assert.equal((await f.service.reconcilePaidOrders(1)).created,0);
 set({});f.db.tasks.push({id:'prior',tenantId:1,customerId:c.id,status:'Completed',productionFollowUp:{orderId:'order1'}});assert.equal((await f.service.reconcilePaidOrders(1)).created,0);
});


test('overdue post-delivery reviews remain visible to automation until completed',async()=>{
 const f=fixture();await f.service.intake(1,lead());const c=f.db.customers[0];
 const o=paidOrder(c.id),notes=JSON.parse(o.notes);
 const past=new Date(Date.parse(stamp)-10*86400000).toISOString();
 o.notes=JSON.stringify({...notes,customerJourney:{status:'Delivered',playbook:'website',steps:['intake','build','qa','approval','release','delivery'].map(key=>({key,completed:true,at:past})),deliveryUrl:'https://example.invalid/final'}});
 f.db.orders.push(o);
 const first=await f.service.reconcilePaidOrders(1);assert.equal(first.created,1);
 const task=f.db.tasks.find(t=>t.journeyTaskKey==='handoff:order1');assert(task);
 const again=await f.service.reconcilePaidOrders(1);
 assert.equal(again.created,0);assert.equal(again.eligible,1);assert.equal(again.held,1);assert.equal(again.remaining,1);
 assert.equal(f.db.tasks.filter(t=>t.journeyTaskKey==='handoff:order1').length,1);
 task.status='Completed';
 const done=await f.service.reconcilePaidOrders(1);assert.equal(done.held,0);assert.equal(done.remaining,0);
});


test('deterministic paid-order recovery restores a lost active fulfillment task without resetting the checklist',async()=>{
 const f=fixture();await f.service.intake(1,lead());const c=f.db.customers[0];c.assignedTo='am';
 f.db.orders.push(paidOrder(c.id));await f.service.reconcilePaidOrders(1);
 const act=(step,extra={})=>f.service.progress('order1',owner,1,{step,expectedRevision:f.service.detail(c.id,owner,1).orders[0].revision,...extra});
 await act('intake');await act('build');await act('preview',{previewUrl:'https://example.invalid/proof'});
 const originalNotes=f.db.orders[0].notes;
 f.db.tasks=f.db.tasks.filter(t=>t.journeyTaskKey!=='delivery:order1');
 const recovered=await f.service.reconcilePaidOrders(1);
 assert.equal(recovered.created,1);assert.equal(recovered.externalCalls,0);assert.equal(recovered.costCents,0);
 assert.equal(f.db.orders[0].notes,originalNotes);
 const task=f.db.tasks.find(t=>t.journeyTaskKey==='delivery:order1');assert(task);assert.equal(task.assignedTo,'am');assert.equal(task.contactAuthorized,false);
 assert.equal((await f.service.reconcilePaidOrders(1)).created,0);
 task.status='Completed';
 const held=await f.service.reconcilePaidOrders(1);assert.equal(held.created,0);assert.equal(held.held,1);
 assert.equal(f.db.tasks.filter(t=>t.journeyTaskKey==='delivery:order1').length,1);
});
test('damaged active fulfillment evidence stays on review hold rather than recreating work',async()=>{
 const f=fixture();await f.service.intake(1,lead());const c=f.db.customers[0];f.db.orders.push(paidOrder(c.id));await f.service.reconcilePaidOrders(1);
 const notes=JSON.parse(f.db.orders[0].notes);notes.customerJourney.steps=notes.customerJourney.steps.filter(s=>s.key!=='approval');f.db.orders[0].notes=JSON.stringify(notes);
 f.db.tasks=f.db.tasks.filter(t=>t.journeyTaskKey!=='delivery:order1');
 const r=await f.service.reconcilePaidOrders(1);assert.equal(r.created,0);assert.equal(r.held,1);assert.equal(r.remaining,1);
 assert.equal(f.db.tasks.filter(t=>t.journeyTaskKey==='delivery:order1').length,0);
});
test('lost active task recovery rolls back on failed persistence and never repairs unpaid or refunded orders',async()=>{
 const f=fixture();await f.service.intake(1,lead());const c=f.db.customers[0];f.db.orders.push(paidOrder(c.id));await f.service.reconcilePaidOrders(1);
 f.db.tasks=f.db.tasks.filter(t=>t.journeyTaskKey!=='delivery:order1');
 f.db.orders[0].paymentStatus='Refunded';assert.equal((await f.service.reconcilePaidOrders(1)).created,0);
 f.db.orders[0].paymentStatus='Paid';f.fail();await assert.rejects(f.service.reconcilePaidOrders(1),/NOT_COMMITTED/);
 assert.equal(f.db.tasks.filter(t=>t.journeyTaskKey==='delivery:order1').length,0);
});

test('paid orphan evidence survives existing checklist and never mutates or authorizes delivery',async()=>{
 const f=fixture();await f.service.intake(1,lead());const c=f.db.customers[0];f.db.orders.push(paidOrder(c.id));await f.service.reconcilePaidOrders(1);
 assert.equal(f.service.recoveryEvidence(1).held,0);
 f.db.customers=[];const before=JSON.stringify(f.db);
 const e=f.service.recoveryEvidence(1);
 assert.equal(e.held,1);assert.equal(e.counts.CUSTOMER_LINK_MISSING,1);assert.equal(e.liveProviderVerified,false);assert.equal(JSON.stringify(f.db),before);
 assert.equal(f.service.recoveryEvidence(2).held,0);
 f.db.customers=[c];const n=JSON.parse(f.db.orders[0].notes);n.customerJourney.steps=[];f.db.orders[0].notes=JSON.stringify(n);
 assert.equal(f.service.recoveryEvidence(1).counts.CHECKLIST_INVALID,1);
});


test('conversion holds future captures and duplicate Square order identities before creating fulfillment work',async()=>{
 for(const kind of ['future','duplicate-provider-order']){
  const f=fixture();await f.service.intake(1,lead());const c=f.db.customers[0];
  const order=paidOrder(c.id);const notes=JSON.parse(order.notes);
  if(kind==='future')notes.squarePaymentCompletedAt='2026-11-21T15:00:00.000Z';
  order.notes=JSON.stringify(notes);f.db.orders.push(order);
  if(kind==='duplicate-provider-order')f.db.orders.push(paidOrder(c.id,{id:'second',notes:JSON.stringify({...notes,squarePaymentId:'different-payment'})}));
  const result=await f.service.reconcile(owner,1);
  assert.equal(result.created,0,kind);
  assert.equal(c.status,'Lead');
  assert.equal(f.db.tasks.filter(t=>String(t.journeyTaskKey).startsWith('delivery:')).length,0);
  assert.equal(f.service.queue(owner,1).rows[0].paidOrders,0);
 }
});
test('a genuine paid order cannot silently remove a customer status-based contact restriction',async()=>{
 const f=fixture();await f.service.intake(1,lead());const c=f.db.customers[0];
 c.status='Do Not Call';f.db.orders.push(paidOrder(c.id));
 const result=await f.service.reconcile(owner,1);
 assert.equal(result.created,1);
 assert.equal(c.status,'Do Not Call');
 assert.equal(f.service.queue(owner,1).rows[0].contactSuppressed,true);
 assert.equal(f.db.tasks.filter(t=>t.journeyTaskKey==='delivery:order1').length,1);
});
