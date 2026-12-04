'use strict';
// Corporate-only transport. Call only after durable slot claim and verified creative approval.
const CHANNELS=Object.freeze({facebook:Object.freeze(['facebook_organic','1473280249199334']),instagram:Object.freeze(['instagram','17841459553160540']),linkedin:Object.freeze(['linkedin_organic','146995513']),google:Object.freeze(['google_my_business','locations/3970405300470441047'])});
function approvedUrl(value,media=false){const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||!['sbcmia.com','www.sbcmia.com','sbcwebsites.com','www.sbcwebsites.com','projectzero.sbcmia.com'].includes(u.hostname)||value.length>2083)throw Error('URL_NOT_ALLOWED');if(media&&/SBC_(website|branding|visibility|officebox)_/i.test(decodeURIComponent(u.pathname)))throw Error('RETIRED_CREATIVE');return u.href;}
function plan(row){
 if(!Object.hasOwn(CHANNELS,row.platform))throw Error('PLATFORM_NOT_ALLOWED');
 const [connector,account]=CHANNELS[row.platform];const kind=row.kind,caption=String(row.caption||'').trim(),cta=row.ctaUrl?approvedUrl(row.ctaUrl):'';
 if(!caption||caption.length>1500||!['text','image','video','reel'].includes(kind))throw Error('INVALID_CONTENT');
 const media=kind==='text'?'':approvedUrl(row.mediaUrl,true);if(kind==='image'&&!/\.jpe?g$/i.test(new URL(media).pathname))throw Error('JPEG_REQUIRED');if(['video','reel'].includes(kind)&&!/\.mp4$/i.test(new URL(media).pathname))throw Error('MP4_REQUIRED');
 let action,params;
 switch(row.platform){
 case 'facebook': if(kind==='text'){action='create_post';params={message:caption,...(cta?{link:cta}:{})};}else if(kind==='image'){action='create_photo_post';params={caption,image_url:media};}else{action=kind==='reel'?'create_reel':'create_video_post';params={description:caption,video_url:media};}break;
 case 'instagram':if(kind==='text')throw Error('INSTAGRAM_MEDIA_REQUIRED');action=kind==='image'?'create_image_post':'create_video_post';params=kind==='image'?{caption,image_url:media}:{caption,video_url:media,share_to_feed:true};break;
 case 'linkedin':if(kind==='text'){action='create_post';params={commentary:caption,...(cta?{link:cta,link_title:'Successful By Choice'}:{})};}else if(kind==='image'){action='create_image_post';params={commentary:caption,image_url:media};}else{action='create_video_post';params={commentary:caption,video_url:media};}break;
 case 'google':if(!['text','image'].includes(kind))throw Error('GOOGLE_IMAGE_OR_TEXT_REQUIRED');action='create_local_post';params={summary:caption,...(media?{photo_url:media}:{}),...(cta?{cta_type:'LEARN_MORE',cta_url:cta}:{})};break;
 }
 return {connector,account,action,params};
}
function receipt(platform,body){const s=typeof body?.result==='string'?body.result:'';const patterns={facebook:/\b1473280249199334_\d+\b/,instagram:/\bmedia id:\s*(\d+)\b/i,linkedin:/\burn:li:(?:share|ugcPost):\d+\b/,google:/\b(?:accounts\/\d+\/locations\/3970405300470441047\/)?localPosts\/\d+\b/};const m=s.match(patterns[platform]);return m?(m[1]||m[0]):null;}
function createTransport({key,request=fetch}={}){if(typeof key!=='string'||!key.trim())throw Error('WINDSOR_KEY_REQUIRED');return {async publish(row){let p;try{p=plan(row);}catch{return {status:'BLOCKED',reason:'INVALID_CONTENT'};}const url=new URL('https://connectors.windsor.ai/'+p.connector+'/actions');url.searchParams.set('api_key',key);try{const r=await request(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)return {status:'BLOCKED',reason:'DISCOVERY_HTTP_'+r.status};const list=await r.json();if(!Array.isArray(list)||!list.some(a=>a.id===p.action))return {status:'BLOCKED',reason:'ACTION_UNAVAILABLE'};}catch{return {status:'BLOCKED',reason:'DISCOVERY_UNAVAILABLE'};}
 try{const r=await request(url,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({account:p.account,action:p.action,params:p.params}),signal:AbortSignal.timeout(90000)});if(!r.ok)return {status:[400,401,403,404].includes(r.status)?'REJECTED':'AMBIGUOUS',reason:'WRITE_HTTP_'+r.status};const id=receipt(row.platform,await r.json());return id?{status:'ACCEPTED',providerId:id}:{status:'AMBIGUOUS',reason:'RECEIPT_UNRECOGNIZED'};}catch{return {status:'AMBIGUOUS',reason:'WRITE_OUTCOME_UNKNOWN'};}
 }};}
module.exports={plan,createTransport};
