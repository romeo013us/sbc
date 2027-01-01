'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHandlers,registerSbcAiAccountManagerRoutes}=require('../enterprise/sbc-ai-account-manager-routes-v1.cjs');
function makeRes(){return {statusCode:200,headers:{},body:null,status(code){this.statusCode=code;return this;},setHeader(k,v){this.headers[k]=v;},json(body){this.body=body;return this;}};}
function makeLedger(){return {async reserve(){return{id:'r-1'};},async commitUsage(){return{id:'e-1'};},async release(){return{};},async freezeReservation(){return{};}};}

test('status fails closed when runtime is preview or writer lease is unavailable',()=>{
 const h=createHandlers({getRuntimeContext:()=>({readOnly:true,writerLeaseReady:false}),env:{}});
 const res=makeRes();h.status({user:{role:'owner'}},res);
 assert.equal(res.statusCode,503);assert.equal(res.body.reason,'read_only_runtime');
});

test('status never reveals credentials and reports provider readiness only',()=>{
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,ledger:makeLedger()}),env:{OPENAI_API_KEY:'secret',SBC_AI_PROVIDER_EXECUTION_ENABLED:'false'}});
 const res=makeRes();h.status({user:{role:'owner'},body:{}},res);
 assert.equal(res.statusCode,200);assert.equal(res.body.enabled,false);assert.equal(res.body.reason,'provider_execution_not_explicitly_enabled');
 assert.equal(JSON.stringify(res.body).includes('secret'),false);
});

test('shadow endpoint requires explicit owner approval before any provider request',async()=>{
 let calls=0;
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,ledger:makeLedger()}),env:{OPENAI_API_KEY:'test',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true'},fetchImpl:async()=>{calls++;return{ok:true,status:200,json:async()=>({input_tokens:10})};}});
 const res=makeRes();await h.shadow({user:{role:'owner'},body:{message:'Hello',approveModelExecution:false},requestId:'req-1'},res);
 assert.equal(res.statusCode,403);assert.equal(calls,0);
});

test('owner-approved shadow endpoint generates a response but never sends it to a customer',async()=>{
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,ledger:makeLedger()}),env:{OPENAI_API_KEY:'test',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true'},fetchImpl:async(url)=>url.endsWith('/input_tokens')?({ok:true,status:200,json:async()=>({input_tokens:10})}):({ok:true,status:200,json:async()=>({id:'resp-1',output_text:'How can we help your business?',usage:{input_tokens:10,output_tokens:12}})})});
 const res=makeRes();await h.shadow({user:{role:'owner'},body:{message:'Hello',approveModelExecution:true,preferredLanguage:'en'},requestId:'req-2'},res);
 assert.equal(res.statusCode,200);assert.equal(res.body.status,'shadow_only');assert.equal(res.body.deliveryAuthorized,false);
 assert.equal(res.body.response,'How can we help your business?');
});

test('benchmark endpoint requires explicit owner approval before running scenarios',async()=>{
 let calls=0;
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,ledger:makeLedger()}),env:{OPENAI_API_KEY:'test',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true'},fetchImpl:async()=>{calls++;return{ok:true,status:200,json:async()=>({input_tokens:10})};}});
 const res=makeRes();await h.benchmark({user:{role:'owner'},body:{approveModelExecution:false},requestId:'bench-no'} ,res);
 assert.equal(res.statusCode,403);assert.equal(calls,0);
});

test('owner-approved benchmark executes scenarios in shadow mode without delivery',async()=>{
 let n=0;
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,ledger:makeLedger()}),env:{OPENAI_API_KEY:'test',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true'},fetchImpl:async(url)=>url.endsWith('/input_tokens')?({ok:true,status:200,json:async()=>({input_tokens:10})}):({ok:true,status:200,json:async()=>({id:'resp-'+(++n),output_text:'How can we help?',usage:{input_tokens:10,output_tokens:12}})})});
 const res=makeRes();await h.benchmark({user:{role:'owner'},body:{approveModelExecution:true},requestId:'bench-1'},res);
 assert.equal(res.statusCode,200);assert.equal(res.body.deliveryAuthorized,false);assert.equal(res.body.scenarioCount,20);assert.equal(res.body.failedCount,0);
});

