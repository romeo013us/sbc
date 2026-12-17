'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {register}=require('../routes/sbc-connect-v1.cjs');
const {runWithTenantContext}=require('../enterprise/tenant-context.cjs');
const A=require('../enterprise/sbc-connect-activation.cjs'),crypto=require('node:crypto');
const key=crypto.randomBytes(32);
const encrypt=v=>{const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);return [iv,c.update(v,'utf8'),c.final(),c.getAuthTag()].map(b=>b.toString('hex')).join('.');};
const decrypt=v=>{const [iv,a,b,tag]=v.split('.').map(x=>Buffer.from(x,'hex')),d=crypto.createDecipheriv('aes-256-gcm',key,iv);d.setAuthTag(tag);return Buffer.concat([d.update(a),d.update(b),d.final()]).toString('utf8');};
test('Connect migration and real MySQL messaging: five roles, isolation, replay, receipts and reconnect',{skip:process.env.SBC_CONNECT_MYSQL_CI!=='YES'},async()=>{
 assert.equal(process.env.CI,'true','Disposable CI only');
 const password=process.env.SBC_V6682_CI_MYSQL_PASSWORD;
 assert.ok(password,'CI database password required');
 const mysql=require('mysql2/promise');
 const config={host:'127.0.0.1',port:3306,user:'root',password};
 const database='sbc_connect_disposable_ci';
 const admin=await mysql.createConnection(config);
 let pool,created=false,writer=true;
 try{
 const roles=['owner','lead_researcher','account_manager','hr_manager','fulfillment'];
 const users=roles.map((role,i)=>({id:'role'+i,role,tenantId:1,active:true}));
 users.push({...users[0],tenantId:2},{...users[1],tenantId:2},{id:'inactive',tenantId:1,role:'owner',active:false});
 const map=new Map(),auth=()=>{},app={get:(p,...h)=>map.set(p,h),post:(p,...h)=>map.set(p,h)};
 const activation={read:tenant=>A.read(pool,tenant,decrypt),activate:(conn,tenant)=>A.activate(conn,tenant,encrypt,decrypt)};
 register(app,{auth,getContext:()=>({db:{users,tasks:[]},mysqlPool:pool,connectWriterReady:()=>writer,connectActivation:activation}),tenantForRead:req=>req.user.tenantId,requireActivation:true});
 assert.deepEqual([...map.keys()].sort(),['inbox','read','send','workflow-alerts'].map(x=>'/api/sbc/connect/v1/'+x).sort());assert([...map.values()].every(h=>h[0]===auth));
 async function invoke(route,user,body,identity=true){
  const res={code:200,status(n){this.code=n;return this;},json(v){this.body=v;return this;},setHeader(){}};
  const fn=()=>map.get('/api/sbc/connect/v1/'+route).at(-1)({user,body},res);
  if(identity)await runWithTenantContext({tenantId:user.tenantId,actorId:user.id,role:user.role},fn);else await fn();
  return res;
 }
 const uuid=i=>'a1234567-1234-4234-8234-'+String(i).padStart(12,'0');
  await admin.query('CREATE DATABASE '+database);created=true;
  const connect=()=>mysql.createPool({...config,database,connectionLimit:4});
  pool=connect();
  const [[db]]=await pool.query('SELECT DATABASE() AS name');assert.equal(db.name,database);
  await pool.query('CREATE TABLE sbc_secret_vault (id VARCHAR(100) PRIMARY KEY,tenant_id BIGINT NOT NULL DEFAULT 1,secret_name VARCHAR(120) NOT NULL,secret_ciphertext LONGTEXT NOT NULL,created_at DATETIME NOT NULL,updated_at DATETIME NOT NULL,UNIQUE KEY uq_vault_tenant_name(tenant_id,secret_name)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
  assert.equal((await invoke('inbox',users[0])).code,423,'Missing internal activation fails closed');
  const alerts=await invoke('workflow-alerts',users[0]);
  assert.equal(alerts.code,200);assert.equal(alerts.body.ok,true);assert.equal(alerts.body.readOnly,true);assert.equal(alerts.body.messagingAvailability,'not_checked');assert.deepEqual(alerts.body.alerts,[]);
  assert.equal((await invoke('workflow-alerts',users.at(-1))).code,403,'Inactive actors cannot read workflow alerts');
  const trainee=await invoke('workflow-alerts',users[2]);
  assert.equal(trainee.code,200);assert.deepEqual(trainee.body.alerts,[]);assert.equal(trainee.body.sources.customerWorkflows,'training_required');
  assert.equal((await invoke('inbox',users[0])).code,423,'Reading workflow alerts must not activate messaging');
  const migrationRoutes=new Map();
  const maintenance={get:(p,...h)=>migrationRoutes.set(p,h.at(-1)),post:(p,...h)=>migrationRoutes.set(p,h.at(-1))};
  require('../routes/sbc-connect-migration-v1.cjs').register(maintenance,{auth,getContext:()=>({db:{users},mysqlPool:pool,connectWriterReady:()=>writer,connectMigrationWriterReady:async()=>writer,connectActivation:activation}),tenantForRead:req=>req.user.tenantId,requireActivation:true});
  async function migrate(user,body,identity=true){
   const res={code:200,status(n){this.code=n;return this;},json(v){this.body=v;return this;},setHeader(){}};
   const req={user,body,headers:{'sec-fetch-site':'same-origin','content-type':'application/json','x-sbc-connect-migration':'1'}};
   const fn=()=>migrationRoutes.get('/api/owner/connect-v1/migrate')(req,res);
   if(identity)await runWithTenantContext({tenantId:user.tenantId,actorId:user.id,role:user.role},fn);else await fn();
   return res;
  }
  const confirmation={confirmation:'CREATE CONNECT TABLE',backupConfirmed:true};
  await pool.query('CREATE TABLE migration_sentinel (id INT PRIMARY KEY) ENGINE=InnoDB');
  await pool.query('INSERT INTO migration_sentinel VALUES (42)');
  assert.equal((await migrate(users[1],confirmation)).code,403);
  assert.equal((await migrate(users[0],confirmation,false)).code,403);
  assert.equal((await migrate(users[0],{})).code,422);
  writer=false;assert.equal((await migrate(users[0],confirmation)).code,423);writer=true;
  assert.equal((await invoke('inbox',users[0])).code,423);
  const migrationResult=await migrate(users[0],confirmation);assert.equal(migrationResult.body?.schemaVerified,true,JSON.stringify(migrationResult.body));assert.equal(migrationResult.body.created,true);assert.equal(migrationResult.body.enabled,true);assert.equal(await activation.read(1),true);assert.equal(await activation.read(2),false);
  const repeated=await migrate(users[0],confirmation);assert.equal(repeated.body?.schemaVerified,true);assert.equal(repeated.body.created,false);assert.equal(repeated.body.enabled,true);const [[marker]]=await pool.query('SELECT COUNT(*) AS total FROM sbc_secret_vault WHERE tenant_id=1');assert.equal(Number(marker.total),1);
  const [[sentinel]]=await pool.query('SELECT id FROM migration_sentinel');assert.equal(sentinel.id,42);

  const migration=fs.readFileSync(path.join(__dirname,'../migrations/20261130_001_sbc_connect_messages.sql'),'utf8');
  for(let i=0;i<2;i++)for(const sql of migration.split(';').map(s=>s.trim()).filter(Boolean))await pool.query(sql);
  const first={id:uuid(1),to:users[1].id,message:'Synthetic role message 1',priority:'action'};
  assert.equal((await invoke('send',users[0],first,false)).code,403);
  assert.equal((await invoke('send',users.at(-1),first)).code,403);
  assert.equal((await invoke('send',users[0],{...first,to:'inactive'})).code,403);
  const replay=await Promise.all(Array.from({length:4},()=>invoke('send',users[0],first)));
  assert(replay.every(r=>r.code===200&&r.body.stored===true));
  assert.equal((await invoke('send',users[0],{...first,message:'Conflicting replay'})).code,409);
  for(let i=1;i<5;i++){
   const message={id:uuid(i+1),to:users[(i+1)%5].id,message:'Synthetic role message '+(i+1),priority:'normal'};
   const r=await invoke('send',users[i],message);assert.equal(r.body?.stored,true,JSON.stringify(r.body));
  }
  assert.equal((await invoke('send',users[5],{...first,message:'Separate synthetic tenant'})).code,423);
  const tenantTwo=await migrate(users[5],confirmation);assert.equal(tenantTwo.body?.enabled,true);assert.equal(tenantTwo.body?.created,false);
  assert.equal((await invoke('send',users[5],{...first,message:'Separate synthetic tenant'})).body?.stored,true);
  const [[count]]=await pool.query('SELECT COUNT(*) AS total FROM sbc_connect_messages_v1');assert.equal(Number(count.total),6);
  for(let i=0;i<5;i++){
   const r=await invoke('inbox',users[i]);assert.equal(r.code,200);assert.equal(r.body.unread,1);assert.equal(r.body.received.length,1);assert.equal(r.body.sent.length,1);assert.equal(r.body.people.length,4);
   assert(!r.body.received.some(m=>m.message==='Separate synthetic tenant'));
  }
  const other=await invoke('inbox',users[6]);assert.equal(other.body.received[0].message,'Separate synthetic tenant');
  assert.equal((await invoke('read',users[2],{id:first.id,sender:users[0].id})).code,404);
  assert.equal((await invoke('read',users[1],{id:first.id,sender:users[0].id})).body?.acknowledged,true);
  assert.equal((await invoke('read',users[1],{id:first.id,sender:users[0].id})).body?.acknowledged,true);
  assert.equal((await invoke('inbox',users[1])).body.unread,0);
  assert.equal((await invoke('inbox',users[6])).body.unread,1);
  await pool.end();pool=connect();assert.equal(await activation.read(1),true);assert.equal(await activation.read(2),true);
  assert.ok((await invoke('inbox',users[0])).body.sent[0].read_at);
  writer=false;assert.equal((await invoke('inbox',users[0])).body.readOnly,true);
  assert.equal((await invoke('send',users[0],{...first,id:uuid(99)})).code,423);
  assert.equal((await invoke('read',users[1],{id:first.id,sender:users[0].id})).code,423);
  const [[after]]=await pool.query('SELECT COUNT(*) AS total FROM sbc_connect_messages_v1');assert.equal(Number(after.total),6);
 }finally{
  try{if(pool)await pool.end();if(created)await admin.query('DROP DATABASE '+database);}finally{await admin.end();}
 }
});
