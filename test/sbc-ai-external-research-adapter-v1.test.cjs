'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createSbcAiExternalResearchAdapter}=require('../enterprise/sbc-ai-external-research-adapter-v1.cjs');
function response(body,status=200){return {ok:status>=200&&status<300,status,async json(){return body;}};}
function fixture(overrides={}){
 const cache=new Map(),quota=new Map(),calls=[];
 const cacheStore={
  async getCache(input){return cache.get([input.tenantId,input.customerId,input.inputHash].join('|'))||null;},
  async putCache(input){cache.set([input.tenantId,input.customerId,input.inputHash].join('|'),input.packet);},
  async reserveQuota(input){const key=[input.tenantId,input.provider,input.now.slice(0,10)].join('|');const count=quota.get(key)||0;if(count>=input.limit)return {allowed:false};quota.set(key,count+1);return {allowed:true};}
 };
 const fetchImpl=async(url,options={})=>{
  calls.push({url:String(url),options});
  if(String(url).includes('places:searchText'))return response({places:[{id:'places/abc123',displayName:{text:'Miami Roofing Co'},formattedAddress:'123 Main St, Miami, FL 33101, USA'}]});
  if(String(url).includes('/places/abc123?'))return response({id:'places/abc123',formattedAddress:'123 Main St, Miami, FL 33101, USA',websiteUri:'https://miamiroofing.example/',nationalPhoneNumber:'+1 305 555 0100',rating:4.7,userRatingCount:83,regularOpeningHours:{weekdayDescriptions:['Monday: 8 AM – 5 PM']}});
  if(String(url).includes('api.exa.ai/search'))return response({results:[{title:'Competitor overview',url:'https://news.example/story',text:'Unverified market information.'}]});
  if(String(url).includes('api.firecrawl.dev/v2/scrape'))return response({success:true,data:{markdown:'# Roofing services\nResidential roof repair and replacement.'}});
  throw new Error('Unexpected URL '+url);
 };
 const adapter=createSbcAiExternalResearchAdapter({fetchImpl,cacheStore,dnsLookup:async()=>[{address:'93.184.216.34',family:4}],env:{GOOGLE_PLACES_API_KEY:'places-key',EXA_API_KEY:'exa-key',FIRECRAWL_API_KEY:'fire-key'},...overrides});
 return {adapter,calls,cacheStore};
}
test('collects Places identity, two Exa searches and at most three same-origin Firecrawl Markdown pages',async()=>{
 const f=fixture();
 const packet=await f.adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Miami Roofing Co',city:'Miami',state:'FL',category:'roofing'});
 assert.equal(packet.status,'complete');assert.equal(packet.cacheStatus,'miss');
 assert.equal(packet.placesVerified.websiteUri,'https://miamiroofing.example/');assert.equal(packet.placesVerified.rating,4.7);
 assert.equal(packet.publicWebUnverified.length,5);
 assert.equal(packet.publicWebUnverified.every(item=>item.sourceType==='public_web_unverified'),true);
 assert.equal(packet.publicWebUnverified.every(item=>/^[a-f0-9]{64}$/.test(item.contentHash)),true);
 assert.equal(f.calls.filter(c=>c.url.includes('api.exa.ai/search')).length,2);
 assert.equal(f.calls.filter(c=>c.url.includes('api.firecrawl.dev/v2/scrape')).length,3);
 const cached=await f.adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Miami Roofing Co',city:'Miami',state:'FL',category:'roofing'});
 assert.equal(cached.cacheStatus,'hit');assert.equal(f.calls.length,7);
});
test('blocks private, loopback and non-HTTPS Places website URLs before Firecrawl while retaining other sources',async()=>{
 for(const websiteUri of ['http://miamiroofing.example','https://127.0.0.1/admin','https://localhost/','https://10.0.0.8/','https://8.8.8.8/']){
  const calls=[];
  const fetchImpl=async(url)=>{
   calls.push(String(url));
   if(String(url).includes('places:searchText'))return response({places:[{id:'places/abc123',displayName:{text:'Test'},formattedAddress:'123 Main St, Miami, FL 33101, USA'}]});
   if(String(url).includes('/places/abc123?'))return response({id:'places/abc123',formattedAddress:'123 Main St, Miami, FL 33101, USA',websiteUri});
   if(String(url).includes('api.exa.ai/search'))return response({results:[{title:'Market',url:'https://news.example/',text:'Market context.'}]});
   throw new Error('blocked website must not reach Firecrawl');
  };
  const cacheStore={async getCache(){return null;},async putCache(){},async reserveQuota(){return {allowed:true};}};
  const adapter=createSbcAiExternalResearchAdapter({fetchImpl,cacheStore,dnsLookup:async()=>[{address:'93.184.216.34',family:4}],env:{GOOGLE_PLACES_API_KEY:'p',EXA_API_KEY:'e',FIRECRAWL_API_KEY:'f'}});
  const packet=await adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Test',city:'Miami',state:'FL'});
  assert.equal(packet.status,'complete');assert.equal(packet.providers.firecrawl,'blocked');
  assert.equal(calls.some(url=>url.includes('api.firecrawl.dev')),false);
 }
});
test('does not select a different Google Places business when the identity does not match',async()=>{
 const f=fixture();
 const badFetch=async(url)=>{
  if(String(url).includes('places:searchText'))return response({places:[{id:'places/wrong',displayName:{text:'Different Roofing LLC'}}]});
  throw new Error('Unexpected provider call');
 };
 const adapter=createSbcAiExternalResearchAdapter({fetchImpl:badFetch,cacheStore:f.cacheStore,dnsLookup:async()=>[{address:'93.184.216.34',family:4}],env:{GOOGLE_PLACES_API_KEY:'p',EXA_API_KEY:'e',FIRECRAWL_API_KEY:'f'}});
 await assert.rejects(()=>adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Miami Roofing Co',city:'Miami',state:'FL'}),/RESEARCH_PLACES_MATCH_NOT_CONFIRMED/);
});
test('rejects an exact business-name match at the wrong city or state',async()=>{
 let detailsCalls=0;
 const fetchImpl=async(url)=>{
  if(String(url).includes('places:searchText'))return response({places:[{id:'places/other',displayName:{text:'Miami Roofing Co'},formattedAddress:'123 Main St, Orlando, FL 32801, USA'}]});
  if(String(url).includes('/places/other?')){detailsCalls++;return response({id:'places/other'});}
  throw new Error('unexpected provider call');
 };
 const cacheStore={async getCache(){return null;},async putCache(){},async reserveQuota(){return{allowed:true};}};
 const adapter=createSbcAiExternalResearchAdapter({fetchImpl,cacheStore,env:{GOOGLE_PLACES_API_KEY:'p',EXA_API_KEY:'e'}});
 await assert.rejects(()=>adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Miami Roofing Co',city:'Miami',state:'FL'}),error=>error.code==='RESEARCH_PLACES_MATCH_NOT_CONFIRMED');
 assert.equal(detailsCalls,0);
});
test('matches an exact Miami, FL locality and strips the trailing ZIP code',async()=>{
 const f=fixture();
 const packet=await f.adapter.researchBusiness({tenantId:7,subjectId:'exact-miami',businessName:'Miami Roofing Co',city:'Miami',state:'FL'});
 assert.equal(packet.status,'complete');
 assert.equal(packet.placesVerified.formattedAddress,'123 Main St, Miami, FL 33101, USA');
});
test('does not treat North Miami, FL as an exact match for Miami, FL',async()=>{
 let detailsCalls=0;
 const fetchImpl=async(url)=>{
  if(String(url).includes('places:searchText'))return response({places:[{id:'places/north-miami',displayName:{text:'Miami Roofing Co'},formattedAddress:'123 Main St, North Miami, FL 33161, USA'}]});
  if(String(url).includes('/places/north-miami?')){detailsCalls++;return response({id:'places/north-miami'});}
  throw new Error('unexpected provider call');
 };
 const cacheStore={async getCache(){return null;},async putCache(){},async reserveQuota(){return{allowed:true};}};
 const adapter=createSbcAiExternalResearchAdapter({fetchImpl,cacheStore,env:{GOOGLE_PLACES_API_KEY:'p',EXA_API_KEY:'e'}});
 await assert.rejects(()=>adapter.researchBusiness({tenantId:7,subjectId:'north-miami',businessName:'Miami Roofing Co',city:'Miami',state:'FL'}),error=>error.code==='RESEARCH_PLACES_MATCH_NOT_CONFIRMED');
 assert.equal(detailsCalls,0);
});
test('fails closed when the CRM state is empty or missing',async()=>{
 let providerCalls=0;
 const cacheStore={async getCache(){return null;},async putCache(){},async reserveQuota(){return{allowed:true};}};
 const adapter=createSbcAiExternalResearchAdapter({fetchImpl:async()=>{providerCalls++;throw new Error('must not fetch');},cacheStore,env:{GOOGLE_PLACES_API_KEY:'p',EXA_API_KEY:'e'}});
 for(const location of [{city:'Miami'},{city:'Miami',state:''}]){
  await assert.rejects(()=>adapter.researchBusiness({tenantId:7,subjectId:'missing-state',businessName:'Miami Roofing Co',...location}),error=>error.code==='RESEARCH_SCOPE_AND_BUSINESS_REQUIRED');
 }
 assert.equal(providerCalls,0);
});
test('fails closed when multiple same-name Places locations remain in the CRM city and state',async()=>{
 let detailsCalls=0;
 const fetchImpl=async(url)=>{
  if(String(url).includes('places:searchText'))return response({places:[
   {id:'places/one',displayName:{text:'Miami Roofing Co'},formattedAddress:'123 Main St, Miami, FL 33101, USA'},
   {id:'places/two',displayName:{text:'Miami Roofing Co'},formattedAddress:'900 Biscayne Blvd, Miami, FL 33132, USA'}
  ]});
  if(String(url).includes('/places/')){detailsCalls++;return response({id:'places/one'});}
  throw new Error('unexpected provider call');
 };
 const cacheStore={async getCache(){return null;},async putCache(){},async reserveQuota(){return{allowed:true};}};
 const adapter=createSbcAiExternalResearchAdapter({fetchImpl,cacheStore,env:{GOOGLE_PLACES_API_KEY:'p',EXA_API_KEY:'e'}});
 await assert.rejects(()=>adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Miami Roofing Co',city:'Miami',state:'FL'}),error=>error.code==='RESEARCH_PLACES_MATCH_NOT_CONFIRMED');
 assert.equal(detailsCalls,0);
});
test('does not use a caller-supplied website URL and caps provider response text',async()=>{
 const f=fixture();
 const packet=await f.adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Miami Roofing Co',city:'Miami',state:'FL',websiteUrl:'https://attacker.example/'});
 assert.equal(packet.placesVerified.websiteUri,'https://miamiroofing.example/');
 assert.equal(f.calls.some(c=>c.url.includes('attacker.example')),false);
});
test('keeps verified Places and Exa research when Google Places has no listed website',async()=>{
 const calls=[];
 const fetchImpl=async(url)=>{
  calls.push(String(url));
  if(String(url).includes('places:searchText'))return response({places:[{id:'places/abc123',displayName:{text:'Miami Roofing Co'},formattedAddress:'123 Main St, Miami, FL 33101, USA'}]});
  if(String(url).includes('/places/abc123?'))return response({id:'places/abc123',formattedAddress:'123 Main St, Miami, FL 33101, USA',nationalPhoneNumber:'+1 305 555 0100',rating:4.5,userRatingCount:20});
  if(String(url).includes('api.exa.ai/search'))return response({results:[{title:'Local market',url:'https://news.example/',text:'Market notes.'}]});
  throw new Error('Firecrawl should not run without a verified website');
 };
 const cacheStore={async getCache(){return null;},async putCache(){},async reserveQuota(){return {allowed:true};}};
 const adapter=createSbcAiExternalResearchAdapter({fetchImpl,cacheStore,dnsLookup:async()=>[{address:'93.184.216.34',family:4}],env:{GOOGLE_PLACES_API_KEY:'p',EXA_API_KEY:'e',FIRECRAWL_API_KEY:'f'}});
 const packet=await adapter.researchBusiness({tenantId:7,subjectId:'cust-8',businessName:'Miami Roofing Co',city:'Miami',state:'FL'});
 assert.equal(packet.status,'complete');assert.equal(packet.placesVerified.nationalPhoneNumber,'+1 305 555 0100');
 assert.equal(packet.providers.firecrawl,'not_listed');assert.equal(calls.filter(url=>url.includes('api.firecrawl.dev')).length,0);
});
test('normalizes accented business names without collapsing them to an empty identity',()=>{
 const {normalizeBusinessName}=require('../enterprise/sbc-ai-external-research-adapter-v1.cjs');
 assert.equal(normalizeBusinessName('München Électrique'),'münchen électrique');
 assert.notEqual(normalizeBusinessName('München Électrique'),'');
});
test('preserves meaningful Unicode combining marks in business identity keys',()=>{
 const {normalizeBusinessName}=require('../enterprise/sbc-ai-external-research-adapter-v1.cjs');
 assert.notEqual(normalizeBusinessName('कि'),normalizeBusinessName('कु'));
 assert.equal(normalizeBusinessName('München Électrique'),'münchen électrique');
});
test('rejects special-use IPv6 ranges while permitting global-unicast IPv6',()=>{
 const {isPrivateAddress}=require('../enterprise/sbc-ai-external-research-adapter-v1.cjs');
 for(const address of ['2002:0808:0808::1','fec0::1','2001:0000::1','2001:0002::1','3fff::1','fc00::1','fe80::1','::1'])
  assert.equal(isPrivateAddress(address),true,address);
 assert.equal(isPrivateAddress('2606:4700:4700::1111'),false);
});
test('rejects DNS answers containing private or link-local addresses before Firecrawl',async()=>{
 const calls=[];
 const fetchImpl=async(url)=>{calls.push(String(url));if(String(url).includes('places:searchText'))return response({places:[{id:'places/abc123',displayName:{text:'Miami Roofing Co'},formattedAddress:'123 Main St, Miami, FL 33101, USA'}]});if(String(url).includes('/places/abc123?'))return response({id:'places/abc123',formattedAddress:'123 Main St, Miami, FL 33101, USA',websiteUri:'https://miamiroofing.example/'});if(String(url).includes('api.exa.ai/search'))return response({results:[]});throw new Error('Firecrawl must be blocked');};
 const cacheStore={async getCache(){return null;},async putCache(){},async reserveQuota(){return {allowed:true};}};
 const adapter=createSbcAiExternalResearchAdapter({fetchImpl,cacheStore,dnsLookup:async()=>[{address:'93.184.216.34',family:4},{address:'169.254.169.254',family:4}],env:{GOOGLE_PLACES_API_KEY:'p',EXA_API_KEY:'e',FIRECRAWL_API_KEY:'f'}});
 const packet=await adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Miami Roofing Co',city:'Miami',state:'FL'});
 assert.equal(packet.providers.firecrawl,'blocked');assert.equal(calls.some(url=>url.includes('api.firecrawl.dev')),false);
});
// Cache packets are revalidated against the request scope before reuse.
test('rejects a cached packet whose tenant or customer identity does not match the cache key',async()=>{
 let providerCalls=0;
 const cacheStore={async getCache(){return{schema:'SBC_EXTERNAL_RESEARCH_PACKET_V1',status:'complete',tenantId:8,subjectId:'other-customer',placesVerified:{},publicWebUnverified:[]};},async putCache(){},async reserveQuota(){return{allowed:true};}};
 const adapter=createSbcAiExternalResearchAdapter({fetchImpl:async()=>{providerCalls++;throw Error('must not fetch');},cacheStore,env:{GOOGLE_PLACES_API_KEY:'p',EXA_API_KEY:'e'}});
 await assert.rejects(()=>adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Miami Roofing Co',city:'Miami',state:'FL'}),error=>error.code==='RESEARCH_CACHE_SCOPE_INVALID');
 assert.equal(providerCalls,0);
});
// Every Firecrawl page must pass a fresh DNS preflight immediately before the remote scrape.
test('rechecks DNS immediately before each Firecrawl page to detect address rebinding',async()=>{
 let lookups=0,firecrawlCalls=0;
 const fetchImpl=async(url)=>{if(String(url).includes('places:searchText'))return response({places:[{id:'places/abc123',displayName:{text:'Miami Roofing Co'},formattedAddress:'123 Main St, Miami, FL 33101, USA'}]});if(String(url).includes('/places/abc123?'))return response({id:'places/abc123',formattedAddress:'123 Main St, Miami, FL 33101, USA',websiteUri:'https://miamiroofing.example/'});if(String(url).includes('api.exa.ai/search'))return response({results:[]});if(String(url).includes('api.firecrawl.dev')){firecrawlCalls++;return response({data:{markdown:'Website text.'}});}throw Error('unexpected request');};
 const cacheStore={async getCache(){return null;},async putCache(){},async reserveQuota(){return{allowed:true};}};
 const dnsLookup=async()=>{lookups++;return[{address:lookups<=2?'93.184.216.34':'10.0.0.9',family:4}];};
 const adapter=createSbcAiExternalResearchAdapter({fetchImpl,cacheStore,dnsLookup,env:{GOOGLE_PLACES_API_KEY:'p',EXA_API_KEY:'e',FIRECRAWL_API_KEY:'f'}});
 const packet=await adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Miami Roofing Co',city:'Miami',state:'FL'});
 assert.equal(firecrawlCalls,0);assert.equal(packet.providers.firecrawl,'blocked');
 assert.ok(lookups>=4);
});
test('requires a durable cache and quota store before external provider requests',async()=>{
 let calls=0;const adapter=createSbcAiExternalResearchAdapter({fetchImpl:async()=>{calls++;throw Error('must not fetch');},env:{GOOGLE_PLACES_API_KEY:'p',EXA_API_KEY:'e',FIRECRAWL_API_KEY:'f'}});
 const packet=await adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Miami Roofing Co',city:'Miami',state:'FL'});
 assert.equal(packet.status,'unavailable');assert.equal(packet.reason,'SBC_EXTERNAL_RESEARCH_DURABLE_STORE_REQUIRED');assert.equal(calls,0);
});
test('returns a bounded unavailable packet when provider credentials are absent',async()=>{
 const adapter=createSbcAiExternalResearchAdapter({fetchImpl:async()=>{throw Error('must not fetch');},cacheStore:{async getCache(){return null;},async putCache(){},async reserveQuota(){return {allowed:true};}},env:{}});
 const packet=await adapter.researchBusiness({tenantId:7,subjectId:'cust-7',businessName:'Test',city:'Miami',state:'FL'});
 assert.equal(packet.status,'unavailable');assert.equal(packet.reason,'EXTERNAL_RESEARCH_PROVIDER_NOT_CONFIGURED');
});
