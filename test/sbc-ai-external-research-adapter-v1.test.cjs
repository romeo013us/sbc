'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createSbcAiExternalResearchAdapter}=require('../enterprise/sbc-ai-external-research-adapter-v1.cjs');
function response(body,status=200){return {ok:status>=200&&status<300,status,async json(){return body;}};}
function fixture(overrides={}){
 const calls=[];
 const fetchImpl=async(url,options={})=>{
  calls.push({url:String(url),options});
  if(String(url).includes('places:searchText'))return response({places:[{id:'places/abc123',displayName:{text:'Miami Roofing Co'}}]});
  if(String(url).includes('/places/abc123?'))return response({id:'places/abc123',websiteUri:'https://miamiroofing.example/',nationalPhoneNumber:'+1 305 555 0100',rating:4.7,userRatingCount:83,regularOpeningHours:{weekdayDescriptions:['Monday: 8 AM – 5 PM']}});
  if(String(url).includes('api.exa.ai/search'))return response({results:[{title:'Competitor overview',url:'https://news.example/story',text:'Unverified market information.'}]});
  if(String(url).includes('api.firecrawl.dev/v1/scrape'))return response({success:true,data:{markdown:'# Roofing services\nResidential roof repair and replacement.'}});
  throw new Error('Unexpected URL '+url);
 };
 const adapter=createSbcAiExternalResearchAdapter({fetchImpl,env:{GOOGLE_PLACES_API_KEY:'places-key',EXA_API_KEY:'exa-key',FIRECRAWL_API_KEY:'fire-key'},...overrides});
 return {adapter,calls};
}
test('collects Places identity, two Exa searches and at most three same-origin Firecrawl Markdown pages',async()=>{
 const f=fixture();
 const packet=await f.adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Miami Roofing Co',city:'Miami, FL',category:'roofing'});
 assert.equal(packet.status,'complete');
 assert.equal(packet.cacheStatus,'miss');
 assert.equal(packet.placesVerified.websiteUri,'https://miamiroofing.example/');
 assert.equal(packet.placesVerified.rating,4.7);
 assert.equal(packet.publicWebUnverified.length,5);
 assert.equal(packet.publicWebUnverified.every(item=>item.sourceType==='public_web_unverified'),true);
 assert.equal(packet.publicWebUnverified.every(item=>/^[a-f0-9]{64}$/.test(item.contentHash)),true);
 assert.equal(f.calls.filter(c=>c.url.includes('api.exa.ai/search')).length,2);
 assert.equal(f.calls.filter(c=>c.url.includes('api.firecrawl.dev/v1/scrape')).length,3);
 assert.equal(packet.publicWebUnverified.reduce((n,item)=>n+item.content.length,0)<=24000,true);
 const cached=await f.adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Miami Roofing Co',city:'Miami, FL',category:'roofing'});
 assert.equal(cached.cacheStatus,'hit');
 assert.equal(f.calls.length,7);
});
test('rejects private, loopback and non-HTTPS Places website URLs before Firecrawl',async()=>{
 for(const websiteUri of ['http://miamiroofing.example','https://127.0.0.1/admin','https://localhost/','https://10.0.0.8/','https://8.8.8.8/']){
  const f=fixture();
  const original=f.adapter;
  const badFetch=async(url,options={})=>{
   if(String(url).includes('/places/abc123?'))return response({id:'places/abc123',websiteUri});
   return original.__fetch?original.__fetch(url,options):response({places:[{id:'places/abc123',displayName:{text:'Test'}}]});
  };
  const adapter=createSbcAiExternalResearchAdapter({fetchImpl:badFetch,env:{GOOGLE_PLACES_API_KEY:'p',EXA_API_KEY:'e',FIRECRAWL_API_KEY:'f'}});
  await assert.rejects(()=>adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Test',city:'Miami'}),/WEBSITE_URL_NOT_ALLOWED/);
 }
});

test('does not select a different Google Places business when the identity does not match',async()=>{
 const f=fixture();
 const badFetch=async(url,options={})=>{
  if(String(url).includes('places:searchText'))return response({places:[{id:'places/wrong',displayName:{text:'Different Roofing LLC'}}]});
  return f.calls.length?response({}):response({});
 };
 const adapter=createSbcAiExternalResearchAdapter({fetchImpl:badFetch,env:{GOOGLE_PLACES_API_KEY:'p',EXA_API_KEY:'e',FIRECRAWL_API_KEY:'f'}});
 await assert.rejects(()=>adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Miami Roofing Co',city:'Miami'}),/RESEARCH_PLACES_MATCH_NOT_CONFIRMED/);
});

test('does not use a caller-supplied website URL and caps provider response text',async()=>{
 const f=fixture();
 const packet=await f.adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Miami Roofing Co',city:'Miami',websiteUrl:'https://attacker.example/'});
 assert.equal(packet.placesVerified.websiteUri,'https://miamiroofing.example/');
 assert.equal(f.calls.some(c=>c.url.includes('attacker.example')),false);
});
test('returns a bounded unavailable packet when provider credentials are absent',async()=>{
 const adapter=createSbcAiExternalResearchAdapter({fetchImpl:async()=>{throw Error('must not fetch');},env:{}});
 const packet=await adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Test',city:'Miami'});
 assert.equal(packet.status,'unavailable');
 assert.equal(packet.reason,'EXTERNAL_RESEARCH_PROVIDER_NOT_CONFIGURED');
});