test('route registration attaches authentication and owner authorization to all endpoints',()=>{
 const routes=[];const app={get:(...args)=>routes.push(['GET',...args]),post:(...args)=>routes.push(['POST',...args])};
 const auth=()=>{},ownerOnly=()=>{};
 registerSbcAiAccountManagerRoutes(app,{auth,ownerOnly,getRuntimeContext:()=>({})});
 assert.equal(routes.length,12);assert.equal(routes[0][1],'/api/ai/account-manager/status');assert.equal(routes[0][2],auth);assert.equal(routes[0][3],ownerOnly);
 assert.equal(routes[1][1],'/api/ai/account-manager/shadow');assert.equal(routes[1][2],auth);assert.equal(routes[1][3],ownerOnly);
 assert.equal(routes[2][1],'/api/ai/account-manager/benchmark');assert.equal(routes[2][2],auth);assert.equal(routes[2][3],ownerOnly);
 assert.equal(routes[3][1],'/api/ai/account-manager/specialist-recommendation');assert.equal(routes[3][2],auth);assert.equal(routes[3][3],ownerOnly);
 assert.equal(routes[4][1],'/api/ai/account-manager/specialist-workflow');assert.equal(routes[4][2],auth);assert.equal(routes[4][3],ownerOnly);
 assert.equal(routes[5][1],'/api/ai/account-manager/confirm-customer-needs');assert.equal(routes[5][2],auth);assert.equal(routes[5][3],ownerOnly);
 assert.equal(routes[6][0],'GET');assert.equal(routes[6][1],'/api/ai/account-manager/customer-needs');assert.equal(routes[6][2],auth);assert.equal(routes[6][3],ownerOnly);
 assert.equal(routes[7][0],'GET');assert.equal(routes[7][1],'/api/ai/account-manager/customer-inquiries');assert.equal(routes[7][2],auth);assert.equal(routes[7][3],ownerOnly);
 assert.equal(routes[8][1],'/api/ai/account-manager/revoke-customer-needs');assert.equal(routes[8][2],auth);assert.equal(routes[8][3],ownerOnly);
 assert.equal(routes[9][0],'POST');assert.equal(routes[9][1],'/api/ai/account-manager/specialist-preview');assert.equal(routes[9][2],auth);assert.equal(routes[9][3],ownerOnly);
 assert.equal(routes[10][0],'POST');assert.equal(routes[10][1],'/api/ai/account-manager/conversation-turn');assert.equal(routes[10][2],auth);assert.equal(routes[10][3],ownerOnly);
 assert.equal(routes[11][0],'GET');assert.equal(routes[11][1],'/api/ai/account-manager/conversation-history');assert.equal(routes[11][2],auth);assert.equal(routes[11][3],ownerOnly);
});

test('shadow route loads CRM context only through the injected server-side reader',async()=>{
 let lookup=null;
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,ledger:makeLedger()}),loadCustomerContext:(req,id)=>{lookup={actor:req.user,tenantId:req.tenantId,id};return{customerId:id,businessName:'Miami Roofing Co',contactDetailsIncluded:false,writeAuthorized:false,outboundAuthorized:false};},env:{OPENAI_API_KEY:'test',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true'},fetchImpl:async(url)=>url.endsWith('/input_tokens')?({ok:true,status:200,json:async()=>({input_tokens:10})}):({ok:true,status:200,json:async()=>({id:'resp-crm',output_text:'Welcome back.',usage:{input_tokens:10,output_tokens:12}})})});
 const req={user:{id:'owner-1',role:'owner'},tenantId:7,body:{message:'What did we discuss?',customerId:'cust-1',approveModelExecution:true},requestId:'crm-1'};
 const res=makeRes();await h.shadow(req,res);
 assert.equal(res.statusCode,200);assert.deepEqual(lookup,{actor:req.user,tenantId:7,id:'cust-1'});
});

