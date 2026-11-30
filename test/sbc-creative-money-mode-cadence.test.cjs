'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {daySlots,validLedgerSlot,isFourHourSlot}=require('../enterprise/creative-intelligence/marketing-cadence.cjs');
const {planReplenishment,projectInventory}=require('../enterprise/creative-intelligence/marketing-inventory.cjs');
const {loadInventoryInputs}=require('../enterprise/creative-intelligence/marketing-inventory-storage.cjs');
const {createInventoryWriter}=require('../enterprise/creative-intelligence/marketing-inventory-writer.cjs');
const bank=require('../docs/marketing/sbc-campaign-bank-v2.json'),logoSha256='a'.repeat(64),now=Date.parse('2026-12-01T05:00:00Z');
const args={bank,assets:[],usedSourceIds:[],logoSha256,now};
test('four-hour calendar contains 180 distinct draft slots, 60 video intentions and 120 image intentions',()=>{
 assert.equal(bank.campaigns.length,180);assert.equal(new Set(bank.campaigns.map(c=>c.slug)).size,180);
 assert.equal(bank.campaigns.filter(c=>c.preferredMedia==='video').length,60);
 assert.equal(bank.campaigns.filter(c=>c.preferredMedia==='image').length,120);
 assert(bank.campaigns.every(c=>c.publicationReady===false&&c.reviewRequired));
 const result=planReplenishment(args);assert.equal(result.feedTasks.length,36);assert.equal(result.optionalTasks.length,18);assert.equal(result.publicationReady,false);
 assert.equal(projectInventory({campaigns:bank.campaigns,assets:[],usedSourceIds:[],logoSha256,now}).planned,540);
});
test('actual UTC anchor controls local slots across DST; legacy slots remain valid for history',()=>{
 assert.deepEqual(daySlots('2026-12-01').map(s=>s.label),['01:39 ET','05:39 ET','09:39 ET','13:39 ET','17:39 ET','21:39 ET']);
 for(const day of ['2027-03-14','2027-03-15','2027-11-07'])for(const s of daySlots(day))assert(isFourHourSlot(day,s.label.slice(0,5)));
 assert(isFourHourSlot('2027-03-15','02:39'));assert(!isFourHourSlot('2027-03-15','01:39'));
 assert(validLedgerSlot('2026-11-26T22:00'));assert(validLedgerSlot('2026-12-01T05:39'));assert(!validLedgerSlot('2026-12-01T05:40'));assert(!validLedgerSlot('2026-02-30T10:00'));
 const legacy={firstEvergreenDate:'2026-12-01',holiday:[],campaigns:[{day:1,slug:'legacy',slot:'10:00'}]};assert.equal(planReplenishment({...args,bank:legacy}).feedTasks.length,2);
 assert.throws(()=>planReplenishment({...args,bank:{...bank,campaigns:[{...bank.campaigns[0],slot:'05:40'}]}}),/INVALID_CAMPAIGN_SCHEDULE/);
});
test('bounded storage and writer accept 180 concepts without loosening tenant or review gates',async()=>{
 const result=await loadInventoryInputs({execute:async()=>[[]]},{tenantId:7,bank,logoSha256,reviews:{get(){return null}},now});assert.equal(result.campaigns.length,180);
 const opts={conn:{execute(){}},tenantId:7,logoSha256,campaignSlugs:bank.campaigns.map(x=>x.slug),reviews:{get(){}},assertWriter:()=>true};
 assert.equal(typeof createInventoryWriter(opts).recordStage,'function');assert.throws(()=>createInventoryWriter({...opts,campaignSlugs:[...opts.campaignSlugs,...['x1','x2','x3','x4']]}),/INVALID_INVENTORY_WRITER/);
});
