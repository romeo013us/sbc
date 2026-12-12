'use strict';
// Candidate source evidence is separate from a staged artifact and live host proof.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync,execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const suites=[
 'test/sbc-lifecycle-automation.test.cjs','test/sbc-review-follow-through.test.cjs','test/sbc-native-operations.test.cjs',
 'test/sbc-messaging-outbox-v1.test.cjs','test/sbc-autonomy-recovery-receipts.test.cjs',
 'test/sbc-outbox-owner-policy.test.cjs','test/sbc-billing-deadlock-recovery.test.cjs',
 'test/sbc-crm-phone-recovery.test.cjs','test/sbc-crm-phone-repair-queue.test.cjs','test/sbc-phone-research-handoffs.test.cjs','test/sbc-backup-integrity.test.cjs','test/sbc-scheduled-backup.test.cjs','test/sbc-backup-offsite.test.cjs',
 'test/sbc-workstation-call-recovery.test.cjs','test/sbc-workstation-watchdog.test.cjs',
 'test/sbc-autonomy-runtime.test.cjs','test/sbc-enterprise-watchdog.test.cjs','test/sbc-connected-journey.test.cjs','test/sbc-officebox-sync-audit.test.cjs','test/sbc-officebox-sync-checkpoint.test.cjs',
 'test/sbc-square-webhook-receipt.test.cjs','test/sbc-automation-scorecard.test.cjs'
];
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const versionAt=base=>{
 const v=fs.readFileSync(path.join(base,'VERSION'),'utf8').trim(),pkg=JSON.parse(fs.readFileSync(path.join(base,'package.json'),'utf8'));
 if(!/^66\.\d+\.\d+$/.test(v)||v!==pkg.version)throw Error('V66_VERSION_MISMATCH');
 return v;
};
async function run(){
 const [mode,...args]=process.argv.slice(2);
 if(mode==='--artifact'){
  const [dir,source,origin,...extra]=args;if(!dir||!source||extra.length)throw Error('ARTIFACT_ROOT_AND_INDEPENDENT_SOURCE_PIN_REQUIRED');
  const base=path.resolve(dir),version=versionAt(base),verify=require('./verify-release-sync.cjs');
  const result=origin?await verify.verifyHost(base,source,origin):verify.verifyReleaseSync(base,source);
  console.log(JSON.stringify({version,...result,productionCertified:false},null,2));return;
 }
 if(mode!=='--source'||args.length!==1)throw Error('Usage: --source OUTPUT_JSON or --artifact ROOT SOURCE_SHA [APPROVED_ORIGIN]');
 const version=versionAt(root),testedSourceCommit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 if(!/^[a-f0-9]{40}$/.test(testedSourceCommit))throw Error('SOURCE_IDENTITY_UNAVAILABLE');
 const receipt=JSON.parse(fs.readFileSync(path.join(root,'SBC-DEPLOY-RECEIPT.json'),'utf8'));
 const receiptMatches=receipt.sourceCommit===testedSourceCommit&&receipt.artifactSha256===sha(fs.readFileSync(path.join(root,'server.js')));
 const checks=[];
 for(const suite of suites){
  if(!fs.existsSync(path.join(root,suite)))throw Error('REQUIRED_TEST_MISSING: '+suite);
  const r=spawnSync(process.execPath,['--test',suite],{cwd:root,stdio:'inherit',timeout:180000});
  checks.push({suite,ok:r.status===0&&!r.error,sourceSha256:sha(fs.readFileSync(path.join(root,suite)))});
 }
 const report={schema:1,version,testedSourceCommit,ok:checks.every(x=>x.ok),kind:'P0_SOURCE_CANDIDATE',sourceReceiptMatches:receiptMatches,artifactVerification:'SEPARATE_REQUIRED',liveProviderVerified:false,productionCertified:false,score:null,checks};
 const dest=path.resolve(args[0]);if(dest===path.join(root,'SBC-DEPLOY-RECEIPT.json')||dest===path.join(root,'SBC-STAGED-INVENTORY.json'))throw Error('PROTECTED_OUTPUT');
 fs.mkdirSync(path.dirname(dest),{recursive:true});const bytes=JSON.stringify(report,null,2)+'\n';fs.writeFileSync(dest,bytes);
 console.log('SBC P0 source gate: '+checks.filter(x=>x.ok).length+'/'+checks.length+' suites; report sha256='+sha(bytes));
 if(!report.ok)process.exitCode=1;
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
