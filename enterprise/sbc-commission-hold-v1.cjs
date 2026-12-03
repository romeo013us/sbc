'use strict';
const HOLD_TIERS=new Set(['standard_hold_v1','senior_hold_v1']);
const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
function day(value){
 const d=new Date(value);if(!Number.isFinite(+d))throw Error('INVALID_COMMISSION_HOLD_DATE');
 const p=fmt.formatToParts(d);return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-');
}
function first(month,offset){const d=new Date(month+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+offset);return d.toISOString().slice(0,10);}
function schedule(month,captures=[],asOf=Date.now()){
 if(typeof month!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)||!Array.isArray(captures)||captures.length>10000)throw Error('INVALID_COMMISSION_HOLD_INPUT');
 const today=day(asOf);let payday=first(month,2),latestMaturity=null;
 for(const value of captures){
  const captured=day(value);if(captured.slice(0,7)!==month)throw Error('INVALID_COMMISSION_HOLD_MONTH');
  const end=new Date(captured+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+31);
  const maturity=end.toISOString().slice(0,10);
  if(!latestMaturity||maturity>latestMaturity)latestMaturity=maturity;
 }
 if(latestMaturity&&payday<latestMaturity)payday=first(latestMaturity.slice(0,7),latestMaturity.endsWith('-01')?0:1);
 return {salesMonth:month,payday,latestMaturity,minimumHoldDays:30,holdElapsed:today>=payday,separateFromBasePayroll:true,timezone:'America/New_York',paymentInitiated:false};
}
module.exports={schedule,isHoldTier:tier=>HOLD_TIERS.has(tier)};
