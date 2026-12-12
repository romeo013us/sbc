'use strict';
// V66.83. Synthetic-only MySQL 8 source -> logical SQL backup -> isolated target.
// DOES NOT access or restore real SBC/GoDaddy customer data.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const cp=require('node:child_process');
const mysql=require('mysql2/promise');
const drill=require('./mysql-restore-drill.js');

const CONFIG={
  CI:'true',SBC_V6683_RESTORE_CI:'YES',MYSQL_HOST:'127.0.0.1',MYSQL_PORT:'3306'
};
function allow(env){
  for(const [k,v] of Object.entries(CONFIG))
    if(String(env[k]||'')!==v)throw Error('V6683_REFUSE_NON_DISPOSABLE_CI:'+k);
  if(!env.SBC_V6683_CI_ROOT_PASSWORD)throw Error('V6683_REFUSE_MISSING_LOCAL_MYSQL_PASSWORD');
  return true;
}
const QUOTED=String.fromCharCode(96);
const TABLES=['sbc_customers','sbc_quotes','sbc_orders','sbc_renewals','sbc_activities','sbc_financial_vault_locks','sbc_lead_mesh'];
const SOURCE='sbc_ci_restore_source',TARGET='sbc_ci_restore_target',USER='sbc_ci_restore',PASS='ci_restore_only_local';
const fixture=[
  {id:'ci-a',tenant_id:1,details:"Alpha's example; first\nline",amount_cents:19900,status:'PENDING'},
  {id:'ci-b',tenant_id:2,details:'Beta synthetic — café',amount_cents:2500000,status:'PAID'},
  {id:'ci-c',tenant_id:1,details:'Gamma synthetic',amount_cents:0,status:'UNPAID'}
];
function digest(rows){
  const sorted=rows.map(x=>({...x})).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  return crypto.createHash('sha256').update(JSON.stringify(sorted)).digest('hex');
}
function processNode(script,args,env){
  const r=cp.spawnSync(process.execPath,[path.join(__dirname,script),...args],{
    env:{...process.env,...env},encoding:'utf8',timeout:45000,maxBuffer:5*1024*1024
  });
  if(r.error)throw r.error;
  return r;
}
function assertDenied(result,code){
  assert.notEqual(result.status,0,'The unsafe operation unexpectedly succeeded');
  assert.match((result.stderr||'')+(result.stdout||''),code);
}
async function main(){
  allow(process.env);
  const root=await mysql.createConnection({
    host:'127.0.0.1',port:3306,user:'root',password:process.env.SBC_V6683_CI_ROOT_PASSWORD,connectTimeout:10000
  });
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sbc-v6683-ci-')),out=path.join(dir,'synthetic.sql');
  let client;
  try{
    await root.query('CREATE DATABASE '+QUOTED+SOURCE+QUOTED);
    await root.query('CREATE DATABASE '+QUOTED+TARGET+QUOTED);
    await root.query("CREATE USER '"+USER+"'@'%' IDENTIFIED BY '"+PASS+"'");
    await root.query('GRANT SELECT, SHOW VIEW ON '+QUOTED+SOURCE+QUOTED+'.* TO '+mysql.escape(USER)+'@'+mysql.escape('%'));
    await root.query('GRANT SELECT, INSERT, CREATE, DROP, INDEX, ALTER, REFERENCES ON '+QUOTED+TARGET+QUOTED+'.* TO '+mysql.escape(USER)+'@'+mysql.escape('%'));
    for(const table of TABLES){
      const name=QUOTED+SOURCE+QUOTED+'.'+QUOTED+table+QUOTED;
      await root.query('CREATE TABLE '+name+' (id VARCHAR(64) PRIMARY KEY, tenant_id INT NOT NULL, details TEXT, amount_cents BIGINT NOT NULL, status VARCHAR(32) NOT NULL) ENGINE=InnoDB');
      for(const row of fixture)
        await root.execute('INSERT INTO '+name+' (id,tenant_id,details,amount_cents,status) VALUES (?,?,?,?,?)',
          [row.id,row.tenant_id,row.details,row.amount_cents,row.status]);
    }
    const sourceEnv={DB_HOST:'127.0.0.1',DB_PORT:'3306',DB_USER:USER,DB_PASSWORD:PASS,DB_NAME:SOURCE};
    const backup=processNode('mysql-backup.js',[out],sourceEnv);
    assert.equal(backup.status,0,backup.stderr);
    assert.ok(fs.statSync(out).size>500,'SBC logical backup missing');
    assert.equal(fs.statSync(out).mode&0o777,0o600,'Backup must remain private');
    const originalDigest=crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex');
    assertDenied(processNode('mysql-backup.js',[out],sourceEnv),/EEXIST/);
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex'),originalDigest,'Existing backup overwritten');
    const restoredEnv={
      CI:'true',SBC_RESTORE_CONFIRM:'YES',SBC_RESTORE_DISPOSABLE:'YES',
      SBC_RESTORE_DB_HOST:'127.0.0.1',SBC_RESTORE_DB_PORT:'3306',
      SBC_RESTORE_DB_NAME:TARGET,SBC_RESTORE_DB_USER:USER,SBC_RESTORE_DB_PASSWORD:PASS,
      DB_HOST:'',DB_NAME:'',MYSQL_HOST:'',MYSQL_DATABASE:''
    };
    for(const [key,value] of [
      ['SBC_RESTORE_CONFIRM','NO'],
      ['SBC_RESTORE_DISPOSABLE','NO'],
      ['SBC_RESTORE_DB_HOST','live.example.invalid'],
      ['SBC_RESTORE_DB_NAME','sbc_production'],
      ['SBC_RESTORE_DB_USER','root']
    ]){
      assertDenied(processNode('mysql-restore-drill.js',[out],{...restoredEnv,[key]:value}),/RESTORE_REFUSE_NON_DISPOSABLE_TARGET/);
    }
    assertDenied(processNode('mysql-restore-drill.js',[out],{...restoredEnv,DB_HOST:'127.0.0.1'}),/RESTORE_REFUSE_MIXED_LIVE_DB_ENV/);
    const unsafe=path.join(dir,'unsafe.sql');
    fs.writeFileSync(unsafe,fs.readFileSync(out,'utf8')+'\nUSE production;\n');
    assertDenied(processNode('mysql-restore-drill.js',[unsafe],restoredEnv),/RESTORE_REFUSE_CROSS_SCHEMA_SQL/);
    const encrypted=path.join(dir,'synthetic.sql.enc'),recovered=path.join(dir,'recovered.sql');
    const encryptionEnv={SBC_BACKUP_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
    const encryptedExport=processNode('mysql-backup.js',[encrypted],{...sourceEnv,...encryptionEnv});
    assert.equal(encryptedExport.status,0,encryptedExport.stderr);
    assert.equal(fs.statSync(encrypted).mode&0o777,0o600);
    assert(!fs.readFileSync(encrypted).includes(Buffer.from('INSERT INTO')));
    const decrypted=processNode('mysql-backup.js',['--decrypt',encrypted,recovered],encryptionEnv);
    assert.equal(decrypted.status,0,decrypted.stderr);
    assert.equal(fs.statSync(recovered).mode&0o777,0o600);
    // The scheduled producer's envelope must be authenticated and pinned before SQL is loaded.
    const slot=path.join(dir,'slot');fs.mkdirSync(slot,{mode:0o700});
    const artifact=fs.readFileSync(encrypted);
    fs.writeFileSync(path.join(slot,'backup.sql.enc'),artifact,{mode:0o600});
    const startedAt=new Date(Date.now()-1000).toISOString(),completedAt=new Date().toISOString();
    const manifest=JSON.stringify({schema:1,scope:'SBC_MYSQL_FULL_DATABASE',artifact:'backup.sql.enc',bytes:artifact.length,sha256:crypto.createHash('sha256').update(artifact).digest('hex'),startedAt,completedAt,tables:TABLES.length,rows:TABLES.length*fixture.length,encrypted:true})+'\n';
    fs.writeFileSync(path.join(slot,'manifest.json'),manifest,{mode:0o600});
    const manifestPin=crypto.createHash('sha256').update(manifest).digest('hex');
    const drillEnv={...restoredEnv,...encryptionEnv,SBC_BACKUP_MANIFEST_SHA256:manifestPin};
    assertDenied(processNode('mysql-restore-drill.js',['--encrypted',slot],{...drillEnv,SBC_BACKUP_MANIFEST_SHA256:'0'.repeat(64)}),/RESTORE_EVIDENCE_UNVERIFIED/);
    assertDenied(processNode('mysql-restore-drill.js',['--encrypted',slot],{...drillEnv,SBC_BACKUP_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')}),/BACKUP_AUTHENTICATION_FAILED/);
    const corrupted=Buffer.from(artifact);corrupted[corrupted.length-1]^=1;
    fs.writeFileSync(path.join(slot,'backup.sql.enc'),corrupted);
    assertDenied(processNode('mysql-restore-drill.js',['--encrypted',slot],drillEnv),/RESTORE_EVIDENCE_UNVERIFIED/);
    fs.writeFileSync(path.join(slot,'backup.sql.enc'),artifact);
    const restored=processNode('mysql-restore-drill.js',['--encrypted',slot],drillEnv);
    assert.equal(restored.status,0,restored.stderr);
    const report=JSON.parse(restored.stdout);
    assert.equal(report.status,'PASS_DISPOSABLE_ENCRYPTED_RESTORE');
    assert.equal(report.manifestSha256,manifestPin);
    assert.equal(report.restoreVerified,true);
    assert.equal(report.productionRestore,false);
    assert.equal(report.coverageVerified,false);
    assert.ok(report.drillDurationMs>=0);
    assert.ok(report.snapshotAgeUpperBoundMs>=0);
    assert.equal(report.tables,TABLES.length);
    assert.equal(report.rows,TABLES.length*fixture.length);
    client=await mysql.createConnection({
      host:'127.0.0.1',port:3306,user:USER,password:PASS,database:TARGET,dateStrings:true
    });
    let compared=0;
    for(const table of TABLES){
      const [sourceRows]=await root.query('SELECT * FROM '+QUOTED+SOURCE+QUOTED+'.'+QUOTED+table+QUOTED+' ORDER BY id');
      const [restoredRows]=await client.query('SELECT * FROM '+QUOTED+table+QUOTED+' ORDER BY id');
      assert.equal(restoredRows.length,fixture.length,'COUNT mismatch for '+table);
      assert.equal(digest(sourceRows),digest(restoredRows),'DIGEST mismatch for '+table);
      assert.equal(new Set(restoredRows.map(x=>x.tenant_id)).size,2,'Tenant data lost for '+table);
      compared+=restoredRows.length;
    }
    assertDenied(processNode('mysql-restore-drill.js',[out],restoredEnv),/RESTORE_REFUSE_NONEMPTY_TARGET/);
    console.log(JSON.stringify({
      status:'PASS_SYNTHETIC_FULL_LOGICAL_RESTORE',
      tables:TABLES.length,rowsCompared:compared,tenantCount:2,
      digestEquality:'PASS_ALL_TABLES',
      encryptedExportAndAuthenticatedRecovery:'PASS',
      badDestinations:'REFUSED',
      unsafeSql:'REFUSED',
      repeatRestore:'REFUSED',
      productionBackupUsed:false,
      productionRestoreCertified:false
    }));
  }finally{
    if(client)await client.end();
    try{await root.query('DROP DATABASE IF EXISTS '+QUOTED+TARGET+QUOTED)}catch(e){console.error('cleanup target',e.message)}
    try{await root.query('DROP DATABASE IF EXISTS '+QUOTED+SOURCE+QUOTED)}catch(e){console.error('cleanup source',e.message)}
    try{await root.query("DROP USER IF EXISTS '"+USER+"'@'%'")}catch(e){console.error('cleanup user',e.message)}
    await root.end();
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={allow,digest};
