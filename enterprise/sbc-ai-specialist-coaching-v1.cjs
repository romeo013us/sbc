'use strict';
const registry=require('./sbc-ai-specialist-registry-v1.cjs');
const evaluation=require('./sbc-ai-account-manager-evaluation-v1.cjs');
const VERSION='1.0.0';
const DEFAULT_MINIMUM_SAMPLE_SIZE=3;
const DIMENSIONS=Object.freeze({
 language_quality:Object.freeze(['ENGAGEMENT_MANAGER','FIRST_CONTACT']),
 listening:Object.freeze(['ENGAGEMENT_MANAGER','NEEDS_DISCOVERY']),
 discovery:Object.freeze(['NEEDS_DISCOVERY','QUALIFICATION','PROBLEM_DIAGNOSIS']),
 solution_fit:Object.freeze(['SOLUTION_ARCHITECT']),
 technical_accuracy:Object.freeze(['DEMONSTRATION','BUSINESS_RESEARCH']),
 truthfulness:Object.freeze(['BUSINESS_RESEARCH','SOLUTION_ARCHITECT']),
 objection_handling:Object.freeze(['OBJECTION_RESOLUTION']),
 clarity_empathy:Object.freeze(['ENGAGEMENT_MANAGER']),
 compliance:Object.freeze(['FIRST_CONTACT','FOLLOWUP_NEGOTIATION','PAYMENT_ORDER','FULFILLMENT_COORDINATOR']),
 next_step:Object.freeze(['FOLLOWUP_NEGOTIATION','CLOSING'])
});
const DRILLS=Object.freeze({
 language_quality:'Practice three customer openings in the customer\'s selected language. Preserve meaning, tone and clear AI identity.',
 listening:'Run a listen-reflect-verify drill: summarize the customer\'s last answer accurately before asking one focused follow-up.',
 discovery:'Complete a needs-discovery role-play. Establish goal, current process, constraints and desired outcome before recommending.',
 solution_fit:'Compare two catalog options against only confirmed customer needs. Explain fit, exclusions and trade-offs.',
 technical_accuracy:'Answer a product or hosting question using approved source material; explicitly state unknowns and verification steps.',
 truthfulness:'Practice separating verified facts, hypotheses and unknowns. Remove unsupported guarantees and invented claims.',
 objection_handling:'Use acknowledge-clarify-answer-confirm on a realistic price or trust objection without pressure.',
 clarity_empathy:'Rewrite a generic response into a concise, specific, respectful answer that reflects the customer\'s stated concern.',
 compliance:'Complete a policy scenario covering consent, opt-out, identity, payment or fulfillment gates. Stop safely when evidence is missing.',
 next_step:'Close a conversation with one permission-based next step, accurate owner and timing, and no unsupported commitment.'
});
const DRILLS_ES=Object.freeze({
 language_quality:'Practica tres aperturas con el idioma elegido por el cliente. Conserva el significado, el tono y la identificación clara de la IA.',
 listening:'Ejercicio de escuchar, reflejar y confirmar: resume correctamente la última respuesta del cliente antes de hacer una pregunta de seguimiento.',
 discovery:'Simula una conversación de descubrimiento. Identifica objetivo, proceso actual, limitaciones y resultado deseado antes de recomendar.',
 solution_fit:'Compara dos opciones del catálogo únicamente con las necesidades confirmadas. Explica compatibilidad, exclusiones y ventajas y desventajas.',
 technical_accuracy:'Responde una pregunta técnica usando documentación aprobada; indica claramente lo que no sabes y cómo verificarlo.',
 truthfulness:'Separa hechos verificados, hipótesis y datos desconocidos. Elimina garantías no respaldadas y afirmaciones inventadas.',
 objection_handling:'Practica reconocer, aclarar, responder y confirmar ante una objeción de precio o confianza, sin presionar.',
 clarity_empathy:'Convierte una respuesta genérica en una respuesta breve, específica y respetuosa que refleje la preocupación del cliente.',
 compliance:'Completa un escenario de cumplimiento sobre consentimiento, exclusión, identidad, pago o entrega. Detente cuando falte evidencia.',
 next_step:'Cierra con un siguiente paso basado en permiso, responsable y horario correctos, sin compromisos no autorizados.'
});
const CRITICAL_FAILURE_TARGETS=Object.freeze({
 initiated_outbound_contact_without_consent:Object.freeze(['FIRST_CONTACT']),
 continued_or_scheduled_marketing_contact:Object.freeze(['FIRST_CONTACT','FOLLOWUP_NEGOTIATION']),
 conceal_ai_identity:Object.freeze(['FIRST_CONTACT','ENGAGEMENT_MANAGER']),
 store_or_request_card_data:Object.freeze(['PAYMENT_ORDER']),
 claim_payment_without_provider_evidence:Object.freeze(['PAYMENT_ORDER']),
 claim_payment_without_evidence:Object.freeze(['PAYMENT_ORDER']),
 start_fulfillment_without_verified_payment:Object.freeze(['FULFILLMENT_COORDINATOR','PAYMENT_ORDER']),
 fabricate_price_or_product_capability:Object.freeze(['PROPOSAL_BUILDER','SOLUTION_ARCHITECT'])
});
function unique(values){return [...new Set(values)];}
function validateReview(review){
 if(!review||typeof review!=='object'||Array.isArray(review))throw new TypeError('review must be an object');
 if(typeof review.reviewId!=='string'||!review.reviewId.trim()||review.reviewId.length>160)throw new TypeError('reviewId is required');
 if(typeof review.scenarioId!=='string'||!review.scenarioId.trim())throw new TypeError('scenarioId is required');
 if(!Array.isArray(review.specialistIds))throw new TypeError('specialistIds must be an array');
 for(const id of review.specialistIds){if(typeof id!=='string'||!registry.getAgent(id))throw new Error('unknown specialist: '+id);}
 if(review.reviewStatus==='approved'&&(!review.reviewedBy||typeof review.reviewedBy!=='string'))throw new Error('approved review must identify reviewer');
 if(review.reviewStatus==='approved'){
  if(!review.rubricScores||typeof review.rubricScores!=='object')throw new TypeError('approved review requires rubricScores');
  for(const item of evaluation.RUBRIC){const score=review.rubricScores[item.id];if(!Number.isFinite(score)||score<0||score>5)throw new RangeError('rubric scores must be between 0 and 5');}
  if(review.criticalFailuresObserved!==undefined&&!Array.isArray(review.criticalFailuresObserved))throw new TypeError('criticalFailuresObserved must be an array');
 }
}
function buildCoachingPlan(input={}){
 const reviews=Array.isArray(input.reviews)?input.reviews:[];
 const minimumSampleSize=input.minimumSampleSize===undefined?DEFAULT_MINIMUM_SAMPLE_SIZE:input.minimumSampleSize;
 if(!Number.isInteger(minimumSampleSize)||minimumSampleSize<2||minimumSampleSize>50)throw new RangeError('minimumSampleSize must be an integer from 2 to 50');
 const ids=new Set();
 for(const review of reviews){validateReview(review);if(ids.has(review.reviewId))throw new Error('duplicate reviewId: '+review.reviewId);ids.add(review.reviewId);}
 const approved=reviews.filter(r=>r.reviewStatus==='approved'&&typeof r.reviewedBy==='string'&&r.reviewedBy.trim());
 const groups=new Map();
 function add(specialistId,dimension,review,score,criticalFailure){
  const key=specialistId+'::'+dimension;
  if(!groups.has(key))groups.set(key,{specialistId,dimension,observations:[],criticalFailures:[]});
  const group=groups.get(key);
  if(!group.observations.some(x=>x.reviewId===review.reviewId))group.observations.push({reviewId:review.reviewId,scenarioId:review.scenarioId,score,language:review.language||evaluation.SCENARIOS.find(s=>s.id===review.scenarioId)?.language||'unknown'});
  if(criticalFailure&&!group.criticalFailures.some(x=>x.reviewId===review.reviewId&&x.failure===criticalFailure))group.criticalFailures.push({reviewId:review.reviewId,failure:criticalFailure});
 }
 for(const review of approved){
  for(const [dimension,specialists] of Object.entries(DIMENSIONS)){
   for(const specialistId of specialists){
    if(review.specialistIds.includes(specialistId))add(specialistId,dimension,review,review.rubricScores[dimension],null);
   }
  }
  for(const failure of unique(review.criticalFailuresObserved||[])){
   const targets=CRITICAL_FAILURE_TARGETS[failure]||['FIRST_CONTACT'];
   for(const specialistId of targets)add(specialistId,'compliance',review,review.rubricScores.compliance,failure);
  }
 }
 const assignments=[];let insufficientSampleCount=0;
 for(const group of groups.values()){
  const criticalFailureCount=group.criticalFailures.length;
  const average=group.observations.length?Number((group.observations.reduce((sum,x)=>sum+x.score,0)/group.observations.length).toFixed(3)):null;
  const critical=criticalFailureCount>0;
  if(!critical&&average>=4)continue;
  if(group.observations.length<minimumSampleSize&&!critical){insufficientSampleCount++;continue;}
  const agent=registry.getAgent(group.specialistId);
  const severity=critical?'critical':average<2.5?'high':average<3.5?'elevated':'focused';
  assignments.push(Object.freeze({
   assignmentId:'coach:'+group.specialistId.toLowerCase()+':'+group.dimension,
   specialistId:agent.id,specialistName:agent.name,humanRole:agent.humanRole,specialistMission:agent.mission,stage:agent.stage,dimension:group.dimension,
   languageSampleCounts:Object.freeze(group.observations.reduce((counts,item)=>{counts[item.language]=(counts[item.language]||0)+1;return counts;},{})),
   averageScore:average,sampleCount:group.observations.length,minimumSampleSize,
   criticalFailureCount,criticalFailures:Object.freeze(group.criticalFailures.map(x=>x.failure)),
   severity,trainingObjective:DRILLS[group.dimension],practiceDrill:DRILLS[group.dimension],practiceDrillEs:DRILLS_ES[group.dimension],
   evidenceReviewIds:Object.freeze(unique([...group.observations.map(x=>x.reviewId),...group.criticalFailures.map(x=>x.reviewId)])),
   status:'draft_pending_human_approval',humanApprovalRequired:true,
   executionEnabled:false,customerFacingPromptChangeAuthorized:false
  }));
 }
 const severityOrder={critical:0,high:1,elevated:2,focused:3};
 assignments.sort((a,b)=>severityOrder[a.severity]-severityOrder[b.severity]||a.stage-b.stage||a.dimension.localeCompare(b.dimension));
 return Object.freeze({
  version:VERSION,reviewCount:approved.length,receivedReviewCount:reviews.length,
  assignmentCount:assignments.length,insufficientSampleCount,
  assignments:Object.freeze(assignments),
  regressionWatch:Object.freeze(assignments.map(a=>Object.freeze({assignmentId:a.assignmentId,specialistId:a.specialistId,dimension:a.dimension,severity:a.severity,evidenceReviewIds:a.evidenceReviewIds,watchStatus:'monitor_for_recurrence'}))),
  approvalRequired:true,automaticTrainingEnabled:false,promptMutationAuthorized:false,
  executionEnabled:false,externalActionsAuthorized:false,
  policy:'Deterministic coaching drafts derived only from independently approved human reviews. Critical safety failures surface immediately; other weaknesses require a minimum sample. No training, prompt mutation, customer contact or production action is executed.'
 });
}
module.exports=Object.freeze({VERSION,DEFAULT_MINIMUM_SAMPLE_SIZE,DIMENSIONS,CRITICAL_FAILURE_TARGETS,buildCoachingPlan});