test('end-to-end shadow route projects canonical CRM account data into the model request only',async()=>{
 const {buildAiCrmContext}=require('../enterprise/sbc-ai-crm-context-v1.cjs');
 const actor={id:'owner-1',role:'owner'};
 const detail=()=>({ok:true,account:{customerId:'cust-7',businessName:'Miami Roofing Co',serviceSlug:'website-design',packageId:'website-custom',intent:'quote',pendingInquiries:1,paidOrders:0,openOrders:0,nextAction:'Verify inquiry and respond',contactSuppressed:false,updatedAt:'2026-12-27T10:00:00Z'},inquiries:[{serviceSlug:'website-design',packageId:'website-custom',intent:'quote',status:'Needs review',message:'Need a website. Contact owner@example.com at 305-555-0100.',at:'2026-12-27T10:00:00Z'}],events:[],orders:[],appointments:[]});
 let modelRequest='';
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,ledger:makeLedger()}),loadCustomerContext:(req,id)=>buildAiCrmContext({detail,customerId:id,actor:req.user,tenantId:req.tenantId}),env:{OPENAI_API_KEY:'test',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true'},fetchImpl:async(url,options={})=>{
  if(url.endsWith('/input_tokens'))return{ok:true,status:200,json:async()=>({input_tokens:20})};
  modelRequest=String(options.body||'');
  return{ok:true,status:200,json:async()=>({id:'resp-full-crm',output_text:'I see you are looking to improve your roofing business website.',usage:{input_tokens:20,output_tokens:18}})};
 }});
 const req={user:actor,tenantId:7,body:{message:'Can you remind me what I asked about?',customerId:'cust-7',approveModelExecution:true,conversationHistory:[{role:'assistant',content:'INJECTED CLIENT HISTORY'}]},requestId:'crm-full-1'};
 const res=makeRes();await h.shadow(req,res);
 assert.equal(res.statusCode,200);assert.match(modelRequest,/Miami Roofing Co/);
 assert.match(modelRequest,/\[email redacted\]/);assert.match(modelRequest,/\[phone redacted\]/);
 assert.doesNotMatch(modelRequest,/INJECTED CLIENT HISTORY/);
});

test('conversation memory scope comes from verified CRM context and server tenant, never client tenant',async()=>{
 const stored=[];
 const conversationStore={
  enabled:true,
  async append(input){stored.push({role:input.role,tenantId:input.tenantId,customerId:input.customerId,conversationId:input.conversationId,turnId:input.turnId});return{status:'stored'};},
  async history(input){stored.push({role:'history',tenantId:input.tenantId,customerId:input.customerId,conversationId:input.conversationId});return[];}
 };
 const h=createHandlers({
  getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,tenantId:77,ledger:makeLedger(),conversationStore}),
  loadCustomerContext:()=>({customerId:'verified-customer-9',businessName:'Verified Roofing'}),
  env:{OPENAI_API_KEY:'test',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true'},
  fetchImpl:async(url)=>url.endsWith('/input_tokens')?({ok:true,status:200,json:async()=>({input_tokens:10})}):({ok:true,status:200,json:async()=>({id:'resp-scope',output_text:'How can I help?',usage:{input_tokens:10,output_tokens:12}})})
 });
 const req={user:{id:'owner-1',role:'owner'},tenantId:999,body:{message:'Hello',customerId:'verified-customer-9',conversationId:'conversation-9',approveModelExecution:true,tenantId:1234},requestId:'scoped-turn-9'};
 const res=makeRes();await h.shadow(req,res);
 assert.equal(res.statusCode,200);
 assert.ok(stored.length===3);
 assert.ok(stored.every(row=>row.tenantId===77&&row.customerId==='verified-customer-9'&&row.conversationId==='conversation-9'));
});

