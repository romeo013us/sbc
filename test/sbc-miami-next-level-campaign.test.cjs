'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('Miami Next Level campaign landing is original, responsive, accurate and mirrored',()=>{
 const html=read('public/miami-next-level.html');
 assert.equal(html,read('browser_public/miami-next-level.html'));
 for(const phrase of ['MIAMI IS IN THE SPOTLIGHT','YOUR BUSINESS SHOULD BE NEXT','Successful By Choice','Because Why Not?','$199','$499','sbcmia.com/contact.php','utm_campaign=miami_next_level_2026'])
  assert(html.includes(phrase),phrase);
 assert.match(html,/name="viewport"/);
 assert.match(html,/@media\s*\(max-width:/);
 assert.match(html,/@media\s*\(prefers-reduced-motion/);
 assert.doesNotMatch(html,/rockstargames\.com|<img[^>]+gta|GTA VI OFFICIAL|official Rockstar partner/i);
 assert.doesNotMatch(html,/guaranteed (?:sales|ranking|results)|limited time discount/i);
 assert.match(html,/not affiliated/i);
});
test('Marketing Hub offers a reusable trend-to-revenue brief and Miami launch preset',()=>{
 const js=read('public/sbc-v6567-marketing-hub.js');
 assert.equal(js,read('browser_public/sbc-v6567-marketing-hub.js'));
 new vm.Script(js);
 for(const text of ['Trend Lab','Miami Next Level','data-action="draft-trend-campaign"','SBC Miami Next Level','miami_next_level_2026'])
  assert(js.includes(text),text);
 assert.match(js,/original creative/i);
 assert.match(js,/reviewed by the owner/i);
});


test('pre-consultation presentation is self-contained, industry-specific, accurate and mirrored',()=>{
 const html=read('public/miami-next-level.html');
 assert.equal(html,read('browser_public/miami-next-level.html'));
 const guide=html.match(/<section[^>]*id="sales-presentation"[\s\S]*?<\/section>/)?.[0];
 assert.ok(guide,'customer-facing guide exists');
 for(const id of ['home-services','automotive','beauty','food','retail','professional']){
  assert.match(guide,new RegExp('id="presentation-'+id+'"'));
  assert.match(guide,new RegExp('href="#presentation-'+id+'"'));
 }
 assert.match(guide,/10-minute/);
 assert.match(guide,/written quote/i);
 assert.match(guide,/Office Box/);
 assert.match(guide,/illustrative/i);
 assert.match(guide,/utm_campaign=sbc_consultation/);
 assert.doesNotMatch(guide,/\/api\/|\/demo\/|academy|customerId|<form|<iframe|<video|\$297|free website/i);
});
test('booked consultation links only to local sales guide for internal review, never copied as a public URL automatically',()=>{
 const js=read('public/sbc-smart-calling-v1.js');
 assert.equal(js,read('browser_public/sbc-smart-calling-v1.js'));
 assert.match(js,/href="\/miami-next-level\.html#sales-presentation"/);
 assert.match(js,/Verify public access before sharing/);
});


test('website transformation gallery shows fictional before and after concepts without exposing customer data',()=>{
 const html=read('public/miami-next-level.html');
 assert.equal(html,read('browser_public/miami-next-level.html'));
 const gallery=html.match(/<section[^>]*id="website-transformations"[\s\S]*?<\/section>/)?.[0];
 assert.ok(gallery);
 assert.match(gallery,/fictional/i);
 assert.match(gallery,/not customer results/i);
 for(const key of ['contractor','auto','salon']){
  assert.match(gallery,new RegExp('id="transform-'+key+'-before"'));
  assert.match(gallery,new RegExp('id="transform-'+key+'-after"'));
  assert.match(gallery,new RegExp('for="transform-'+key+'-before"'));
  assert.match(gallery,new RegExp('for="transform-'+key+'-after"'));
  assert.equal((gallery.match(new RegExp('name="transform-'+key+'"','g'))||[]).length,2);
 }
 assert.match(gallery,/utm_campaign=sbc_transformations/);
 assert.doesNotMatch(gallery,/<iframe|<script|<img|\/api\/|\/demo\/|customerId|tel:|mailto:/i);
 assert.match(html,/\.transform-toggle:checked/);
 assert.match(html,/\.transform-toggle:focus-visible/);
 assert.match(html,/href="#website-transformations"/);
});
