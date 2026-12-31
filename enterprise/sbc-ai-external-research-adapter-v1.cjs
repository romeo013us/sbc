'use strict';
const crypto=require('node:crypto');
const net=require('node:net');
const VERSION='1.0.0';
const MAX_TEXT=24000;
const MAX_PAGE_TEXT=8000;
function fail(code,message){return Object.assign(new Error(message||code),{code});}
function text(value,max=500){return typeof value==='string'?value.trim().slice(0,max):'';}
function safeWebsiteUrl(value){
 let url;try{url=new URL(value);}catch{throw fail('RESEARCH_WEBSITE_URL_NOT_ALLOWED');}
 const host=url.hostname.toLowerCase();
 const blocked=host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local')||
  host==='0.0.0.0'||host==='::1'||/^127\./.test(host)||/^10\./.test(host)||
  /^192\.168\./.test(host)||/^169\.254\./.test(host)||/^172\.(1[6-9]|2\d|3[01])\./.test(host)||
  net.isIP(host)!==0||host.includes(':')||!host.includes('.');
 if(url.protocol!=='https:'||url.username||url.password||url.port||blocked)throw fail('RESEARCH_WEBSITE_URL_NOT_ALLOWED');
 url.hash='';return url;
}
function hash(value){return crypto.createHash('sha256').update(value).digest('hex');}
function normalizeBusinessName(value){return text(value,160).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
function boundedText(value,max){return text(value,max).replace(/\u0000/g,'');}
function createSbcAiExternalResearchAdapter({fetchImpl=global.fetch,env=process.env,now=()=>new Date().toISOString(),maxText=MAX_TEXT}={}){
 if(typeof fetchImpl!=='function')throw new TypeError('fetchImpl is required');
 const maxTotal=Math.max(1000,Math.min(MAX_TEXT,Number(maxText)||MAX_TEXT));
 const cache=new Map(),cacheTtlMs=86400000;
 async function request(url,options){
  let response;try{response=await fetchImpl(url,{...options,signal:AbortSignal.timeout(12000)});}catch(error){throw fail('RESEARCH_PROVIDER_REQUEST_FAILED',error?.message||'Provider request failed');}
  if(!response||response.ok!==true)throw fail('RESEARCH_PROVIDER_RESPONSE_FAILED','Research provider returned a non-success response');
  try{return await response.json();}catch{throw fail('RESEARCH_PROVIDER_RESPONSE_INVALID');}
 }
 async function researchBusiness(input={}){
  const tenantId=Number(input.tenantId),subjectId=text(input.subjectId,100),businessName=text(input.businessName,160),city=text(input.city,100),category=text(input.category,100);
  if(!Number.isSafeInteger(tenantId)||tenantId<1||!subjectId||!businessName||!city)throw fail('RESEARCH_SCOPE_AND_BUSINESS_REQUIRED');
  const cacheKey=hash([tenantId,subjectId,businessName.toLowerCase(),city.toLowerCase(),category.toLowerCase()].join('|'));
  const cached=cache.get(cacheKey);
  if(cached&&Date.now()-cached.savedAt<cacheTtlMs)return Object.freeze({...cached.packet,cacheStatus:'hit'});
  if(cached)cache.delete(cacheKey);
  const placesKey=text(env.GOOGLE_PLACES_API_KEY,300),exaKey=text(env.EXA_API_KEY,300),firecrawlKey=text(env.FIRECRAWL_API_KEY,300);
  if(!placesKey||!exaKey||!firecrawlKey)return Object.freeze({schema:'SBC_EXTERNAL_RESEARCH_PACKET_V1',status:'unavailable',reason:'EXTERNAL_RESEARCH_PROVIDER_NOT_CONFIGURED',tenantId,subjectId,fetchedAt:now(),placesVerified:null,publicWebUnverified:[]});
  const search=await request('https://places.googleapis.com/v1/places:searchText',{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':placesKey,'X-Goog-FieldMask':'places.id,places.displayName,places.formattedAddress'},body:JSON.stringify({textQuery:[businessName,city].join(' ').slice(0,300),maxResultCount:5})});
  const place=Array.isArray(search?.places)?search.places.find(item=>normalizeBusinessName(item?.displayName?.text)===normalizeBusinessName(businessName)):null;
  const placeId=text(place?.id,180);
  if(!placeId||!/^places\\/[A-Za-z0-9_-]+$/.test(placeId))throw fail('RESEARCH_PLACES_MATCH_NOT_CONFIRMED');
  const details=await request('https://places.googleapis.com/v1/'+placeId+'?languageCode=en',{method:'GET',headers:{'X-Goog-Api-Key':placesKey,'X-Goog-FieldMask':'id,displayName,formattedAddress,businessStatus,websiteUri,nationalPhoneNumber,rating,userRatingCount,regularOpeningHours'}});
  const website=safeWebsiteUrl(details?.websiteUri);
  const fetchedAt=now();
  const placesVerified=Object.freeze({
   placeId, businessName:text(details?.displayName?.text,160)||businessName,
   formattedAddress:text(details?.formattedAddress,240),businessStatus:text(details?.businessStatus,40),
   websiteUri:website.toString(),nationalPhoneNumber:text(details?.nationalPhoneNumber,40),
   rating:Number.isFinite(details?.rating)?Math.max(0,Math.min(5,details.rating)):null,
   userRatingCount:Number.isSafeInteger(details?.userRatingCount)?Math.max(0,details.userRatingCount):null,
   regularOpeningHours:Array.isArray(details?.regularOpeningHours?.weekdayDescriptions)?details.regularOpeningHours.weekdayDescriptions.slice(0,7).map(v=>text(v,100)):[],
   sourceUrl:'https://www.google.com/maps/place/?q=place_id:'+encodeURIComponent(placeId),
   fetchedAt,sourceType:'places_verified',contentHash:hash(JSON.stringify(details))
  });
  const queries=[
   businessName+' '+city,
   'top '+(category||'local business')+' competitors in '+city
  ];
  const exaResults=await Promise.all(queries.map(async query=>{
   try{
    const result=await request('https://api.exa.ai/search',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':exaKey},body:JSON.stringify({query,numResults:5,type:'auto',contents:{text:{maxCharacters:3000}}})});
    return (Array.isArray(result?.results)?result.results:[]).slice(0,5).map(item=>({
     title:text(item?.title,200),sourceUrl:text(item?.url,1000),content:boundedText(item?.text||item?.snippet,3000),
     fetchedAt,sourceType:'public_web_unverified'
    })).filter(item=>item.sourceUrl&&item.content);
   }catch{return [];}
  }));
  const pages=[website];
  for(const path of ['/services','/contact']){
   if(pages.length>=3)break;
   const candidate=new URL(path,website);
   if(candidate.origin===website.origin)pages.push(candidate);
  }
  const scraped=await Promise.all(pages.map(async page=>{
   try{
    const result=await request('https://api.firecrawl.dev/v1/scrape',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+firecrawlKey},body:JSON.stringify({url:page.toString(),formats:['markdown'],onlyMainContent:true,removeBase64Images:true})});
    const markdown=boundedText(result?.data?.markdown,MAX_PAGE_TEXT);
    return markdown?{title:text(result?.data?.metadata?.title,200)||page.pathname||'Website page',sourceUrl:page.toString(),content:markdown,fetchedAt,sourceType:'public_web_unverified'}:null;
   }catch{return null;}
  }));
  let remaining=maxTotal;
  const publicWebUnverified=[];
  for(const item of [...exaResults.flat(),...scraped.filter(Boolean)]){
   if(remaining<=0)break;
   const content=item.content.slice(0,remaining);remaining-=content.length;
   if(!content)continue;
   publicWebUnverified.push(Object.freeze({...item,content,contentHash:hash(content)}));
  }
  const packet=Object.freeze({schema:'SBC_EXTERNAL_RESEARCH_PACKET_V1',status:'complete',tenantId,subjectId,fetchedAt,placesVerified,
   publicWebUnverified:Object.freeze(publicWebUnverified),providers:Object.freeze({places:'complete',exa:exaResults.some(items=>items.length)?'complete':'unavailable',firecrawl:scraped.some(Boolean)?'complete':'unavailable'}),
   limits:Object.freeze({maxPages:3,maxResultsPerSearch:5,maxTotalTextCharacters:maxTotal}),cacheStatus:'miss'});
  if(cache.size>=1000)cache.delete(cache.keys().next().value);
  cache.set(cacheKey,{savedAt:Date.now(),packet});
  return packet;
 }
 return Object.freeze({version:VERSION,researchBusiness});
}
module.exports=Object.freeze({VERSION,createSbcAiExternalResearchAdapter});