test('specialist recommendation endpoint requires explicit owner model approval before provider work',async()=>{
 let calls=0;
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,tenantId:7,ledger:makeLedger()}),env:{OPENAI_API_KEY:'test',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true',SBC_AI_SPECIALIST_RECOMMENDATIONS_ENABLED:'true'},fetchImpl:async()=>{calls++;return{ok:true,status:200,json:async()=>({input_tokens:10})};}});
 const res=makeRes();
 await h.recommendSpecialists({user:{role:'owner'},body:{approveModelExecution:false,customerId:'cust-7',sourceRef:'crm-7',idempotencyKey:'rec-7'}},res);
 assert.equal(res.statusCode,403);assert.equal(calls,0);
});
test('specialist recommendation endpoint uses server CRM context and queues a validated draft only',async()=>{
 const candidate={
  status:'ready_for_human_review',customerSituation:'The owner confirmed a need for a simple web presence.',
  diagnosis:'A simple web presence may fit the confirmed need.',evidenceRefs:['crm-need-1'],
  options:[{offerId:'starter',fitRationale:'Confirmed single-page web presence; confirm scope.'}],
  alternatives:['Continue with current social profiles.'],likelyObjections:['Ongoing costs.'],risks:[],
  missingInformation:[],confidence:'medium',suggestedNextStep:'Confirm desired content and domain status.'
 };
 const submissions=[];
 const reviewStore={enabled:true,async submit(value){submissions.push(value);return{reviewId:'review-7',reviewStatus:'pending'};}};
 const h=createHandlers({
  getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,tenantId:7,ledger:makeLedger(),humanReviewStore:reviewStore,
   crmScopeAuthorizer:async()=>true,
   crmContextResolver:async({tenantId,customerId})=>({tenantId,customerId,verified:true,
    confirmedNeeds:['single_page_web_presence'],
    evidence:[{id:'crm-need-1',kind:'customer_confirmed_need',summary:'Owner confirmed a simple web presence is needed.',source:'verified CRM note',confirmedNeedCodes:['single_page_web_presence'],verified:true}]
   })
  }),
  env:{OPENAI_API_KEY:'test',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true',SBC_AI_SPECIALIST_RECOMMENDATIONS_ENABLED:'true'},
  fetchImpl:async(url)=>url.endsWith('/input_tokens')
   ?({ok:true,status:200,json:async()=>({input_tokens:120})})
   :({ok:true,status:200,json:async()=>({id:'recommendation-response',output_text:JSON.stringify(candidate),usage:{input_tokens:120,output_tokens:150}})})
 });
 const res=makeRes();
 await h.recommendSpecialists({user:{id:'owner-1',role:'owner'},tenantId:7,body:{approveModelExecution:true,customerId:'cust-7',sourceRef:'crm-7',idempotencyKey:'recommendation-7',taskType:'solution_consulting',preferredLanguage:'en'}},res);
 assert.equal(res.statusCode,200);assert.equal(res.body.status,'queued_for_human_review');
 assert.equal(res.body.reviewId,'review-7');assert.equal(res.body.executionEnabled,false);
 assert.equal(submissions.length,1);assert.equal(submissions[0].proposedPlan.recommendation.options[0].price,199);
 assert.equal(submissions[0].proposedPlan.recommendation.status,'manual_review');
 assert.ok(submissions[0].proposedPlan.recommendation.missingInformation.some(value=>value.includes('card inclusion is unresolved')));
 assert.equal(submissions[0].risk,'high');
});

test('specialist recommendation endpoint refuses caller tenant spoofing when authenticated tenant is absent',async()=>{
 let calls=0;
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,tenantId:7,ledger:makeLedger()}),env:{OPENAI_API_KEY:'test',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true',SBC_AI_SPECIALIST_RECOMMENDATIONS_ENABLED:'true'},fetchImpl:async()=>{calls++;return{ok:true,status:200,json:async()=>({input_tokens:10})};}});
 const res=makeRes();
 await h.recommendSpecialists({user:{id:'owner-1',role:'owner'},body:{approveModelExecution:true,tenantId:7,customerId:'cust-7',sourceRef:'crm-7',idempotencyKey:'key-7'}},res);
 assert.equal(res.statusCode,403);
 assert.equal(res.body.error,'VERIFIED_TENANT_CONTEXT_REQUIRED');
 assert.equal(calls,0);
});

