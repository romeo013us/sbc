'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {checkRelease}=require('../scripts/sbc-am-release-guardian-v1.cjs');
const sha='a'.repeat(40), other='b'.repeat(40);
const cfg={expectedCommit:sha,previewUrl:'https://preview.example.test/',previewHost:'preview.example.test',publishedUrl:'https://published.example.test/',publishedHost:'published.example.test'};
function transport(observed, status=200){return async(url,opts)=>{assert.equal(new URL(url).pathname,'/healthz');assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');return {status,headers:{get:()=>observed}};};}
test('both exact identities observed, no production certification',async()=>{const r=await checkRelease(cfg,transport(sha));assert.equal(r.status,'MATCH');assert.equal(r.productionCertified,false);assert.equal(r.readOnly,true);});
test('published release stale even when preview matches',async()=>{const r=await checkRelease(cfg,async(url,opts)=>transport(url.includes('published')?other:sha)(url,opts));assert.equal(r.status,'HOLD');assert.equal(r.checks.published,'MISMATCH');});
test('missing identity or unavailable host cannot pass',async()=>{assert.equal((await checkRelease(cfg,transport(null))).status,'HOLD');assert.equal((await checkRelease(cfg,transport(sha,503))).status,'HOLD');assert.equal((await checkRelease(cfg,async()=>{throw Error('network');})).status,'HOLD');});
test('bad configuration makes no requests',async()=>{for(const delta of [{expectedCommit:''},{publishedHost:cfg.previewHost,publishedUrl:cfg.previewUrl},{publishedUrl:'https://evil.example.test/'},{publishedUrl:'https://user:pass@published.example.test/'},{previewUrl:'http://preview.example.test/'},{publishedUrl:'https://published.example.test/api/write'},{publishedUrl:'https://published.example.test/?x=y'}]){let n=0;const r=await checkRelease({...cfg,...delta},async()=>{n++;});assert.equal(r.status,'HOLD');assert.equal(n,0);}});
