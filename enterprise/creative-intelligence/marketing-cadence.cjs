'use strict';
// One authoritative four-hour UTC cadence. Local labels are derived, never hard-coded.
const INTERVAL=4*3600000,ANCHOR=Date.parse('2026-11-27T18:39:00Z');
const dateFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
const clockFormat=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const businessDate=at=>dateFormat.format(new Date(at));
const currentSlot=at=>ANCHOR+Math.floor((at-ANCHOR)/INTERVAL)*INTERVAL;
const validDate=day=>typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day;
function daySlots(day){
 if(!validDate(day))return [];
 const midnight=Date.parse(day+'T00:00:00Z'),slots=[];
 for(let at=currentSlot(midnight);at<midnight+32*3600000;at+=INTERVAL){
  if(at<ANCHOR||businessDate(at)!==day)continue;
  const local=clockFormat.format(new Date(at));
  slots.push({at,slot:local.slice(0,2),label:local+' ET'});
 }
 return slots;
}
function isFourHourSlot(date,slot){return typeof slot==='string'&&daySlots(date).some(s=>s.label===slot+' ET');}
function validLedgerSlot(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return false;const [date,slot]=value.split('T');return validDate(date)&&(['10:00','22:00'].includes(slot)||isFourHourSlot(date,slot));}
const MAX_CAMPAIGNS=183,MAX_ASSETS=MAX_CAMPAIGNS*3;
module.exports=Object.freeze({ANCHOR,INTERVAL,currentSlot,daySlots,validDate,isFourHourSlot,validLedgerSlot,MAX_CAMPAIGNS,MAX_ASSETS});
