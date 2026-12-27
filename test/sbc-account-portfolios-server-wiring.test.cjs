'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
test('production server mounts durable account portfolio and callback routes behind the MySQL recovery gate',()=>{
 assert.match(source,/require\(['"]\.\/routes\/account-portfolios-v1\.cjs['"]\)\(app,\s*\{\s*auth,\s*getContext:\s*\(\)\s*=>\s*\(\{\s*db,\s*mysqlPool,\s*recoveryRequired:\s*\(\)\s*=>\s*!MYSQL_RECOVERY_EVALUATED\s*\|\|\s*MYSQL_RECOVERY_REQUIRED\s*\}\)\s*\}\)\s*;/);
});
