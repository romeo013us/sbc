'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const E=require('../enterprise/v56131-public-lead-enrichment');
const H=require('../enterprise/sbc-public-probe-safe.cjs');
test('public address policy blocks private, link-local, multicast and reserved targets',()=>{
 for(const ip of ['127.0.0.1','10.0.0.1','172.16.0.1','192.168.1.1','169.254.169.254','100.64.0.1','192.0.2.1','198.18.0.1','198.51.100.1','203.0.113.1','224.1.1.1','0.0.0.0','::1','::ffff:127.0.0.1'])assert.equal(H.publicIPv4(ip),false,ip);
 assert.equal(H.publicIPv4('93.184.216.34'),true);
});
test('unsafe URL and mixed public/private DNS answers never reach transport',async()=>{
 for(const website of ['http://127.0.0.1','http://2130706433','https://user:pass@example.com','http://example.com:8080','http://metadata.google.internal','http://example.com']){
  const result=await E.probeWebsite(website,{resolve4:async()=>['93.184.216.34','127.0.0.1'],request:async()=>assert.fail('network request')});
  assert.equal(result.reachable,false);
 }
});
test('safe probe pins an approved address and never follows a redirect',async()=>{
 let calls=0;const result=await E.probeWebsite('https://example.com/',{resolve4:async()=>['93.184.216.34'],request:async(u,ip)=>{calls++;assert.equal(ip,'93.184.216.34');assert.equal(u.hostname,'example.com');return {status:302,html:''};}});
 assert.equal(calls,1);assert.equal(result.reachable,false);assert.equal(result.status,'REDIRECT_REVIEW');
});
test('MX indicates domain routing, not mailbox verification; null and failed MX stay distinct',async()=>{
 assert.equal((await H.mailEvidence('x@example.com',{resolveMx:async()=>[{priority:10,exchange:'mx.example.com'}]})).status,'MX_PRESENT');
 assert.equal((await H.mailEvidence('x@example.com',{resolveMx:async()=>[{priority:0,exchange:'.'}]})).status,'NULL_MX');
 assert.equal((await H.mailEvidence('x@example.com',{resolveMx:async()=>{throw Error('private error')}})).status,'DNS_UNVERIFIED');
});
test('area code is only a hint; enrichment never grants calling permission',async()=>{
 const c={id:'a',phone:'+13055550123',email:'x@example.com',website:'https://example.com',doNotCall:true};
 await E.enrichCustomer(c,{resolve4:async()=>['93.184.216.34'],request:async()=>({status:200,html:'<title>Example</title>'}),resolveMx:async()=>[{priority:10,exchange:'mx.example.com'}]});
 assert.equal(c.leadIntelligence.enrichment.mail.status,'MX_PRESENT');assert.equal(c.leadIntelligence.enrichment.timezone.hint,'America/New_York');assert.equal(c.leadIntelligence.enrichment.timezone.verified,false);assert.equal(c.doNotCall,true);assert.equal(c.callingAuthorized,undefined);
});