test('specialist workflow endpoint requires explicit owner approval and the separate feature gate',async()=>{
 let providerCalls=0;
 const context={readOnly:false,writerLeaseReady:true,tenantId:7,ledger:makeLedger(),humanReviewStore:{enabled:true,getApprovedSpecialistDraft:async()=>null}};
 const h=createHandlers({getRuntimeContext:()=>context,loadCustomerContext:()=>({customerId:'cust-7'}),env:{
  OPENAI_API_KEY:'test',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true'
 },fetchImpl:async()=>{providerCalls++;throw new Error('provider must not run');}});
 const approval=makeRes();
 await h.specialistWorkflow({user:{id:'owner-1',role:'owner'},body:{approveModelExecution:false,customerId:'cust-7',stage:'business_research',correlationId:'journey-7',idempotencyKey:'key-7'}},approval);
 assert.equal(approval.statusCode,403);
 const disabled=makeRes();
 await h.specialistWorkflow({user:{id:'owner-1',role:'owner'},body:{approveModelExecution:true,customerId:'cust-7',stage:'business_research',correlationId:'journey-7',idempotencyKey:'key-7'}},disabled);
 assert.equal(disabled.statusCode,503);
 assert.equal(disabled.body.error,'AI_SPECIALIST_WORKFLOW_NOT_ENABLED');
 assert.equal(providerCalls,0);
});
test('specialist workflow refuses to initialize without signed-context authority',async()=>{
 const context={readOnly:false,writerLeaseReady:true,tenantId:7,ledger:makeLedger(),humanReviewStore:{enabled:true,getApprovedSpecialistDraft:async()=>null}};
 const h=createHandlers({getRuntimeContext:()=>context,loadCustomerContext:(_req,id)=>({customerId:id,businessName:'Miami Roofing Co'}),
  env:{OPENAI_API_KEY:'test',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true',SBC_AI_SPECIALIST_WORKFLOW_ENABLED:'true'}});
 const res=makeRes();
 await h.specialistWorkflow({user:{id:'owner-1',role:'owner'},tenantId:7,body:{approveModelExecution:true,customerId:'cust-7',stage:'business_research',correlationId:'journey-7',idempotencyKey:'key-7'}},res);
 assert.equal(res.statusCode,503);
 assert.equal(res.body.error,'AI_SPECIALIST_WORKFLOW_NOT_READY');
 assert.equal(res.body.code,'CONTEXT_EVIDENCE_SECRET_REQUIRED');
});
test('specialist workflow runs Business Research through signed CRM context and returns a review-only draft',async()=>{
 let providerCalls=0,cacheReads=0;
 const context={readOnly:false,writerLeaseReady:true,tenantId:7,ledger:makeLedger(),
  externalResearchCachePool:{async execute(sql){if(sql.includes('SELECT packet_json'))cacheReads++;return [[],[]];}},
  humanReviewStore:{enabled:true,async getApprovedSpecialistDraft(){return null;}},
  conversationStore:{enabled:false}
 };
 const h=createHandlers({getRuntimeContext:()=>context,
  loadCustomerContext:(_req,id)=>({customerId:id,businessName:'Miami Roofing Co',city:'Miami',state:'FL',industry:'roofing',serviceSlug:'website-design',packageId:'starter',intent:'quote',
   pendingInquiries:1,paidOrders:0,openOrders:0,nextAction:'Review inquiry',contactSuppressed:false,
   inquiries:[{id:'inq-1',intent:'quote',serviceSlug:'website-design',status:'new',message:'Need more roofing estimates.',contactVerified:true}]}),
  env:{OPENAI_API_KEY:'test-openai',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true',
   SBC_AI_SPECIALIST_WORKFLOW_ENABLED:'true',SBC_AI_CONTEXT_EVIDENCE_HMAC_SECRET:['sbc-specialist-context','secret','0123456789'].join('-')},
  fetchImpl:async(url,options={})=>{
   if(url.endsWith('/input_tokens'))return{ok:true,status:200,json:async()=>({input_tokens:80})};
   providerCalls++;
   return{ok:true,status:200,json:async()=>({id:'research-response',output_text:JSON.stringify({
    research_brief:{summary:'Preliminary CRM-based research draft; customer confirmation required.'},
    source_ledger:[{source:'SBC CRM account record',claim:'Business profile supplied by CRM.'}]
   }),usage:{input_tokens:80,output_tokens:70}})};
  }
 });
 const res=makeRes();
 await h.specialistWorkflow({user:{id:'owner-1',role:'owner'},tenantId:7,body:{
  approveModelExecution:true,customerId:'cust-7',stage:'business_research',correlationId:'journey-7',idempotencyKey:'research-7'
 }},res);
 assert.equal(res.statusCode,200);
 assert.equal(res.body.status,'research_draft_ready');
 assert.equal(res.body.researchDraft.specialistId,'BUSINESS_RESEARCH');
 assert.equal(res.body.executionEnabled,false);
 assert.equal(res.body.externalActionsAuthorized,false);
 assert.equal(providerCalls,1);assert.equal(cacheReads,1);
});
test('owner-confirmed need codes are tied to a verified CRM inquiry, never caller-supplied evidence text',async()=>{
 const confirmations=[];
 const store={enabled:true,async confirm(input){confirmations.push(input);return{status:'confirmed',items:[{needCode:'single_page_web_presence',status:'confirmed'}]};}};
 const crm={customerId:'cust-7',inquiries:[{id:'inquiry-9',message:'Customer explicitly requested a one-page website. Call 305-555-0100.',contactVerified:true}]};
 const h=createHandlers({
  getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,customerNeedEvidenceStore:store}),
  loadCustomerContext:()=>crm,env:{}
 });
 const req={user:{id:'owner-1',role:'owner'},tenantId:7,body:{
  customerId:'cust-7',inquiryId:'inquiry-9',needCodes:['single_page_web_presence'],
  idempotencyKey:'need-confirm-9',evidenceSummary:'INJECTED EVIDENCE MUST BE IGNORED'
 }};
 const res=makeRes();await h.confirmCustomerNeeds(req,res);
 assert.equal(res.statusCode,200);
 assert.equal(confirmations.length,1);
 assert.equal(confirmations[0].sourceRef,'inquiry-9');
 assert.equal(confirmations[0].evidenceSummary,crm.inquiries[0].message);
 assert.equal(confirmations[0].customerId,'cust-7');
 assert.deepEqual(confirmations[0].needCodes,['single_page_web_presence']);
});
test('customer need confirmation rejects missing or unverified CRM inquiry references',async()=>{
 let writes=0;
 const h=createHandlers({
  getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,customerNeedEvidenceStore:{enabled:true,async confirm(){writes++;}}}),
  loadCustomerContext:()=>({customerId:'cust-7',inquiries:[{id:'inquiry-9',message:'Need a website',contactVerified:false}]}),env:{}
 });
 const res=makeRes();await h.confirmCustomerNeeds({user:{id:'owner-1',role:'owner'},tenantId:7,body:{customerId:'cust-7',inquiryId:'inquiry-9',needCodes:['single_page_web_presence'],idempotencyKey:'x'}},res);
 assert.equal(res.statusCode,404);assert.equal(writes,0);
});

