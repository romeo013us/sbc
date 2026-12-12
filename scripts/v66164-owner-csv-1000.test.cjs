'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const STAGE=require('./v66164-stage-owner-csv-1000.cjs');
function extractRoute(source){
 const start=source.indexOf("app.post('/api/crm/leads/import',auth,ownerOnly,");
 const end=source.indexOf("app.get('/api/owner/lead-import/packaged-batch',",start);
 assert(start>=0&&end>start,'existing canonical owner import route is required');
 return source.slice(start,end);
}
function harness(route,{existing,failAt}={}){
 let handler,transactions=0,commits=0,rollbacks=0,inserts=0,reads=0;
 const pool={async getConnection(){return {
  async query(sql,args){
   if(sql.startsWith('SHOW COLUMNS'))return [[{Field:'tenant_id'}]];
   if(sql.startsWith('SELECT id,business_name')){
    reads++;
    if(existing&&args.includes('business 3'))return [[{id:'existing',business_name:'Business 3'}]];
    return [[]];
   }
   if(sql.startsWith('INSERT INTO sbc_customers')){
    inserts++;
    if(failAt&&inserts===failAt)throw Error('Simulated MySQL failure');
    return [{affectedRows:1}];
   }
   throw Error('unexpected query '+sql.slice(0,100));
  },
  async beginTransaction(){transactions++},async commit(){commits++},async rollback(){rollbacks++},release(){}
 }}};
 const data={customers:[]};
 const context={
  app:{post(_route,_auth,_owner,fn){handler=fn}},auth:()=>{},ownerOnly:()=>{},
  require(mod){if(mod==='./enterprise/crm-text-integrity-v66140.cjs')return {inspectBatch:()=>({ok:true})};throw Error(mod)},
  SBC_RUNTIME_READ_ONLY:false,MYSQL_RECOVERY_EVALUATED:true,MYSQL_RECOVERY_REQUIRED:false,sbcWriterLeaseReady:true,
  requireRequestTenant:()=>1,mysqlPool:pool,now:()=>new Date('2026-11-22T12:00:00Z').toISOString(),
  id:x=>x+'-'+(inserts+1),sqlDateTime:x=>x,db:data,console:{error(){}},
 };
 // Execute the actual extracted production handler with the same fake SQL boundary.
 context.SBC_CRM_LEAD_HANDLERS=require('../routes/sbc-crm-leads-v1.cjs').createCrmLeadHandlers(()=>({
  requireRequestTenant:context.requireRequestTenant,mysqlPool:context.mysqlPool,getDb:()=>data,
  id:context.id,now:context.now,sqlDateTime:context.sqlDateTime,
 }));
 vm.runInNewContext(route,context,{timeout:5000});
 async function call(rows,dryRun){let status=200,payload;
  const res={setHeader(){},status(n){status=n;return this},json(o){payload=o;return this}};
  await handler({body:{rows,dryRun},user:{id:'owner',name:'Owner'}},res);
  return {status,payload};
 }
 return {call,data,get counts(){return {inserts,reads,transactions,commits,rollbacks}}};
}
const rows=n=>Array.from({length:n},(_,i)=>({businessName:'Business '+(i+1),phone:String(3050000000+i),source:'SBC CRM CSV'}));

test('owner CSV accepts 1000 rows as a single atomic writer transaction',async()=>{
 const h=harness(extractRoute(STAGE.patchServer(read('server.js'))));
 const r=await h.call(rows(1000),false);
 assert.equal(r.status,200,JSON.stringify(r.payload));
 assert.equal(r.payload.ok,true);
 assert.equal(r.payload.total,1000);
 assert.equal(r.payload.imported,1000);
 assert.equal(r.payload.duplicates,0);
 assert.deepEqual(h.counts,{inserts:1000,reads:1000,transactions:1,commits:1,rollbacks:0});
 assert.equal(h.data.customers.length,1000);
});
test('1001 is rejected before a database connection or any writes',async()=>{
 const h=harness(extractRoute(STAGE.patchServer(read('server.js'))));
 const r=await h.call(rows(1001),false);
 assert.equal(r.status,400);
 assert.match(r.payload.error,/1 and 1000/);
 assert.equal(h.counts.inserts,0);
});
test('1000-row preview is read-only and server reports existing and in-file duplicates',async()=>{
 const list=rows(1000);list[5].businessName=list[0].businessName;
 const h=harness(extractRoute(STAGE.patchServer(read('server.js'))),{existing:true});
 const r=await h.call(list,true);
 assert.equal(r.status,200,JSON.stringify(r.payload));
 assert.equal(r.payload.dryRun,true);
 assert.equal(r.payload.total,1000);
 assert.equal(r.payload.imported,0);
 assert.equal(r.payload.duplicates,2);
 assert.equal(h.counts.inserts,0);
 assert.equal(h.counts.commits,0);
});
test('failure at row 700 rolls back the entire 1000-row import',async()=>{
 const h=harness(extractRoute(STAGE.patchServer(read('server.js'))),{failAt:700});
 const r=await h.call(rows(1000),false);
 assert.equal(r.status,500);
 assert.equal(h.counts.commits,0);
 assert.equal(h.counts.rollbacks,1);
 assert.equal(h.data.customers.length,0);
});
test('both owner CSV UIs allow exactly 1000, show same cap, and keep duplicate checks',()=>{
 for(const prefix of ['public/','browser_public/']){
  const app=read(prefix+'app.js');
  assert.match(app,/rows\.length>1000/);
  assert.match(app,/Maximum 1000 rows per batch/);
  assert.match(app,/api\/crm\/leads\/import/);
  const overlay=read(prefix+'sbc-lead-import-v6541.js');
  assert.match(overlay,/rows\.length>1000/);
  assert.match(overlay,/1000 rows per import/);
  assert.match(overlay,/duplicates/);
 }
 assert.equal(read('public/app.js'),read('browser_public/app.js'));
 assert.equal(read('public/sbc-lead-import-v6541.js'),read('browser_public/sbc-lead-import-v6541.js'));
});
test('staging is idempotent and cannot rewrite unrelated or already-unsafe server',()=>{
 const baseline=read('server.js'),patched=STAGE.patchServer(baseline);
 assert.match(patched,/SBC_V66164_OWNER_CSV_1000/);
 assert(patched.includes('/sbc-lead-import-v6541.js?v=66.164-owner-csv-1000'));
 assert.equal(STAGE.patchServer(patched),patched);
 assert.throws(()=>STAGE.patchServer('unrelated code'),/OWNER_CSV_IMPORT_ROUTE_NOT_FOUND/);
});


