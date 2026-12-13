'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const S=require('../enterprise/integration/sbc-snapshot-tenants.cjs');
test('research address, city, ZIP and source survive a relational snapshot and restart',async()=>{
 const c={id:'lead1',tenantId:1,businessName:'Fixture',address:'100 Example Street',city:'Miami, FL',zip:'33101',verificationSource:'https://example.org/contact',leadIntelligence:{researchSubmittedBy:'r1',researchBrief:{googleBusinessUrl:'https://maps.google.com/'}}};
 let stored;
 const conn={query:async(sql,args)=>{if(sql.startsWith('SELECT'))return [[]];if(sql.startsWith('INSERT INTO sbc_customers')){const keys=sql.match(/\((.*?)\) VALUES/)[1].split(', ');stored=Object.fromEntries(keys.map((k,i)=>[k,args[i]]));}return [{affectedRows:1}];}};
 await S.persist(conn,S.prepare({customers:[c]},1),{sqlDate:()=>null,sqlDateTime:()=>null,now:()=>''});
 assert(stored);
 assert.deepEqual(S.researchFieldsFromRow(stored),{address:c.address,city:c.city,zip:c.zip,verificationSource:c.verificationSource});
 assert.equal(JSON.parse(stored.lead_intelligence_json).researchSubmittedBy,'r1');
 assert.equal(c.leadIntelligence.researchLocationV1,undefined,'snapshot must not mutate live object');
});
test('legacy addresses survive and explicit clears do not resurrect a stale relational address',()=>{
 assert.deepEqual(S.researchFieldsFromRow({address:'Existing street',city:'Existing city',zip:'00123',lead_intelligence_json:'{}'}),{address:'Existing street',city:'Existing city',zip:'00123',verificationSource:''});
 assert.equal(S.researchFieldsFromRow({address:'Old address',lead_intelligence_json:JSON.stringify({researchLocationV1:{address:''}})}).address,'');
});
test('research editor guard defers redraw while editing or saving and protects drafts on navigation',()=>{
 const source=read('public/lead-research.js'),a=source.indexOf('function researchEditorProtected('),b=source.indexOf('function setTab(',a);
 assert(a>=0&&b>a);let confirmed=0;
 const context={researchEditor:null,window:{confirm(){confirmed++;return false;}}};
 vm.runInNewContext(source.slice(a,b),context);
 assert.equal(context.researchEditorProtected(),false);
 context.researchEditor={form:{isConnected:true},dirty:true,saving:false};
 assert.equal(context.researchEditorProtected(),true);
 assert.equal(context.canCloseResearchEditor(),false);assert.equal(confirmed,1);
 context.researchEditor.saving=true;assert.equal(context.canCloseResearchEditor(),false);assert.equal(confirmed,1);
});
test('both workstations share protected editor, save-next and server receipt validation',()=>{
 const ui=read('public/lead-research.js');assert.equal(ui,read('browser_public/lead-research.js'));new vm.Script(ui);
 assert.match(ui,/function drawLeads\(\)\{\s*if\(researchEditorProtected\(\)\)return;/);
 assert.match(ui,/Save & open next/);assert.match(ui,/receipt\.persistence\?\.verified!==true/);
 assert.match(ui,/researchEditor\.dirty=true/);
 assert.match(read('server.js'),/SNAPSHOT_TENANTS\.researchFieldsFromRow\(r\)/);
});