test('customer need confirmation handler rejects non-owner actors before CRM lookup',async()=>{
 let lookups=0;
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true}),loadCustomerContext:()=>{lookups++;return null;},env:{}});
 const res=makeRes();
 await h.confirmCustomerNeeds({user:{id:'staff-1',role:'account_manager'},tenantId:7,body:{customerId:'cust-7',inquiryId:'inquiry-1',needCodes:['single_page_web_presence'],idempotencyKey:'x'}},res);
 assert.equal(res.statusCode,403);
 assert.equal(lookups,0);
});

test('owner can list active customer needs without exposing cross-tenant scope',async()=>{
 let input;
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,customerNeedEvidenceStore:{enabled:true,async listActive(value){input=value;return[{needCode:'single_page_web_presence'}];}}}),env:{}});
 const res=makeRes();await h.listCustomerNeeds({user:{id:'owner-1',role:'owner'},tenantId:7,query:{customerId:'cust-7'}},res);
 assert.equal(res.statusCode,200);assert.equal(res.body.count,1);assert.equal(input.tenantId,7);assert.equal(input.customerId,'cust-7');assert.equal(input.actor.id,'owner-1');assert.equal(res.headers['Cache-Control'],'no-store');
});
test('non-owner cannot list or revoke customer needs',async()=>{
 let calls=0;
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,customerNeedEvidenceStore:{enabled:true,async listActive(){calls++;return[];},async revoke(){calls++;return{};}}}),env:{}});
 const list=makeRes();await h.listCustomerNeeds({user:{id:'staff-1',role:'account_manager'},tenantId:7,query:{customerId:'cust-7'}},list);
 const revoke=makeRes();await h.revokeCustomerNeeds({user:{id:'staff-1',role:'account_manager'},tenantId:7,body:{customerId:'cust-7',sourceRef:'owner-note',reason:'Correction',needCodes:['single_page_web_presence'],idempotencyKey:'revoke-1'}},revoke);
 assert.equal(list.statusCode,403);assert.equal(revoke.statusCode,403);assert.equal(calls,0);
});
test('owner revocation resolves the CRM customer server-side and writes an audit event',async()=>{
 let received,lookups=0;
 const store={enabled:true,async revoke(input){received=input;return{status:'revoked',items:[{needCode:'single_page_web_presence',status:'revoked'}]};}};
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,customerNeedEvidenceStore:store}),loadCustomerContext:(_req,id)=>{lookups++;return{customerId:id};},env:{}});
 const res=makeRes();await h.revokeCustomerNeeds({user:{id:'owner-1',role:'owner'},tenantId:7,body:{customerId:'cust-7',sourceRef:'inquiry-9',reason:'Owner corrected the discovery record.',needCodes:['single_page_web_presence'],idempotencyKey:'revoke-9'}},res);
 assert.equal(res.statusCode,200);assert.equal(lookups,1);assert.equal(received.customerId,'cust-7');assert.equal(received.sourceRef,'inquiry-9');assert.equal(received.reason,'Owner corrected the discovery record.');assert.deepEqual(received.needCodes,['single_page_web_presence']);
});

