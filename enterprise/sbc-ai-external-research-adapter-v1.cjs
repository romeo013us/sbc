'use strict';
const crypto=require('node:crypto');
const dns=require('node:dns').promises;
const net=require('node:net');
const VERSION='1.1.0';
const MAX_TEXT=24000;
const MAX_PAGE_TEXT=8000;
function fail(code,message){return Object.assign(new Error(message||code),{code});}
function text(value,max=500){return typeof value==='string'?value.trim().slice(0,max):'';}
function safeWebsiteUrl(value){
 let url;try{url=new URL(value);}catch{throw fail('RESEARCH_WEBSITE_URL_NOT_ALLOWED');}
 const host=url.hostname.toLowerCase().replace(/^\[|\]$/g,'');
 const blocked=host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local')||
  host==='0.0.0.0'||host==='::1'||net.isIP(host)!==0||!host.includes('.');
 if(url.protocol!=='https:'||url.username||url.password||url.port||blocked)throw fail('RESEARCH_WEBSITE_URL_NOT_ALLOWED');
 url.hash='';return url;
}
function hash(value){return crypto.createHash('sha256').update(value).digest('hex');}
function normalizeBusinessName(value){
 return text(value,160).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu,' ').trim().replace(/\s+/g,' ');
}
function normalizeLocation(value){
 return text(value,120).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu,' ').trim().replace(/\s+/g,' ');
}
function addressMatchesLocation(address,city,state){
 const cityKey=normalizeLocation(city),stateKey=normalizeLocation(state);
 if(!cityKey||!stateKey)return false;
 const segments=text(address,240).split(',').map(segment=>
  normalizeLocation(segment.replace(/\\s+\\d{5}(?:-\\d{4})?\\s*$/,''))
 );
 const stateIndex=segments.findIndex(segment=>segment===stateKey);
 return stateIndex>0&&segments[stateIndex-1]===cityKey;
}
function isPrivateAddress(address){
 const version=net.isIP(address);
 if(version===4){
  const p=address.split('.').map(Number),a=p[0],b=p[1],c=p[2];
  return a===0||a===10||a===127||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||
   (a===172&&b>=16&&b<=31)||(a===192&&(b===0||b===168))||
   (a===192&&b===0&&c===2)||(a===198&&(b===18||b===19))||
   (a===198&&b===51&&c===100)||(a===203&&b===0&&c===113)||a>=224;
 }
 if(version!==6)return true;
 const value=address.toLowerCase().split('%')[0];
 const mapped=value.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
 if(mapped)return isPrivateAddress(mapped[1]);
 const hexMapped=value.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
 if(hexMapped){
  const high=parseInt(hexMapped[1],16),low=parseInt(hexMapped[2],16);
  return isPrivateAddress([(high>>8)&255,high&255,(low>>8)&255,low&255].join('.'));
 }
 // Permit only global-unicast 2000::/3 and reject special-use/documentation/transition ranges.
 const parts=value.split(':');
 const first=parseInt(parts[0]||'0',16),second=parseInt(parts[1]||'0',16);
 if(first<0x2000||first>0x3fff)return true;
 if(first===0x2001&&(second<0x0200||second===0x0db8))return true;
 if(first===0x2002||first===0x3fff)return true;
 return false;
}
async function resolvePublicWebsite(url,dnsLookup){
 let first,second;
 try{
  first=await dnsLookup(url.hostname,{all:true,verbatim:true});
  second=await dnsLookup(url.hostname,{all:true,verbatim:true});
 }catch{throw fail('RESEARCH_WEBSITE_DNS_RESOLUTION_FAILED');}
 const addresses=value=>(Array.isArray(value)?value:[value]).map(item=>typeof item==='string'?item:item?.address).filter(Boolean);
 const a=addresses(first),b=addresses(second);
 if(!a.length||!b.length||a.some(isPrivateAddress)||b.some(isPrivateAddress))throw fail('RESEARCH_WEBSITE_DNS_NOT_PUBLIC');
 if(a.slice().sort().join('|')!==b.slice().sort().join('|'))throw fail('RESEARCH_WEBSITE_DNS_CHANGED');
 return Object.freeze([...new Set(a)].sort());
}
function boundedText(value,max){return text(value,max).replace(/\u0000/g,'');}
function createSbcAiExternalResearchAdapter({fetchImpl=global.fetch,env=process.env,now=()=>new Date().toISOString(),maxText=MAX_TEXT,cacheStore,dnsLookup=dns.lookup}={}){
 if(typeof fetchImpl!=='function')throw new TypeError('fetchImpl is required');
 const maxTotal=Math.max(1000,Math.min(MAX_TEXT,Number(maxText)||MAX_TEXT));
 const cacheTtlMs=86400000;
 async function request(url,options){
  let response;try{response=await fetchImpl(url,{...options,signal:AbortSignal.timeout(12000)});}catch(error){throw fail('RESEARCH_PROVIDER_REQUEST_FAILED',error?.message||'Provider request failed');}
  if(!response||response.ok!==true)throw fail('RESEARCH_PROVIDER_RESPONSE_FAILED','Research provider returned a non-success response');
  try{return await response.json();}catch{throw fail('RESEARCH_PROVIDER_RESPONSE_INVALID');}
 }
 function providerLimit(provider){
  const names={places_search:'SBC_RESEARCH_PLACES_SEARCH_DAILY_LIMIT',places_details:'SBC_RESEARCH_PLACES_DETAILS_DAILY_LIMIT',exa:'SBC_RESEARCH_EXA_DAILY_LIMIT',firecrawl:'SBC_RESEARCH_FIRECRAWL_DAILY_LIMIT'};
  const fallback={places_search:32,places_details:32,exa:100,firecrawl:100}[provider];
  const configured=Number(env[names[provider]]||fallback);
  return Number.isSafeInteger(configured)&&configured>0&&configured<=100000?configured:fallback;
 }
 async function reserve(tenantId,provider,at){
  const result=await cacheStore.reserveQuota({tenantId,provider,limit:providerLimit(provider),now:at});
  if(!result||result.allowed!==true)throw fail('RESEARCH_PROVIDER_DAILY_QUOTA_EXCEEDED',provider+' daily quota has been reached');
 }
 async function researchBusiness(input={}){
  const tenantId=Number(input.tenantId),subjectId=text(input.subjectId,100),businessName=text(input.businessName,160),city=text(input.city,100),state=text(input.state,60),category=text(input.category,100);
  const locationText=[city,state].filter(Boolean).join(', ');
  if(!Number.isSafeInteger(tenantId)||tenantId<1||!subjectId||!businessName||!city||!state)throw fail('RESEARCH_SCOPE_AND_BUSINESS_REQUIRED');
  const normalizedName=normalizeBusinessName(businessName);
  if(!normalizedName)throw fail('RESEARCH_BUSINESS_NAME_INVALID');
  if(!cacheStore||typeof cacheStore.getCache!=='function'||typeof cacheStore.putCache!=='function'||typeof cacheStore.reserveQuota!=='function')
   return Object.freeze({schema:'SBC_EXTERNAL_RESEARCH_PACKET_V1',status:'unavailable',reason:'SBC_EXTERNAL_RESEARCH_DURABLE_STORE_REQUIRED',tenantId,subjectId,fetchedAt:now(),placesVerified:null,publicWebUnverified:[]});
  const cacheKey=hash([tenantId,subjectId,normalizedName,city.normalize('NFKC').toLowerCase(),state.normalize('NFKC').toLowerCase(),category.normalize('NFKC').toLowerCase()].join('|'));
  const cached=await cacheStore.getCache({tenantId,customerId:subjectId,inputHash:cacheKey,now:now()});
  if(cached){
   if(cached.schema!=='SBC_EXTERNAL_RESEARCH_PACKET_V1'||cached.status!=='complete'||Number(cached.tenantId)!==tenantId||String(cached.subjectId)!==subjectId)
    throw fail('RESEARCH_CACHE_SCOPE_INVALID','Cached research packet does not match the requested tenant and customer');
   return Object.freeze({...cached,cacheStatus:'hit'});
  }
  const placesKey=text(env.GOOGLE_PLACES_API_KEY,300),exaKey=text(env.EXA_API_KEY,300),firecrawlKey=text(env.FIRECRAWL_API_KEY,300);
  if(!placesKey||!exaKey)return Object.freeze({schema:'SBC_EXTERNAL_RESEARCH_PACKET_V1',status:'unavailable',reason:'EXTERNAL_RESEARCH_PROVIDER_NOT_CONFIGURED',tenantId,subjectId,fetchedAt:now(),placesVerified:null,publicWebUnverified:[]});
  const searchAt=now();await reserve(tenantId,'places_search',searchAt);
  const search=await request('https://places.googleapis.com/v1/places:searchText',{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':placesKey,'X-Goog-FieldMask':'places.id,places.displayName,places.formattedAddress'},body:JSON.stringify({textQuery:[businessName,locationText].join(' ').slice(0,300),maxResultCount:5})});
  const placeCandidates=Array.isArray(search?.places)?search.places.filter(item=>{
   const candidate=normalizeBusinessName(item?.displayName?.text);
   return candidate&&candidate===normalizedName&&addressMatchesLocation(item?.formattedAddress,city,state);
  }):[];
  const place=placeCandidates.length===1?placeCandidates[0]:null;
  const placeId=text(place?.id,180);
  if(!placeId||!/^places\/[A-Za-z0-9_-]+$/.test(placeId))throw fail('RESEARCH_PLACES_MATCH_NOT_CONFIRMED');
  await reserve(tenantId,'places_details',now());
  const details=await request('https://places.googleapis.com/v1/'+placeId+'?languageCode=en',{method:'GET',headers:{'X-Goog-Api-Key':placesKey,'X-Goog-FieldMask':'id,displayName,formattedAddress,businessStatus,websiteUri,nationalPhoneNumber,rating,userRatingCount,regularOpeningHours'}});
  if(!addressMatchesLocation(details?.formattedAddress,city,state))throw fail('RESEARCH_PLACES_LOCATION_NOT_CONFIRMED');
  let website=null,websiteDnsStatus='not_listed',websiteDnsAddresses=[];
  if(details?.websiteUri){
   try{website=safeWebsiteUrl(details.websiteUri);websiteDnsAddresses=await resolvePublicWebsite(website,dnsLookup);websiteDnsStatus='verified_public';}
   catch(error){website=null;websiteDnsStatus=error?.code==='RESEARCH_WEBSITE_DNS_CHANGED'?'dns_changed':'blocked';}
  }
  const fetchedAt=now();
  const placesVerified=Object.freeze({
   placeId,businessName:text(details?.displayName?.text,160)||businessName,city,state,
   formattedAddress:text(details?.formattedAddress,240),businessStatus:text(details?.businessStatus,40),
   websiteUri:website?website.toString():'',nationalPhoneNumber:text(details?.nationalPhoneNumber,40),
   rating:Number.isFinite(details?.rating)?Math.max(0,Math.min(5,details.rating)):null,
   userRatingCount:Number.isSafeInteger(details?.userRatingCount)?Math.max(0,details.userRatingCount):null,
   regularOpeningHours:Array.isArray(details?.regularOpeningHours?.weekdayDescriptions)?details.regularOpeningHours.weekdayDescriptions.slice(0,7).map(v=>text(v,100)):[],
   sourceUrl:'https://www.google.com/maps/place/?q=place_id:'+encodeURIComponent(placeId),
   fetchedAt,sourceType:'places_verified',contentHash:hash(JSON.stringify(details))
  });
  const queries=[businessName+' '+city,'top '+(category||'local business')+' competitors in '+city];
  const exaResults=await Promise.all(queries.map(async query=>{
   try{
    await reserve(tenantId,'exa',now());
    const result=await request('https://api.exa.ai/search',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':exaKey},body:JSON.stringify({query,numResults:5,type:'auto',contents:{text:{maxCharacters:3000}}})});
    return (Array.isArray(result?.results)?result.results:[]).slice(0,5).map(item=>({
     title:text(item?.title,200),sourceUrl:text(item?.url,1000),content:boundedText(item?.text||item?.snippet,3000),
     fetchedAt,sourceType:'public_web_unverified'
    })).filter(item=>item.sourceUrl&&item.content);
   }catch(error){return error?.code==='RESEARCH_PROVIDER_DAILY_QUOTA_EXCEEDED'?[]:[];}
  }));
  const pages=website&&firecrawlKey?[website]:[];
  if(website&&firecrawlKey)for(const path of ['/services','/contact']){
   if(pages.length>=3)break;
   const candidate=new URL(path,website);
   if(candidate.origin===website.origin)pages.push(candidate);
  }
  let firecrawlBlocked=false;
  const scraped=await Promise.all(pages.map(async page=>{
   try{
    const currentDnsAddresses=await resolvePublicWebsite(page,dnsLookup);
    if(currentDnsAddresses.join('|')!==websiteDnsAddresses.join('|'))throw fail('RESEARCH_WEBSITE_DNS_CHANGED');
    await reserve(tenantId,'firecrawl',now());
    const result=await request('https://api.firecrawl.dev/v2/scrape',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+firecrawlKey},body:JSON.stringify({url:page.toString(),formats:['markdown'],onlyMainContent:true,removeBase64Images:true})});
    const markdown=boundedText(result?.data?.markdown,MAX_PAGE_TEXT);
    return markdown?{title:text(result?.data?.metadata?.title,200)||page.pathname||'Website page',sourceUrl:page.toString(),content:markdown,fetchedAt,sourceType:'public_web_unverified'}:null;
   }catch(error){if(String(error?.code||'').startsWith('RESEARCH_WEBSITE_DNS'))firecrawlBlocked=true;return null;}
  }));
  const safeScraped=firecrawlBlocked?[]:scraped.filter(Boolean);
  let remaining=maxTotal;const publicWebUnverified=[];
  for(const item of [...exaResults.flat(),...safeScraped]){
   if(remaining<=0)break;
   const content=item.content.slice(0,remaining);remaining-=content.length;
   if(!content)continue;
   publicWebUnverified.push(Object.freeze({...item,content,contentHash:hash(content)}));
  }
  const packet=Object.freeze({schema:'SBC_EXTERNAL_RESEARCH_PACKET_V1',status:'complete',tenantId,subjectId,fetchedAt,placesVerified,
   publicWebUnverified:Object.freeze(publicWebUnverified),providers:Object.freeze({
    places:'complete',exa:exaResults.some(items=>items.length)?'complete':'unavailable',
    firecrawl:!firecrawlKey?'not_configured':firecrawlBlocked||websiteDnsStatus==='blocked'||websiteDnsStatus==='dns_changed'?'blocked':!website?'not_listed':safeScraped.length?'complete':'unavailable'
   }),limits:Object.freeze({maxPages:3,maxResultsPerSearch:5,maxTotalTextCharacters:maxTotal}),cacheStatus:'miss'});
  await cacheStore.putCache({tenantId,customerId:subjectId,inputHash:cacheKey,packet,now:fetchedAt});
  return packet;
 }
 return Object.freeze({version:VERSION,researchBusiness});
}
module.exports=Object.freeze({VERSION,normalizeBusinessName,isPrivateAddress,resolvePublicWebsite,createSbcAiExternalResearchAdapter});
