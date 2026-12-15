'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../enterprise/sbc-api-read-pressure-v1.cjs');
function harness(){let now=1000,publicHits=0,prechecks=0,lookups=0;const users={a:{id:'a',tenantId:1,active:true,role:'owner'},b:{id:'b',tenantId:1,active:true,role:'account_manager'}};const gate=P.create({publicLimit:(_q,_s,n)=>{publicHits++;n()},precheckLimit:(_q,_s,n)=>{prechecks++;n()},sessionUser:async q=>{lookups++;return users[q.cookie]||null},hasCredential:q=>Boolean(q.cookie),clock:()=>now,windowMs:1000,max:2});
 function request(cookie,originalUrl='/api/bootstrap',method='GET'){return new Promise((resolve,reject)=>{const req={cookie,originalUrl,method};const headers={};const res={setHeader:(k,v)=>headers[k]=v,status:code=>({json:data=>resolve({code,headers,data,req})})};gate.middleware(req,res,e=>e?reject(e):resolve({code:200,req}));});}
 return {gate,request,tick:()=>now+=1000,stats:()=>[publicHits,prechecks,lookups]};}
test('two verified employees have independent quotas and one-time identity reuse',async()=>{const h=harness();const a=await h.request('a');assert.equal(h.gate.consume(a.req).id,'a');assert.equal(h.gate.consume(a.req),null);assert.equal((await h.request('a')).code,200);const blocked=await h.request('a');assert.equal(blocked.code,429);assert.equal(blocked.headers['Retry-After'],'1');assert.equal((await h.request('b')).code,200);h.tick();assert.equal((await h.request('a')).code,200);});
test('forged credentials do not obtain private quota and precheck precedes lookup',async()=>{const h=harness();const a=await h.request('forged');assert.equal(h.gate.consume(a.req),null);assert.deepEqual(h.stats(),[1,1,1]);});
test('public routes, writes, encoded paths and unknown endpoints keep original limit',async()=>{const h=harness();for(const [url,method] of [['/api/login','POST'],['/api/health','GET'],['/api/settings','PUT'],['/api/%62ootstrap','GET'],['/api/unknown','GET']])await h.request('a',url,method);assert.deepEqual(h.stats(),[5,0,0]);});
test('unauthenticated reads retain the public limit',async()=>{const h=harness();await h.request('');assert.deepEqual(h.stats(),[1,0,0]);});
test('session-store failures cannot grant elevated read allowance',async()=>{let publicHits=0;const gate=P.create({publicLimit:(_q,_s,n)=>{publicHits++;n()},precheckLimit:(_q,_s,n)=>n(),sessionUser:async()=>{throw Error('SESSION_STORE_UNAVAILABLE')},hasCredential:()=>true});const req={method:'GET',originalUrl:'/api/bootstrap'};await new Promise((resolve,reject)=>gate.middleware(req,{},e=>e?reject(e):resolve()));assert.equal(publicHits,1);assert.equal(gate.consume(req),null);});

test('HR and Academy roster reads use verified quota but writes and other HR routes retain original protection',async()=>{const h=harness();for(const url of ['/api/hr/overview','/api/hr/sales-compensation?month=2026-12','/api/hr/drafts','/api/v9/onboarding','/api/hr/employees/user_123','/api/sbc/academy-am/v1/owner/roster?lang=en']){assert(P.eligible({method:'GET',originalUrl:url}),url);assert(!P.eligible({method:'POST',originalUrl:url}),url);}assert(!P.eligible({method:'GET',originalUrl:'/api/hr/employees/user_123/profile'}));assert(!P.eligible({method:'GET',originalUrl:'/api/hr/employees/%2e%2e'}));const r=await h.request('a','/api/hr/overview');assert.equal(h.gate.consume(r.req).id,'a');await h.request('forged','/api/hr/employees/user_123');assert.deepEqual(h.stats(),[1,2,2]);});

test('assigned-account read workflows use bounded authenticated allowance without relaxing writes',async()=>{
 const h=harness();
 for(const url of ['/api/v6606/crm/account-portfolios/mine','/api/v6606/crm/account-portfolios/followup-queue','/api/v6606/crm/account-portfolios/lead_123/history','/api/v6606/crm/account-portfolios/lead_123/call-history','/api/v6606/crm/account-portfolios/lead_123/call-readiness','/api/v6606/crm/account-portfolios/lead_123/call-preflight']){
  assert(P.eligible({method:'GET',originalUrl:url}),url);
  assert(!P.eligible({method:'POST',originalUrl:url}),url);
 }
 assert(!P.eligible({method:'GET',originalUrl:'/api/v6606/crm/account-portfolios/a%2Fb/history'}));
 assert(!P.eligible({method:'GET',originalUrl:'/api/v6606/crm/account-portfolios/a/transfer'}));
 for(const url of ['/api/v6606/crm/account-portfolios/mine','/api/v6606/crm/account-portfolios/lead_123/history']){
  const r=await h.request('b',url);assert.equal(h.gate.consume(r.req).id,'b');
 }
 assert.equal((await h.request('b','/api/v6606/crm/account-portfolios/mine')).code,429);
 assert.equal((await h.request('a','/api/v6606/crm/account-portfolios/mine')).code,200);
});
test('Miami business day drives AM follow-up dates even when employee is overseas',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const source=fs.readFileSync(path.join(__dirname,'../public/sbc-account-manager-v1.js'),'utf8');
 const start=source.indexOf(' const localToday='),end=source.indexOf('\n let pendingQuick=',start);
 const miami=source.indexOf(' function miamiToday('),miamiEnd=source.indexOf('\n const amProducts=',miami);
 const FakeDate=class extends Date{constructor(...a){super(...(a.length?a:['2026-12-15T22:30:00Z']));}getFullYear(){return 2026}getMonth(){return 11}getDate(){return 16}};
 const today=vm.runInNewContext(source.slice(miami,miamiEnd)+source.slice(start,end)+'\nlocalToday',{Intl,Date:FakeDate});
 assert.equal(today(),'2026-12-15');
 assert.equal(source,fs.readFileSync(path.join(__dirname,'../browser_public/sbc-account-manager-v1.js'),'utf8'));
});

test('server accepts same-day Miami follow-up after UTC midnight and rejects previous business day',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const s=fs.readFileSync(path.join(__dirname,'../routes/account-portfolios-v1.cjs'),'utf8');
 const start=s.indexOf('function validateDueDate('),end=s.indexOf('\nconst stamp=',start);
 const DateAt=class extends Date{constructor(...a){super(...(a.length?a:['2026-12-16T03:30:00Z']));}static now(){return Date.parse('2026-12-16T03:30:00Z');}};
 const validate=vm.runInNewContext(s.slice(start,end)+'\nvalidateDueDate',{Date:DateAt,Intl});
 assert.equal(validate('2026-12-15'),'2026-12-15');
 assert.throws(()=>validate('2026-12-14'),/FOLLOW_UP_DATE_INVALID/);
 assert.throws(()=>validate('2026-02-30'),/FOLLOW_UP_DATE_INVALID/);
});
