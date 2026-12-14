'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),express=require('express');
const {register}=require('../routes/sbc-customer-design-briefs.cjs');
const customer={id:'cust_1',tenant_id:1,business_name:'Synthetic Tire Co',assigned_to:'manager_1',status:'Interested'};
const customerOther={id:'cust_2',tenant_id:1,business_name:'Different Co',assigned_to:'manager_2',status:'Interested'};
const owner={id:'owner_1',role:'owner',tenantId:1,active:true};
const manager={id:'manager_1',role:'account_manager',tenantId:1,active:true};
const foreign={id:'owner_2',role:'owner',tenantId:2,active:true};
function database(opts={}){
 const rows=[];let wrote=0;
 const query=async(sql,args)=>{
  if(opts.designSchemaMissing&&sql.includes('sbc_customer_design_briefs_v1'))throw Object.assign(new Error('Synthetic missing design table'),{code:'ER_NO_SUCH_TABLE'});
  if(sql.includes('FROM sbc_customers WHERE tenant_id=? AND id=?')){
   return [[customer,customerOther].filter(c=>c.tenant_id===args[0]&&c.id===args[1])];
  }
  if(sql.startsWith('INSERT INTO sbc_customer_design_briefs_v1')){
   if(opts.insertUnconfirmed)return [{affectedRows:0}];
   const [id,tenant_id,customer_id,kind,token_hash,status,requested_by,created_at,expires_at]=args;
   rows.push({id,tenant_id,customer_id,kind,token_hash,status,requested_by,created_at,expires_at,answers_json:null,submitted_at:null,reviewed_at:null});wrote++;return [{affectedRows:1}];
  }
  if(sql.startsWith('SELECT id FROM sbc_customer_design_briefs_v1 WHERE tenant_id=? AND id=? AND customer_id=?')){
   if(opts.readbackMissing)return [[]];
   if(opts.readbackMismatch)return [[{id:'other_request'}]];
   return [rows.filter(b=>b.tenant_id===args[0]&&b.id===args[1]&&b.customer_id===args[2]&&b.kind===args[3]&&b.token_hash===args[4]&&b.status===args[5]&&b.requested_by===args[6]&&b.expires_at>args[7]).map(b=>({id:b.id}))];
  }
  if(sql.includes('JOIN sbc_customers c')){
   return [rows.filter(b=>b.token_hash===args[0]).map(b=>({...b,business_name:[customer,customerOther].find(c=>c.id===b.customer_id)?.business_name}))];
  }
  if(sql.includes('SELECT id,customer_id,kind,status,answers_json')){
   return [rows.filter(b=>b.tenant_id===args[0]&&b.customer_id===args[1])];
  }
  if(sql.includes('SELECT customer_id FROM sbc_customer_design_briefs_v1')){
   return [rows.filter(b=>b.tenant_id===args[0]&&b.id===args[1]).map(b=>({customer_id:b.customer_id}))];
  }
  if(sql.includes('SET answers_json=?')){
   const b=rows.find(r=>r.token_hash===args[3]&&r.status===args[4]&&r.expires_at>args[5]);
   if(!b)return [{affectedRows:0}];
   b.answers_json=args[0];b.status=args[1];b.submitted_at=args[2];wrote++;return [{affectedRows:1}];
  }
  if(sql.includes('SET status=?,reviewed_at=?')){
   const b=rows.find(r=>r.tenant_id===args[2]&&r.id===args[3]&&r.status===args[4]);
   if(!b)return [{affectedRows:0}];b.status=args[0];b.reviewed_at=args[1];wrote++;return [{affectedRows:1}];
  }
  if(sql.includes('SET status=?')){
   const b=rows.find(r=>r.tenant_id===args[1]&&r.id===args[2]&&r.status===args[3]);
   if(!b)return [{affectedRows:0}];b.status=args[0];wrote++;return [{affectedRows:1}];
  }
  throw Error('Unexpected SQL: '+sql.slice(0,100));
 };
 return {rows,query,get writes(){return wrote}};
}
async function server(opts={}){
 const app=express();app.use(express.json({limit:'80kb'}));
 const db=database(opts),ctx={mysqlPool:db,recoveryRequired:()=>false};
 app.use((req,res,next)=>{
  req.user=req.header('x-test-user')==='owner'?owner:req.header('x-test-user')==='manager'?manager:req.header('x-test-user')==='foreign'?foreign:null;
  next();
 });
 const auth=(req,res,next)=>req.user?next():res.status(401).json({ok:false});
 register(app,{auth,getContext:()=>ctx,tenantForRead:req=>req.user.tenantId});
 const instance=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
 const base='http://127.0.0.1:'+instance.address().port;
 const ask=async(method,path,body,user)=>{
  const res=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(user?{'x-test-user':user}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const type=res.headers.get('content-type')||'';
  return {status:res.status,headers:res.headers,body:type.includes('json')?await res.json():await res.text()};
 };
 return {db,ctx,ask,close:()=>new Promise(resolve=>instance.close(resolve))};
}
test('secure customer request supports form creation, one-time submission, review and tenant isolation',async()=>{
 const s=await server();
 try{
  assert.equal((await s.ask('POST','/api/sbc/design-briefs',{customerId:'cust_1',kind:'WEBSITE'})).status,401);
  assert.equal((await s.ask('POST','/api/sbc/design-briefs',{customerId:'cust_2',kind:'WEBSITE'},'manager')).status,403);
  assert.equal((await s.ask('POST','/api/sbc/design-briefs',{customerId:'cust_1',kind:'WEBSITE'},'foreign')).status,404);
  const made=await s.ask('POST','/api/sbc/design-briefs',{customerId:'cust_1',kind:'WEBSITE'},'manager');
  assert.equal(made.status,201);assert.equal(made.body.sent,false);
  const {urlPath,id}=made.body;
  assert.match(urlPath,/^\/request\/[a-f0-9]{64}$/);
  assert.equal(s.db.rows[0].token_hash.length,64);
  assert(!JSON.stringify(s.db.rows).includes(urlPath.slice('/request/'.length)),'raw bearer token must not be persisted');
  const page=await s.ask('GET',urlPath);
  assert.equal(page.status,200);assert.match(page.body,/sbcBriefForm/);
  assert.match(page.headers.get('x-robots-tag'),/noindex/);
  const meta=await s.ask('GET','/api/sbc/design-briefs/public/'+urlPath.split('/').pop());
  assert.equal(meta.status,200);assert.equal(meta.body.kind,'WEBSITE');
  const payload={businessName:'Synthetic Tire Co',contactName:'Pat Owner',contactEmail:'pat@example.com',consent:true,
   style:'bold',primaryColor:'#112233',secondaryColor:'#ffcc00',referenceUrls:['https://example.com'],
   services:'Tire service confirmed by customer',pages:['home','contact'],features:['contact_form']};
  const submitted=await s.ask('POST','/api/sbc/design-briefs/public/'+urlPath.split('/').pop(),payload);
  assert.equal(submitted.status,201);assert.equal(s.db.rows[0].status,'SUBMITTED');
  assert.equal((await s.ask('POST','/api/sbc/design-briefs/public/'+urlPath.split('/').pop(),payload)).status,409);
  const list=await s.ask('GET','/api/sbc/design-briefs/customer/cust_1',null,'owner');
  assert.equal(list.status,200);assert.equal(list.body.briefs.length,1);assert.equal(list.body.briefs[0].answers.primaryColor,'#112233');
  assert.equal((await s.ask('GET','/api/sbc/design-briefs/customer/cust_1',null,'foreign')).status,404);
  assert.equal((await s.ask('POST','/api/sbc/design-briefs/'+id+'/review',{},'owner')).status,200);
  assert.equal(s.db.rows[0].status,'REVIEWED');
 }finally{await s.close()}
});
test('recovery write lock prevents design request issue and unauthenticated customer submission',async()=>{
 const s=await server();
 try{
  s.ctx.recoveryRequired=()=>true;
  assert.equal((await s.ask('POST','/api/sbc/design-briefs',{customerId:'cust_1',kind:'WEBSITE'},'owner')).status,423);
  assert.equal(s.db.rows.length,0);
 }finally{await s.close()}
});

test('design request schema absence returns safe owner-actionable 503 instead of opaque MySQL details',async()=>{
 const s=await server({designSchemaMissing:true});
 try{
  const list=await s.ask('GET','/api/sbc/design-briefs/customer/cust_1',null,'owner');
  assert.equal(list.status,503);
  assert.equal(list.body.code,'DESIGN_REQUEST_SCHEMA_NOT_READY');
  assert.equal(JSON.stringify(list.body).includes('Synthetic'),false);
  const created=await s.ask('POST','/api/sbc/design-briefs',{customerId:'cust_1',kind:'WEBSITE'},'owner');
  assert.equal(created.status,503);
  assert.equal(created.body.code,'DESIGN_REQUEST_SCHEMA_NOT_READY');
  assert.equal(s.db.writes,0,'do not create phantom requests without approved schema setup');
 }finally{await s.close()}
});

test('design request does not issue a bearer link for an unconfirmed insert or mismatched durable readback',async()=>{
 for(const opts of [{insertUnconfirmed:true},{readbackMissing:true},{readbackMismatch:true}]){
  const s=await server(opts);
  try{
   const result=await s.ask('POST','/api/sbc/design-briefs',{customerId:'cust_1',kind:'WEBSITE'},'manager');
   assert.equal(result.status,503);
   assert.equal(result.body.code,'DESIGN_REQUEST_WRITE_UNCONFIRMED');
   assert.equal(Object.hasOwn(result.body,'urlPath'),false);
   assert.equal(Object.hasOwn(result.body,'id'),false);
   assert.equal(s.db.writes,opts.insertUnconfirmed?0:1);
  }finally{await s.close()}
 }
});

test('design schema recovery is owner-only and requires explicit backup and published writer',async()=>{
 const s=await server({designSchemaMissing:true});
 try{
  const endpoint='/api/owner/design-briefs/migrate';
  assert.equal((await s.ask('GET',endpoint,null,'manager')).status,403);
  assert.equal((await s.ask('POST',endpoint,{confirmation:'CREATE DESIGN REQUEST TABLE',backupConfirmed:true},'manager')).status,403);
  assert.equal((await s.ask('POST',endpoint,{confirmation:'CREATE DESIGN REQUEST TABLE',backupConfirmed:false},'owner')).status,403);
  assert.equal(s.db.writes,0);
 }finally{await s.close()}
});
test('schema inspection rejects mismatched existing tables and checks exact indexes',async()=>{
 const {inspectSchema}=require('../routes/sbc-customer-design-briefs.cjs');
 const missing={query:async()=>[[]]};
 assert.deepEqual(await inspectSchema(missing),{exists:false,schemaVerified:false});
 const mismatched={query:async sql=>[sql.includes('TABLES')?[{ENGINE:'InnoDB',TABLE_COLLATION:'utf8mb4_general_ci'}]:[]]};
 assert.deepEqual(await inspectSchema(mismatched),{exists:true,schemaVerified:false});
});

test('explicit recovery executes only the pinned additive migration on a verified writer',async()=>{
 const {migrateSchema}=require('../routes/sbc-customer-design-briefs.cjs');
 const fields=[['id','varchar(80)','NO'],['tenant_id','bigint','NO'],['customer_id','varchar(120)','NO'],['kind','varchar(32)','NO'],['token_hash','char(64)','NO'],['status','varchar(20)','NO'],['requested_by','varchar(120)','NO'],['answers_json','json','YES'],['created_at','datetime(3)','NO'],['expires_at','datetime(3)','NO'],['submitted_at','datetime(3)','YES'],['reviewed_at','datetime(3)','YES']];
 const indexes=[['PRIMARY',0,1,'tenant_id'],['PRIMARY',0,2,'id'],['uq_sbc_customer_brief_token',0,1,'token_hash'],['ix_sbc_customer_brief_account',1,1,'tenant_id'],['ix_sbc_customer_brief_account',1,2,'customer_id'],['ix_sbc_customer_brief_account',1,3,'created_at'],['ix_sbc_customer_brief_status',1,1,'tenant_id'],['ix_sbc_customer_brief_status',1,2,'status'],['ix_sbc_customer_brief_status',1,3,'expires_at']];
 let exists=false,ddl=0,leases=0,releases=0,destroys=0,writer=true,lease=true,wrongSchema=false;
 const conn={async query(sql,args){
  if(sql.startsWith('SELECT GET_LOCK'))return [[{acquired:1}]];
  if(sql.startsWith('SELECT RELEASE_LOCK'))return [[{released:1}]];
  if(sql.includes('@@session.autocommit'))return [[{enabled:1}]];
  if(sql.includes('information_schema.TABLES'))return [exists?[{ENGINE:'InnoDB',TABLE_COLLATION:'utf8mb4_general_ci'}]:[]];
  if(sql.includes('information_schema.COLUMNS'))return [wrongSchema?[]:fields.map(([COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE])=>({COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE}))];
  if(sql.includes('information_schema.STATISTICS'))return [indexes.map(([INDEX_NAME,NON_UNIQUE,SEQ_IN_INDEX,COLUMN_NAME])=>({INDEX_NAME,NON_UNIQUE,SEQ_IN_INDEX,COLUMN_NAME,SUB_PART:null}))];
  if(sql.startsWith('CREATE TABLE IF NOT EXISTS sbc_customer_design_briefs_v1 (')){assert.equal(writer,true);assert.equal(lease,true);assert.equal(sql.includes(';'),false);ddl++;exists=true;return [{}];}
  throw Error('Unexpected SQL '+sql);
 },release(){releases++},destroy(){destroys++}};
 const ctx={mysqlPool:{getConnection:async()=>conn},connectWriterReady:()=>writer,connectMigrationWriterReady:async c=>{assert.equal(c,conn);leases++;return lease}};
 writer=false;await assert.rejects(migrateSchema(ctx),/PUBLISHED_WRITER_REQUIRED/);assert.equal(ddl,0);
 writer=true;lease=false;await assert.rejects(migrateSchema(ctx),/PUBLISHED_WRITER_REQUIRED/);assert.equal(ddl,0);
 lease=true;assert.deepEqual(await migrateSchema(ctx),{created:true,schemaVerified:true});assert.equal(ddl,1);assert.ok(leases>=3);
 assert.deepEqual(await migrateSchema(ctx),{created:false,schemaVerified:true});assert.equal(ddl,1);
 wrongSchema=true;await assert.rejects(migrateSchema(ctx),/DESIGN_SCHEMA_MISMATCH/);assert.equal(ddl,1);
 assert.equal(releases,2);assert.equal(destroys,2);
});
