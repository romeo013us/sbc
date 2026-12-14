'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createTransport}=require('../sbc-social-command-transport-v1.cjs');
const {selectMedia}=require('../sbc-social-command-media-v1.cjs');
const {renderWorkstation}=require('../sbc-social-command-workstation-v1.cjs');
const {cutoverPreview}=require('../sbc-social-command-launch-v1.cjs');
const account='1473280249199334',now=Date.parse('2026-12-14T23:30:00Z');
const fixtureValue=require('node:crypto').randomUUID();
const credential=async()=>({account,token:fixtureValue,expiresAt:now+60000,authorized:true,incrementalCost:0});
const req={method:'GET',url:'https://graph.facebook.com/v27.0/'+account+'/published_posts'};
test('transport refuses non-provider hosts, redirects, writes by default and wrong account',async()=>{
 const t=createTransport({credential,now:()=>now,fetchImpl:async()=>assert.fail('unexpected network')});
 for(const r of [{...req,url:'https://example.com/'},{...req,url:'https://graph.facebook.com/v27.0/123/feed'},{...req,method:'POST'}])await assert.rejects(t.request('facebook',r));
});
test('authorized read uses bearer header and rejects redirects',async()=>{
 let options;const t=createTransport({credential,now:()=>now,fetchImpl:async(u,o)=>{options=o;return new Response('{"data":[]}',{status:200});}});
 assert.deepEqual((await t.request('facebook',req)).body,{data:[]});assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer '+fixtureValue);
});
test('expired or paid credentials are rejected before network',async()=>{for(const change of [{expiresAt:now},{incrementalCost:1}]){const t=createTransport({credential:async()=>({...await credential(),...change}),now:()=>now,fetchImpl:async()=>assert.fail('network')});await assert.rejects(t.request('facebook',req));}});
test('approved Office Box image selection excludes stale and private images',()=>{
 const asset={id:'a',url:'https://sbcmia.com/officebox-demo.jpg',sha256:'a'.repeat(64),approved:true,officeBox:true,public:true,privateData:false,contentType:'image/jpeg',bytes:1000,width:1080,height:1350,verifiedAt:now};
 assert.equal(selectMedia({assets:[asset],now,historyComplete:true}).id,'a');
 for(const patch of [{privateData:true},{verifiedAt:now-86400001},{width:100},{approved:false},{url:'https://example.com/a.jpg'}])assert.equal(selectMedia({assets:[{...asset,...patch}],now,historyComplete:true}),null);
 assert.equal(selectMedia({assets:[asset],now,historyComplete:false}),null);
});
test('owner workstation rejects unauthorized render and escapes content',()=>{
 assert.throws(()=>renderWorkstation({ownerAuthorized:false}),/OWNER_REQUIRED/);
 const h=renderWorkstation({ownerAuthorized:true,day:'<script>alert(1)</script>',publication:{},campaign:{},readiness:{blockers:['<bad>']}});
 assert.match(h,/Social Command 360/);assert.match(h,/Unknown/);assert.doesNotMatch(h,/<script>/);assert.match(h,/&lt;bad&gt;/);
});
test('cutover preview cannot activate and missing evidence remains blocked',()=>{const p=cutoverPreview({});assert.equal(p.ready,false);assert.equal(p.execute,false);assert.equal(p.steps.length,6);});
test('Instagram transport cannot inspect arbitrary container or replay publishing',async()=>{
 const account='17841459553160540',base='https://graph.facebook.com/v27.0/'+account;
 let calls=0;const t=createTransport({credential:async()=>({account,token:fixtureValue,authorized:true,incrementalCost:0,expiresAt:now+10000}),now:()=>now,allowWrite:async()=>true,fetchImpl:async(u,o)=>{calls++;return new Response(JSON.stringify(o.method==='GET'?{status_code:'FINISHED'}:u.endsWith('/media')?{id:'123'}:{id:'456'}),{status:200});}});
 await assert.rejects(t.inspectContainer('instagram','123','v27.0'));
 await t.request('instagram',{method:'POST',url:base+'/media',body:{image_url:'https://sbcmia.com/demo.jpg'}});
 await assert.rejects(t.request('instagram',{method:'POST',url:base+'/media_publish',body:{creation_id:'123'}}));
 assert.equal(await t.inspectContainer('instagram','123','v27.0'),'FINISHED');
 await t.request('instagram',{method:'POST',url:base+'/media_publish',body:{creation_id:'123'}});
 await assert.rejects(t.request('instagram',{method:'POST',url:base+'/media_publish',body:{creation_id:'123'}}));
 assert.equal(calls,3);
});
