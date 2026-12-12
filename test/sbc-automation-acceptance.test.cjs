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
