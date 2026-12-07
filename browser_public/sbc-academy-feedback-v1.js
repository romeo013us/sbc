'use strict';
(function(root){
const fields=['learn','deepDive'];
function ordered(course,sequence){const modules=Array.isArray(course?.modules)?course.modules:[];return Array.isArray(sequence)?sequence.map(id=>modules.find(m=>m.id===id)).filter(Boolean):modules;}
function chapters(course,sequence,complete,available,current){return ordered(course,sequence).map((m,i)=>({number:i+1,id:m.id,title:m.title,status:complete.has(m.id)?'complete':m.id===current?'current':available.has(m.id)?'available':'locked',available:available.has(m.id)}));}
function reference(course,id,query='',lang='en'){const m=ordered(course).find(x=>x.id===id);if(!m)return [];const text=lang==='es'?m.translations?.es?.deepDive:m.lesson?.deepDive;const q=String(query).trim().toLocaleLowerCase();return (Array.isArray(text)?text:[]).filter(x=>typeof x==='string'&&(!q||x.toLocaleLowerCase().includes(q)));}
function playbook(course,user,date,sequence){
 const who=String(user?.name||'SBC employee').replace(/[\r\n]/g,' ').slice(0,120);
 const header='SUCCESSFUL BY CHOICE LLC | INTERNAL TRAINING | '+who+' | '+date;
 const lines=[header,'SBC MASTER PLAYBOOK — Account Manager Academy 360','We build new businesses. We fix old businesses. And we help businesses find business.','Because Why Not?','Study reference only. Current approved catalog, signed terms and owner guidance control. No quiz answers or employee evidence. Do not redistribute.',''];
 const modules=ordered(course,sequence);lines.push('CONTENTS',...modules.map((m,i)=>'Chapter '+(i+1)+' — '+m.title),'');
 for(const [i,m] of modules.entries()){lines.push(header,'Chapter '+(i+1)+' — '+String(m.title||''),String(m.description||''));for(const k of fields){for(const p of (Array.isArray(m.lesson?.[k])?m.lesson[k]:[])){if(typeof p==='string')lines.push('• '+p);}}if(typeof m.lesson?.practice?.prompt==='string')lines.push('Practice: '+m.lesson.practice.prompt);lines.push('');}
 lines.push('Official references: https://sbcmia.com/ | https://sbcwebsites.com/ | https://sbcmia.com/office-box.php','Ask the owner when a price, scope, policy or customer permission is unclear.',header);
 return lines.join('\n');
}
const allowed=new Set(['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','audio/aac','audio/x-m4a']);
function audioOK(f){return Boolean(f&&Number.isSafeInteger(f.size)&&f.size>0&&f.size<=10000000&&allowed.has(String(f.type).split(';')[0].toLowerCase()));}
const api=Object.freeze({playbook,audioOK,chapters,reference});if(typeof module==='object'&&module.exports)module.exports=api;else root.SBC_ACADEMY_FEEDBACK=api;
})(typeof window==='undefined'?globalThis:window);
