'use strict';

const registry=require('./sbc-ai-specialist-registry-v1.cjs');
const VERSION='1.0.0';

function fail(code,message){return Object.assign(new Error(message||code),{code});}
function freezeTree(value){
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){
  for(const child of Object.values(value))freezeTree(child);
  Object.freeze(value);
 }
 return value;
}
function hasDraftContent(value){
 if(value===null||value===undefined)return false;
 if(typeof value==='string')return value.trim().length>0;
 if(typeof value==='number')return Number.isFinite(value);
 if(typeof value==='boolean')return true;
 if(Array.isArray(value))return value.some(hasDraftContent);
 if(typeof value==='object')return Object.values(value).some(hasDraftContent);
 return false;
}
function createSpecialistDraftHandoff({sourceResult,targetSpecialistId,contextScope,correlationId}={}){
 const source=registry.getAgent(sourceResult?.specialistId);
 const target=registry.getAgent(targetSpecialistId);
 if(!sourceResult||!source||sourceResult.state!=='draft_for_human_review'||
    sourceResult.executionEnabled!==false||sourceResult.externalActionsAuthorized!==false||
    !Number.isSafeInteger(sourceResult.tenantId)||sourceResult.tenantId<1||
    typeof sourceResult.subjectId!=='string'||!sourceResult.subjectId.trim()||
    !Array.isArray(sourceResult.sourceRefs)||sourceResult.sourceRefs.length===0||
    sourceResult.sourceRefs.some(ref=>typeof ref!=='string'||!ref.trim())||
    !sourceResult.output||typeof sourceResult.output!=='object'||Array.isArray(sourceResult.output)){
  throw fail('SBC_SPECIALIST_HANDOFF_SOURCE_INVALID','A complete review-only specialist draft with provenance is required.');
 }
 if(!target)throw fail('SBC_SPECIALIST_HANDOFF_TARGET_INVALID','A registered downstream specialist is required.');
 if(!contextScope||contextScope.tenantId!==sourceResult.tenantId||contextScope.subjectId!==sourceResult.subjectId){
  throw fail('SBC_SPECIALIST_HANDOFF_SCOPE_MISMATCH','The source draft and handoff scope must match the same tenant and customer.');
 }
 const correlation=typeof correlationId==='string'?correlationId.trim():'';
 if(!correlation||correlation.length>120||sourceResult.correlationId!==correlation){
  throw fail('SBC_SPECIALIST_HANDOFF_CORRELATION_MISMATCH','The source draft and downstream handoff must share a valid correlation ID.');
 }
 const expected=new Set(source.outputs),actual=Object.keys(sourceResult.output);
 if(actual.length!==expected.size||actual.some(key=>!expected.has(key))||
    source.outputs.some(key=>!hasDraftContent(sourceResult.output[key]))){
  throw fail('SBC_SPECIALIST_HANDOFF_SOURCE_INVALID','The source draft must contain exactly the source specialist declared outputs.');
 }
 let output;
 try{output=JSON.parse(JSON.stringify(sourceResult.output));}
 catch{throw fail('SBC_SPECIALIST_HANDOFF_SOURCE_INVALID','The source draft output must be serializable.');}
 const availableTargetInputs=target.inputs.filter(key=>Object.prototype.hasOwnProperty.call(output,key));
 if(!availableTargetInputs.length)throw fail('SBC_SPECIALIST_HANDOFF_NO_COMPATIBLE_INPUTS','The source specialist has no declared output that matches a declared input of the target specialist.');
 const targetInputDrafts=Object.fromEntries(availableTargetInputs.map(key=>[key,output[key]]));
 const missingTargetInputs=target.inputs.filter(key=>!availableTargetInputs.includes(key));
 const unmappedSourceOutputs=source.outputs.filter(key=>!target.inputs.includes(key));
 const handoff={
  version:VERSION,
  tenantId:sourceResult.tenantId,
  subjectId:sourceResult.subjectId,
  correlationId:correlation,
  sourceSpecialistId:source.id,
  sourceSpecialistVersion:sourceResult.specialistVersion||source.version,
  targetSpecialistId:target.id,
  output,
  targetInputDrafts,
  availableTargetInputs,
  missingTargetInputs,
  unmappedSourceOutputs,
  sourceRefs:[...new Set(sourceResult.sourceRefs)],
  model:sourceResult.model||null,
  usage:sourceResult.usage||null,
  provenance:typeof sourceResult.provenance==='string'?sourceResult.provenance:'Model-generated specialist draft; not independently verified.',
  trustLevel:'unverified_model_draft',
  requiresHumanReview:true,
  executionEnabled:false,
  externalActionsAuthorized:false,
  signedContextEvidence:false,
  contextEvidenceEnvelope:null
 };
 return freezeTree(handoff);
}
module.exports=Object.freeze({VERSION,createSpecialistDraftHandoff});
