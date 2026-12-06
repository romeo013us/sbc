'use strict';
const {createHash,randomBytes}=require('node:crypto');
const ORIGIN='https://command.sbcmia.com',RESOURCE=ORIGIN+'/mcp/sbc-marketing',REDIRECT='https://chatgpt.com/connector_platform_oauth_redirect',SCOPE='marketing.read marketing.draft';
const hash=v=>createHash('sha256').update(v).digest('hex');
const newOpaque=()=>randomBytes(32).toString('base64url');
const opaque=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
const clientId=v=>typeof v==='string'&&/^sbc-client-[a-f0-9]{32}$/.test(v);
const bearer=v=>typeof v==='string'&&/^Bearer [A-Za-z0-9_-]{43}$/.test(v)?v.slice(7):null;
function pkce(v){if(typeof v!=='string'||!/^[A-Za-z0-9._~-]{43,128}$/.test(v))throw Error('INVALID_PKCE');return createHash('sha256').update(v).digest('base64url');}
function authorizeInput(q){
 if(!q||q.response_type!=='code'||!clientId(q.client_id)||q.redirect_uri!==REDIRECT||q.resource!==RESOURCE||q.scope!==SCOPE||typeof q.state!=='string'||q.state.length<1||q.state.length>1024||/[\u0000-\u001f\u007f]/.test(q.state)||q.code_challenge_method!=='S256'||!opaque(q.code_challenge))throw Error('INVALID_AUTHORIZATION_REQUEST');
 return {response_type:'code',client_id:q.client_id,redirect_uri:REDIRECT,resource:RESOURCE,scope:SCOPE,state:q.state,code_challenge:q.code_challenge,code_challenge_method:'S256'};
}
const products=Object.freeze({website:['SBC Business Packages','https://sbcmia.com/contact.php'],officebox:['Office Box','https://sbcmia.com/office-box.php'],print:['Print & Business Cards','https://sbcmia.com/contact.php'],visibility:['SBC Business Packages','https://sbcmia.com/contact.php'],hosting:['SBC Business Packages','https://sbcwebsites.com/']});
const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v);
function draftInput(q,owner,client){
 if(!q||Object.keys(q).sort().join(',')!=='body,platform,product,request_id,title'||!str(q.title,120)||!str(q.body,5000)||!['facebook','instagram','google'].includes(q.platform)||!Object.hasOwn(products,q.product)||typeof q.request_id!=='string'||!/^[a-zA-Z0-9_-]{12,96}$/.test(q.request_id))throw Error('INVALID_DRAFT');
 const [offer,link]=products[q.product],id='mcp-'+hash(JSON.stringify([owner,client,q.request_id])).slice(0,48),url=new URL(link);url.searchParams.set('utm_source',q.platform);url.searchParams.set('utm_medium','organic_social');url.searchParams.set('utm_campaign',id);
 return {id,title:q.title.trim(),body:q.body.trim(),platform:q.platform,offer,ctaUrl:url.href,mediaUrl:'',cta:'Book an appointment',status:'DRAFT'};
}
function activeOwner(users,tenant,owner){return Array.isArray(users)&&users.some(u=>String(u.id)===String(owner)&&Number(u.tenantId)===Number(tenant)&&u.tenantId!=null&&u.role==='owner'&&u.active!==false&&(!u.expiresAt||Date.parse(u.expiresAt)>Date.now()));}
const sec=[{type:'oauth2',scopes:SCOPE.split(' ')}],empty={type:'object',properties:{},additionalProperties:false};
const tools=[
 {name:'sbc_marketing_status',description:'Read current SBC marketing workflow counts and recorded verified publication receipt counts. Not provider live analytics or proof of sales.',inputSchema:empty,annotations:{readOnlyHint:true,openWorldHint:false},securitySchemes:sec,_meta:{securitySchemes:sec}},
 {name:'sbc_marketing_drafts',description:'List up to 25 recent SBC marketing draft/approval records with status. Returns no customer contact records.',inputSchema:empty,annotations:{readOnlyHint:true,openWorldHint:false},securitySchemes:sec,_meta:{securitySchemes:sec}},
 {name:'sbc_create_marketing_draft',description:'Save one new marketing social-copy draft to SBC Content Studio. Does not publish, schedule, approve, send email, upload artwork or alter existing posts. Review official artwork and claims in Command Center. Use a stable request_id on retry.',inputSchema:{type:'object',properties:{request_id:{type:'string',minLength:12,maxLength:96},platform:{type:'string',enum:['facebook','instagram','google']},product:{type:'string',enum:Object.keys(products)},title:{type:'string',maxLength:120},body:{type:'string',maxLength:5000}},required:['request_id','platform','product','title','body'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false},securitySchemes:sec,_meta:{securitySchemes:sec}}
];
module.exports={ORIGIN,RESOURCE,REDIRECT,SCOPE,hash,newOpaque,opaque,clientId,bearer,pkce,authorizeInput,draftInput,activeOwner,tools};
