'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
test('every authoritative expert excerpt is assigned once to one real official module',()=>{
 const api=require('../public/sbc-am-expert-classroom-v1.js');
 const raw=read('routes/sbc-am-academy-v1.cjs').match(/const EXPERT_STUDY=Object\.freeze\((\{[^\n]+\})\);/);
 const source=JSON.parse(raw[1]).clips;const seen=[];
 for(let i=1;i<=12;i++){const id='am-'+String(i).padStart(2,'0'),lesson=api.lesson(id);assert(lesson.clips.length);assert(lesson.context.en&&lesson.context.es);for(const c of lesson.clips){assert.deepEqual(c,source.find(s=>s.id===c.id));seen.push(c.id);const url=new URL(api.embed(c));assert.equal(url.origin,'https://www.youtube-nocookie.com');assert.equal(url.pathname,'/embed/'+c.video);assert.equal(url.searchParams.get('start'),String(c.start));assert.equal(url.searchParams.get('end'),String(c.end));}}
 assert.deepEqual(seen.sort(),source.map(c=>c.id).sort());assert.equal(api.lesson('invalid'),null);assert.equal(api.embed({video:'../bad',start:0,end:30}),null);
});
test('official Learn panel and owner media viewer use the same integrated classroom without altering certification',()=>{
 const html=read('public/sbc-am-academy.html'),js=read('public/sbc-am-academy-v1.js'),viewer=read('public/sbc-academy360-employee-training.js');
 assert.match(html,/id="academyExpertClassroom"/);assert.match(js,/SBC_AM_EXPERT_CLASSROOM\?\.render/);assert.match(js,/SBC_AM_EXPERT_CLASSROOM\?\.stop/);assert.match(viewer,/SBC_AM_EXPERT_CLASSROOM\?\.render/);
 for(const name of ['sbc-am-expert-classroom-v1.js','sbc-am-academy.html','sbc-am-academy-v1.js','sbc-academy360-employee-training.html','sbc-academy360-employee-training.js'])assert.equal(read('public/'+name),read('browser_public/'+name));
});
test('embedded classroom loads one player on explicit request, removes it on navigation, and keeps original source and practice accessible',()=>{
 const {JSDOM}=require(process.env.SBC_TEST_JSDOM_MODULE||'jsdom');
 const dom=new JSDOM('<div id="host"></div><video></video>',{url:'https://academy.test/',runScripts:'outside-only'});const w=dom.window;w.HTMLMediaElement.prototype.pause=()=>{};
 w.eval(read('public/sbc-am-expert-classroom-v1.js'));const host=w.document.getElementById('host'),api=w.SBC_AM_EXPERT_CLASSROOM;
 api.render(host,'am-05','en');assert.equal(host.querySelectorAll('iframe').length,0);assert.match(host.textContent,/Account 360/);host.querySelector('[data-expert-play]').click();assert.equal(host.querySelectorAll('iframe').length,1);assert.match(host.querySelector('iframe').src,/youtube-nocookie/);host.querySelector('[data-expert-next]').click();assert.equal(host.querySelectorAll('iframe').length,0);assert.match(host.querySelector('a').href,/youtube.com\/watch/);api.render(host,'am-08','es');assert.match(host.textContent,/objeción/);host.querySelector('[data-expert-play]').click();api.stop(host);assert.equal(host.querySelectorAll('iframe').length,0);dom.window.close();
});

test('all 67 excerpts have distinct original SBC coaching in English and Spanish',()=>{
 const api=require('../public/sbc-am-expert-classroom-v1.js'),seen=new Set();
 for(let i=1;i<=12;i++){const lesson=api.lesson('am-'+String(i).padStart(2,'0'));for(const c of lesson.clips){
  const en=api.coaching(c.id,'en'),es=api.coaching(c.id,'es');
  assert.equal(typeof en,'string');assert.equal(typeof es,'string');assert(en.length>35&&es.length>35);assert.notEqual(en,es);assert(!seen.has(en));seen.add(en);
 }}
 assert.equal(seen.size,67);assert.equal(api.coaching('invalid','en'),null);
});
test('native video and audio cannot overlap embedded expert playback; final step has a single continuation',()=>{
 const {JSDOM}=require(process.env.SBC_TEST_JSDOM_MODULE||'jsdom');
 const dom=new JSDOM('<div id="host" data-sbc-expert-classroom></div><video></video><audio></audio>',{url:'https://academy.test/',runScripts:'outside-only'});
 const w=dom.window,d=w.document;w.HTMLMediaElement.prototype.pause=()=>{};w.eval(read('public/sbc-am-expert-classroom-v1.js'));
 const host=d.getElementById('host'),api=w.SBC_AM_EXPERT_CLASSROOM;let finished=0;
 api.render(host,'am-12','en',()=>finished++);
 host.querySelector('[data-expert-play]').click();assert.equal(host.querySelectorAll('iframe').length,1);
 d.querySelector('video').dispatchEvent(new w.Event('play'));assert.equal(host.querySelectorAll('iframe').length,0);
 host.querySelector('[data-expert-play]').click();d.querySelector('audio').dispatchEvent(new w.Event('play'));assert.equal(host.querySelectorAll('iframe').length,0);
 host.querySelector('[data-expert-next]').click();assert.equal(finished,0);
 host.querySelector('[data-expert-next]').click();assert.equal(finished,1);
 dom.window.close();
});
test('official curriculum explicitly teaches expert application before proof and never grants watch-time credit',()=>{
 const js=read('public/sbc-am-academy-v1.js'),source=read('public/sbc-am-expert-classroom-v1.js');
 assert.match(js,/Apply the expert coaching in this lesson/);
 assert.match(js,/SBC_AM_EXPERT_CLASSROOM\?\.stopAll/);
 assert.match(source,/No extra certification credit/);
 assert.doesNotMatch(source,/\/api\/training|method:\s*['"]POST/);
});
