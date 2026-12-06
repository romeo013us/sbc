'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const P=require('../enterprise/sbc-marketing-ai-policy.cjs');
test('OAuth requests bind the registered redirect, fixed resource and S256 challenge',()=>{
 const q={response_type:'code',client_id:'sbc-client-'+ 'a'.repeat(32),redirect_uri:P.REDIRECT,resource:P.RESOURCE,scope:P.SCOPE,state:'abc123',code_challenge:'a'.repeat(43),code_challenge_method:'S256'};
 assert.equal(P.authorizeInput(q).resource,P.RESOURCE);
 for(const change of [{redirect_uri:'https://example.com'},{resource:'https://other.example/mcp'},{code_challenge_method:'plain'},{state:''},{scope:'admin'},{client_id:'unknown'}])assert.throws(()=>P.authorizeInput({...q,...change}));
 assert.equal(P.pkce('a'.repeat(43)),crypto.createHash('sha256').update('a'.repeat(43)).digest('base64url'));
 assert.throws(()=>P.pkce('short'));
});
test('draft policy is non-publishing, bounded, exact and idempotent',()=>{
 const q={request_id:'sbc-website-20261206-facebook',platform:'facebook',title:'Websites from $199',body:'Professional one-page websites from $199.',product:'website'};
 const a=P.draftInput(q,'owner1','sbc-client-'+ 'a'.repeat(32)),b=P.draftInput(q,'owner1','sbc-client-'+ 'a'.repeat(32));
 assert.equal(a.id,b.id);assert.equal(a.status,'DRAFT');assert.equal(a.mediaUrl,'');assert.equal(new URL(a.ctaUrl).origin,'https://sbcmia.com');assert.notEqual(a.id,P.draftInput(q,'owner2','sbc-client-'+ 'a'.repeat(32)).id);
 for(const change of [{platform:'linkedin'},{product:'unknown'},{body:''},{publish:true},{mediaUrl:'https://other.example/logo'},{request_id:'short'}])assert.throws(()=>P.draftInput({...q,...change},'owner1','client'));
});
test('MCP only advertises narrowly scoped draft and reporting tools',()=>{
 const t=P.tools;assert.deepEqual(t.map(x=>x.name),['sbc_marketing_status','sbc_marketing_drafts','sbc_create_marketing_draft']);assert.equal(t[0].annotations.readOnlyHint,true);assert.equal(t[2].annotations.readOnlyHint,false);assert.equal(t[2].annotations.idempotentHint,true);assert(t.every(x=>x.securitySchemes[0].type==='oauth2'));assert(!t.some(x=>/publish|send|approve|delete/.test(x.name)));
});
test('opaque credentials are not accepted from malformed or query-string input',()=>{const a=P.newOpaque();assert.equal(a.length,43);assert.equal(P.bearer('Bearer '+a),a);assert.equal(P.bearer('Bearer short'),null);assert.equal(P.bearer('Bearer '+a+' extra'),null);assert.notEqual(P.hash(a),a);});
test('owner identity must remain active and explicitly tenant-scoped',()=>{const u={id:'o',tenantId:1,role:'owner',active:true};assert(P.activeOwner([u],1,'o'));for(const bad of [{...u,tenantId:2},{...u,tenantId:undefined},{...u,active:false},{...u,role:'account_manager'},{...u,expiresAt:'2000-01-01'}])assert(!P.activeOwner([bad],1,'o'));});
test('connection is disabled until owner setup, unauthorized MCP calls cannot reach marketing tables',async()=>{
 const routes=new Map(),app={get:(p,...h)=>routes.set('GET '+p,h.at(-1)),post:(p,...h)=>routes.set('POST '+p,h.at(-1))};let calls=0;
 require('../routes/sbc-marketing-ai.cjs').register(app,{auth:()=>{},ownerOnly:()=>{},tenantOf:()=>1,corporateTenant:1,getPool:()=>({query:async()=>{calls++;throw Error('unexpected SQL')}}),getData:()=>({users:[]}),canWrite:()=>false});
 const res=()=>({code:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(v){this.body=v;return this;},end(){return this;}});
 let r=res();await routes.get('POST /mcp/sbc-marketing')({headers:{},body:{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'sbc_create_marketing_draft',arguments:{}}}},r);assert.equal(r.code,401);assert.equal(calls,0);
 r=res();await routes.get('POST /api/marketing/ai-connection/setup')({headers:{origin:P.ORIGIN},user:{id:'o',role:'owner'},body:{confirm:'ENABLE SBC MARKETING AI'}},r);assert.equal(r.code,423);assert.equal(calls,0);
 r=res();await routes.get('POST /mcp/sbc-marketing')({headers:{},body:{jsonrpc:'2.0',id:2,method:'tools/list'}},r);assert.equal(r.body.result.tools.length,3);assert.equal(calls,0);
});

test('owner setup refuses missing content schema before creating OAuth grants',async()=>{
 const routes=new Map(),app={get:(p,...h)=>routes.set('GET '+p,h.at(-1)),post:(p,...h)=>routes.set('POST '+p,h.at(-1))};
 const calls=[];const user={id:'o',role:'owner',tenantId:1,active:true};
 require('../routes/sbc-marketing-ai.cjs').register(app,{auth:()=>{},ownerOnly:()=>{},tenantOf:()=>1,corporateTenant:1,getPool:()=>({query:async(sql)=>{calls.push(sql);if(sql.includes('FROM sbc_marketing_content'))throw Object.assign(Error('missing'),{code:'ER_NO_SUCH_TABLE'});return [[]];}}),getData:()=>({users:[user]}),canWrite:()=>true});
 const r={code:200,setHeader(){},status(n){this.code=n;return this;},json(v){this.body=v;return this;}};
 await routes.get('POST /api/marketing/ai-connection/setup')({headers:{origin:P.ORIGIN},user,body:{confirm:'ENABLE SBC MARKETING AI'}},r);
 assert.equal(r.code,409);assert.equal(r.body.error,'MARKETING_CONTENT_SCHEMA_REQUIRED');assert.equal(calls.length,1);
 assert(calls[0].includes('FROM sbc_marketing_content'));
 assert(!r.body.clientSecret);
});
