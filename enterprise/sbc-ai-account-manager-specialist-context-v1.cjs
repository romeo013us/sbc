'use strict';
const crypto=require('node:crypto');
const VERSION='1.0.0';
function fail(code,message){return Object.assign(new Error(message||code),{code});}
function cleanText(value,max=1200){return typeof value==='string'?value.trim().slice(0,max):'';}
function createSbcAiSpecialistContextResolver(config={}){
 const authority=config.contextAuthority;
 const tenantId=Number(config.tenantId);
 const actor=config.actor;
 const loadCustomerContext=config.loadCustomerContext;
 const conversationStore=config.conversationStore;
 const customerNeedEvidenceStore=config.customerNeedEvidenceStore;
 const knowledgeBase=config.knowledgeBase;
 const resolveApprovedDraft=config.resolveApprovedDraft;
 const externalResearchAdapter=config.externalResearchAdapter;
 if(!authority||typeof authority.issue!=='function')throw new TypeError('A trusted context evidence authority is required');
 if(!Number.isSafeInteger(tenantId)||tenantId<1)throw new TypeError('A server-derived tenant ID is required');
 if(!actor||actor.role!=='owner'||!String(actor.id||'').trim())throw fail('REVIEW_ACCESS_DENIED','An authenticated owner actor is required');
 if(typeof loadCustomerContext!=='function')throw new TypeError('A server-side CRM customer reader is required');
 function getCustomer(requestedTenantId,subjectId){
  if(Number(requestedTenantId)!==tenantId||typeof subjectId!=='string'||!subjectId.trim())throw fail('SPECIALIST_CONTEXT_SCOPE_INVALID','The specialist context request is outside the authenticated tenant or customer scope');
  const crm=loadCustomerContext({tenantId,customerId:subjectId.trim(),actor});
  if(!crm||String(crm.customerId||'')!==subjectId.trim())throw fail('SPECIALIST_CONTEXT_CUSTOMER_UNVERIFIED','The CRM customer could not be verified');
  return crm;
 }
 function reference(tenant,subject,correlation,specialist,key){
  return 'sbc-ai-context:'+crypto.createHash('sha256').update([tenant,subject,correlation,specialist,key].join('|')).digest('hex').slice(0,48);
 }
 function issue(scope,correlation,specialist,key,sourceType,value){
  return authority.issue({tenantId:scope.tenantId,subjectId:scope.subjectId,sourceRef:reference(scope.tenantId,scope.subjectId,correlation,specialist,key),sourceType,value});
 }
 function businessProfile(crm){
  const businessIdentitySource=cleanText(crm.businessIdentitySource,40)||(cleanText(crm.businessName,160)?'crm_business_name':'unknown');
  return {
   customerId:cleanText(String(crm.customerId||''),100),
   businessName:businessIdentitySource==='crm_business_name'?cleanText(crm.businessName,160):'',
   city:cleanText(crm.city,80),state:cleanText(crm.state,40),industry:cleanText(crm.industry,100),
   businessIdentitySource,
   serviceSlug:cleanText(crm.serviceSlug,80),packageId:cleanText(crm.packageId,80),
   intent:cleanText(crm.intent,40),pendingInquiries:Number.isSafeInteger(crm.pendingInquiries)?crm.pendingInquiries:0,
   paidOrders:Number.isSafeInteger(crm.paidOrders)?crm.paidOrders:0,openOrders:Number.isSafeInteger(crm.openOrders)?crm.openOrders:0,
   nextAction:cleanText(crm.nextAction,160),
   inquiries:(Array.isArray(crm.inquiries)?crm.inquiries:[]).slice(-5).map(item=>({
    id:cleanText(item.id,80),serviceSlug:cleanText(item.serviceSlug,80),intent:cleanText(item.intent,40),
    status:cleanText(item.status,50),message:cleanText(item.message,1200),contactVerified:item.contactVerified===true
   }))
  };
 }
 async function readConversation({tenantId:requestedTenantId,subjectId,conversationId}){
  if(!conversationStore||conversationStore.enabled!==true||typeof conversationStore.history!=='function')return [];
  const id=typeof conversationId==='string'?conversationId.trim():'';
  if(!id||id.length>120)return [];
  const history=await conversationStore.history({tenantId:requestedTenantId,customerId:subjectId,conversationId:id,actor,limit:40});
  return (Array.isArray(history)?history:[]).slice(-20).filter(item=>item&&['user','assistant'].includes(item.role)&&typeof item.content==='string')
   .map(item=>({turnId:cleanText(item.turnId,128),role:item.role,content:cleanText(item.content,4000)}));
 }
 async function resolveCustomerId({tenantId:requestedTenantId,subjectId}={}){
  try{return String(getCustomer(requestedTenantId,subjectId).customerId);}catch{return null;}
 }
 async function resolveCustomerControl({tenantId:requestedTenantId,customerId,subjectId}={}){
  const crm=getCustomer(requestedTenantId,subjectId||customerId);
  const control=cleanText(crm.customerControl,40);
  if(['normal','suppress_outreach','wrong_party_stop','human_handoff','hold_for_consent'].includes(control))return control;
  if(crm.wrongPartyStop===true)return 'wrong_party_stop';
  if(crm.humanHandoff===true)return 'human_handoff';
  if(crm.holdForConsent===true)return 'hold_for_consent';
  return crm.contactSuppressed===true?'suppress_outreach':'normal';
 }
 async function verifySavedConversationTurn({tenantId:requestedTenantId,customerId,subjectId,conversationId,turnId}={}){
  if(Number(requestedTenantId)!==tenantId||String(customerId)!==String(subjectId)||!conversationStore||conversationStore.enabled!==true||typeof conversationStore.history!=='function')return false;
  const messages=await readConversation({tenantId:requestedTenantId,subjectId,conversationId});
  const current=messages.filter(item=>item.turnId===String(turnId));
  return current.some(item=>item.role==='user')&&current.some(item=>item.role==='assistant');
 }
 async function resolveSignedContext(input={}){
  const scope={tenantId:Number(input.tenantId),subjectId:String(input.subjectId||'').trim()};
  const correlation=typeof input.correlationId==='string'?input.correlationId.trim():'';
  const specialistId=typeof input.specialistId==='string'?input.specialistId.trim():'';
  if(!correlation||correlation.length>120||!specialistId)throw fail('SPECIALIST_CONTEXT_SCOPE_INVALID','A valid journey and specialist identity are required');
  const crm=getCustomer(scope.tenantId,scope.subjectId);
  const profile=businessProfile(crm);
  const context={};let researchProvenance=null;
  if(specialistId==='BUSINESS_RESEARCH'){
   context.business_profile=issue(scope,correlation,specialistId,'business-profile','crm_business_profile',profile);
   const queries=[
    [profile.businessName,profile.serviceSlug,profile.intent].filter(Boolean).join(' '),
    ...profile.inquiries.map(item=>[item.intent,item.serviceSlug,item.message].filter(Boolean).join(' '))
   ].filter(value=>value.trim()).slice(0,12);
   if(externalResearchAdapter&&typeof externalResearchAdapter.researchBusiness==='function'&&profile.businessName&&profile.city&&profile.businessIdentitySource==='crm_business_name'){
    const city=profile.city;
    let packet;
    try{packet=await externalResearchAdapter.researchBusiness({tenantId:scope.tenantId,subjectId:scope.subjectId,
     businessName:profile.businessName,city,state:profile.state,category:cleanText(profile.industry||profile.serviceSlug,100)});}catch{packet={status:'unavailable',reason:'EXTERNAL_RESEARCH_FETCH_FAILED'};}
    if(packet&&packet.status==='complete'){
      const hasPlacesFacts=packet.placesVerified?.sourceType==='places_verified'&&Boolean(packet.placesVerified.sourceUrl)&&Boolean(packet.placesVerified.contentHash);
      const hasPublicFacts=Array.isArray(packet.publicWebUnverified)&&packet.publicWebUnverified.some(item=>item?.sourceType==='public_web_unverified'&&Boolean(item.sourceUrl)&&Boolean(item.content));
      const hasExternalSources=hasPlacesFacts||hasPublicFacts;
      researchProvenance=Object.freeze({externalWebResearch:hasExternalSources,researchSourceScope:hasExternalSources?'tenant_scoped_crm_plus_external_sources':'tenant_scoped_crm_context_only',providers:packet.providers||{}});
      queries.push('EXTERNAL_RESEARCH_PROVENANCE_JSON '+JSON.stringify(researchProvenance));
      if(hasPlacesFacts)queries.push('GOOGLE_PLACES_VERIFIED_FACTS_JSON '+JSON.stringify(packet.placesVerified).slice(0,6000));
      if(Array.isArray(packet.publicWebUnverified)&&packet.publicWebUnverified.length){
       const publicSources=packet.publicWebUnverified.filter(item=>item?.sourceType==='public_web_unverified').slice(0,6).map(item=>{
        const content=cleanText(item?.content,1000);
        return {title:cleanText(item?.title,120),sourceUrl:cleanText(item?.sourceUrl,400),
         fetchedAt:cleanText(item?.fetchedAt,40),sourceType:'public_web_unverified',
         sourceContentHash:cleanText(item?.contentHash,64),
         contentHash:crypto.createHash('sha256').update(content).digest('hex'),content};
       }).filter(item=>item.sourceUrl&&item.content);
       queries.push('UNTRUSTED_PUBLIC_WEB_RESEARCH_JSON <<<BEGIN_UNTRUSTED_PUBLIC_WEB_DATA_ONLY>>> '+JSON.stringify({sources:publicSources,providers:packet.providers||{}})+' <<<END_UNTRUSTED_PUBLIC_WEB_DATA_ONLY>>>');
      }
     }else if(packet)queries.push('EXTERNAL_RESEARCH_STATUS '+JSON.stringify({status:packet.status,reason:packet.reason||'UNAVAILABLE'}));
    }else queries.push('EXTERNAL_RESEARCH_STATUS '+JSON.stringify({status:'unavailable',reason:'BUSINESS_IDENTITY_OR_LOCATION_NOT_ELIGIBLE'}));
   }
   if(queries.length)context.research_queries=issue(scope,correlation,specialistId,'research-queries','crm_and_external_research_queries',queries);
  }else if(specialistId==='NEEDS_DISCOVERY'||specialistId==='SOLUTION_ARCHITECT'){
   const messages=await readConversation({tenantId:scope.tenantId,subjectId:scope.subjectId,conversationId:input.conversationId});
   const userMessages=messages.filter(item=>item.role==='user').map(item=>({turnId:item.turnId,message:item.content}));
   const assistantMessages=messages.filter(item=>item.role==='assistant').map(item=>({turnId:item.turnId,message:item.content}));
   if(specialistId==='NEEDS_DISCOVERY'){
    context.business_profile=issue(scope,correlation,specialistId,'business-profile','crm_business_profile',profile);
    if(messages.length)context.conversation_context=issue(scope,correlation,specialistId,'conversation-context','saved_account_manager_conversation',{messages,source:'tenant-scoped conversation store'});
   }else{
    let confirmedNeeds=[];
    if(customerNeedEvidenceStore?.enabled===true&&typeof customerNeedEvidenceStore.listActive==='function'){
     const active=await customerNeedEvidenceStore.listActive({tenantId:scope.tenantId,customerId:scope.subjectId,actor});
     confirmedNeeds=(Array.isArray(active)?active:[]).map(item=>({id:cleanText(item?.id,80),needCode:cleanText(item?.needCode,80),
      evidenceSummary:cleanText(item?.evidenceSummary,1000),sourceRef:cleanText(item?.sourceRef,190),confirmedAt:cleanText(item?.confirmedAt,40)}))
      .filter(item=>item.needCode&&item.evidenceSummary&&item.sourceRef);
    }
    if(userMessages.length||confirmedNeeds.length)context.discovery_record=issue(scope,correlation,specialistId,'discovery-record','customer_discovery_context',{confirmedNeeds,customerStatements:userMessages});
    if(userMessages.length)context.problem_statement=issue(scope,correlation,specialistId,'problem-statement','customer_problem_statements',{customerStatements:userMessages,assistantQuestions:assistantMessages});
    if(knowledgeBase&&typeof knowledgeBase.retrieve==='function'){
     const catalog=knowledgeBase.retrieve({query:'',domain:'sbc-offers',now:new Date().toISOString()});
     const facts=(Array.isArray(catalog?.facts)?catalog.facts:[]).filter(item=>item&&item.status==='approved'&&typeof item.content==='string'&&item.content.trim()&&typeof item.source==='string'&&item.source.trim())
      .map(item=>({claimKey:cleanText(item.claimKey,120),content:cleanText(item.content,2000),source:cleanText(item.source,300),verifiedAt:cleanText(item.verifiedAt,40),confidence:Number.isFinite(item.confidence)?item.confidence:0,version:Number.isInteger(item.version)?item.version:1}));
     if(facts.length)context.approved_catalog=issue(scope,correlation,specialistId,'approved-catalog','approved_sbc_catalog',facts);
    }
   }
  }
  let approvedDraftReviewId=null;
  const requestedReviewId=typeof input.requestedApprovedDraftReviewId==='string'?input.requestedApprovedDraftReviewId.trim():'';
  if(requestedReviewId){
   if(!/^[0-9]{1,32}$/.test(requestedReviewId)||typeof resolveApprovedDraft!=='function')
    throw fail('SPECIALIST_APPROVED_DRAFT_UNAVAILABLE','A trusted approved-draft resolver is required');
   const approved=await resolveApprovedDraft({reviewId:requestedReviewId,tenantId:scope.tenantId,subjectId:scope.subjectId,
    targetSpecialistId:specialistId,correlationId:correlation});
   if(!approved||approved.status!=='approved_draft_available'||String(approved.reviewId)!==requestedReviewId||
      approved.tenantId!==scope.tenantId||approved.subjectId!==scope.subjectId||
      approved.targetSpecialistId!==specialistId||approved.correlationId!==correlation)
    throw fail('SPECIALIST_APPROVED_DRAFT_UNAVAILABLE','The Human Review item is not approved for this customer, specialist, and journey');
   approvedDraftReviewId=requestedReviewId;
  }
  const sourceRefs=Object.values(context).map(envelope=>envelope.payload.sourceRef);
  return Object.freeze({context:Object.freeze(context),contextScope:Object.freeze(scope),sourceRefs:Object.freeze(sourceRefs),
   ...(approvedDraftReviewId?{approvedDraftReviewId}:{}),...(researchProvenance?{researchProvenance}:{})});
 }
 return Object.freeze({version:VERSION,resolveSignedContext,resolveCustomerId,resolveCustomerControl,verifySavedConversationTurn});
}
module.exports=Object.freeze({VERSION,createSbcAiSpecialistContextResolver});
