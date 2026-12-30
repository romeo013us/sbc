'use strict';

const solutionFit = require('./sbc-ai-solution-fit-v1.cjs');

const VERSION = '1.0.0';
const MAX_TEXT = 1200;
const MAX_ITEMS = 12;
const CONFIDENCE = new Set(['low', 'medium', 'high']);
const STATUSES = new Set(['ready_for_human_review', 'needs_discovery', 'needs_clarification', 'manual_review']);

function text(value, field, max = MAX_TEXT) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw Object.assign(new TypeError(field + ' must be a non-empty string of at most ' + max + ' characters'), { code: 'AI_RECOMMENDATION_INVALID' });
  }
  return value.trim();
}
function list(value, field, max = MAX_ITEMS) {
  if (!Array.isArray(value) || value.length > max) throw Object.assign(new TypeError(field + ' must be an array of at most ' + max + ' items'), { code: 'AI_RECOMMENDATION_INVALID' });
  return value;
}
function cleanEvidence(evidence) {
  if (!Array.isArray(evidence)) throw Object.assign(new TypeError('verified evidence array is required'), { code: 'AI_EVIDENCE_REQUIRED' });
  const ids = new Set();
  return evidence.map((item, index) => {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id.trim() || ids.has(item.id)) {
      throw Object.assign(new TypeError('evidence items require unique stable IDs'), { code: 'AI_EVIDENCE_INVALID' });
    }
    ids.add(item.id);
    const confirmedNeedCodes = Array.isArray(item.confirmedNeedCodes) ? item.confirmedNeedCodes.map(code => text(code, 'evidence.confirmedNeedCodes', 80)) : [];
    return Object.freeze({ id: item.id, kind: text(item.kind || 'verified_fact', 'evidence.kind', 80), summary: text(item.summary, 'evidence.summary', 500), source: text(item.source, 'evidence.source', 500), observedAt: item.observedAt || null, verified: item.verified === true, confirmedNeedCodes: Object.freeze(confirmedNeedCodes) });
  });
}
function validateRecommendation({ candidate, evidence, confirmedNeeds = [], knowledgeBase, now } = {}) {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) throw Object.assign(new TypeError('structured recommendation candidate is required'), { code: 'AI_RECOMMENDATION_INVALID' });
  const verifiedEvidence = cleanEvidence(evidence);
  const evidenceById = new Map(verifiedEvidence.map(item => [item.id, item]));
  const refs = list(candidate.evidenceRefs || [], 'evidenceRefs').map(id => {
    if (typeof id !== 'string' || !evidenceById.has(id) || !evidenceById.get(id).verified) throw Object.assign(new Error('recommendation references evidence that is absent or not verified'), { code: 'AI_EVIDENCE_REFERENCE_INVALID' });
    return id;
  });
  const needs = Array.isArray(confirmedNeeds) ? confirmedNeeds : [];
  if (!Array.isArray(confirmedNeeds) || needs.some(code => typeof code !== 'string' || !code.trim())) throw Object.assign(new TypeError('confirmedNeeds must be an array of non-empty need codes'), { code: 'AI_CONFIRMED_NEEDS_INVALID' });
  const diagnosis = text(candidate.diagnosis, 'diagnosis');
  const situation = text(candidate.customerSituation, 'customerSituation');
  const missingInformation = list(candidate.missingInformation || [], 'missingInformation').map(v => text(v, 'missingInformation item', 300));
  const risks = list(candidate.risks || [], 'risks').map(v => text(v, 'risk', 300));
  const objections = list(candidate.likelyObjections || [], 'likelyObjections').map(v => text(v, 'likelyObjection', 300));
  const alternatives = list(candidate.alternatives || [], 'alternatives').map(v => text(v, 'alternative', 300));
  const nextStep = text(candidate.suggestedNextStep, 'suggestedNextStep');
  if (!CONFIDENCE.has(candidate.confidence)) throw Object.assign(new TypeError('confidence must be low, medium, or high'), { code: 'AI_RECOMMENDATION_INVALID' });
  if (!STATUSES.has(candidate.status)) throw Object.assign(new TypeError('recommendation status is invalid'), { code: 'AI_RECOMMENDATION_INVALID' });
  if (candidate.status === 'ready_for_human_review' && (!refs.length || missingInformation.length)) {
    throw Object.assign(new Error('a review-ready recommendation needs verified evidence and no unresolved required information'), { code: 'AI_RECOMMENDATION_INCOMPLETE' });
  }
  for (const needCode of needs) {
    const supportedByEvidence = refs.some(id => evidenceById.get(id).confirmedNeedCodes.includes(needCode));
    if (!supportedByEvidence) throw Object.assign(new Error('each confirmed need must be backed by referenced, verified customer-confirmation evidence'), { code: 'AI_CONFIRMED_NEED_EVIDENCE_REQUIRED' });
  }
  const fit = solutionFit.recommendSbcSolutions({ confirmedNeeds });
  const allowedOffers = new Map((fit.recommendations || []).map(item => [item.offerId, item]));
  const options = list(candidate.options || [], 'options').map(option => {
    if (!option || typeof option !== 'object' || !allowedOffers.has(option.offerId)) {
      throw Object.assign(new Error('model suggested an offer that is not supported by confirmed customer needs and the current SBC catalog'), { code: 'AI_OFFER_NOT_SUPPORTED' });
    }
    const approved = allowedOffers.get(option.offerId);
    return Object.freeze({
      offerId: approved.offerId, name: approved.name, price: approved.price,
      checkoutAction: approved.checkoutAction, fitRationale: text(option.fitRationale, 'fitRationale'),
      checkoutAuthorized: false, guaranteedOutcome: false
    });
  });
  if (fit.status !== 'candidate_matches_found' && options.length) throw Object.assign(new Error('solution-fit engine did not authorize offer candidates'), { code: 'AI_OFFER_NOT_SUPPORTED' });
  const knowledge = [],knowledgeConflicts=[];
  if (knowledgeBase && typeof knowledgeBase.retrieve === 'function') {
    const retrieved = knowledgeBase.retrieve({ query: 'SBC offer price features', domain: 'sbc-offers', now });
    for (const fact of retrieved.facts || []) knowledge.push(Object.freeze({ id: fact.id, claimKey: fact.claimKey, source: fact.source }));
    for (const conflict of retrieved.conflicts || []) {
      if(conflict&&typeof conflict.claimKey==='string'&&typeof conflict.domain==='string')
        knowledgeConflicts.push(Object.freeze({domain:conflict.domain,claimKey:conflict.claimKey,
          factIds:Object.freeze(Array.isArray(conflict.factIds)?conflict.factIds.slice(0,20):[])}));
    }
  }
  const resolvedMissingInformation=[...missingInformation],resolvedRisks=[...risks];
  let finalStatus = fit.status === 'candidate_matches_found' ? candidate.status : fit.status;
  const starterCardConflict=knowledgeConflicts.some(conflict=>conflict.domain==='sbc-offers'&&conflict.claimKey==='sbc-starter-card-inclusion');
  if(starterCardConflict&&options.some(option=>option.offerId==='starter')){
    resolvedMissingInformation.push('Starter business-card inclusion is unresolved between owner-approved policy and package-renewals code; do not promise cards until the owner resolves the conflict.');
    resolvedRisks.push('Do not promise or include printed business cards in Starter until the source conflict is reconciled.');
    finalStatus='manual_review';
  }
  return Object.freeze({
    version: VERSION, status: finalStatus,
    customerSituation: situation, diagnosis, evidence: Object.freeze(refs.map(id => evidenceById.get(id))),
    options: Object.freeze(options), alternatives: Object.freeze(alternatives),
    likelyObjections: Object.freeze(objections), risks: Object.freeze(resolvedRisks),
    missingInformation: Object.freeze([...new Set(resolvedMissingInformation)]), confidence: candidate.confidence,
    suggestedNextStep: nextStep, knowledgeSources: Object.freeze(knowledge),knowledgeConflicts:Object.freeze(knowledgeConflicts),
    reviewRequired: true, executionEnabled: false, externalActionsAuthorized: false,
    customerContactAuthorized: false, checkoutAuthorized: false,
    policy: 'Model output is an untrusted draft. Only verified evidence and the current SBC offer matcher establish facts and offer eligibility. Human review is required.'
  });
}

module.exports = Object.freeze({ VERSION, validateRecommendation });
