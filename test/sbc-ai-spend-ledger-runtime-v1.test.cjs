'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createRuntimeSpendLedger}=require('../enterprise/sbc-ai-spend-ledger-runtime-v1.cjs');
test('creates exactly one durable ledger for the writable owner runtime',()=>{
 const pool={getConnection(){},execute(){}};
 const ledger=createRuntimeSpendLedger({pool,writerLeaseReady:true,readOnly:false});
 assert.equal(ledger.weeklyCapUsd,100);
 assert.equal(typeof ledger.reserve,'function');
});
test('refuses to initialize spend writes in read-only preview',()=>{
 assert.throws(()=>createRuntimeSpendLedger({pool:{getConnection(){},execute(){}},writerLeaseReady:true,readOnly:true}),/writer runtime only/);
});
test('refuses to initialize without the exclusive writer lease',()=>{
 assert.throws(()=>createRuntimeSpendLedger({pool:{getConnection(){},execute(){}},writerLeaseReady:false,readOnly:false}),/writer runtime only/);
});
test('fails closed when database pool is unavailable',()=>{
 assert.throws(()=>createRuntimeSpendLedger({pool:null,writerLeaseReady:true,readOnly:false}),/MySQL pool required/);
});
