'use strict';
const {daySlots}=require('./creative-intelligence/marketing-cadence.cjs');
const CHANNELS=Object.freeze(['facebook','instagram','linkedin','google']);
const TARGET=168, FLOOR=72;
const dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
function publicationSlots(day){return daySlots(day).flatMap(s=>CHANNELS.map(platform=>({key:day+'T'+s.label.slice(0,5)+' '+platform,at:new Date(s.at).toISOString(),hour:Number(s.slot),day,slot:s.slot,platform})));}
function resolvePublicationSlot(day,platform,slot){return publicationSlots(day).find(s=>s.platform===platform&&s.slot===slot);}
function planInventory(now,rows){
 if(!Number.isFinite(now)||!Array.isArray(rows))throw Error('INVALID_CREATIVE_PLAN');
 const today=dayFormat.format(new Date(now)),start=Date.parse(today+'T00:00:00Z');
 const slots=Array.from({length:9},(_,i)=>publicationSlots(new Date(start+i*86400000).toISOString().slice(0,10))).flat().filter(s=>Date.parse(s.at)>now).slice(0,TARGET);
 if(slots.length!==TARGET||new Set(slots.map(s=>s.key)).size!==TARGET)throw Error('INCOMPLETE_SLOT_PLAN');
 const active=new Map(rows.filter(r=>['APPROVED','DRAFT'].includes(r.state)).map(r=>[r.key??r.slot_key,r]));
 const approved=slots.filter(s=>active.get(s.key)?.state==='APPROVED').length,drafts=slots.filter(s=>active.get(s.key)?.state==='DRAFT').length;
 return {slots,approved,drafts,missing:slots.filter(s=>!active.has(s.key)),low:approved<FLOOR,belowFloor:approved<TARGET,target:TARGET};
}
module.exports={publicationSlots,resolvePublicationSlot,planInventory,TARGET,FLOOR};