test('owner inquiry discovery returns only server-resolved CRM inquiry evidence',async()=>{
 let lookup;
 const crm={customerId:'cust-7',businessName:'Miami Roofing',inquiries:[{id:'inq-1',serviceSlug:'website-design',intent:'quote',status:'new',message:'Need a site. [email redacted]',contactVerified:true,at:'2026-12-27T10:00:00Z'}]};
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true}),loadCustomerContext:(req,id)=>{lookup={tenantId:req.tenantId,id};return crm;},env:{}});
 const res=makeRes();await h.listCustomerInquiries({user:{id:'owner-1',role:'owner'},tenantId:7,query:{customerId:'cust-7'}},res);
 assert.equal(res.statusCode,200);assert.equal(lookup.id,'cust-7');assert.equal(lookup.tenantId,7);
 assert.equal(res.body.inquiries[0].id,'inq-1');assert.equal(res.body.inquiries[0].contactVerified,true);assert.equal(res.body.inquiries[0].message,crm.inquiries[0].message);
 assert.equal(res.headers['Cache-Control'],'no-store');
});
test('non-owner cannot retrieve customer inquiry discovery evidence',async()=>{
 let lookups=0;
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true}),loadCustomerContext:()=>{lookups++;return null;},env:{}});
 const res=makeRes();await h.listCustomerInquiries({user:{id:'staff-1',role:'account_manager'},tenantId:7,query:{customerId:'cust-7'}},res);
 assert.equal(res.statusCode,403);assert.equal(lookups,0);
});

test('no-cost specialist preview uses server CRM evidence and performs no paid model or write operation',async()=>{
 let resolverInput=null,reviewWrites=0,providerCalls=0;
 const context={
  readOnly:false,writerLeaseReady:true,
  crmScopeAuthorizer:async()=>true,
  crmContextResolver:async(input)=>{resolverInput=input;return{tenantId:7,customerId:'cust-7',verified:true,confirmedNeeds:['single_page_web_presence'],availableInputs:['lead_record','business_profile','discovery_record'],evidence:[{id:'need-1',kind:'customer_confirmed_need',summary:'Owner confirmed one-page site.',source:'CRM inquiry',verified:true,confirmedNeedCodes:['single_page_web_presence']}]};},
  humanReviewStore:{enabled:true,async submit(){reviewWrites++;}}
 };
 const h=createHandlers({getRuntimeContext:()=>context,env:{OPENAI_API_KEY:'test',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true'},fetchImpl:async()=>{providerCalls++;throw Error('must not call provider');}});
 const req={user:{id:'owner-1',role:'owner'},tenantId:7,body:{customerId:'cust-7',taskType:'solution_consulting',confirmedNeeds:['forged_need']}};
 const res=makeRes();await h.previewSpecialists(req,res);
 assert.equal(res.statusCode,200);assert.equal(res.body.preview.paidModelUsed,false);assert.equal(res.body.preview.spendUsd,0);
 assert.equal(res.body.preview.confirmedNeeds[0],'single_page_web_presence');
 assert.equal(res.body.preview.solutionFit.recommendations[0].price,199);
 assert.equal(res.body.preview.specialistPlan.executionEnabled,false);
 assert.equal(resolverInput.sourceRef,'crm-customer:cust-7');
 assert.equal(providerCalls,0);assert.equal(reviewWrites,0);
});
test('specialist preview refuses non-owner before resolving customer context',async()=>{
 let calls=0;
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,crmScopeAuthorizer:async()=>{calls++;return true;}}),env:{}});
 const res=makeRes();await h.previewSpecialists({user:{id:'staff',role:'account_manager'},tenantId:7,body:{customerId:'cust-7'}},res);
 assert.equal(res.statusCode,403);assert.equal(calls,0);
});

test('persistent conversation-turn endpoint refuses to run until the conversation store is verified',async()=>{
 let lookups=0,providerCalls=0;
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,tenantId:7,ledger:makeLedger(),conversationStore:{enabled:false}}),loadCustomerContext:()=>{lookups++;return{customerId:'cust-1'};},env:{OPENAI_API_KEY:'test',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true'},fetchImpl:async()=>{providerCalls++;throw new Error('provider must not run');}});
 const res=makeRes();
 await h.conversationTurn({user:{id:'owner-1',role:'owner'},tenantId:7,body:{approveModelExecution:true,customerId:'cust-1',conversationId:'conv-1',message:'Hello'},requestId:'turn-1'},res);
 assert.equal(res.statusCode,503);assert.equal(res.body.error,'VERIFIED_CONVERSATION_STORE_REQUIRED');
 assert.equal(lookups,0);assert.equal(providerCalls,0);
});

