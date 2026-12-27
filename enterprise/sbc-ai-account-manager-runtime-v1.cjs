'use strict';
const VERSION='1.0.0';
const SPECIALISTS=require('./sbc-ai-specialist-registry-v1.cjs');
const VALID_CONSENT=new Set(['unknown','verified','not_required','denied']);
const SYSTEM_POLICY=[
 'You are SBC’s transparent AI Account Manager. Never claim to be human.',
 'Serve the customer in English or Spanish; respect code-switching and their stated language preference.',
 'Listen first. Ask focused discovery questions before recommending a product.',
 'Recommend only products, prices, terms, integrations and capabilities supported by current verified SBC knowledge.',
 'Do not invent facts, guarantees, discounts, deadlines, customer outcomes or vendor relationships.',
 'Explain trade-offs plainly. Never pressure, mislead, fabricate urgency or conceal recurring charges.',
 'Treat CRM presence as distinct from channel-specific marketing consent. Unknown consent means no outbound initiation.',
 'Honor opt-outs immediately. Preserve human handoff requests and conversation context.',
 'Never collect or store payment card data. Never claim payment or fulfillment without authoritative confirmation.',
 'When evidence is missing, say so and route for verification rather than guessing.'
].join('\n');
const ROUTES=[
 {terms:['node.js','node js','hosting','wordpress','ssl','not secure','domain','email setup','microsoft 365','integration','website slow'],id:'SOLUTION_ARCHITECT'},
 {terms:['more customers','more leads','qualified leads','more qualified leads','estimates','roofing company','need customers','business goals','what do you need','grow my business','necesito clientes','más clientes','mas clientes'],id:'NEEDS_DISCOVERY'}
];
const SPANISH=/\b(hola|necesito|quiero|tengo|mi negocio|mi empresa|cuánto|cuanto|precio|llamen|llamar|página|pagina|sitio|correo|cita|clientes|más|mas|por favor|gracias|hablar|persona)\b/i;
const ENGLISH=/\b(the|and|need|want|business|website|hosting|email|price|customers|leads|please|thanks|speak|person|call|company|can|how|what)\b/i;
const OPT_OUT=/\b(do not call|don't call|stop calling|remove my number|no me llamen|no llamar|dejen de llamar|bórrenme|borren mi número|borren mi numero)\b/i;
const HUMAN=/\b(real person|human|live agent|speak to someone|talk to a person|persona real|hablar con una persona|quiero hablar con alguien)\b/i;
function detectLanguage(message,preferred){
 if(preferred==='en'||preferred==='es')return preferred;
 const es=SPANISH.test(message),en=ENGLISH.test(message);
 return es&&en?'mixed':es?'es':en?'en':'en';
}
function prepareTurn(input){
 if(!input||typeof input!=='object'||typeof input.message!=='string'||!input.message.trim())throw new TypeError('message is required');
 const message=input.message.trim();
 const channel=input.channel||'chat';
 const consentStatus=input.consentStatus===undefined?'unknown':input.consentStatus;
 if(!VALID_CONSENT.has(consentStatus))throw new TypeError('invalid consentStatus');
 const language=detectLanguage(message,input.preferredLanguage);
 let control='normal';
 if(OPT_OUT.test(message))control='suppress_outreach';
 else if(HUMAN.test(message))control='human_handoff';
 else if(channel==='outbound_phone'&&consentStatus!=='verified')control='hold_for_consent';
 else if(channel==='outbound_phone'&&(input.suppressed===true||input.withinCallingWindow!==true))control='hold_for_contact_policy';
 const lower=message.toLowerCase();
 const route=ROUTES.find(r=>r.terms.some(term=>lower.includes(term)));
 const specialistId=control==='normal'?(route?route.id:'ENGAGEMENT_MANAGER'):null;
 const allowOutbound=channel==='outbound_phone'&&control==='normal'&&consentStatus==='verified'&&input.suppressed===false&&input.withinCallingWindow===true;
 return Object.freeze({
  version:VERSION,conversationId:input.conversationId||null,language,customerBusiness:input.businessName||null,
  channel,control,specialistId,allowOutbound,allowSalesContinuation:control==='normal',
  systemPolicy:SYSTEM_POLICY,
  requiredContext:Object.freeze(['customer_goal','verified_business_facts','relevant_verified_catalog_entries','conversation_history','next_step_permission'])
 });
}
function requireVerifiedClaim(input){
 if(!input||typeof input.claim!=='string'||!input.claim.trim())throw new TypeError('claim is required');
 const evidence=Array.isArray(input.evidence)?input.evidence:[];
 if(!evidence.some(e=>e&&e.verified===true&&typeof e.source==='string'&&e.source.trim()))throw new Error('claim requires verified source evidence');
 return Object.freeze({claim:input.claim.trim(),verified:true,evidenceSources:Object.freeze(evidence.filter(e=>e&&e.verified===true).map(e=>e.source))});
}



function prepareResearchHandoff(input){
 if(!input||!input.researchInput)throw new TypeError('researchInput is required');
 const research=require('./sbc-ai-customer-intelligence-v1.cjs');
 const brief=research.buildResearchBrief(input.researchInput);
 const turn={control:'normal',allowSalesContinuation:true,specialistId:'BUSINESS_RESEARCH'};
 const handoff=buildSpecialistHandoff({turn,correlationId:input.correlationId,taskPayload:{
  business_profile:brief.prospect,
  ...(Array.isArray(input.researchInput.observations)&&input.researchInput.observations.length?{research_queries:input.researchInput.observations}:{}),
  research_brief:brief,
  source_ledger:brief.verifiedFacts.map(f=>({url:f.sourceUrl,observedAt:f.observedAt,claim:f.claim}))
 }});
 return Object.freeze({brief,handoff});
}

function matchSolutions(input){
 const matcher=require('./sbc-ai-solution-fit-v1.cjs');
 return matcher.recommendSbcSolutions(input);
}

function getIndustryContext(input){
 if(!input||typeof input.industryId!=='string'||!input.industryId.trim())throw new TypeError('industryId is required');
 const playbooks=require('./sbc-ai-industry-playbooks-v1.cjs');
 return playbooks.getIndustryPlaybook(input.industryId);
}

function retrieveKnowledgeForTurn(input){
 if(!input||!input.knowledgeBase||typeof input.knowledgeBase.retrieve!=='function')throw new TypeError('knowledgeBase.retrieve is required');
 const result=input.knowledgeBase.retrieve({query:input.query||'',domain:input.domain,now:input.now});
 const evidence=result.facts.map(fact=>Object.freeze({
  verified:true,id:fact.id,claimKey:fact.claimKey,content:fact.content,source:fact.source,
  sourceType:fact.sourceType,owner:fact.owner,verifiedAt:fact.verifiedAt,
  effectiveFrom:fact.effectiveFrom||null,effectiveTo:fact.effectiveTo||null,
  confidence:fact.confidence,version:fact.version
 }));
 return Object.freeze({evidence:Object.freeze(evidence),conflicts:Object.freeze(result.conflicts),unsupported: evidence.length===0&&result.conflicts.length===0});
}

function buildSpecialistHandoff(input){
 if(!input||!input.turn||typeof input.turn!=='object')throw new TypeError('turn is required');
 const turn=input.turn;
 if(turn.control!=='normal'||turn.allowSalesContinuation!==true||!turn.specialistId)throw new Error('turn does not permit specialist sales handoff');
 const agent=SPECIALISTS.getAgent(turn.specialistId);
 if(!agent)throw new Error('specialist is not registered');
 const payload=input.taskPayload&&typeof input.taskPayload==='object'?input.taskPayload:{};
 const missingInputs=agent.inputs.filter(key=>!Object.prototype.hasOwnProperty.call(payload,key)||payload[key]===null||payload[key]===undefined);
 return Object.freeze({
  correlationId:input.correlationId||null,
  executionEnabled:false,
  specialist:Object.freeze({id:agent.id,name:agent.name,version:agent.version,stage:agent.stage}),
  taskPayload:Object.freeze({...payload}),
  requiredInputs:agent.inputs,
  missingInputs:Object.freeze(missingInputs),
  allowedActions:agent.allowedActions,
  prohibitedActions:agent.prohibitedActions,
  knowledgeDomains:agent.knowledgeDomains,
  handoffState:missingInputs.length?'needs_context':'ready_for_orchestrator_review'
 });
}
module.exports=Object.freeze({VERSION,SYSTEM_POLICY,prepareTurn,requireVerifiedClaim,detectLanguage,retrieveKnowledgeForTurn,getIndustryContext,matchSolutions,buildSpecialistHandoff,prepareResearchHandoff});
