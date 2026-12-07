'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const C=require('../browser_public/sbc-am-expert-classroom-v1.js');
const W=require('../enterprise/sbc-workforce-performance-v2.cjs');
const read=(root,name)=>fs.readFileSync(path.join(__dirname,'..',root,name),'utf8');
test('every assigned expert clip has a bounded duration and an exact original timestamp fallback',()=>{
 let seen=0;for(let i=1;i<=12;i++){const lesson=C.lesson('am-'+String(i).padStart(2,'0'));for(const clip of lesson.clips){const p=C.playbackPlan(clip);assert.equal(p.durationSeconds,30);assert.equal(p.fullVideoRequired,false);assert.equal(p.watchUrl,'https://www.youtube.com/watch?v='+clip.video+'&t='+clip.start+'s');assert.equal(new URL(p.embedUrl).searchParams.get('end'),String(clip.end));assert.match(p.range,/^\d+:\d{2}–\d+:\d{2}$/);seen++;}}assert.equal(seen,67);
});
test('reject invalid video identifiers, negative bounds, and non-integer end times',()=>{for(const c of [{video:'https://bad',start:0,end:30},{video:'GCChOuvd7Sg',start:-1,end:29},{video:'GCChOuvd7Sg',start:0,end:'30'}])assert.equal(C.playbackPlan(c),null);});
test('new standard launch policy is evidence based and training is not a selling day',()=>{const p=W.SELLING_DAY_POLICY;assert.equal(p.requiredFullDays,10);assert.equal(p.firstFiveTargetCents,50000);assert.equal(p.secondFiveTargetCents,50000);assert.equal(p.retentionMinimumCents,100000);assert.equal(p.automaticPersonnelAction,false);});
test('workforce handbook and both trial displays no longer advertise superseded week-one ramp',()=>{for(const root of ['public','browser_public']){for(const file of ['sbc-workforce-policy-guide-v3.js','sbc-manager-sales-progress-v1.js','sbc-sales-command-v1.js']){const s=read(root,file);assert.doesNotMatch(s,/Week 1: no revenue minimum|Week 1: no sales minimum|First four weeks \$2,250 target|Training-first Standard ramp:/);assert.match(s,/full selling days/i);}}});
test('expert classroom and updated workforce assets remain byte-identical across deployment mirrors',()=>{for(const f of ['sbc-am-expert-classroom-v1.js','sbc-am-academy-v1.js','sbc-academy360-employee-training.js','sbc-workforce-policy-guide-v3.js','sbc-manager-sales-progress-v1.js','sbc-sales-command-v1.js'])assert.equal(read('public',f),read('browser_public',f));});