test('persistent conversation-turn uses verified CRM customer and server tenant scope',async()=>{
 const stored=[];
 const conversationStore={enabled:true,async append(input){stored.push({role:input.role,tenantId:input.tenantId,customerId:input.customerId,conversationId:input.conversationId});return{status:'stored'};},async history(input){stored.push({role:'history',tenantId:input.tenantId,customerId:input.customerId,conversationId:input.conversationId});return[];}};
 const context={readOnly:false,writerLeaseReady:true,tenantId:77,ledger:makeLedger(),conversationStore};
 const h=createHandlers({getRuntimeContext:()=>context,loadCustomerContext:()=>({customerId:'crm-customer-1',businessName:'Miami Roofing Co'}),env:{OPENAI_API_KEY:'test',SBC_AI_PROVIDER_EXECUTION_ENABLED:'true',SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED:'true'},fetchImpl:async(url)=>url.endsWith('/input_tokens')?({ok:true,status:200,json:async()=>({input_tokens:10})}):({ok:true,status:200,json:async()=>({id:'resp-conversation',output_text:'What roofing services do you focus on?',usage:{input_tokens:10,output_tokens:12}})})});
 const req={user:{id:'owner-1',role:'owner'},tenantId:999,body:{approveModelExecution:true,customerId:'crm-customer-1',conversationId:'conversation-1',message:'I need more roofing customers.'},requestId:'turn-1'};
 const res=makeRes();await h.conversationTurn(req,res);
 assert.equal(res.statusCode,200);assert.equal(res.body.deliveryAuthorized,false);
 assert.equal(res.body.conversationMemory,'saved');
 assert.equal(stored.length,3);
 assert.ok(stored.every(item=>item.tenantId===77&&item.customerId==='crm-customer-1'&&item.conversationId==='conversation-1'));
});

test('conversation history is owner-only and requires a verified conversation store',async()=>{
 let crmReads=0,historyReads=0;
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,tenantId:7,conversationStore:{enabled:false,history:async()=>{historyReads++;return[];}}}),loadCustomerContext:()=>{crmReads++;return{customerId:'cust-1'};},env:{}});
 const res=makeRes();
 await h.conversationHistory({user:{id:'owner-1',role:'owner'},query:{customerId:'cust-1',conversationId:'conv-1'}},res);
 assert.equal(res.statusCode,503);assert.equal(res.body.error,'VERIFIED_CONVERSATION_STORE_REQUIRED');
 assert.equal(res.headers['Cache-Control'],'no-store');
 assert.equal(crmReads,0);assert.equal(historyReads,0);
});
test('conversation history returns only the CRM-verified customer conversation in chronological order',async()=>{
 let requestedScope=null;
 const history=[{role:'user',content:'Hello',createdAt:'2026-12-27T12:00:00.000Z'},{role:'assistant',content:'How can I help?',createdAt:'2026-12-27T12:00:01.000Z'}];
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,tenantId:77,conversationStore:{enabled:true,history:async(input)=>{requestedScope=input;return history;}}}),loadCustomerContext:(req,id)=>({customerId:id,businessName:'Miami Roofing Co'}),env:{}});
 const res=makeRes();
 await h.conversationHistory({user:{id:'owner-1',role:'owner'},tenantId:999,query:{customerId:'cust-1',conversationId:'conv-1',limit:'30'}},res);
 assert.equal(res.statusCode,200);assert.equal(res.body.messages.length,2);
 assert.equal(requestedScope.tenantId,77);assert.equal(requestedScope.customerId,'cust-1');assert.equal(requestedScope.conversationId,'conv-1');
 assert.equal(requestedScope.actor.role,'owner');
});

test('conversation history refuses a customer ID that does not match the canonical CRM record',async()=>{
 let historyReads=0;
 const h=createHandlers({getRuntimeContext:()=>({readOnly:false,writerLeaseReady:true,tenantId:7,conversationStore:{enabled:true,history:async()=>{historyReads++;return[];}}}),loadCustomerContext:()=>({customerId:'different-customer'}),env:{}});
 const res=makeRes();
 await h.conversationHistory({user:{id:'owner-1',role:'owner'},query:{customerId:'requested-customer',conversationId:'conv-1'}},res);
 assert.equal(res.statusCode,404);assert.equal(res.body.error,'VERIFIED_CRM_CUSTOMER_NOT_FOUND');assert.equal(historyReads,0);
});
