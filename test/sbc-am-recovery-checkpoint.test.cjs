'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../enterprise/sbc-am-recovery-checkpoint-v1.cjs');
const params={tenant:1,userId:'new-id',ownerId:'owner',key:'day3-restaurant',reference:'Day one written end of shift report',reportedMinutes:332};
test('owner recovery is idempotent and does not create scores, official hours or certification',()=>{const s={attempts:[],progress:[],certifications:[]};const a=R.assign(s,params);assert.equal(R.assign(s,params),a);assert.equal(s.amRecoveryCheckpoints.length,1);assert.deepEqual(s.attempts,[]);assert.deepEqual(s.progress,[]);assert.deepEqual(s.certifications,[]);assert.equal(R.publicRecord(a).payrollCredit,false);assert.equal(R.get(s,2,'new-id'),null);});
test('rejects unknown stage, invalid minutes and conflicting second assignment',()=>{const s={};assert.throws(()=>R.assign(s,{...params,key:'day4-exam'}),/INVALID/);assert.throws(()=>R.assign(s,{...params,reportedMinutes:-1}),/INVALID/);R.assign(s,params);assert.throws(()=>R.assign(s,{...params,key:'day3-auto'}),/ALREADY_ASSIGNED/);});
test('practice only accepts the assigned employee, tenant and checkpoint',()=>{const s={};R.assign(s,params);const simulator={resumeOrStart:(c,p)=>({personaId:p,result:null})};const ctx={tenant:1,user:{id:'new-id',role:'account_manager'}};const input={key:'day3-restaurant',action:'start'};assert.throws(()=>R.practice(s,{...ctx,tenant:2},input,simulator,{}),/DENIED/);assert.throws(()=>R.practice(s,ctx,{...input,key:'day3-auto'},simulator,{}),/DENIED/);assert.throws(()=>R.practice(s,{...ctx,user:{id:'new-id',role:'owner'}},input,simulator,{}),/DENIED/);assert.equal(R.practice(s,ctx,input,simulator,{'day3-restaurant':'budget-restaurant'}).simulation.personaId,'budget-restaurant');});
test('actual simulation result remains separate from official evidence',()=>{const s={attempts:[],progress:[],certifications:[],amGuidedPracticum:[]};R.assign(s,params);const ctx={tenant:1,user:{id:'new-id',role:'account_manager'}};const input={key:'day3-restaurant',action:'act'};const sim={act:c=>{c.s.amGuidedKimSessions=[{id:'isolated'}];return {personaId:'budget-restaurant',result:{score:90,passed:true}};}};const result=R.practice(s,ctx,input,sim,{'day3-restaurant':'budget-restaurant'});assert.equal(result.result.score,90);assert.equal(result.result.certificationCredit,false);assert.deepEqual(s.amGuidedPracticum,[]);assert.deepEqual(s.attempts,[]);assert.deepEqual(s.certifications,[]);assert.throws(()=>R.practice(s,ctx,input,sim,{'day3-restaurant':'budget-restaurant'}),/COMPLETE/);});

const B=require('../enterprise/sbc-am-training-budget-v1.cjs');
test('documented pre-recovery training remains separate from the official clock and cannot overlap restored entries',()=>{
 const db={settings:{v9:{timeEntries:[{id:'new',userId:'am',mode:'training',clockIn:'2026-12-08T19:00:00.000Z'}]}}};
 const s={amTrainingWindows:[]};B.start(s,db,'am','2026-12-08T19:00:00.000Z');
 const input={ownerId:'owner',minutes:341,closedShifts:1,cutoff:'2026-12-08T17:52:00.000Z',reference:'Owner-reviewed pre-recovery screenshot and training report'};
 const before=JSON.stringify(db);const record=B.recordHistorical(s,db,'am',input);
 assert.equal(B.recordHistorical(s,db,'am',input),record);
 const at=Date.parse('2026-12-08T19:14:00.000Z'),v=B.asOf(s,db,'am',at);
 assert.equal(v.trainingMinutes,14);assert.equal(v.closedShifts,0);assert.equal(v.reconciledTrainingMinutes,355);assert.equal(v.reconciledClosedShifts,1);assert.equal(v.historicalTraining.payrollCredit,false);assert.equal(JSON.stringify(db),before);
 assert.throws(()=>B.recordHistorical(s,db,'am',{...input,minutes:342}),/ALREADY_RECORDED/);
 db.settings.v9.timeEntries.push({id:'old',userId:'am',mode:'training',clockIn:'2026-12-07T15:00:00.000Z',clockOut:'2026-12-07T20:41:00.000Z'});
 const overlap=B.asOf(s,db,'am',at);assert.equal(overlap.historicalTraining.overlapReview,true);assert.equal(overlap.reconciledTrainingMinutes,14);
});
test('historical evidence rejects overlap, absent window and invalid bounds',()=>{
 const db={settings:{v9:{timeEntries:[{id:'new',userId:'am',mode:'training',clockIn:'2026-12-08T19:00:00.000Z'}]}}};
 const s={amTrainingWindows:[]},p={ownerId:'owner',minutes:341,closedShifts:1,cutoff:'2026-12-08T19:00:00.000Z',reference:'Owner reviewed screenshot and training report'};
 assert.throws(()=>B.recordHistorical(s,db,'am',p),/WINDOW_MISSING/);B.start(s,db,'am');
 assert.throws(()=>B.recordHistorical(s,db,'am',p),/OVERLAP/);
 assert.throws(()=>B.recordHistorical(s,db,'am',{...p,minutes:1441}),/INVALID/);
});
