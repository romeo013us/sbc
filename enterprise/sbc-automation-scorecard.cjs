'use strict';
const {supportSummary}=require('./sbc-automation-review.cjs');
const {rolePattern}=require('./sbc-nextday-candidate-readiness-v1.cjs');
const goals=[
 ['Deterministic automation',100],['Revenue protection',99],['Data integrity',99],
 ['Voice authorization',99],['Departmental integration',98],['Financial controls',99],
 ['Failure recovery',98],['Security',99],['Cost efficiency',99],['Production reliability',98]
];
const targets=Object.freeze(goals.map(([label,tenths])=>Object.freeze({label,target:tenths/10})));
const targetAverage=goals.reduce((n,[,v])=>n+v,0)/(goals.length*10);
const count=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:
 typeof v==='string'&&/^\d+$/.test(v)&&Number.isSafeInteger(Number(v))?Number(v):null;
async function single(pool,sql,tenant,fields){
 try{
  const [rows]=await pool.query(sql,[tenant]);
  if(rows?.length!==1)return null;
  const result=Object.fromEntries(fields.map(k=>[k,count(rows[0][k])]));
  return Object.values(result).includes(null)?null:result;
 }catch{return null;}
}
async function schema(pool){
 const required={
  sbc_monetization_queue:['id','tenant_id','status','attempts','payload_json','available_at','event_type','idempotency_key','last_error','created_at','updated_at'],
  sbc_revenue_event_jobs:['id','tenant_id','event_type','entity_type','entity_id','status','payload_json','attempts','created_at','updated_at'],
  sbc_activities:['id','tenant_id','activity_type','message','meta_json','created_at'],
  sbc_revenue_touch_suppression:['tenant_id','contact_id','suppressed','channel','id'],
  sbc_lead_consent_registry:['tenant_id','phone','contact_id','suppressed','id'],
  sbc_connect_messages_v1:['tenant_id','sender_id','recipient_id','created_at','read_at','priority','message','id'],
  sbc_revenue_control:['tenant_id','sales_kill','global_kill','outbound_kill']
 };
 try{
  const [rows]=await pool.query(`SELECT c.TABLE_NAME AS tbl,c.COLUMN_NAME AS col,t.ENGINE AS engine
    FROM INFORMATION_SCHEMA.COLUMNS c JOIN INFORMATION_SCHEMA.TABLES t
    ON t.TABLE_SCHEMA=c.TABLE_SCHEMA AND t.TABLE_NAME=c.TABLE_NAME
    WHERE c.TABLE_SCHEMA=DATABASE() AND c.TABLE_NAME IN (?)`,[Object.keys(required)]);
  const [indexes]=await pool.query(`SELECT TABLE_NAME AS tbl,INDEX_NAME AS idx,NON_UNIQUE AS nonUnique,
   GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols FROM INFORMATION_SCHEMA.STATISTICS
   WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (?)
   GROUP BY TABLE_NAME,INDEX_NAME,NON_UNIQUE HAVING COUNT(SUB_PART)=0 AND COUNT(COLUMN_NAME)=COUNT(*)`,[['sbc_monetization_queue','sbc_revenue_event_jobs','sbc_activities','sbc_connect_messages_v1']]);
  const unique=(tbl,cols)=>indexes.some(i=>i.tbl===tbl&&i.cols===cols&&Number(i.nonUnique)===0);
  const flags=Object.entries(required).map(([name,cols])=>cols.every(c=>rows.some(r=>r.tbl===name&&r.col===c&&r.engine==='InnoDB')));
  return flags.every(Boolean)&&['sbc_monetization_queue','sbc_revenue_event_jobs','sbc_activities'].every(t=>unique(t,'id'))&&
    unique('sbc_connect_messages_v1','tenant_id,sender_id,id')&&
    indexes.some(i=>i.tbl==='sbc_connect_messages_v1'&&i.cols==='tenant_id,recipient_id,read_at,priority,created_at')&&
    unique('sbc_monetization_queue','idempotency_key')&&unique('sbc_revenue_event_jobs','tenant_id,event_type,entity_id');
 }catch{return null;}
}
async function read({pool,tenant,db,now,writerReady,heartbeat}){
 if(!Number.isSafeInteger(tenant)||tenant<1||!Number.isFinite(now))throw Error('INVALID_EVIDENCE_SCOPE');
 const billing=await single(pool,`SELECT
  COUNT(CASE WHEN status='QUEUED' THEN 1 END) AS queued,
  COUNT(CASE WHEN status='RUNNING' THEN 1 END) AS running,
  COUNT(CASE WHEN status='RETRY' THEN 1 END) AS retries,
  COUNT(CASE WHEN status='FAILED' THEN 1 END) AS failed,
  COUNT(CASE WHEN status='RECONCILIATION_REQUIRED' THEN 1 END) AS held,
  COUNT(CASE WHEN status='RUNNING' AND available_at<=UTC_TIMESTAMP() THEN 1 END) AS expired,
  COUNT(CASE WHEN status IN ('QUEUED','RETRY') AND available_at<UTC_TIMESTAMP()-INTERVAL 5 MINUTE THEN 1 END) AS overdue,
  COUNT(CASE WHEN status NOT IN ('QUEUED','RUNNING','RETRY','FAILED','RECONCILIATION_REQUIRED') THEN 1 END) AS unknownState
  FROM sbc_monetization_queue WHERE tenant_id=? AND status<>'PROCESSED'`,tenant,
  ['queued','running','retries','failed','held','expired','overdue','unknownState']);
 const handoffs=await single(pool,`SELECT COUNT(CASE WHEN status='ROUTE_PENDING' THEN 1 END) AS pending,
  COUNT(CASE WHEN status='ROUTE_HELD' THEN 1 END) AS held,
  COUNT(CASE WHEN status='ROUTED' AND updated_at>=UTC_TIMESTAMP()-INTERVAL 24 HOUR THEN 1 END) AS logged
  FROM sbc_revenue_event_jobs WHERE tenant_id=? AND entity_type='sbc_automation'`,tenant,['pending','held','logged']);
 const leads=await single(pool,`SELECT COUNT(CASE WHEN status='New' AND updated_at<UTC_TIMESTAMP()-INTERVAL 4 HOUR THEN 1 END) AS stale,
  COUNT(CASE WHEN LOWER(TRIM(email)) REGEXP '${rolePattern}' THEN 1 END) AS roleInbox,
  COUNT(CASE WHEN TRIM(COALESCE(email,'')) NOT LIKE '%_@_%._%' AND
    LENGTH(REGEXP_REPLACE(COALESCE(phone,''),'[^0-9]','')) NOT BETWEEN 10 AND 15 THEN 1 END) AS checkContact
  FROM sbc_customers WHERE tenant_id=? AND status IN ('New','Lead','Prospect','Qualified')`,tenant,['stale','roleInbox','checkContact']);
 const quotes=await single(pool,`SELECT COUNT(*) AS stalled FROM sbc_quotes WHERE tenant_id=?
   AND status IN ('Sent','Proposal Sent') AND updated_at<UTC_TIMESTAMP()-INTERVAL 5 DAY`,tenant,['stalled']);
 const messaging=await single(pool,`SELECT COUNT(*) AS unread,
  COUNT(CASE WHEN priority='action' THEN 1 END) AS actionRequired FROM sbc_connect_messages_v1
  WHERE tenant_id=? AND read_at IS NULL AND created_at<UTC_TIMESTAMP()-INTERVAL 30 MINUTE`,tenant,['unread','actionRequired']);
 const support=supportSummary(db,tenant,now);
 const schemaReady=await schema(pool);
 let strict=null;
 try{
  const [[session]]=await pool.query('SELECT @@SESSION.sql_mode AS modes');
  if(typeof session?.modes==='string')strict=session.modes.split(',').some(mode=>['STRICT_TRANS_TABLES','STRICT_ALL_TABLES'].includes(mode));
 }catch{/* Unknown mode is not a pass. */}
 const checks={schema:schemaReady,strict,writer:writerReady===true,worker:heartbeat==='FRESH'||heartbeat==='RUNNING',
  billing:billing?billing.held+billing.expired+billing.failed+billing.overdue+billing.unknownState===0:null,
  messaging:messaging?messaging.actionRequired===0:null,handoffs:handoffs?handoffs.held===0:null,support:support?support.overdue===0:null,
  leads:leads?leads.stale+leads.checkContact===0:null,quotes:quotes?quotes.stalled===0:null};
 const missing=Object.keys(checks).filter(k=>checks[k]===null);
 const attention=Object.keys(checks).filter(k=>checks[k]===false);
 return {readOnly:true,observedAt:new Date(now).toISOString(),targets,targetAverage,billing,handoffs,leads,quotes,support,messaging,
  checks,missing,attention,state:missing.length?'INCOMPLETE':attention.length?'REVIEW':'OBSERVED',
  score:null,productionCertified:false,coverageComplete:false};
}
module.exports={read,targets,targetAverage,schema};
