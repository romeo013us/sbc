'use strict';
(function(root){
const fields=['learn','deepDive'];
function playbook(course,user,date){
 const who=String(user?.name||'SBC employee').replace(/[\r\n]/g,' ').slice(0,120);
 const header='SUCCESSFUL BY CHOICE LLC | INTERNAL TRAINING | '+who+' | '+date;
 const lines=[header,'SBC MASTER PLAYBOOK — Account Manager Academy 360','We build new businesses. We fix old businesses. And we help businesses find business.','Because Why Not?','Study reference only. Current approved catalog, signed terms and owner guidance control. No quiz answers or employee evidence. Do not redistribute.',''];
 for(const m of course?.modules||[]){lines.push(header,String(m.id||'')+' — '+String(m.title||''),String(m.description||''));for(const k of fields){for(const p of (Array.isArray(m.lesson?.[k])?m.lesson[k]:[])){if(typeof p==='string')lines.push('• '+p);}}if(typeof m.lesson?.practice?.prompt==='string')lines.push('Practice: '+m.lesson.practice.prompt);lines.push('');}
 lines.push('Official references: https://sbcmia.com/ | https://sbcwebsites.com/ | https://sbcmia.com/office-box.php','Ask the owner when a price, scope, policy or customer permission is unclear.',header);
 return lines.join('\n');
}
const allowed=new Set(['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','audio/aac','audio/x-m4a']);
function audioOK(f){return Boolean(f&&Number.isSafeInteger(f.size)&&f.size>0&&f.size<=10000000&&allowed.has(String(f.type).split(';')[0].toLowerCase()));}
const api=Object.freeze({playbook,audioOK});if(typeof module==='object'&&module.exports)module.exports=api;else root.SBC_ACADEMY_FEEDBACK=api;
})(typeof window==='undefined'?globalThis:window);
