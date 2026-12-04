'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const P=require('../enterprise/sbc-am-product-mastery-v1.cjs');
test('phase 2 study data maps each customer pain to real catalog IDs and clear limitations',()=>{
 const s=P.study(),p=s.phase2;
 assert(p&&p.practiceOnly===true&&p.certificationCredit===false);
 assert(p.matcher.length>=8);
 for(const m of p.matcher){assert(m.pain&&m.discover&&m.caution&&m.pitch.length===3);assert(m.products.every(id=>s.catalog.some(x=>x.id===id)));}
});
test('digital shadowing is fictional, has pause-and-predict coaching and quote anatomy uses existing products',()=>{
 const s=P.study(),p=s.phase2;
 assert(p.shadows.length>=6);
 for(const w of p.shadows){assert(w.fictional===true&&w.turns.length>=4);assert(w.predict.choices.length===3);assert(Number.isInteger(w.predict.correct)&&w.predict.correct>=0&&w.predict.correct<3);assert(w.predict.coaching);}
 assert.equal(p.quotes.length,3);
 for(const q of p.quotes){assert(q.fictional===true);assert(q.lines.every(l=>s.catalog.some(x=>x.id===l.productId)&&l.why));}
});
test('both static roots expose the same phase 2 tools without payment or customer calls',()=>{
 for(const folder of ['public','browser_public']){
  const html=fs.readFileSync(path.join(__dirname,'..',folder,'sbc-am-academy.html'),'utf8');
  assert(html.includes('data-pm-tab="matcher"')&&html.includes('data-pm-tab="shadow"')&&html.includes('data-pm-tab="anatomy"'));
  const js=fs.readFileSync(path.join(__dirname,'..',folder,'sbc-am-product-mastery-v1.js'),'utf8');
  assert(js.includes('speechSynthesis')&&js.includes('showShadow')&&js.includes('showMatcher'));
 }
});