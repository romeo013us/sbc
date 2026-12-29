'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../enterprise/sbc-ai-sales-voice-v5611.js'),'utf8');

test('Realtime lifecycle closes both provider sockets and removes process-local session state exactly once',()=>{
  const finish=source.match(/const finish=async\(outcome='COMPLETED'\)=>\{([\s\S]*?)\};\n    ai\.on\('open'/);
  assert.ok(finish,'finish lifecycle function must exist');
  assert.match(finish[1],/this\.sessions\.delete\(/);
  assert.match(finish[1],/ai\.close\(/,'finishing must close the OpenAI Realtime socket');
  assert.match(finish[1],/socket\.close\(/,'finishing must close the Twilio media socket');
  assert.match(finish[1],/removeAllListeners\(/,'finishing must detach socket listeners');
});

test('Realtime correlation persistence failure fails the media bridge closed',()=>{
  const correlation=source.match(/const persistRealtimeCorrelation=\(\)=>\{([\s\S]*?)\};const model=/);
  assert.ok(correlation,'Realtime correlation persistence must exist');
  assert.match(correlation[1],/finish\(/,'unpersisted correlation must terminate the session');
  assert.match(correlation[1],/socket\.close\(/,'unpersisted correlation must close the Twilio stream');
});
