'use strict';
const {randomUUID}=require('node:crypto');
const NAME='SBC_INTERNAL_CONNECT_ACTIVE_V1';
async function read(pool,tenant,decrypt){
 const [rows]=await pool.query('SELECT secret_ciphertext FROM sbc_secret_vault WHERE tenant_id=? AND secret_name=? LIMIT 1',[tenant,NAME]);
 return rows.length===1&&decrypt(rows[0].secret_ciphertext)==='1';
}
async function activate(conn,tenant,encrypt,decrypt){
 const ciphertext=encrypt('1');
 await conn.query('INSERT INTO sbc_secret_vault(id,tenant_id,secret_name,secret_ciphertext,created_at,updated_at) VALUES (?,?,?,?,UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE secret_ciphertext=VALUES(secret_ciphertext),updated_at=UTC_TIMESTAMP()',['vault_connect_'+randomUUID(),tenant,NAME,ciphertext]);
 if(!await read(conn,tenant,decrypt))throw Error('CONNECT_ACTIVATION_UNCONFIRMED');
 return true;
}
module.exports={read,activate};
