'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const js=read('public/sbc-account-manager-v1.js'),html=read('public/sbc-account-manager-v1.html');
function helpers(){
 const a=js.indexOf(' function apexNext('),b=js.indexOf(' function renderProfessionalWorkspace()',a);
 assert(a>=0&&b>a,'missing Apex selection and pagination helpers');
 return new Function(js.slice(a,b)+';return {apexNext,apexPage,apexBrief,apexHeadset,apexNavMatches}')();
}
test('guided queue preserves server ordering, excludes unknown accounts, and never opens live records while training',()=>{
 const {apexNext}=helpers(),accounts=[{id:'a'},{id:'b'}],rows=[{customerId:'foreign',type:'INBOUND_REVIEW'},{customerId:'b',type:'DUE_CALLBACK'},{customerId:'a',type:'RESEARCHED_LEAD'}];
 assert.equal(apexNext('verified',accounts,rows).customerId,'b');
 assert.equal(apexNext('training',accounts,rows),null);
 assert.equal(apexNext('verified',accounts,[rows[0]]),null);
 assert.equal(apexNext('verified',accounts,null),null);
});
test('pagination reaches all 500 loaded records without pretending to fetch more',()=>{
 const {apexPage}=helpers(),rows=Array.from({length:500},(_,i)=>i);
 const first=apexPage(rows,0),last=apexPage(rows,99);
 assert.equal(first.rows.length,40);assert.equal(last.index,12);assert.deepEqual(last.rows,rows.slice(480));
 assert.equal(apexPage([],2).index,0);assert.equal(apexPage(rows,-1).index,0);
});
test('Apex retains official training and every existing workspace while adding guided navigation',()=>{
 for(const view of ['today','accounts','pipeline','followups','calls','sales','handoffs','social','playbook','resources','website-value','controls','profile','academy'])assert(html.includes('data-view="'+view+'"'));
 assert(html.includes('id="sbcApexStartDay"'));assert(html.includes('id="sbcApexAccountPager"'));
 assert(html.includes('id="sbcApexPracticum"'));assert(html.includes('No extra certification credit'));
 assert(html.includes('18-hour target')&&html.includes('including the product exam, at 95% or higher'));
 assert(html.includes('src="/sbc-am-academy.html"'));
 assert(html.includes('id="sbcApexMoreTools"'));
 for(const f of ['sbc-account-manager-v1.html','sbc-account-manager-v1.js','sbc-account-manager-v1.css'])assert.equal(read('public/'+f),read('browser_public/'+f));
});

test('account briefing never treats missing data as a sales opportunity or permission to call',()=>{
 const {apexBrief}=helpers();
 assert.equal(apexBrief('training',{id:'a'},'2026-12-07'),null);
 const a=apexBrief('verified',{id:'a',status:'Lead'},'2026-12-07');
 assert.equal(a.contact,'Check Call Console for live readiness');assert.equal(a.followup,'No valid follow-up recorded');assert.equal(a.historyCount,null);
 const b=apexBrief('verified',{id:'b',status:'DNC',followUp:'2026-12-06',timeline:[{}]},'2026-12-07');
 assert.equal(b.contact,'Restricted — internal review only');assert.equal(b.action,'Review restriction with owner; do not contact.');
 assert.equal(b.followup,'Overdue · 2026-12-06');assert.equal(b.historyCount,null);
});
test('account briefing gives appropriate internal next steps without inferring sales or product ownership',()=>{
 const {apexBrief}=helpers();
 const b=apexBrief('verified',{id:'a',status:'Customer',followUp:'2026-12-07',productionFollowups:[{}]},'2026-12-07');
 assert.equal(b.action,'Review recorded delivery tasks and customer needs.');assert.equal(b.followup,'Due today · 2026-12-07');
 assert.equal(b.deliveryCount,1);assert.equal(b.historyCount,null);
});

test('headset diagnostic releases microphone tracks and never places calls',async()=>{
 const {apexHeadset}=helpers();let released=0,requests=0;
 const track={readyState:'live',stop(){released++;}};
 const result=await apexHeadset({isSecureContext:true,Twilio:{Device:class{}},navigator:{mediaDevices:{getUserMedia:async opts=>{requests++;assert.deepEqual(opts,{audio:true,video:false});return {getTracks:()=>[track],getAudioTracks:()=>[track]};}}}});
 assert.equal(result.microphone,true);assert.equal(result.voiceSdk,true);assert.equal(released,1);assert.equal(requests,1);assert.equal(result.providerVerified,false);
});
test('headset diagnostic handles denied permission and insecure context without implying provider readiness',async()=>{
 const {apexHeadset}=helpers();
 const denied=await apexHeadset({isSecureContext:true,navigator:{mediaDevices:{getUserMedia:async()=>{throw Error('denied');}}}});
 assert.equal(denied.microphone,false);assert.equal(denied.providerVerified,false);
 const insecure=await apexHeadset({isSecureContext:false,navigator:{mediaDevices:{getUserMedia:async()=>{throw Error('must not prompt');}}}});
 assert.equal(insecure.microphone,false);assert.equal(insecure.providerVerified,false);
});

test('placeholder timeline is not authoritative CRM notes; count only the loaded history response',()=>{
 const {apexBrief}=helpers(),a={id:'a',timeline:[]};
 assert.equal(apexBrief('verified',a,'2026-12-07').historyCount,null);
 assert.equal(apexBrief('verified',a,'2026-12-07',[{},{}]).historyCount,2);
 assert.equal(apexBrief('verified',a,'2026-12-07',[]).historyCount,0);
});

test('workspace finder matches task aliases without exposing unavailable navigation',()=>{
 const {apexNavMatches}=helpers(),items=[{view:'accounts',label:'My Accounts',available:true},{view:'academy',label:'My Training',available:true},{view:'profile',label:'My Profile',available:false}];
 assert.deepEqual(apexNavMatches(items,'customer').map(x=>x.view),['accounts']);
 assert.deepEqual(apexNavMatches(items,'course').map(x=>x.view),['academy']);
 assert.deepEqual(apexNavMatches(items,'profile'),[]);
 assert.deepEqual(apexNavMatches(items,''),[]);
});

 test('workspace finder occupies a full bounded grid row and wraps labels on mobile',()=>{const css=read('public/sbc-account-manager-v1.css');assert.match(css,/#sbcAmWorkspaceFinder\s*\{[^}]*grid-column:1\/-1[^}]*min-width:0/);assert.match(css,/#sbcAmWorkspaceFinder input\s*\{[^}]*min-width:0[^}]*max-width:100%/);assert.match(css,/#sbcAmWorkspaceResults button\s*\{[^}]*white-space:normal[^}]*overflow-wrap:anywhere/);assert.match(html,/id="sbcAmWorkspaceFinder"/);});
