'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {recommendSbcSolutions}=require('../enterprise/sbc-ai-solution-fit-v1.cjs');

test('requires confirmed discovery before recommending an offer',()=>{
 const result=recommendSbcSolutions({confirmedNeeds:[]});
 assert.equal(result.status,'needs_discovery');
 assert.equal(result.recommendations.length,0);
});
test('maps a confirmed simple website need to the current Starter offer',()=>{
 const result=recommendSbcSolutions({confirmedNeeds:['single_page_web_presence']});
 assert.equal(result.status,'candidate_matches_found');
 assert.equal(result.recommendations[0].offerId,'starter');
 assert.equal(result.recommendations[0].price,199);
 assert.equal(result.recommendations[0].checkoutAction,'review');
});
test('maps multi-page needs to Business Custom without inventing extras',()=>{
 const result=recommendSbcSolutions({confirmedNeeds:['multi_page_web_presence']});
 assert.equal(result.recommendations[0].offerId,'website-custom');
 assert.equal(result.recommendations[0].price,499);
 assert.ok(result.recommendations[0].features.includes('100 matching business cards'));
});
test('maps visibility and social setup to the current Business Visibility offer',()=>{
 const result=recommendSbcSolutions({confirmedNeeds:['google_business_profile_visibility']});
 assert.equal(result.recommendations[0].offerId,'quickstart');
 assert.equal(result.recommendations[0].price,99);
 assert.match(result.recommendations[0].description,/without a website/i);
});
test('keeps custom platform needs quote-only',()=>{
 const result=recommendSbcSolutions({confirmedNeeds:['custom_workflow_or_integration']});
 assert.equal(result.recommendations[0].offerId,'custom-platform');
 assert.equal(result.recommendations[0].price,null);
 assert.equal(result.recommendations[0].checkoutAction,'quote');
});
test('does not infer a solution from industry alone',()=>{
 const result=recommendSbcSolutions({industryId:'restaurant',confirmedNeeds:[]});
 assert.equal(result.status,'needs_discovery');
 assert.equal(result.recommendations.length,0);
});
test('asks for clarification when incompatible website scopes are both selected',()=>{
 const result=recommendSbcSolutions({confirmedNeeds:['single_page_web_presence','multi_page_web_presence']});
 assert.equal(result.status,'needs_clarification');
 assert.equal(result.recommendations.length,0);
});
test('rejects unknown need codes rather than guessing a package',()=>{
 const result=recommendSbcSolutions({confirmedNeeds:['guaranteed_google_rankings']});
 assert.equal(result.status,'manual_review');
 assert.equal(result.recommendations.length,0);
});
test('does not represent a candidate match as checkout authorization or guaranteed outcome',()=>{
 const result=recommendSbcSolutions({confirmedNeeds:['single_page_web_presence']});
 assert.equal(result.recommendations[0].checkoutAuthorized,false);
 assert.equal(result.recommendations[0].guaranteedOutcome,false);
});
