'use strict';
// Private proof evidence only; no HTML, SVG, executable/archive or inline rendering.
// Signature checks are not malware scanning. The owner reviews downloads separately.
const {createHash}=require('node:crypto');
const MAX_BYTES=2*1024*1024,MAX_FILES=8;
const TYPES=Object.freeze({'image/png':/\.png$/i,'image/jpeg':/\.jpe?g$/i,'application/pdf':/\.pdf$/i});
const fail=(code,status=422)=>{throw Object.assign(Error(code),{status});};
const sha=b=>createHash('sha256').update(b).digest('hex');
function decode(input){
 if(!input||Object.keys(input).some(k=>!['name','mime','base64'].includes(k)))fail('PRODUCTION_ARTIFACT_INPUT');
 const {name,mime,base64}=input;
 if(typeof name!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_. -]{0,119}$/.test(name)||!Object.hasOwn(TYPES,mime)||!TYPES[mime].test(name))fail('PRODUCTION_ARTIFACT_TYPE');
 if(typeof base64!=='string'||!base64.length||base64.length>Math.ceil(MAX_BYTES/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))fail('PRODUCTION_ARTIFACT_SIZE_OR_ENCODING');
 const bytes=Buffer.from(base64,'base64');
 if(!bytes.length||bytes.length>MAX_BYTES||bytes.toString('base64')!==base64)fail('PRODUCTION_ARTIFACT_SIZE_OR_ENCODING');
 const valid=mime==='image/png'?bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')):
 mime==='image/jpeg'?bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217:
 bytes.length>=8&&bytes.subarray(0,5).toString('ascii')==='%PDF-';
 if(!valid)fail('PRODUCTION_ARTIFACT_SIGNATURE');
 return {name,mime,bytes,sha:sha(bytes)};
}
function scope(tenant,task){
 if(!Number.isSafeInteger(tenant)||tenant<1||typeof task!=='string'||!/^[A-Za-z0-9_.:-]{1,120}$/.test(task))fail('PRODUCTION_ARTIFACT_SCOPE',403);
}
function view(row){return {sha:String(row.sha256),name:String(row.filename),mime:String(row.mime_type),size:Number(row.byte_size),createdAt:row.created_at,reference:'artifact:'+row.sha256};}
function createStore(pool){
 if(typeof pool?.query!=='function')fail('PRODUCTION_ARTIFACT_STORE_UNAVAILABLE',503);
 async function list(tenant,task){
  scope(tenant,task);
  const [rows]=await pool.query('SELECT sha256,filename,mime_type,byte_size,created_at FROM sbc_production_artifacts_v1 WHERE tenant_id=? AND task_id=? ORDER BY created_at,sha256 LIMIT 9',[tenant,task]);
  if(!Array.isArray(rows)||rows.length>MAX_FILES)fail('PRODUCTION_ARTIFACT_STORE_INVALID',503);
  return rows.map(view);
 }
 async function get(tenant,task,digest){
  scope(tenant,task);
  if(typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest))fail('PRODUCTION_ARTIFACT_HASH');
  const [rows]=await pool.query('SELECT sha256,filename,mime_type,byte_size,content,created_at FROM sbc_production_artifacts_v1 WHERE tenant_id=? AND task_id=? AND sha256=? LIMIT 2',[tenant,task,digest]);
  if(rows.length===0)return null;
  const row=rows[0];
  if(rows.length!==1||!Buffer.isBuffer(row.content)||row.content.length!==Number(row.byte_size)||sha(row.content)!==digest)fail('PRODUCTION_ARTIFACT_INTEGRITY',503);
  return {...view(row),content:row.content};
 }
 async function put(tenant,task,actor,file){
  scope(tenant,task);
  if(typeof actor!=='string'||!actor||actor.length>120)fail('PRODUCTION_ARTIFACT_ACTOR',403);
  const existing=await get(tenant,task,file.sha);
  if(existing){const {content,...meta}=existing;return {...meta,replayed:true};}
  const [[quota]]=await pool.query('SELECT COUNT(*) AS n,COALESCE(SUM(byte_size),0) AS bytes FROM sbc_production_artifacts_v1 WHERE tenant_id=? AND task_id=?',[tenant,task]);
  if(!quota||Number(quota.n)>=MAX_FILES||Number(quota.bytes)+file.bytes.length>MAX_BYTES*MAX_FILES)fail('PRODUCTION_ARTIFACT_QUOTA',409);
  const [result]=await pool.query('INSERT INTO sbc_production_artifacts_v1 (tenant_id,task_id,sha256,filename,mime_type,byte_size,content,uploaded_by) VALUES (?,?,?,?,?,?,?,?)',[tenant,task,file.sha,file.name,file.mime,file.bytes.length,file.bytes,actor]);
  if(result?.affectedRows!==1)fail('PRODUCTION_ARTIFACT_WRITE_UNCONFIRMED',503);
  const stored=await get(tenant,task,file.sha);
  if(!stored)fail('PRODUCTION_ARTIFACT_WRITE_UNCONFIRMED',503);
  const {content,...meta}=stored;return {...meta,replayed:false};
 }
 return {list,get,put};
}
module.exports={MAX_BYTES,MAX_FILES,decode,createStore};
