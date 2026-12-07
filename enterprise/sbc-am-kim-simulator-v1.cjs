'use strict';
const crypto=require('node:crypto'),config=require('./sbc-am-kim-personas-v1.json');
const PERSONAS=Object.freeze(config.personas),TTL=3600000;
const fail=(code,status=422)=>{throw Object.assign(Error(code),{status});};
function publicPersonas(){return PERSONAS.map(({id,title,industry,opening})=>({id,title,industry,opening,fictional:true}));}
function create({now=Date.now,durable=false}={}){
 const memory=new Map();
 // Guided certification sessions live inside the existing detached training transaction.
 // Optional practice retains its original in-memory store; no new DB or external call.
 function store(ctx){if(!durable)return memory;if(!ctx?.s||typeof ctx.s!=='object')fail('KIM_GUIDED_STORE_REQUIRED',503);const rows=Array.isArray(ctx.s.amGuidedKimSessions)?ctx.s.amGuidedKimSessions:[];const sessions=new Map();for(const row of rows){const p=PERSONAS.find(x=>x.id===row.personaId);if(p&&typeof row.id==='string'&&Number.isFinite(row.at)&&Array.isArray(row.seen))sessions.set(row.id,{...row,p,seen:new Set(row.seen)});}return sessions;}
 function save(ctx,sessions){if(durable)ctx.s.amGuidedKimSessions=[...sessions.values()].map(({p,seen,...row})=>({...row,personaId:p.id,seen:[...seen]}));}
 function identity(ctx){if(ctx?.user?.role!=='account_manager'||!ctx.user.id||!Number.isSafeInteger(ctx.tenant)||ctx.tenant<1)fail('KIM_ROLE_DENIED',403);return JSON.stringify([ctx.tenant,String(ctx.user.id)]);}
 function sweep(sessions){for(const [id,s] of sessions)if(now()-s.at>=TTL)sessions.delete(id);}
 function lookup(ctx,id,sessions){const owner=identity(ctx);sweep(sessions);const s=sessions.get(id);if(!s||s.owner!==owner)fail('KIM_SESSION_NOT_FOUND',404);return s;}
 function view(s){const p=s.p,stage=s.stage;let choices=[],prompt='';
  if(stage==='discovery'){prompt='Ask a meaningful question about this business. Two distinct topics unlock a recommendation.';choices=p.questions.map(q=>q.question);}
  if(stage==='pitch'){prompt='Recommend a suitable solution and explain the actual pricing basis.';choices=p.pitch.choices;}
  if(stage==='objection'){prompt=p.objections[s.objection].prompt;choices=p.objections[s.objection].choices;}
  if(stage==='close'){prompt='Agree on a clear next step.';choices=p.close.choices;}
  const result=stage==='complete'?{score:Object.values(s.points).reduce((a,b)=>a+b,0),categories:{...s.points},passed:Object.values(s.points).reduce((a,b)=>a+b,0)>=85&&!s.prematurePitch&&!s.critical,criticalFlags:[...(s.prematurePitch?['prematurePitch']:[]),...(s.critical?['unsafeOrIncorrectRecommendation']:[])],certificationCredit:false,liveOutreachAuthorized:false,paymentAuthorized:false}:null;
  return {id:s.id,personaId:p.id,title:p.title,revision:s.rev,stage,discoveryCount:s.seen.size,prematurePitch:s.prematurePitch,prompt,choices:[...choices],transcript:s.transcript.map(x=>({...x})),feedback:s.feedback,result,practiceOnly:true,mode:'guided-scripted'};
 }
 function start(ctx,id){const owner=identity(ctx),sessions=store(ctx);sweep(sessions);const p=PERSONAS.find(x=>x.id===id);if(!p)fail('KIM_PERSONA_UNKNOWN',404);
  for(const [key,s] of sessions)if(s.owner===owner)sessions.delete(key);
  if(sessions.size>=500)fail('KIM_SESSION_CAPACITY',429);
  const s={id:crypto.randomUUID(),owner,p,at:now(),rev:0,stage:'discovery',seen:new Set(),objection:0,prematurePitch:false,critical:false,points:{discovery:0,productAccuracy:0,rapportClarity:0,closingNextSteps:0},transcript:[{speaker:'Kim',text:p.opening}],feedback:'Ask about the customer before offering a product.'};sessions.set(s.id,s);save(ctx,sessions);return view(s);
 }
 function resumeOrStart(ctx,id){const owner=identity(ctx),sessions=store(ctx);sweep(sessions);const active=[...sessions.values()].find(s=>s.owner===owner&&s.p.id===id&&s.stage!=='complete');return active?view(active):start(ctx,id);}
 function act(ctx,id,input){const sessions=store(ctx),s=lookup(ctx,id,sessions),p=s.p;const {kind,choice,revision}=input||{};if(revision!==s.rev)fail('KIM_REVISION_CONFLICT',409);if(s.stage==='complete')fail('KIM_SESSION_COMPLETE',409);if(s.rev>=20)fail('KIM_ATTEMPT_TURN_LIMIT',409);
  if(kind==='pitch'&&s.stage==='discovery'){s.prematurePitch=true;s.feedback='Premature pitch: this attempt cannot earn mastery. Ask two distinct qualifying questions, then retry for a clean pass.';s.transcript.push({speaker:'Kim',text:'Hold on. You do not know enough about my business yet. Ask how we operate first.'});}
  else if(kind==='question'&&s.stage==='discovery'){if(!Number.isInteger(choice)||!p.questions[choice])fail('KIM_CHOICE_INVALID');const q=p.questions[choice];s.transcript.push({speaker:'AM',text:q.question},{speaker:'Kim',text:q.fact});s.seen.add(choice);s.points.discovery=Math.min(30,s.seen.size*15);s.feedback=s.seen.size>=2?'Discovery complete. Recommend the best fit.':'Ask about a different business topic.';if(s.seen.size>=2)s.stage='pitch';}
  else if(kind===s.stage&&['pitch','objection','close'].includes(kind)){
   const item=kind==='pitch'?p.pitch:kind==='objection'?p.objections[s.objection]:p.close;if(!Number.isInteger(choice)||choice<0||choice>=item.choices.length)fail('KIM_CHOICE_INVALID');const ok=choice===item.correct;s.transcript.push({speaker:'AM',text:item.choices[choice]});
   s.feedback=ok?'Good decision. '+item.choices[item.correct]:'Review the appropriate response: '+item.choices[item.correct];
   if(kind==='pitch'){s.points.productAccuracy=ok?35:0;if(!ok)s.critical=true;s.stage='objection';s.transcript.push({speaker:'Kim',text:p.objections[0].prompt});}
   if(kind==='objection'){s.points.rapportClarity+=ok?(s.objection===0?8:7):0;if(!ok)s.critical=true;s.objection++;if(s.objection===p.objections.length){s.stage='close';s.transcript.push({speaker:'Kim',text:'What would happen next?'});}else s.transcript.push({speaker:'Kim',text:p.objections[s.objection].prompt});}
   if(kind==='close'){s.points.closingNextSteps=ok?20:0;if(!ok)s.critical=true;s.stage='complete';s.transcript.push({speaker:'Kim',text:ok?'That sounds like a reasonable next step.':'I am not comfortable moving forward with that.'});}
  }else fail('KIM_STAGE_INVALID');
  s.rev++;s.at=now();save(ctx,sessions);return view(s);
 }
 return Object.freeze({start,act,resumeOrStart});
}
module.exports={PERSONAS,publicPersonas,create};
