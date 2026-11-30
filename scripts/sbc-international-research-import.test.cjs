'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const core=require('../public/lead-research-import-core.js');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const js=read('public/lead-research.js'),html=read('public/lead-research.html');
// A mixed-country file must not treat a second genuine header as a lead or shift addresses.
const mixed=core.preview('Business Name,Email,Phone,Website Status,Country,Business Hours,Business Language,Time Zone,Facebook / Social Media Link,Address,Google Business Profile / Yelp,Research Notes,Source\nManila Demo,,+63 2 8123 4567 / +63 917 123 4567,No website,Philippines,9 AM to 5 PM,Filipino,Asia/Manila,https://example.com/social,"Quezon City, Philippines",https://www.google.com/search?q=Manila+Demo,No verified website found,https://example.com/registry\n\nBusiness Name,Phone,Address,Google Business Profile / Yelp,Website Status,Source\nMiami Demo,+1 305 555 0101,"Miami, FL",https://www.google.com/maps/place/Miami+Demo,No website,https://example.com/registry');
assert.equal(mixed.total,2);assert.equal(mixed.ready,2);assert.equal(mixed.headerCount,2);
assert.equal(mixed.records[0].record.websitePresence,'not_found');
assert.equal(mixed.records[0].record.phone,'+63 2 8123 4567');
for(const fragment of ['+63 917 123 4567','Philippines','9 AM to 5 PM','Filipino','Asia/Manila','https://example.com/social','https://www.google.com/search?q=Manila+Demo'])assert.ok(mixed.records[0].record.notes.includes(fragment),fragment);
assert.equal(mixed.records[0].record.googleBusinessUrl,'','a search query is not a verified profile');
assert.equal(mixed.records[1].record.address,'Miami, FL');
assert.equal(mixed.records[1].record.googleBusinessUrl,'https://www.google.com/maps/place/Miami+Demo');
const broken=core.preview('Business Name,Website,Website Status,Research Notes\nBroken Demo,https://example.com,Broken / Disconnected,Domain does not resolve');
assert.equal(broken.ready,1);assert.equal(broken.records[0].record.websitePresence,'found');assert.match(broken.records[0].record.notes,/Broken \/ Disconnected/);
const exact=core.preview('Business Name,Phone,Country\nTest Shop,3055550100,United States\nBusiness Name,Phone,Address\nAnother Shop,3055550101,Miami');
assert.equal(exact.ready,2);assert.equal(exact.records[1].record.address,'Miami');
assert.throws(()=>core.preview('Business Name,Phone,Country\nTest Shop,3055550100,United States\nBusiness Name,Phone,Phone\nAnother Shop,3055550101,3055550102'),/repeated column headers/);

assert.match(js,/Owner-approved work:/);assert.match(html,/id="market-assignment-preview"/);assert.match(js,/Existing duplicates were not changed/);

console.log('[SBC INTERNATIONAL IMPORT] PASS: mixed headers, international research preservation, direct profile evidence, website status and dashboard assignment visibility.');
