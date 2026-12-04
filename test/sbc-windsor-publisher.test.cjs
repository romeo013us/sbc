'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {plan,createTransport}=require('../enterprise/sbc-windsor-publisher.cjs');
const base={caption:'Find your business online. Because Why Not?',ctaUrl:'https://sbcmia.com/',mediaUrl:'https://sbcmia.com/media/new.jpg',kind:'image'};
const response=(body,status=200)=>new Response(JSON.stringify(body),{status});
test('routes all four exact corporate accounts',()=>{
 const expected={facebook:['1473280249199334','create_photo_post'],instagram:['17841459553160540','create_image_post'],linkedin:['146995513','create_image_post'],google:['locations/3970405300470441047','create_local_post']};
 for(const [platform,[account,action]] of Object.entries(expected)){const p=plan({...base,platform});assert.equal(p.account,account);assert.equal(p.action,action);}
});
test('blocks Instagram text, retired graphics and unapproved hosts',()=>{
 for(const row of [{...base,platform:'instagram',kind:'text'},{...base,platform:'instagram',mediaUrl:'https://sbcmia.com/assets/social/SBC_website_instagram_feed.jpg'},{...base,platform:'instagram',mediaUrl:'https://other.example/new.jpg'}])assert.throws(()=>plan(row));
});
test('accepted receipt is not verification',async()=>{
 const requests=[];const t=createTransport({key:'test',request:async(url,opts)=>{requests.push(opts);return requests.length===1?response([{id:'create_image_post'}]):response({result:'Published image post to Instagram account 17841459553160540. Media id: 17920222446494908.'});}});
 assert.deepEqual(await t.publish({...base,platform:'instagram'}),{status:'ACCEPTED',providerId:'17920222446494908'});assert.equal(JSON.parse(requests[1].body).account,'17841459553160540');assert.equal(requests.length,2);
});
test('missing action blocks; timeout, unknown success and 500 never retry',async()=>{
 for(const mode of ['missing','timeout','unknown','500','403']){let writes=0;const t=createTransport({key:'test',request:async(_url,o)=>{if(o.method==='GET')return response(mode==='missing'?[]:[{id:'create_image_post'}]);writes++;if(mode==='timeout')throw Error('lost');return response({result:'Processing'},Number(mode)||200);}});assert.equal((await t.publish({...base,platform:'instagram'})).status,mode==='missing'?'BLOCKED':mode==='403'?'REJECTED':'AMBIGUOUS');assert.equal(writes,mode==='missing'?0:1);}
});
