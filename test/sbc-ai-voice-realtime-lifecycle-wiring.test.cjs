'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../enterprise/sbc-ai-sales-voice-v5611.js'),'utf8');

test('Realtime lifecycle closes both provider sockets and removes process-local session state exactly once',()=>{
  const finish=source.match(/const finish=async\(outcome='COMPLETED'\)=>\{([\s\S]*?)\};\n    ai\.on\('open'/);
  assert.ok(finish,'finish lifecycle function must exist');
  assert.match(finish[1],/this\.sessions\.delete\(/);
  assert.match(finish[1],/\[ai,socket\]/,'finishing must close both sides of the bridge');
  assert.match(finish[1],/peer\.close\(/,'finishing must close the Twilio media socket');
  assert.match(finish[1],/removeAllListeners\(/,'finishing must detach socket listeners');
});

test('Realtime correlation persistence failure fails the media bridge closed',()=>{
  const correlation=source.match(/const persistRealtimeCorrelation=\(\)=>\{([\s\S]*?)\};const model=/);
  assert.ok(correlation,'Realtime correlation persistence must exist');
  assert.match(correlation[1],/finish\(/,'unpersisted correlation must terminate the session');
  assert.match(correlation[1],/socket\.close\(/,'unpersisted correlation must close the Twilio stream');
});

test('OpenAI Realtime socket errors trigger full lifecycle cleanup',()=>{
  assert.match(source,/ai\\.on\\('error',\\s*\\(error\\)\\s*=>\\s*\\{[\\s\\S]*?finish\\('AI_SOCKET_ERROR'\\)/,
    'an OpenAI socket error must close both peers and remove local session state');
});

test('Twilio media socket errors trigger full lifecycle cleanup',()=>{
  assert.match(source,/socket\\.on\\('error',\\s*\\(error\\)\\s*=>\\s*\\{[\\s\\S]*?finish\\('TWILIO_SOCKET_ERROR'\\)/,
    'a Twilio socket error must close both peers and remove local session state');
});

test('OpenAI Realtime protocol error events trigger full lifecycle cleanup',()=>{
  const handler=source.match(/if\\(e\\.type==='error'\\)\\{([\\s\\S]*?)\\}\\n    \\}\\);/);
  assert.ok(handler,'Realtime protocol error event handler must exist');
  assert.match(handler[1],/finish\\('AI_PROTOCOL_ERROR'\\)/,
    'a provider protocol error must close both peers and remove local session state');
});
