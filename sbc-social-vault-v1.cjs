'use strict';
const {randomUUID}=require('node:crypto');
const NAME='SBC_SOCIAL_META_BUNDLE_V1',PAGE='1473280249199334',IG='17841459553160540';
const scopes=['instagram_basic','instagram_content_publish','pages_show_list','pages_manage_posts','pages_read_engagement','business_management'];
function tenant(n){if(!Number.isSafeInteger(n)||n<1)throw Error('TENANT_REQUIRED');return n;}
function clean(input,now){
 const {pageToken,userToken,expiresAt,metaVersion}=input||{};
 if(![pageToken,userToken].every(t=>typeof t==='string'&&/^[A-Za-z0-9_-]{8,4096}$/.test(t))||pageToken===userToken)throw Error('DISTINCT_TOKENS_REQUIRED');
 const expiry=Date.parse(expiresAt);if(typeof expiresAt!=='string'||!Number.isFinite(expiry)||expiry<=now||expiry>now+366*86400000)throw Error('EXPIRY_INVALID');
 if(typeof metaVersion!=='string'||!/^v[1-9][0-9]*\.0$/.test(metaVersion))throw Error('VERSION_INVALID');
 return {pageToken,userToken,expiresAt:expiry,metaVersion};
}
function createVault({pool,encrypt,decrypt,stableKey=()=>false,writer=async()=>false,now=Date.now,fetchImpl=globalThis.fetch}={}){
 async function read(id,q=pool){
  tenant(id);if(!stableKey()||!q)throw Error('VAULT_READ_UNAVAILABLE');
  const [rows]=await q.query('SELECT secret_ciphertext FROM sbc_secret_vault WHERE tenant_id=? AND secret_name=? LIMIT 1',[id,NAME]);
  if(!rows.length)return null;
  const record=JSON.parse(decrypt(rows[0].secret_ciphertext));
  if(record.schema!==1||record.tenantId!==id||record.name!==NAME||record.pageId!==PAGE||record.instagramId!==IG)throw Error('VAULT_BINDING_MISMATCH');
  return record;
 }
 async function probe(path,fields,token,version){
  const u=new URL('https://graph.facebook.com/'+version+'/'+path);for(const [k,v] of Object.entries(fields))u.searchParams.set(k,v);
  try{const r=await fetchImpl(u.href,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('READ');const b=await r.json();if(!b||b.error)throw Error('READ');return b;}catch{throw Error('META_READ_UNVERIFIED');}
 }
 async function verify(p){
  const [page,link,permissions,posts,media]=await Promise.all([
   probe('me',{fields:'id'},p.pageToken,p.metaVersion),
   probe(PAGE,{fields:'id,instagram_business_account'},p.userToken,p.metaVersion),
   probe('me/permissions',{},p.userToken,p.metaVersion),
   probe(PAGE+'/published_posts',{fields:'id',limit:'1'},p.pageToken,p.metaVersion),
   probe(IG+'/media',{fields:'id',limit:'1'},p.userToken,p.metaVersion)
  ]);
  if(page.id!==PAGE||link.id!==PAGE||link.instagram_business_account?.id!==IG)throw Error('META_ACCOUNT_MISMATCH');
  const granted=new Set(Array.isArray(permissions.data)?permissions.data.filter(r=>r.status==='granted').map(r=>r.permission):[]);
  if(!scopes.every(s=>granted.has(s))||!Array.isArray(posts.data)||!Array.isArray(media.data))throw Error('META_SCOPE_OR_HISTORY_UNVERIFIED');
 }
 return {
  async status(id){try{const r=await read(id);if(!r)return {state:'NOT_CONFIGURED',publishingEnabled:false};return {state:r.expiresAt<=now()?'EXPIRED':r.expiresAt-now()<7*86400000?'EXPIRING_SOON':'STORED_READ_VERIFIED',expiresAt:new Date(r.expiresAt).toISOString(),expirySource:'OWNER_ENTERED',verifiedAt:new Date(r.verifiedAt).toISOString(),metaVersion:r.metaVersion,publishingEnabled:false};}catch{return {state:'VAULT_READ_UNAVAILABLE',publishingEnabled:false};}},
  async save(id,input){tenant(id);if(!stableKey()||!pool||await writer()!==true)throw Error('VAULT_WRITER_UNAVAILABLE');const p=clean(input,now());await verify(p);
   const record={schema:1,name:NAME,tenantId:id,pageId:PAGE,instagramId:IG,...p,verifiedAt:now()};const plain=JSON.stringify(record);const encrypted=encrypt(plain);const conn=await pool.getConnection();
   try{await conn.beginTransaction();if(await writer()!==true)throw Error('VAULT_WRITER_UNAVAILABLE');const [result]=await conn.query('INSERT INTO sbc_secret_vault(id,tenant_id,secret_name,secret_ciphertext,created_at,updated_at) VALUES (?,?,?,?,UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE secret_ciphertext=VALUES(secret_ciphertext),updated_at=UTC_TIMESTAMP()',[randomUUID(),id,NAME,encrypted]);if(![1,2].includes(result.affectedRows))throw Error('VAULT_WRITE_UNCONFIRMED');const stored=await read(id,conn);if(JSON.stringify(stored)!==plain||await writer()!==true)throw Error('VAULT_READBACK_UNCONFIRMED');await conn.commit();}catch{try{await conn.rollback();}catch{}throw Error('VAULT_SAVE_UNCONFIRMED');}finally{conn.release();}
   return {persisted:true,encrypted:true,readVerified:true,publishingEnabled:false,expiresAt:new Date(p.expiresAt).toISOString()};
  },
  async readCredential(id,channel){const r=await read(id);if(!r||r.expiresAt<=now())return null;if(channel==='facebook')return {account:PAGE,token:r.pageToken,expiresAt:r.expiresAt,authorized:false};if(channel==='instagram')return {account:IG,token:r.userToken,expiresAt:r.expiresAt,authorized:false};return null;}
 };
}
module.exports={NAME,createVault};
