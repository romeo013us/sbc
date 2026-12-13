'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const A=require('../routes/owner-approvals-360.cjs');
function fixture({status='FROZEN_OWNER_APPROVAL',auditFail=false,writer=true}={}){
 const row={id:'25',tenant_id:'1',order_id:'o',customer_id:'c',sku:'SITE',amount:'10500.00',currency:'USD',vendor_cost:'5000.00',contribution_margin:'5500.00',margin_pct:'0.523810',revenue_event_id:'26',status,created_at:'2026-12-12 10:00:00'};let audits=[],snapshot,commits=0;
 const conn={async beginTransaction(){snapshot={row:{...row},audits:[...audits]}},async commit(){commits++},async rollback(){Object.assign(row,snapshot.row);audits=snapshot.audits},release(){},destroy(){},async query(sql,args){if(sql.includes('SELECT')&&sql.includes('sbc_checkout_event_ledger'))return [[{...row}]];if(sql.startsWith('UPDATE')){assert.equal(args[1],'1');row.status='REJECTED_OWNER_HOLD';return [{affectedRows:1}]};if(sql.startsWith('INSERT INTO sbc_audit_log')){if(auditFail)throw Error('storage');audits.push(args);return [{affectedRows:1}]};throw Error(sql)}};
 const pool={getConnection:async()=>conn,query:async(sql,args)=>{assert.match(sql,/tenant_id=\?/);assert.deepEqual(args,['1']);return [[{...row}]]}};
 return {row,pool,canWrite:()=>writer,actor:'owner1',tenant:1,audits:()=>audits,commits:()=>commits};
}
test('queue scoped to corporate tenant, no false zero on failure',async()=>{const f=fixture();assert.equal((await A.list(f.pool,1)).items[0].id,'25');await assert.rejects(A.list(null,1));});
test('hold decision persists audit and rejects replay',async()=>{const f=fixture();const args={...f,id:'25',reason:'Review scope'};assert.equal((await A.reject(args)).status,'REJECTED_OWNER_HOLD');assert.equal(f.audits().length,1);assert.equal(f.commits(),1);await assert.rejects(A.reject(args),e=>e.status===409);assert.equal(f.audits().length,1)});
test('failed audit rolls back hold decision',async()=>{const f=fixture({auditFail:true});await assert.rejects(A.reject({...f,id:'25',reason:'Review'}));assert.equal(f.row.status,'FROZEN_OWNER_APPROVAL');assert.equal(f.commits(),0)});
test('writer required and request origin must be same-origin',async()=>{const f=fixture({writer:false});await assert.rejects(A.reject({...f,id:'25',reason:'Review'}),e=>e.status===423);assert.equal(A.sameOrigin({get:k=>({origin:'https://sbc.example',host:'sbc.example','sec-fetch-site':'same-origin'}[k])}),true);assert.equal(A.sameOrigin({get:k=>({origin:'https://evil.example',host:'sbc.example','sec-fetch-site':'cross-site'}[k])}),false);});
test('release has no dispatch authority',()=>{assert.equal(A.releaseBlocked().error,'LIVE_RELEASE_ADAPTER_REQUIRED');assert.equal(A.releaseBlocked().dispatchAuthorized,false);});

test('route registration requires authenticated active corporate owner and reports held release',async()=>{
 const handlers=new Map(),auth=()=>{},ownerOnly=()=>{},app={get:(p,...h)=>handlers.set('GET '+p,h),post:(p,...h)=>handlers.set('POST '+p,h)};
 const f=fixture();A.register(app,{auth,ownerOnly,tenantOf:req=>req.tenant,corporateTenant:1,getPool:()=>f.pool,canWrite:f.canWrite});
 const req={tenant:1,user:{id:'owner1',role:'owner',active:true},params:{id:'25'},get:k=>({origin:'https://sbc.example',host:'sbc.example','sec-fetch-site':'same-origin'}[k])};
 const invoke=async(key,r)=>{const h=handlers.get(key);assert.equal(h[0],auth);assert.equal(h[1],ownerOnly);const out={statusCode:200};await h[2](r,{setHeader(){},status(n){out.statusCode=n;return this},json(v){out.body=v;return this}});return out};
 for(const denied of [{...req,tenant:2},{...req,user:{...req.user,role:'account_manager'}},{...req,user:{...req.user,active:false}}])assert.equal((await invoke('GET /api/owner/approvals',denied)).statusCode,403);
 assert.equal((await invoke('GET /api/owner/approvals',req)).body.items.length,1);
 assert.equal((await invoke('POST /api/owner/approvals/:id/release',req)).statusCode,423);assert.equal(f.row.status,'FROZEN_OWNER_APPROVAL');
});
test('owner attention widget uses text nodes and mirrors both frontend layouts',()=>{
 const fs=require('node:fs'),path=require('node:path'),root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
 const js=read('public/sbc-owner-approvals-360.js');assert.equal(js,read('browser_public/sbc-owner-approvals-360.js'));assert.doesNotMatch(js,/innerHTML|insertAdjacentHTML|onclick\s*=/);assert.match(js,/textContent/);assert.match(js,/margin_pct\)\*100/);assert.match(js,/data-sbc-owner-daily-card="attention"/);
 for(const dir of ['public','browser_public']){
  const html=read(dir+'/index.html');assert.doesNotMatch(html,/<script\b[^>]*src="\/sbc-owner-approvals-360\.js/);assert.match(html,/id="sbc-lazy-owner-approvals"/);assert.match(html,/sbcLoadWorkstation\('owner-approvals'\)/);assert.match(read(dir+'/sbc-workstation-loader-v1.js'),/'owner-approvals':Object\.freeze\(\['\/sbc-owner-approvals-360\.js\?v=1'\]\)/);
 }
 assert.match(read('routes/sbc-autonomy360-v1.cjs'),/require\('\.\/owner-approvals-360\.cjs'\)\.register/);
});
