'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
test('AM shift controls use existing authenticated time API and preserve lunch',()=>{
 const js=fs.readFileSync(path.join(root,'public/sbc-account-manager-v1.js'),'utf8');
 assert.equal(js,fs.readFileSync(path.join(root,'browser_public/sbc-account-manager-v1.js'),'utf8'));
 assert.match(js,/Clock In/);assert.match(js,/Clock Out/);assert.match(js,/action:'in',mode:/);assert.match(js,/action:'out',shiftId:/);
 assert.match(js,/\/api\/v9\/time\/status/);assert.match(js,/\/api\/v9\/time\/clock/);
 assert.match(js,/lunch_end/);assert.match(js,/lunch_start/);assert.match(js,/End your active break/);
});
