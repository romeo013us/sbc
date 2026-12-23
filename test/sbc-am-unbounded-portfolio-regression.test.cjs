'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const route=fs.readFileSync(path.join(root,'routes/account-portfolios-v1.cjs'),'utf8');
const am=fs.readFileSync(path.join(root,'public/sbc-account-manager-v1.js'),'utf8');
const browser=fs.readFileSync(path.join(root,'browser_public/sbc-account-manager-v1.js'),'utf8');
const html=fs.readFileSync(path.join(root,'public/sbc-account-manager-v1.html'),'utf8');

test('AM portfolio and owner parity reads exceed the former 500-account ceiling',()=>{
 assert.match(route,/account-portfolios\/mine[\s\S]*?LIMIT 5000/);
 assert.match(route,/workstation-parity[\s\S]*?LIMIT 5000/);
 assert.match(route,/records\.length<5000/);
 assert.doesNotMatch(route,/assigned_to=\?[^\n]*LIMIT 500['"]/);
});

test('AM batch replenishment has no arbitrary 450-account portfolio ceiling',()=>{
 assert.doesNotMatch(route,/450-rows\.filter/);
 assert.match(route,/const requested=usable<lowWater\?Math\.max\(0,target-usable\):0/);
 assert.match(route,/const limit=requested/);
});

test('AM workstation no longer tells managers their portfolio is capped at 500',()=>{
 assert.doesNotMatch(am,/up to 500 accounts/i);
 assert.match(am,/up to 5,000 accounts/i);
 assert.equal(am,browser,'browser bundle must match public source');
 assert.match(html,/My Accounts/);
});
