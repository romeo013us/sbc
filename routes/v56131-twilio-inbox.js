'use strict';
const INTAKE=require('../enterprise/v56131-lead-intake');

function normalizePhone(v){return INTAKE.normalizePhone(v);}
function twilioUrl(req){
  const configured=String(process.env.SBC_TWILIO_WEBHOOK_PUBLIC_URL||'').trim();
  if(configured)return configured;
  const proto=String(req.headers['x-forwarded-proto']||req.protocol||'https').split(',')[0].trim();
  const host=String(req.headers['x-forwarded-host']||req.get('host')||'');
  return `${proto}://${host}${req.originalUrl}`;
}
function twilioAuthToken(){return String(process.env.SBC_TWILIO_AUTH_TOKEN||process.env.TWILIO_AUTH_TOKEN||'').trim();}
function validateTwilioRequest(req){
  const token=twilioAuthToken(); const signature=String(req.get('X-Twilio-Signature')||'').trim();
  if(!token||!signature)return false;
  try{
    const twilio=require('twilio');
    if(twilio?.validateRequest)return Boolean(twilio.validateRequest(token,signature,twilioUrl(req),req.body||{}));
  }catch{}
  return false;
}
function twiml(message){
  const body=String(message||'').slice(0,1500).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${body}</Message></Response>`;
}
function optOut(text){return /^(stop|stopall|unsubscribe|cancel|end|quit)$/i.test(String(text||'').trim());}
function optIn(text){return /^(start|unstop|yes|y|opt in|optin)$/i.test(String(text||'').trim());}
// Keep both signed Twilio endpoints on the same internal handoff path. Empty
// TwiML acknowledges a webhook without initiating another billable message.
async function receiveVerified(req,res,supervisor){
  const empty='<Response></Response>',b=req.body||{};
  const phone=String(b.From||'').trim(),message=String(b.Body||'').trim();
  const externalId=String(b.MessageSid||b.SmsMessageSid||'').trim();
  if(!phone||!message||!externalId)return res.status(400).send(empty);
  try{
    const result=await supervisor.handleInbound({channel:'sms',phone,message,externalId,storeSms:true});
    return res.status(result?.ok===true?200:202).send(empty);
  }catch{return res.status(503).send(empty);}
}
module.exports=function registerTwilioInbox(app,{getContext}){
  app.post('/webhooks/twilio/incoming-sms',async(req,res)=>{
    res.type('text/xml');
    if(!validateTwilioRequest(req))return res.status(403).send('<Response></Response>');
    return receiveVerified(req,res,getContext().REVENUE_SUPERVISOR);
  });
};
module.exports.receiveVerified=receiveVerified;
module.exports._test={optOut,optIn,twiml,normalizePhone};
