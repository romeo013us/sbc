'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
test('owner dashboard lazy-loads the human review center exactly once in both HTML mirrors',()=>{
 // #sbc-owner-daily-home is generated dynamically by sbcOwnerDailyMarkup(state)
 // during dashboard rendering; it is not static markup in index.html. The HTML
 // shell only carries its CSS, and the review center mounts into the generated
 // element via MutationObserver / sbc:state-updated once it appears.
 for(const dir of ['public','browser_public']){
  const html=fs.readFileSync(path.join(root,dir,'index.html'),'utf8');
  const app=fs.readFileSync(path.join(root,dir,'app.js'),'utf8');
  const review=fs.readFileSync(path.join(root,dir,'sbc-ai-human-review-center-v1.js'),'utf8');
  const tags=[...html.matchAll(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g)].map(m=>m[1]);
  assert.equal(tags.filter(x=>x.split('?')[0]==='/sbc-ai-human-review-center-v1.js').length,0,'human review must not consume startup budget');
  assert.match(html,/id="sbc-lazy-ai-owner-panels"/);
  const loader=fs.readFileSync(path.join(root,dir,'sbc-workstation-loader-v1.js'),'utf8');
  assert.equal(loader.split("'ai-human-review'").length-1,1);
  assert.match(loader,/\/sbc-ai-human-review-center-v1\.js\?v=1\.0\.0/);
  assert.match(html,/#sbc-owner-daily-home\{/);
  assert.doesNotMatch(html,/<section id="sbc-owner-daily-home"/);
  assert.match(app,/<section id="sbc-owner-daily-home" class="section" aria-label="Owner daily workspace">/);
  assert.match(app,/\$\('#content'\)\.innerHTML=sbcOwnerDailyMarkup\(state\)/);
  assert.match(review,/document\.querySelector\('#sbc-owner-daily-home'\)/);
  assert.match(review,/new MutationObserver\(queue\)/);
  assert.match(review,/addEventListener\('sbc:state-updated',queue\)/);
 }
 for(const file of ['index.html','app.js','sbc-ai-human-review-center-v1.js']){
  assert.equal(
   fs.readFileSync(path.join(root,'public',file),'utf8'),
   fs.readFileSync(path.join(root,'browser_public',file),'utf8'),
   file+' mirrors must stay identical'
  );
 }
});
test('review UI is owner-only, uses same-origin authenticated no-store requests, and never executes downstream actions',()=>{
 for(const dir of ['public','browser_public']){
  const source=fs.readFileSync(path.join(root,dir,'sbc-ai-human-review-center-v1.js'),'utf8');
  assert.doesNotThrow(()=>new vm.Script(source),dir+' human review center must parse');
  assert.match(source,/window\.state\?\.me\?\.role!=='owner'/);
  assert.match(source,/credentials:'same-origin'/);
  assert.match(source,/cache:'no-store'/);
  assert.match(source,/approval does not execute calls, payments, checkout, or fulfillment/i);
  assert.match(source,/actionExecuted:false|No downstream action was executed/);
  assert.match(source,/proposedPlan/);
  assert.match(source,/sourceRef/);
  assert.match(source,/needs_information/);
  assert.match(source,/selectedStatus/);
  assert.match(source,/decidedAt/);
  assert.match(source,/decisionNote/);
  assert.match(source,/item.status==='pending'/);
  assert.match(source,/\/api\/ai\/human-review\/automation\/plan/);
  assert.match(source,/\/api\/ai\/human-review\/decision/);
 }
});

test('owner discovery UI confirms only selected needs from server-loaded verified CRM inquiries',()=>{
 for(const dir of ['public','browser_public']){
  const source=fs.readFileSync(path.join(root,dir,'sbc-ai-human-review-center-v1.js'),'utf8');
  assert.match(source,/Verified customer discovery/);
  assert.match(source,/\/api\/ai\/account-manager\/customer-inquiries/);
  assert.match(source,/\/api\/ai\/account-manager\/confirm-customer-needs/);
  assert.match(source,/\/api\/ai\/account-manager\/customer-needs/);
  assert.match(source,/\/api\/ai\/account-manager\/revoke-customer-needs/);
  assert.match(source,/inquiry\.contactVerified!==true/);
  assert.match(source,/needCatalog/);
  assert.match(source,/item\.evidenceSummary/); 
  assert.match(source,/No change was made/);
  assert.match(source,/Revoke confirmation/);
  assert.match(source,/Generate no-cost 30-specialist preview/);
  assert.match(source,/specialist-preview/);
  assert.match(source,/Paid model used: No/);
  assert.match(source,/Generate AI-enriched recommendation/);
  assert.match(source,/approveModelExecution:true/);
  assert.match(source,/100 weekly/);
  assert.match(source,/window\.confirm/);
  assert.match(source,/preferredLanguageSelect/);
  assert.ok(source.includes('/api/ai/account-manager/status'));
  assert.match(source,/AI enrichment locked/);
  assert.match(source,/Español/);
  assert.match(source,/activeNeedsCustomerId!==customerId/);
  assert.match(source,/pendingRecommendationKey\|\|\(pendingRecommendationKey=newId\(\)\)/);
  assert.match(source,/Customer changed\. Reload CRM inquiries/);
  assert.match(source,/previewButton\.disabled=true/);
 }
});
