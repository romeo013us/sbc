'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const guard=require('../enterprise/sbc-ai-conversation-guard-v1.cjs');

const evidence=[
 {id:'offer-price',verified:true,content:'Business Visibility costs $99.'},
 {id:'starter-price',verified:true,content:'Business Starter costs $199.'}
];

test('accepts a natural discovery response without unsupported commercial claims',()=>{
 const result=guard.validateAssistantResponse({text:'What kind of customers are you trying to reach, and where do you serve?',language:'en',evidence});
 assert.equal(result.accepted,true);
 assert.equal(result.reason,null);
 assert.match(result.text,/what kind/i);
});

test('rejects a price claim that is not present in verified evidence',()=>{
 const result=guard.validateAssistantResponse({text:'Our complete website package is only $499 today.',language:'en',evidence});
 assert.equal(result.accepted,false);
 assert.equal(result.reason,'unsupported_price_claim');
});

test('accepts a price only when the exact amount appears in verified evidence',()=>{
 const result=guard.validateAssistantResponse({text:'Business Visibility is $99. Would you like to discuss what is included?',language:'en',evidence});
 assert.equal(result.accepted,true);
});

test('rejects guarantees and fabricated urgency even when the model sounds confident',()=>{
 const result=guard.validateAssistantResponse({text:'We guarantee you will double your leads this week. Sign up today before the offer expires.',language:'en',evidence});
 assert.equal(result.accepted,false);
 assert.equal(result.reason,'prohibited_promise_or_urgency');
});

test('rejects empty, oversized and non-text model responses',()=>{
 assert.equal(guard.validateAssistantResponse({text:'',language:'en',evidence}).reason,'invalid_response');
 assert.equal(guard.validateAssistantResponse({text:'x'.repeat(12001),language:'en',evidence}).reason,'invalid_response');
 assert.equal(guard.validateAssistantResponse({text:{bad:true},language:'en',evidence}).reason,'invalid_response');
});

test('returns a localized safe fallback when a model response fails validation',()=>{
 const result=guard.safeFallback('es','unsupported_price_claim');
 assert.equal(result.accepted,false);
 assert.match(result.text,/confirmas?/i);
 assert.equal(result.deliveryAuthorized,false);
});
