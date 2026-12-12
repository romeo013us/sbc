'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const gate=require('../scripts/sbc-automation-acceptance.cjs');
const source='a'.repeat(40),integrated='b'.repeat(40);
const all=()=>Object.fromEntries(gate.required.map(k=>[k,{result:'success'}]));
const doc=fs.readFileSync('docs/SBC-Automation-200.md','utf8');
const workflow=fs.readFileSync('.github/workflows/sbc-95-revenue-reliability.yml','utf8');
test('candidate checks cannot award production certification or any score',()=>{
 const r=gate.evaluate({source,integrated,checks:all()});
 assert.equal(r.ok,true);assert.equal(r.cases.length,10);assert.equal(r.score,null);assert.equal(r.productionCertified,false);
 assert.throws(()=>gate.evaluate({source:'latest',integrated,checks:all()}),/INVALID_COMMIT/);
});
test('a single missing, cancelled, failed or skipped prerequisite blocks acceptance',()=>{
 for(const key of gate.required)for(const result of [undefined,'cancelled','failure','skipped',true]){
  const checks=all();
  if(result===undefined)delete checks[key];else checks[key]={result};
  const r=gate.evaluate({source,integrated,checks});
  assert.equal(r.ok,false);assert.deepEqual(r.missing,[key]);
  assert.ok(r.cases.some(c=>!c.passed));
 }
});
test('all 200 IDs retain their division sizes and every scoped claim links to a CI test',()=>{
 const totals=gate.catalog(doc,workflow);
 assert.equal(Object.values(totals).reduce((a,b)=>a+b,0),200);
 assert.ok(totals.Candidate>0&&totals.Partial>0);
 assert.throws(()=>gate.catalog(doc.replace('| 002 |','| 001 |'),workflow),/CATALOG_ENTRY/);
 assert.throws(()=>gate.catalog(doc,workflow,()=>false),/UNBOUND/);
 assert.throws(()=>gate.catalog(doc,' '),/UNBOUND/);
 assert.throws(()=>gate.catalog(doc.replace(/\| 200 .*/,''),workflow),/INCOMPLETE/);
});

test('completion reports exact unfinished IDs and never equates partial coverage with completion',()=>{
 const progress=gate.completion(doc,workflow);
 assert.equal(progress.total,200);
 assert.equal(progress.fullCandidateCount,gate.catalog(doc,workflow).Candidate);
 assert.equal(progress.remaining,200-progress.fullCandidateCount);
 assert.equal(progress.incomplete.length,progress.remaining);
 assert.ok(progress.incomplete.some(x=>x.state==='Partial'));
 assert.ok(progress.incomplete.some(x=>x.state==='Deferred'));
 assert.equal(progress.fullCandidateCoverage,false);
 assert.equal(progress.productionCertified,false);
 assert.throws(()=>gate.requireComplete(doc,workflow),/AUTOMATION_200_INCOMPLETE/);
});
test('parallel release merges cannot silently misstate division or program totals',()=>{
 const line=doc.split('\n').find(l=>l.startsWith('| **Program** |'));
 const cells=line.split('|');cells[3]=' 200 ';const tampered=doc.replace(line,cells.join('|'));
 assert.throws(()=>gate.catalog(tampered,workflow),/AUTOMATION_SUMMARY_MISMATCH/);
 const division=doc.split('\n').find(l=>l.startsWith('| Lead Intake & CRM Routing |'));
 const fields=division.split('|');fields[3]=' 15 ';
 assert.throws(()=>gate.catalog(doc.replace(division,fields.join('|')),workflow),/AUTOMATION_SUMMARY_MISMATCH/);
});
