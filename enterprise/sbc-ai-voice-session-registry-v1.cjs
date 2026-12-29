'use strict';

const ACTIVE_STATES = Object.freeze(['PENDING','ORIGINATION_UNKNOWN','INITIATED','RINGING','IN_PROGRESS','CANCEL_REQUESTED','CANCEL_IN_PROGRESS']);

function tenant(value){
  const n=Number(value);
  if(!Number.isSafeInteger(n)||n<=0) throw Object.assign(new Error('TENANT_CONTEXT_REQUIRED'),{code:'TENANT_CONTEXT_REQUIRED'});
  return n;
}
function required(value,name){
  const s=String(value??'').trim();
  if(!s) throw new Error(name+'_REQUIRED');
  return s;
}
function phone(value){
  const s=String(value??'').replace(/[^+0-9]/g,'');
  if(!/^\+[1-9]\d{7,14}$/.test(s)) throw new Error('VALID_E164_PHONE_REQUIRED');
  return s;
}
function createSessionRegistry({pool}={}){
  const connection=async()=>{
    if(!pool||typeof pool.getConnection!=='function') throw new Error('AI_VOICE_SESSION_DATABASE_UNAVAILABLE');
    return pool.getConnection();
  };
  return {
    async createPending(input={}){
      const tenantId=tenant(input.tenantId),id=required(input.id,'SESSION_ID'),contactId=String(input.contactId??'').trim()||null;
      const normalizedPhone=phone(input.phone),idempotencyKey=required(input.idempotencyKey,'IDEMPOTENCY_KEY');
      const conn=await connection();
      try{
        const [result]=await conn.execute(
          `INSERT INTO sbc_ai_voice_call_sessions
           (id,tenant_id,contact_id,phone,idempotency_key,status,cancellation_requested,attempt_count,created_at,updated_at)
           VALUES (?,?,?,?,?,'PENDING',0,0,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6))
           ON DUPLICATE KEY UPDATE id=IF(tenant_id=VALUES(tenant_id) AND phone=VALUES(phone),id,id)`,
          [id,tenantId,contactId,normalizedPhone,idempotencyKey]
        );
        const [rows]=await conn.query(
          `SELECT id,tenant_id,contact_id,phone,idempotency_key,status
           FROM sbc_ai_voice_call_sessions
           WHERE tenant_id=? AND idempotency_key=? LIMIT 1`,
          [tenantId,idempotencyKey]
        );
        const existing=Array.isArray(rows)?rows[0]:null;
        if(!existing || String(existing.id)!==id || Number(existing.tenant_id)!==tenantId ||
           String(existing.phone)!==normalizedPhone ||
           String(existing.contact_id??'')!==String(contactId??'')) {
          throw Object.assign(new Error('AI_VOICE_SESSION_IDEMPOTENCY_CONFLICT'),{code:'AI_VOICE_SESSION_IDEMPOTENCY_CONFLICT'});
        }
        return {id:String(existing.id),status:String(existing.status||'PENDING'),insertId:result?.insertId||null};
      }finally{conn.release?.();}
    },
    async attachTwilioSid(input={}){
      const tenantId=tenant(input.tenantId),id=required(input.id,'SESSION_ID'),sid=required(input.twilioCallSid,'TWILIO_CALL_SID');
      const conn=await connection();
      try{
        const [result]=await conn.execute(
          `UPDATE sbc_ai_voice_call_sessions
           SET twilio_call_sid=?,status=CASE WHEN status IN ('ENDED','CANCELLED','FAILED') THEN status WHEN cancellation_requested=1 THEN 'CANCEL_REQUESTED' WHEN status='PENDING' THEN 'INITIATED' ELSE status END,updated_at=UTC_TIMESTAMP(6)
           WHERE id=? AND tenant_id=? AND status IN ('PENDING','ORIGINATION_UNKNOWN','INITIATED','RINGING','IN_PROGRESS','CANCEL_REQUESTED','CANCEL_IN_PROGRESS','ENDED','CANCELLED') AND (twilio_call_sid IS NULL OR twilio_call_sid=?)`,
          [sid,id,tenantId,sid]
        );
        const attached=Number(result?.affectedRows||0)===1;
        if(!attached)return {attached:false,cancellationRequested:false};
        const [rows]=await conn.query(
          `SELECT cancellation_requested,status FROM sbc_ai_voice_call_sessions
           WHERE id=? AND tenant_id=? AND twilio_call_sid=? LIMIT 1`,
          [id,tenantId,sid]
        );
        const row=Array.isArray(rows)?rows[0]:null;
        if(!row)return {attached:false,cancellationRequested:false};
        const currentStatus=String(row.status||'');
        const finalState=['ENDED','CANCELLED','FAILED'].includes(currentStatus);
        return {attached:true,cancellationRequested:Number(row.cancellation_requested)===1&&!finalState,status:currentStatus};
      }finally{conn.release?.();}
    },
    async markProviderTerminated({tenantId,twilioCallSid,providerStatus='COMPLETED'}={}){
      const t=tenant(tenantId),sid=required(twilioCallSid,'TWILIO_CALL_SID'),state=String(providerStatus).toUpperCase();
      if(!['COMPLETED','CANCELED','CANCELLED','FAILED','BUSY','NO-ANSWER'].includes(state))throw new Error('TWILIO_TERMINAL_STATUS_REQUIRED');
      const conn=await connection();
      try{
        const [result]=await conn.execute(
          `UPDATE sbc_ai_voice_call_sessions SET status='CANCELLED',provider_status=?,cancelled_at=UTC_TIMESTAMP(6),
             lease_owner=NULL,lease_token=NULL,lease_until=NULL,updated_at=UTC_TIMESTAMP(6)
           WHERE tenant_id=? AND twilio_call_sid=? AND cancellation_requested=1
             AND status IN ('CANCEL_REQUESTED','CANCEL_IN_PROGRESS','INITIATED','RINGING','IN_PROGRESS')`,
          [state,t,sid]
        );
        return {updated:Number(result?.affectedRows||0)===1};
      }finally{conn.release?.();}
    },
    async markOriginationUnknown({id,tenantId,error}={}) {
      const t=tenant(tenantId),sessionId=required(id,'SESSION_ID'),message=String(error||'origination_outcome_unknown').slice(0,500),conn=await connection();
      try{
        const [result]=await conn.execute(
          `UPDATE sbc_ai_voice_call_sessions SET status=CASE WHEN cancellation_requested=1 THEN 'CANCEL_REQUESTED' ELSE 'ORIGINATION_UNKNOWN' END,
             last_error=?,updated_at=UTC_TIMESTAMP(6)
           WHERE id=? AND tenant_id=? AND status IN ('PENDING','CANCEL_REQUESTED') AND twilio_call_sid IS NULL`,
          [message,sessionId,t]
        );
        if(Number(result?.affectedRows||0)===1)return {updated:true};
        const [rows]=await conn.query(
          'SELECT status,twilio_call_sid FROM sbc_ai_voice_call_sessions WHERE id=? AND tenant_id=? LIMIT 1',
          [sessionId,t]
        );
        const row=Array.isArray(rows)?rows[0]:null;
        if(row&&row.twilio_call_sid)return {updated:false,alreadyReconciled:true,status:String(row.status||''),twilioCallSid:String(row.twilio_call_sid)};
        return {updated:false,status:String(row?.status||'')};
      }finally{conn.release?.();}
    },
    async markFailed({id,tenantId,error}={}){
      const t=tenant(tenantId),sessionId=required(id,'SESSION_ID'),message=String(error||'origination_failed').slice(0,500),conn=await connection();
      try{
        const [result]=await conn.execute(
          `UPDATE sbc_ai_voice_call_sessions SET status='FAILED',last_error=?,
             ended_at=UTC_TIMESTAMP(6),lease_owner=NULL,lease_token=NULL,lease_until=NULL,updated_at=UTC_TIMESTAMP(6)
           WHERE id=? AND tenant_id=? AND status IN ('PENDING','CANCEL_REQUESTED') AND twilio_call_sid IS NULL`,
          [message,sessionId,t]
        );
        return {updated:Number(result?.affectedRows||0)===1};
      }finally{conn.release?.();}
    },
    async requestCancellation(input={}){
      const tenantId=tenant(input.tenantId),normalizedPhone=phone(input.phone),reason=String(input.reason||'CONSENT_REVOKED').slice(0,80);
      const conn=await connection();
      try{
        const [result]=await conn.execute(
          `UPDATE sbc_ai_voice_call_sessions
           SET cancellation_requested=1,cancellation_reason=?,status=CASE WHEN status='CANCEL_IN_PROGRESS' AND lease_until>UTC_TIMESTAMP(6) THEN 'CANCEL_IN_PROGRESS' ELSE 'CANCEL_REQUESTED' END,updated_at=UTC_TIMESTAMP(6)
           WHERE tenant_id=? AND phone=? AND status IN ('PENDING','ORIGINATION_UNKNOWN','INITIATED','RINGING','IN_PROGRESS','CANCEL_REQUESTED','CANCEL_IN_PROGRESS')`,
          [reason,tenantId,normalizedPhone]
        );
        return {requested:Number(result?.affectedRows||0)>0,count:Number(result?.affectedRows||0)};
      }finally{conn.release?.();}
    },
    async claimCancellationBatch({workerId,limit=10,leaseSeconds=30}={}){
      const worker=required(workerId,'WORKER_ID'),batch=Math.max(1,Math.min(50,Math.floor(Number(limit)||10))),lease=Math.max(5,Math.min(120,Math.floor(Number(leaseSeconds)||30)));
      const conn=await connection(),token=require('crypto').randomUUID();
      try{
        await conn.beginTransaction();
        const [rows]=await conn.query(
          `SELECT id,tenant_id,phone,twilio_call_sid,status,attempt_count
           FROM sbc_ai_voice_call_sessions
           WHERE cancellation_requested=1 AND twilio_call_sid IS NOT NULL
             AND status IN ('CANCEL_REQUESTED','CANCEL_IN_PROGRESS')
             AND (lease_until IS NULL OR lease_until < UTC_TIMESTAMP(6))
           ORDER BY updated_at,id LIMIT ? FOR UPDATE SKIP LOCKED`,[batch]
        );
        const claimed=[];
        for(const row of rows||[]){
          const [result]=await conn.execute(
            `UPDATE sbc_ai_voice_call_sessions
             SET status='CANCEL_IN_PROGRESS',attempt_count=attempt_count+1,lease_owner=?,lease_token=?,
                 lease_until=DATE_ADD(UTC_TIMESTAMP(6),INTERVAL ? SECOND),updated_at=UTC_TIMESTAMP(6)
             WHERE id=? AND tenant_id=? AND cancellation_requested=1
               AND (lease_until IS NULL OR lease_until < UTC_TIMESTAMP(6))`,
            [worker,token,lease,row.id,row.tenant_id]
          );
          if(Number(result?.affectedRows||0)===1) claimed.push({...row,attempt_count:Number(row.attempt_count||0)+1,leaseToken:token});
        }
        await conn.commit();
        return claimed;
      }catch(error){try{await conn.rollback();}catch{}throw error;}
      finally{conn.release?.();}
    },
    async markCancelled({id,tenantId,leaseToken,providerStatus='COMPLETED'}={}) {
      const t=tenant(tenantId),sessionId=required(id,'SESSION_ID'),token=required(leaseToken,'LEASE_TOKEN'),state=String(providerStatus).toUpperCase();
      if(!['COMPLETED','CANCELED','CANCELLED','FAILED','BUSY','NO-ANSWER'].includes(state))throw new Error('TWILIO_TERMINAL_STATUS_REQUIRED');
      const conn=await connection();
      try {
        const [result]=await conn.execute(
          `UPDATE sbc_ai_voice_call_sessions SET status='CANCELLED',provider_status=?,cancelled_at=UTC_TIMESTAMP(6),
             lease_owner=NULL,lease_token=NULL,lease_until=NULL,updated_at=UTC_TIMESTAMP(6)
           WHERE id=? AND tenant_id=? AND status='CANCEL_IN_PROGRESS' AND lease_token=?`,
          [state,sessionId,t,token]
        );
        return {updated:Number(result?.affectedRows||0)===1};
      } finally {conn.release?.();}
    },
    async markCancellationRetry({id,tenantId,leaseToken,error,retrySeconds=15}={}){
      const t=tenant(tenantId),sessionId=required(id,'SESSION_ID'),token=required(leaseToken,'LEASE_TOKEN'),message=String(error||'provider_error').slice(0,500),delay=Math.max(5,Math.min(900,Math.floor(Number(retrySeconds)||15))),conn=await connection();
      try{
        const [result]=await conn.execute(
          `UPDATE sbc_ai_voice_call_sessions SET status='CANCEL_REQUESTED',last_error=?,
             lease_owner=NULL,lease_token=NULL,lease_until=DATE_ADD(UTC_TIMESTAMP(6),INTERVAL ? SECOND),updated_at=UTC_TIMESTAMP(6)
           WHERE id=? AND tenant_id=? AND status='CANCEL_IN_PROGRESS' AND lease_token=?`,
          [message,delay,sessionId,t,token]
        );
        return {updated:Number(result?.affectedRows||0)===1};
      }finally{conn.release?.();}
    },
    async reconcileProviderStatus({id,tenantId,twilioCallSid,status}={}) {
      const t=tenant(tenantId),sessionId=required(id,'SESSION_ID'),sid=required(twilioCallSid,'TWILIO_CALL_SID');
      const state=String(status||'').trim().toLowerCase();
      const allowed=new Set(['initiated','ringing','answered','in-progress','completed','busy','failed','no-answer','canceled','cancelled']);
      if(!allowed.has(state))throw new Error('UNSUPPORTED_TWILIO_CALL_STATUS');
      const activeState=state==='answered'?'in-progress':state;
      const terminal=['completed','busy','failed','no-answer','canceled','cancelled'].includes(activeState);
      const conn=await connection();
      try {
        const [result]=await conn.execute(
          `UPDATE sbc_ai_voice_call_sessions
           SET twilio_call_sid=COALESCE(twilio_call_sid,?),status=CASE
             WHEN ? IN ('completed','busy','failed','no-answer','canceled','cancelled') THEN IF(cancellation_requested=1,'CANCELLED','ENDED')
             WHEN cancellation_requested=1 THEN 'CANCEL_REQUESTED'
             WHEN ?='initiated' THEN 'INITIATED'
             WHEN ?='ringing' THEN 'RINGING'
             WHEN ?='in-progress' THEN 'IN_PROGRESS'
             ELSE status END,
             provider_status=?,started_at=IF(?='in-progress',COALESCE(started_at,UTC_TIMESTAMP(6)),started_at),
             ended_at=IF(? IN ('completed','busy','failed','no-answer','canceled','cancelled'),COALESCE(ended_at,UTC_TIMESTAMP(6)),ended_at),
             cancelled_at=IF(? IN ('completed','busy','failed','no-answer','canceled','cancelled') AND cancellation_requested=1,COALESCE(cancelled_at,UTC_TIMESTAMP(6)),cancelled_at),
             lease_owner=IF(? IN ('completed','busy','failed','no-answer','canceled','cancelled'),NULL,lease_owner),
             lease_token=IF(? IN ('completed','busy','failed','no-answer','canceled','cancelled'),NULL,lease_token),
             lease_until=IF(? IN ('completed','busy','failed','no-answer','canceled','cancelled'),NULL,lease_until),
             updated_at=UTC_TIMESTAMP(6)
           WHERE id=? AND tenant_id=? AND (twilio_call_sid IS NULL OR twilio_call_sid=?) AND status NOT IN ('FAILED','CANCELLED','ENDED')`,
          [sid,activeState,activeState,activeState,activeState,activeState,activeState,activeState,activeState,activeState,activeState,activeState,sessionId,t,sid]
        );
        const updated=Number(result?.affectedRows||0)===1;
        if(updated)return {updated:true,terminal,alreadyFinal:false};
        const [rows]=await conn.query(
          `SELECT status FROM sbc_ai_voice_call_sessions WHERE id=? AND tenant_id=? AND twilio_call_sid=? LIMIT 1`,
          [sessionId,t,sid]
        );
        const current=Array.isArray(rows)?rows[0]:null;
        const alreadyFinal=Boolean(current&&['CANCELLED','ENDED','FAILED'].includes(String(current.status||'').toUpperCase()));
        return {updated:false,terminal,alreadyFinal};
      } finally {conn.release?.();}
    },
    async attachRealtimeSession({id,tenantId,twilioCallSid,realtimeSessionId}={}) {
      const t=tenant(tenantId),sessionId=required(id,'SESSION_ID'),sid=required(twilioCallSid,'TWILIO_CALL_SID'),realtimeId=required(realtimeSessionId,'REALTIME_SESSION_ID'),conn=await connection();
      try {
        const [result]=await conn.execute(
          `UPDATE sbc_ai_voice_call_sessions SET realtime_session_id=?,updated_at=UTC_TIMESTAMP(6)
           WHERE id=? AND tenant_id=? AND twilio_call_sid=? AND status IN ('INITIATED','RINGING','IN_PROGRESS','CANCEL_REQUESTED','CANCEL_IN_PROGRESS')
             AND (realtime_session_id IS NULL OR realtime_session_id=?)`,
          [realtimeId,sessionId,t,sid,realtimeId]
        );
        return {updated:Number(result?.affectedRows||0)===1};
      } finally {conn.release?.();}
    },
    async markEnded({tenantId,twilioCallSid,status='COMPLETED'}={}){
      const t=tenant(tenantId),sid=required(twilioCallSid,'TWILIO_CALL_SID'),state=String(status).toUpperCase();
      const conn=await connection();
      try{
        const [result]=await conn.execute(
          `UPDATE sbc_ai_voice_call_sessions SET status='ENDED',provider_status=?,ended_at=UTC_TIMESTAMP(6),
             lease_owner=NULL,lease_token=NULL,lease_until=NULL,updated_at=UTC_TIMESTAMP(6)
           WHERE tenant_id=? AND twilio_call_sid=? AND status NOT IN ('CANCELLED','ENDED')`,
          [state,t,sid]
        );
        return {updated:Number(result?.affectedRows||0)>0};
      }finally{conn.release?.();}
    }
  };
}
module.exports={createSessionRegistry,ACTIVE_STATES};
