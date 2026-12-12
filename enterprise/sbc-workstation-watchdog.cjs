'use strict';
const {phone}=require('./sbc-call-command-voice-preflight-v2.cjs');
async function scan({pool,tenant,users,config,canRun}){
 if(typeof canRun!=='function'||canRun()!==true)throw Error('AGENT_POLICY_HOLD');
 if(!Number.isSafeInteger(tenant)||tenant<1||!pool||!Array.isArray(users))throw Error('AGENT_EVIDENCE_UNVERIFIED');
 const staff=users.filter(u=>u?.role==='account_manager'&&u.active!==false&&Number(u.tenantId??u.tenant_id)===tenant&&u.id&&(!u.expiresAt||Date.parse(u.expiresAt)>Date.now()));
 const groups=new Map();for(const u of staff){const id=String(u.id);if(groups.has(id))throw Error('AGENT_EVIDENCE_UNVERIFIED');groups.set(id,{total:0,missing:0});}
 const [rows]=await pool.query("SELECT id,assigned_to,phone,tenant_id FROM sbc_customers WHERE tenant_id=? AND COALESCE(assigned_to,'')<>'' AND COALESCE(status,'')<>'Deleted' ORDER BY id LIMIT 5001",[tenant]);
 if(canRun()!==true)throw Error('AGENT_POLICY_HOLD');
 if(!Array.isArray(rows)||rows.length>5000||rows.some(r=>Number(r.tenant_id)!==tenant||!r.id)||new Set(rows.map(r=>String(r.id))).size!==rows.length)throw Error('AGENT_EVIDENCE_UNVERIFIED');
 for(const r of rows){const g=groups.get(String(r.assigned_to));if(!g)continue;g.total++;if(!phone(r.phone))g.missing++;}
 const portfolios=[...groups.values()],missingPhones=portfolios.reduce((n,g)=>n+g.missing,0),allMissingPortfolios=portfolios.filter(g=>g.total>0&&g.missing===g.total).length;
 const providerBlocked=config?.configured===true&&config?.enabled===true?0:1;
 return {created:0,eligible:groups.size,held:portfolios.filter(g=>g.missing>0).length+providerBlocked,remaining:0,allMissingPortfolios,missingPhones,providerBlocked};
}
module.exports={scan};
