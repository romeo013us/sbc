'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const L=require('../enterprise/sbc-am-learn-earn-v1.cjs'),P=require('../enterprise/sbc-am-product-mastery-v1.cjs');
test('learn and earn fits an existing 30-hour week, without extending onboarding',()=>{const s=L.study();assert.equal(s.initialMinutes,1440);assert.equal(s.workday.reduce((a,b)=>a+b.minutes,0),360);assert.equal(s.workday.filter(x=>x.id==='selling')[0].minutes,300);assert.equal(s.newSubscriptionRequired,false);assert.equal(s.certificationCredit,false);assert.equal(s.days.length,20);assert(s.days.every(d=>d.minutes===20&&s.topics.some(t=>t.id===d.topic)));});
test('free provider references are explicit and separate from SBC certification',()=>{const s=L.study();for(const provider of ['GoDaddy','Salesforce','HubSpot','H5P'])assert(s.resources.some(x=>x.provider===provider));assert(s.resources.every(x=>x.url.startsWith('https://')&&x.external===true&&x.credit===false));});
test('diagnostic recommends weak topics, not extra shifts or clearance',()=>{const a=L.recommend({domain:100,pricing:50,discovery:0,retention:100});assert.equal(a[0],'discovery');assert(a.indexOf('pricing')<a.indexOf('domain'));assert.equal(a.length,L.study().topics.length);assert.throws(()=>L.recommend({domain:101}));});
test('content is catalog grounded and practice-only',()=>{const s=P.study().learnEarn;assert(s);assert(s.battlecards.length>=10);assert(s.objections.length>=24);for(const b of s.battlecards)assert(b.products.every(id=>P.CATALOG.some(x=>x.id===id)));for(const t of s.topics){assert(t.quiz.length>=2);for(const q of t.quiz)assert(q.choices.length===3&&q.correct>=0&&q.correct<3&&q.feedback);}});
test('both mirrors have the same Learn and Earn entry',()=>{for(const root of ['public','browser_public']){const html=fs.readFileSync(path.join(__dirname,'..',root,'sbc-am-academy.html'),'utf8');assert(html.includes('data-pm-tab="learnEarn"'));const js=fs.readFileSync(path.join(__dirname,'..',root,'sbc-am-product-mastery-v1.js'),'utf8');assert(js.includes('showLearnEarn'));}});

test('provider-first path includes VistaPrint, original SBC media and collapsed legacy clips',()=>{const s=L.study();assert(s.resources.filter(x=>x.provider==='VistaPrint').length>=4);assert(s.topics.some(x=>x.id==='print'));assert(s.resources.every(x=>Number.isInteger(x.minutes)&&x.minutes>0&&x.minutes<=20));for(const root of ['public','browser_public']){const h=fs.readFileSync(path.join(__dirname,'..',root,'sbc-am-academy.html'),'utf8');assert.match(h,/<button[^>]*id="officialProviderStudy"/);assert.match(h,/<details[^>]*id="legacyExpertArchive"[^>]*>/);assert(!/<details[^>]*id="legacyExpertArchive"[^>]*\bopen\b/.test(h));assert(h.includes('id="academyRecording"'));}});

test('accelerated launch has three six-hour days, complete official module order, and no automatic clearance',()=>{
 const p=P.study().launchPath,G=require('../enterprise/sbc-am-academy-gates-v1.cjs');
 assert.equal(p.days.length,4);assert.equal(p.days.slice(0,3).reduce((n,d)=>n+d.minutes,0),1080);assert.equal(p.days.reduce((n,d)=>n+d.minutes,0),1440);
 assert.deepEqual(p.days.slice(0,3).flatMap(d=>d.modules),G.MODULES);
 assert(p.days.every(d=>d.blocks.reduce((n,b)=>n+b.minutes,0)===d.minutes));
 assert.equal(p.productPassPercent,100);assert.equal(p.otherPassPercent,85);assert.equal(p.ownerCertificationRequired,true);assert.equal(p.certificationCredit,false);
 assert.equal(p.extraSubscriptionRequired,false);assert.equal(p.days[3].conditional,true);assert(p.acceptance.length>=8);
});
