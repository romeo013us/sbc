'use strict';
const L=require('./sbc-am-learn-earn-v1.cjs');
const TOPICS=L.study().topics;
const VERSION='2026.12.04.skill.1';
function fail(code,status=422){throw Object.assign(Error(code),{status});}
function records(s){return Array.isArray(s?.amSkillPractice)?s.amSkillPractice:[];}
function profile(s,tenant,userId){
 const topics=TOPICS.map(t=>{const r=records(s).filter(x=>x.version===VERSION&&x.tenantId===tenant&&x.userId===String(userId)&&x.topicId===t.id).at(-1);return {id:t.id,title:t.title,lastScore:r?.score??null,attempts:r?.attempts??0,lastAt:r?.at??null};});
 const scores=Object.fromEntries(topics.filter(t=>t.lastScore!==null).map(t=>[t.id,t.lastScore]));
 return {version:VERSION,topics,recommended:L.recommend(scores),certificationCredit:false,automaticPersonnelAction:false};
}
function record(s,tenant,userId,input){
 const t=TOPICS.find(t=>t.id===input?.topicId);
 if(!t||!Array.isArray(input?.answers)||input.answers.length!==t.quiz.length||input.answers.some((a,i)=>!Number.isInteger(a)||a<0||a>=t.quiz[i].choices.length))fail('SKILL_ANSWERS_INVALID');
 const score=Math.round(100*input.answers.filter((a,i)=>a===t.quiz[i].correct).length/t.quiz.length);
 const rows=records(s),prior=rows.find(r=>r.tenantId===tenant&&r.userId===String(userId)&&r.topicId===t.id);
 if(!prior&&rows.length>=10000)fail('SKILL_PROFILE_CAPACITY',429);
 const entry={version:VERSION,tenantId:tenant,userId:String(userId),topicId:t.id,score,attempts:Math.min(100000,(prior?.attempts||0)+1),at:new Date().toISOString()};
 s.amSkillPractice=rows.filter(r=>!(r.tenantId===tenant&&r.userId===String(userId)&&r.topicId===t.id)).concat(entry);
 return {score,topicId:t.id,certificationCredit:false,feedback:t.quiz.map((q,i)=>({correct:input.answers[i]===q.correct,feedback:q.feedback}))};
}
module.exports={profile,record};
