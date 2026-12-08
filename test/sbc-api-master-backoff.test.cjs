'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'../public/sbc-master-control-theme-v56-25-3.js'),'utf8');
function fixture(){
 let now=0,calls=0,limited=false;
 const window={addEventListener(){}},document={querySelector(){return null},addEventListener(){}};
 const fetch=async url=>{calls++;const isSettings=url==='/api/settings';return {status:limited?429:200,ok:!limited,headers:{get:()=>limited?'90':null},text:async()=>JSON.stringify(limited?{error:'Rate limit'}:isSettings?{settings:{automationEnabled:true}}:{ok:true,recoveryRequired:false})};};
 vm.runInNewContext(code,{window,document,fetch,Date:{now:()=>now}});
 return {refresh:window.sbcRefreshMasterControl,calls:()=>calls,advance:ms=>now+=ms,limit:()=>limited=true};
}
test('concurrent master refreshes share one two-request flight',async()=>{const f=fixture();await Promise.all(Array.from({length:20},()=>f.refresh()));assert.equal(f.calls(),2);await f.refresh();assert.equal(f.calls(),2);f.advance(30001);await f.refresh();assert.equal(f.calls(),4);});
test('429 stays fail-closed and respects Retry-After on remount',async()=>{const f=fixture();f.limit();assert.equal(await f.refresh(),false);f.advance(60001);assert.equal(await f.refresh(),false);assert.equal(f.calls(),2);f.advance(30000);assert.equal(await f.refresh(),false);assert.equal(f.calls(),4);});
