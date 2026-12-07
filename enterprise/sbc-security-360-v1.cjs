'use strict';
// Read-only, bounded evidence. No secret values, identifiers, request bodies, IPs or metadata leave the server.
const VERSION='2026-12-07-security360-foundation';
const CONTROL_PLAN=Object.freeze([
 ['identity','Account takeover protection','CRITICAL','Review owner and staff MFA/passkeys, recovery codes and active sessions. Existing durable session store is not proof of MFA.'],
 ['access','Role and tenant isolation','CRITICAL','Run negative authorization and cross-tenant tests against authenticated staging accounts.'],
 ['audit','Security audit coverage','CRITICAL','Verify denied and error events are recorded for protected routes and retained durably.'],
 ['secrets','Secrets and provider access','CRITICAL','Review scoped credentials, rotation and repository secret scanning; never export values.'],
 ['dependencies','Dependency vulnerabilities','HIGH','Review production dependency audit for the exact deployed commit.'],
 ['backup','Backup and restoration','CRITICAL','Verify encrypted offsite backup and isolated restoration; a manifest alone is not a backup.'],
 ['edge','Request abuse and edge protection','HIGH','Verify rate limits, TLS and WAF with provider configuration and controlled tests.'],
 ['payments','Payment integrity','CRITICAL','Verify signed webhook and captured-payment reconciliation on staging.'],
 ['training','Phishing and impersonation','HIGH','Train staff to independently verify credential, payment and account-change requests.'],
 ['incident','Incident response','HIGH','Run a tabletop exercise and verify session revocation, recovery and evidence preservation.'],
 ['external','Other SBC properties and providers','CRITICAL','Independently audit Office Box, public sites, Project Zero, GitHub, GoDaddy, Square and email.']
]);
function unavailable(){return {status:'UNAVAILABLE',counts:null,sampleSize:null,truncated:null,coverageComplete:false,scope:'Tenant audit ledger; preceding 24 hours; at most 500 recent records.'};}
function tenantId(value){if(value==null||!(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/).test(String(value)))throw Error('INVALID_TENANT');return String(value);}
async function readAudit(pool,tenant){const id=tenantId(tenant);if(!pool||typeof pool.query!=='function')return unavailable();
 try{const [rows]=await pool.query({sql:'SELECT outcome FROM sbc_tenant_audit_ledger WHERE tenant_id=? AND created_at >= UTC_TIMESTAMP() - INTERVAL 24 HOUR ORDER BY created_at DESC LIMIT 501',timeout:5000},[id]);if(!Array.isArray(rows)||rows.some(r=>!['ALLOW','DENY','ERROR'].includes(r.outcome)))return unavailable();const counts={ALLOW:0,DENY:0,ERROR:0};for(const r of rows.slice(0,500))counts[r.outcome]++;return {status:'OBSERVED_SAMPLE',counts,sampleSize:Math.min(rows.length,500),truncated:rows.length>500,coverageComplete:false,scope:'Tenant audit ledger; preceding 24 hours; at most 500 recent records. Not all requests or threats.'};}catch{return unavailable();}
}
async function snapshot({pool,tenant,now=()=>new Date()}={}){const audit=await readAudit(pool,tenant);const controls=CONTROL_PLAN.map(([id,title,priority,next])=>({id,title,priority,next,status:id==='audit'&&audit.status==='OBSERVED_SAMPLE'?'PARTIAL_EVIDENCE':'UNVERIFIED'}));return {version:VERSION,generatedAt:now().toISOString(),audit,controls,score:null,coverageComplete:false,readOnly:true,alerts:audit.counts&&audit.counts.DENY+audit.counts.ERROR>0?[{severity:'REVIEW',message:'Denied or errored audit events observed. Review authorized incident evidence; this alone does not establish an intrusion.'}]:[],limitations:'This is a bounded audit sample and control review plan, not a vulnerability scan, intrusion detector, or security certification. No automatic access changes.'};}
function register(app,{auth,ownerOnly,getContext}){app.get('/api/owner/security360/status',auth,ownerOnly,async(req,res)=>{res.setHeader('Cache-Control','no-store');if(req.user?.role!=='owner')return res.status(403).json({ok:false,error:'OWNER_REQUIRED'});let tenant;try{tenant=tenantId(req.tenantId);}catch{return res.status(403).json({ok:false,error:'VALIDATED_TENANT_REQUIRED'});}try{return res.json({ok:true,...await snapshot({tenant,pool:getContext().mysqlPool})});}catch{return res.status(503).json({ok:false,error:'SECURITY_EVIDENCE_UNAVAILABLE'});}});}
module.exports={VERSION,readAudit,snapshot,register};
