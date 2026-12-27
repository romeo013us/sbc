'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {getIndustryPlaybook,listIndustryIds}=require('../enterprise/sbc-ai-industry-playbooks-v1.cjs');

test('provides structured discovery playbooks for priority SMB verticals',()=>{
 const ids=listIndustryIds();
 for(const id of ['construction','restaurant','barber-salon','cleaning','real-estate']) assert.ok(ids.includes(id));
});
test('labels operational pain points as hypotheses to validate, not facts',()=>{
 const playbook=getIndustryPlaybook('construction');
 assert.ok(playbook.painHypotheses.length>0);
 assert.ok(playbook.painHypotheses.every(item=>item.status==='hypothesis_requires_confirmation'));
});
test('includes discovery questions in English and Spanish',()=>{
 const playbook=getIndustryPlaybook('restaurant');
 assert.ok(playbook.discoveryQuestions.en.length>=3);
 assert.ok(playbook.discoveryQuestions.es.length>=3);
});
test('maps suggested SBC options only to IDs in the current published offer catalog',()=>{
 const playbook=getIndustryPlaybook('cleaning');
 const allowed=new Set(['starter','website-custom','quickstart','website-advanced','website-growth','custom-platform']);
 assert.ok(playbook.solutionCandidates.every(item=>allowed.has(item.offerId)));
});
test('does not promise a sale, customer count, ranking, revenue or marketing result',()=>{
 for(const id of listIndustryIds()){
  const text=JSON.stringify(getIndustryPlaybook(id));
  assert.doesNotMatch(text,/guarantee|guaranteed|rank #1|double revenue|100 new customers/i);
 }
});
test('returns null for unknown industries and rejects malformed lookup input',()=>{
 assert.equal(getIndustryPlaybook('unknown-vertical'),null);
 assert.throws(()=>getIndustryPlaybook(''),/industry id/i);
});
