'use strict';
const { insertImmutableReservationTenantBinding } = require('./sbc-ai-reservation-tenant-binding-v1.cjs');
function unwrap(result){return Array.isArray(result)?result[0]:result;}
function makeRepositoryError(code,message){return Object.assign(new Error(message),{code});}
function toMysqlUtcDatetime(value){if(value===null||value===undefined)return null;const d=new Date(value);if(!Number.isFinite(d.getTime()))throw new TypeError('valid UTC datetime required');return d.toISOString().slice(0,23).replace('T',' ');}
function createMysqlSpendLedgerRepository(pool){
 if(!pool||typeof pool.getConnection!=='function'||typeof pool.execute!=='function')throw new TypeError('mysql2-compatible pool is required');
 async function queryOne(executor,sql,params=[]){const rows=unwrap(await executor.execute(sql,params));return Array.isArray(rows)?(rows[0]||null):null;}
 async function transaction(fn){
  const conn=await pool.getConnection();let began=false;
  try{
   await conn.execute("SET time_zone = '+00:00'");
   await conn.beginTransaction();began=true;
   const tx={
    async lockWeek(weekStart){
     await conn.execute(
      'INSERT INTO sbc_ai_spend_weeks (week_start, committed_usd, reserved_usd, frozen) VALUES (?, 0, 0, 0) ON DUPLICATE KEY UPDATE week_start = week_start',
      [weekStart],
     );
     const row=await queryOne(conn,'SELECT DATE_FORMAT(week_start, \'%Y-%m-%d\') AS weekStart, committed_usd AS committedUsd, reserved_usd AS reservedUsd, frozen FROM sbc_ai_spend_weeks WHERE week_start = ? FOR UPDATE',[weekStart]);
     if(!row)throw makeRepositoryError('SBC_AI_LEDGER_ROW_MISSING','Weekly ledger row could not be locked');
     return {...row,frozen:Boolean(row.frozen),committedUsd:Number(row.committedUsd),reservedUsd:Number(row.reservedUsd)};
    },
    async getReservation(id){const r=await queryOne(conn,'SELECT reservation_id AS id, idempotency_key AS idempotencyKey, provider, category, DATE_FORMAT(week_start, \'%Y-%m-%d\') AS weekStart, max_charge_usd AS maxChargeUsd, status, actual_cost_usd AS actualCostUsd, provider_event_id AS providerEventId FROM sbc_ai_spend_reservations WHERE reservation_id = ?',[id]);return r?{...r,maxChargeUsd:Number(r.maxChargeUsd),actualCostUsd:r.actualCostUsd===null?null:Number(r.actualCostUsd)}:null;},
    async getReservationByIdempotency(k){const r=await queryOne(conn,'SELECT reservation_id AS id, idempotency_key AS idempotencyKey, provider, category, DATE_FORMAT(week_start, \'%Y-%m-%d\') AS weekStart, max_charge_usd AS maxChargeUsd, status, actual_cost_usd AS actualCostUsd, provider_event_id AS providerEventId FROM sbc_ai_spend_reservations WHERE idempotency_key = ? FOR UPDATE',[k]);return r?{...r,maxChargeUsd:Number(r.maxChargeUsd),actualCostUsd:r.actualCostUsd===null?null:Number(r.actualCostUsd)}:null;},
    async getReservationTenantId(id){const row=await queryOne(conn,'SELECT tenant_id FROM sbc_ai_reservation_tenant_bindings WHERE reservation_id = ?',[id]);return row?row.tenant_id:null;},
    async bindReservationToTenant(input){return insertImmutableReservationTenantBinding(conn,input)},
    async insertReservation(r){await conn.execute('INSERT INTO sbc_ai_spend_reservations (reservation_id,idempotency_key,provider,category,week_start,max_charge_usd,status,created_at) VALUES (?,?,?,?,?,?,?,?)',[r.id,r.idempotencyKey,r.provider,r.category,r.weekStart,r.maxChargeUsd,r.status,toMysqlUtcDatetime(r.createdAt)]);if(r.tenantId)await insertImmutableReservationTenantBinding(conn,{reservationId:r.id,tenantId:r.tenantId});await conn.execute('UPDATE sbc_ai_spend_weeks SET reserved_usd = reserved_usd + ?, updated_at = CURRENT_TIMESTAMP(3) WHERE week_start = ?',[r.maxChargeUsd,r.weekStart]);},
    async getAdjustmentByIdempotency(k){const a=await queryOne(conn,'SELECT adjustment_id AS id,idempotency_key AS idempotencyKey,provider,category,DATE_FORMAT(week_start, \'%Y-%m-%d\') AS weekStart,amount_usd AS amountUsd,reason,source_reference AS sourceReference,actor_id AS actorId,approval_id AS approvalId,created_at AS createdAt,status FROM sbc_ai_spend_adjustments WHERE idempotency_key=? FOR UPDATE',[k]);return a?{...a,amountUsd:Number(a.amountUsd)}:null;},
    async insertAdjustment(a){await conn.execute('INSERT INTO sbc_ai_spend_adjustments (adjustment_id,idempotency_key,provider,category,week_start,amount_usd,reason,source_reference,actor_id,approval_id,created_at,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',[a.id,a.idempotencyKey,a.provider,a.category,a.weekStart,a.amountUsd,a.reason,a.sourceReference,a.actorId,a.approvalId,toMysqlUtcDatetime(a.createdAt),a.status]);},
    async applyAdjustmentToWeek(week,amount){const [result]=await conn.execute('UPDATE sbc_ai_spend_weeks SET committed_usd=committed_usd+?,updated_at=CURRENT_TIMESTAMP(3) WHERE week_start=? AND committed_usd+? >= 0',[amount,week,amount]);if(result.affectedRows!==1)throw makeRepositoryError('SBC_AI_LEDGER_INVARIANT','Adjustment would make committed spend negative');},
    async getUsageEvent(k){const e=await queryOne(conn,'SELECT event_id AS id, idempotency_key AS idempotencyKey, provider, category, DATE_FORMAT(week_start, \'%Y-%m-%d\') AS weekStart, reservation_id AS reservationId, provider_event_id AS providerEventId, actual_cost_usd AS actualCostUsd, occurred_at AS occurredAt, status FROM sbc_ai_spend_events WHERE idempotency_key = ? FOR UPDATE',[k]);return e?{...e,actualCostUsd:Number(e.actualCostUsd)}:null;},
    async insertUsageEvent(e){await conn.execute('INSERT INTO sbc_ai_spend_events (event_id,idempotency_key,provider,category,week_start,reservation_id,provider_event_id,actual_cost_usd,occurred_at,status) VALUES (?,?,?,?,?,?,?,?,?,?)',[e.id,e.idempotencyKey,e.provider,e.category,e.weekStart,e.reservationId,e.providerEventId,e.actualCostUsd,toMysqlUtcDatetime(e.occurredAt),e.status]);},
    async updateReservation(id,p){await conn.execute('UPDATE sbc_ai_spend_reservations SET status=?, actual_cost_usd=?, provider_event_id=?, release_reason=?, completed_at=? WHERE reservation_id=?',[p.status,p.actualCostUsd??null,p.providerEventId??null,p.releaseReason??null,toMysqlUtcDatetime(p.completedAt),id]);},
    async applyUsageToWeek(week,reservedAmount,actualAmount){const [result]=await conn.execute('UPDATE sbc_ai_spend_weeks SET reserved_usd=reserved_usd-?, committed_usd=committed_usd+?, updated_at=CURRENT_TIMESTAMP(3) WHERE week_start=? AND reserved_usd >= ?',[reservedAmount,actualAmount,week,reservedAmount]);if(result.affectedRows!==1)throw makeRepositoryError('SBC_AI_LEDGER_INVARIANT','Weekly reservation balance would become negative');},
    async releaseWeekReservation(week,amount){const [result]=await conn.execute('UPDATE sbc_ai_spend_weeks SET reserved_usd=reserved_usd-?, updated_at=CURRENT_TIMESTAMP(3) WHERE week_start=? AND reserved_usd >= ?',[amount,week,amount]);if(result.affectedRows!==1)throw makeRepositoryError('SBC_AI_LEDGER_INVARIANT','Weekly reservation balance would become negative');},
    async markWeekFrozen(week){await conn.execute('UPDATE sbc_ai_spend_weeks SET frozen=1, updated_at=CURRENT_TIMESTAMP(3) WHERE week_start=?',[week]);}
   };
   const value=await fn(tx);await conn.commit();began=false;return value;
  }catch(e){if(began){try{await conn.rollback();}catch(_){}}throw e;}
  finally{try{conn.release();}catch(_){}}
 }
 async function getReservationTenantId(id){const row=await queryOne(pool,'SELECT tenant_id FROM sbc_ai_reservation_tenant_bindings WHERE reservation_id = ?',[id]);return row?row.tenant_id:null;}
 async function getReservationByIdempotency(k){const r=await queryOne(pool,'SELECT reservation_id AS id,idempotency_key AS idempotencyKey,provider,category,DATE_FORMAT(week_start, \'%Y-%m-%d\') AS weekStart,max_charge_usd AS maxChargeUsd,status,actual_cost_usd AS actualCostUsd,provider_event_id AS providerEventId FROM sbc_ai_spend_reservations WHERE idempotency_key=?',[k]);return r?{...r,maxChargeUsd:Number(r.maxChargeUsd),actualCostUsd:r.actualCostUsd===null?null:Number(r.actualCostUsd)}:null;}
 async function getWeek(weekStart){
  const row=await queryOne(pool,'SELECT DATE_FORMAT(week_start, \'%Y-%m-%d\') AS weekStart,committed_usd AS committedUsd,reserved_usd AS reservedUsd,frozen FROM sbc_ai_spend_weeks WHERE week_start=?',[weekStart]);
  const rows=unwrap(await pool.execute("SELECT category,SUM(total_usd) AS total_usd FROM (SELECT category,SUM(actual_cost_usd) AS total_usd FROM sbc_ai_spend_events WHERE week_start=? AND status='committed' GROUP BY category UNION ALL SELECT category,SUM(amount_usd) AS total_usd FROM sbc_ai_spend_adjustments WHERE week_start=? GROUP BY category) AS all_spend GROUP BY category",[weekStart,weekStart]));
  const categories={};for(const x of rows||[])categories[x.category]=Number(x.total_usd);
  return row?{...row,committedUsd:Number(row.committedUsd),reservedUsd:Number(row.reservedUsd),frozen:Boolean(row.frozen),categories}:{weekStart,committedUsd:0,reservedUsd:0,frozen:false,categories};
 }
 return Object.freeze({transaction,getReservationByIdempotency,getReservationTenantId,getWeek});
}
module.exports=Object.freeze({createMysqlSpendLedgerRepository});
