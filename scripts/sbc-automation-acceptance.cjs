'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {targets,targetAverage}=require('../enterprise/sbc-automation-scorecard.cjs');
const required=['ui-and-money','auth-and-tenant','writer-and-recovery','financial-vault-mysql','recovery-snapshot-mysql','security-and-package'];
const dependencies={
 'Deterministic automation':[0,3], 'Revenue protection':[0,3], 'Data integrity':[1,3,4],
 'Voice authorization':[1,3], 'Departmental integration':[0,3], 'Financial controls':[0,3],
 'Failure recovery':[2,3,4], 'Security':[1,5], 'Cost efficiency':[0,1], 'Production reliability':[2,4,5]
};
const root=path.join(__dirname,'..');
function catalog(text,workflow,exists=file=>fs.existsSync(path.join(root,file))){
 const divisions=[15,15,20,15,15,20,15,15,15,15,15,25];
 const counts={Candidate:0,Partial:0,Unassessed:0,Deferred:0};
 const byDivision=divisions.map(()=>({Candidate:0,Partial:0,Deferred:0,Unassessed:0}));
 let section=-1,n=0,entries=0;
 for(const line of text.split('\n')){
  if(line.startsWith('### ')){
   if(section>=0&&entries!==divisions[section])throw Error('AUTOMATION_DIVISION_SIZE');
   section++;entries=0;
   if(!line.startsWith('### '+(section+1)+'. '))throw Error('AUTOMATION_DIVISION_ORDER');
  }
  if(!/^\| \d/.test(line))continue;
  const parts=line.split('|').slice(1,-1).map(s=>s.trim());
  const [id,name,state,detail,evidence]=parts;
  if(section<0||parts.length!==5||Number(id)!==++n||!name||!Object.hasOwn(counts,state))throw Error('AUTOMATION_CATALOG_ENTRY');
  entries++;counts[state]++;byDivision[section][state]++;
  if(state==='Candidate'||state==='Partial'){
   const match=evidence.match(/^\[test\]\(\.\.\/((?:scripts|test)\/[a-zA-Z0-9.-]+\.(?:js|cjs))\)$/);
   const file=match?.[1];
   if(!detail||!file||!exists(file)||!workflow.split(/\s+/).includes(file))throw Error('UNBOUND_AUTOMATION_TEST_'+id);
  }else if(evidence!=='—')throw Error('UNSUPPORTED_AUTOMATION_EVIDENCE');
 }
 if(n!==200||section!==11||entries!==divisions[section])throw Error('AUTOMATION_CATALOG_INCOMPLETE');
 const totals=text.split('\n').filter(l=>/^\| .* \| \d+ \| \d+ \| \d+ \| \d+ \| \d+ \|$/.test(l));
 const program=text.split('\n').filter(l=>l.startsWith('| **Program** |'));
 const fields=row=>row.split('|').slice(1,-1).map(v=>v.trim().replace(/\*/g,''));
 const expect=(row,total,c)=>{const parts=fields(row),actual=parts.slice(1).map(Number);return parts.length===6&&JSON.stringify(actual)===JSON.stringify([total,c.Candidate,c.Partial,c.Deferred,c.Unassessed]);};
 if(totals.length!==divisions.length||program.length!==1||!totals.every((row,i)=>expect(row,divisions[i],byDivision[i]))||!expect(program[0],200,counts))throw Error('AUTOMATION_SUMMARY_MISMATCH');
 return counts;
}
function completion(text,workflow,exists){
 const counts=catalog(text,workflow,exists);
 const incomplete=text.split('\n').filter(l=>/^\| \d/.test(l)).map(l=>{
  const [id,name,state]=l.split('|').slice(1,-1).map(v=>v.trim());return {id,name,state};
 }).filter(r=>r.state!=='Candidate');
 return {total:200,fullCandidateCount:counts.Candidate,partialCount:counts.Partial,deferredCount:counts.Deferred,unassessedCount:counts.Unassessed,
  remaining:incomplete.length,incomplete,fullCandidateCoverage:incomplete.length===0,productionCertified:false};
}
function requireComplete(text,workflow,exists){
 const result=completion(text,workflow,exists);
 if(!result.fullCandidateCoverage)throw Error('AUTOMATION_200_INCOMPLETE: '+result.remaining+' requirements lack full candidate implementation');
 return result;
}
function evaluate({source,integrated,checks}){
 for(const value of [source,integrated])if(!/^[a-f0-9]{40}$/.test(value||''))throw Error('INVALID_COMMIT_ID');
 const passed=name=>Object.hasOwn(checks||{},name)&&checks[name]?.result==='success';
 const missing=required.filter(name=>!passed(name));
 const cases=targets.map(({label,target})=>{
  const suites=dependencies[label].map(i=>required[i]);
  return {label,target,suites,passed:suites.length>0&&suites.every(passed)};
 });
 if(cases.length!==10||targetAverage!==9.88)throw Error('INVALID_TARGETS');
 return {source,integrated,cases,missing,ok:!missing.length&&cases.every(c=>c.passed),score:null,productionCertified:false};
}
function render(report,counts){
 return ['## SBC Automation 200 · Candidate checks '+(report.ok?'passed':'blocked'),'',
  'Source '+report.source+' · Tested revision '+report.integrated,'',
  'Target average **9.88 / 10**. Production remains unverified. No score awarded.','',
  '| Category | Target | Candidate suites | Result |','| --- | ---: | --- | --- |',
  ...report.cases.map(r=>'| '+r.label+' | '+r.target.toFixed(1)+' | '+r.suites.join(', ')+' | '+(r.passed?'Passed':'Blocked')+' |'),
  '',Object.entries(counts).map(([k,v])=>k+' '+v).join(' · '),
  '', 'Full candidate scope: '+counts.Candidate+'/200. Remaining: '+(200-counts.Candidate)+'. Partial implementations are not complete; production certification is separate.',
  '','A suite result describes only its linked scope. Remaining workflows and live provider acceptance require independent evidence.',''].join('\n');
}
if(require.main===module){
 const env=process.env;
 const report=evaluate({source:env.SBC_AUTOMATION_SOURCE,integrated:env.GITHUB_SHA,checks:JSON.parse(env.SBC_AUTOMATION_CHECKS||'{}')});
 const read=name=>fs.readFileSync(path.join(root,name),'utf8');
 const doc=read('docs/SBC-Automation-200.md'),workflow=read('.github/workflows/sbc-95-revenue-reliability.yml');
 const counts=catalog(doc,workflow);
 if(process.argv.includes('--require-complete'))requireComplete(doc,workflow);
 const summary=render(report,counts);
 if(env.GITHUB_STEP_SUMMARY)fs.appendFileSync(env.GITHUB_STEP_SUMMARY,summary);
 console.log(summary);
 if(!report.ok)process.exitCode=1;
}
module.exports={catalog,completion,requireComplete,required,evaluate,render};
