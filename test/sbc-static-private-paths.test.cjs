'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const line=src.split('\n').find(l=>l.includes('// SBC_V6608_PROSPECT_CSV_PRIVACY_GATE'));
assert.ok(line,'public asset privacy middleware must be present');
let guard;
new Function('app',line)({use(fn){guard=fn;}});
function status(p){let code=200;guard({path:p},{status(n){code=n;return this;},end(){}},()=>{});return code;}
test('public privacy guard rejects literal and URL-encoded prospect paths',()=>{
 for(const p of ['/prospects.csv','/prospects%2Ecsv','/%73tarter-leads/prospects.txt','/starter-leads%2Fdata.txt','/nested%5Cstarter-leads%5Cdata.txt','/EXPORT.CSV','/broken%'])assert.equal(status(p),404,p);
});
test('public privacy guard preserves legitimate application and academy assets',()=>{
 for(const p of ['/app.js','/academy-media/academy360/lesson.mp4','/assets/sbc-logo.jpg','/manifest.webmanifest','/assets/hello%20world.jpg'])assert.equal(status(p),200,p);
});