test('Command Center CSV parser preserves aliases and quoted notes, rejects malformed rows',()=>{
 const source=read('browser_public/app.js');
 const start=source.indexOf('function parseCSV(text){'),end=source.indexOf('async function submitClientFindrImport()',start);
 assert(start>=0&&end>start);
 const sandbox={};
 vm.runInNewContext(source.slice(start,end)+';this.parse=parseCSV;',sandbox);
 const parse=sandbox.parse;
 const rows=parse('\uFEFFBusiness Name,Phone Number,Website Status,Research Notes\r\n"Café, LLC",3055550101,No website,"Line 1\nLine 2"');
 assert.equal(rows[0].business_name,'Café, LLC');
 assert.equal(rows[0].phone,'3055550101');
 assert.equal(rows[0].website_status,'No website');
 assert.equal(rows[0].research_notes,'Line 1\nLine 2');
 assert.throws(()=>parse('Business Name,Phone\nExample'),/row 2/i);
 assert.throws(()=>parse('Business Name,Phone\nExample,123,extra'),/row 2/i);
 assert.throws(()=>parse('Business Name,Phone\nEx"ample,123'),/row 2/i);
 assert.throws(()=>parse('Business Name,Phone\nEx\u0000ample,123'),/row 2/i);
 assert.throws(()=>parse('PK\u0003\u0004xl/workbook.xml'),/spreadsheet/i);
 assert.throws(()=>parse('Unrelated,Phone\nExample,123'),/business name/i);
});

test('malformed structured upload rows are rejected before SQL, without partial imports',async()=>{
 const h=harness(extractRoute(STAGE.patchServer(read('server.js'))));
 for(const bad of [null,42,[],{businessName:{value:'Nested'}},{businessName:'Example',phone:['3055550111']},{businessName:'Example',business_name:'Different'}]){
  const r=await h.call([{businessName:'Valid'},bad],false);
  assert.equal(r.status,400,JSON.stringify(r.payload));assert.equal(r.payload.code,'LEAD_ROW_SCHEMA_INVALID');
 }
 assert.equal(h.counts.reads,0);assert.equal(h.counts.inserts,0);assert.equal(h.data.customers.length,0);
});
test('preview exposes deterministic classification and contact review without claiming verification',async()=>{
 const h=harness(extractRoute(STAGE.patchServer(read('server.js'))));
 const rows=[{businessName:'Sunrise Barbershop',phone:'(305) 555-0111',email:' Owner@EXAMPLE.COM '},{businessName:'Unclassified LLC',phone:'not a number'},{businessName:'Example Dental Clinic',industry:'Healthcare'}];
 const p=await h.call(rows,true);
 assert.equal(p.status,200);assert.equal(p.payload.results[0].industry,'Barber Shop');
 assert.equal(p.payload.results[0].industryBasis,'business-name-rule');
 assert.deepEqual(p.payload.results[0].contactReview,[]);
 assert.equal(p.payload.results[1].industry,'');assert.equal(p.payload.results[1].industryBasis,'unclassified');
 assert(p.payload.results[1].contactReview.includes('PHONE_INVALID'));
 assert.equal(p.payload.results[2].industry,'Healthcare');assert.equal(p.payload.results[2].industryBasis,'provided');
 assert.equal(h.counts.inserts,0);
 const saved=await h.call(rows,false);
 assert.equal(saved.status,200);assert.equal(h.data.customers[0].phone,'+13055550111');
 assert.equal(h.data.customers[0].email,'Owner@example.com');
 assert.equal(h.data.customers[1].industry,'');assert.equal(h.data.customers[1].phone,'not a number');
 assert.equal(h.data.customers[1].websiteStatus,'');
 assert.equal(h.data.customers[0].verificationStatus,undefined);
});
test('US country-code variants are detected as duplicates within the same upload',async()=>{
 const h=harness(extractRoute(STAGE.patchServer(read('server.js'))));
 const r=await h.call([{businessName:'First',phone:'3055550111'},{businessName:'Second',phone:'+1 (305) 555-0111'}],true);
 assert.equal(r.status,200);assert.equal(r.payload.duplicates,1);assert.equal(h.counts.inserts,0);
});
