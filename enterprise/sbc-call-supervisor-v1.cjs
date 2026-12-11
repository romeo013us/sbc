'use strict';
// Read-only owner supervisor projection. No audio, interception or call creation.
const providerSid=s=>/^CA[a-f0-9]{32}$/i.test(String(s||''));
const statuses=new Set(['queued','initiated','ringing','in-progress','completed','busy','failed','no-answer','canceled']);
const terminal=new Set(['completed','busy','failed','no-answer','canceled']);
async function snapshot({rows=[],tenant,people=[],providerReady=false,readStatus,limit=10}){
 const scope=Number(tenant);if(!Number.isSafeInteger(scope)||scope<=0)throw Error('TENANT_REQUIRED');
 const candidates=[];let coverageComplete=providerReady&&rows.length<251;
 for(const row of rows){
  if(Number(row.tenant_id)!==scope)continue;
  let m;try{m=JSON.parse(row.meta_json)}catch{coverageComplete=false;continue}
  if(!m||Number(m.tenantId)!==scope){coverageComplete=false;continue}
  if(m.status!=='DIALING')continue;
  const actor=people.find(p=>String(p.id)===String(m.actorId)&&Number(p.tenantId??p.tenant_id)===scope&&p.role==='account_manager'&&p.active!==false);
  if(!actor){coverageComplete=false;continue;}
  candidates.push({attemptId:String(row.id),manager:String(actor.name||actor.displayName||actor.id).slice(0,100),
   startedAt:String(m.startedAt||'').slice(0,40),sid:providerSid(m.childCallSid)?m.childCallSid:null});
 }
 if(candidates.length>limit)coverageComplete=false;
 const calls=await Promise.all(candidates.slice(0,limit).map(async c=>{
  let state='UNVERIFIED',verifiedAt=null;
  if(providerReady&&c.sid&&typeof readStatus==='function'){
   try{const status=String(await readStatus(c.sid)).toLowerCase();
    if(statuses.has(status)){state=status==='in-progress'?'CONNECTED':terminal.has(status)?'ENDED':status.toUpperCase();verifiedAt=new Date().toISOString();}
   }catch{}
  }
  if(!verifiedAt)coverageComplete=false;
  const {sid,...safe}=c;
  return {...safe,state,verifiedAt};
 }));
 return {calls,coverageComplete,audioAvailable:false,scope:'Recent SBC browser call attempts only; external calls are not covered.'};
}
module.exports={snapshot};
