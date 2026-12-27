'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('manual browser dialer SDK URL resolves to the pinned Twilio Voice SDK asset', () => {
  const app = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
  const match = app.match(/script\.src\s*=\s*['"]([^'"]*sbc-twilio-voice-sdk-2\.18\.5\.min\.js[^'"]*)['"]/);
  assert.ok(match, 'browser dialer must declare the pinned SDK URL');
  const pathname = match[1].split('?')[0].replace(/^\//, '');
  const asset = path.join(__dirname, '..', 'public', pathname.replace(/^vendor\//, 'vendor/'));
  assert.ok(fs.existsSync(asset), 'Twilio Voice SDK asset must be present under public/vendor');
  const source = fs.readFileSync(asset, 'utf8');
  assert.ok(source.length > 200_000, 'pinned SDK bundle must not be an empty placeholder');
  assert.match(source, /Twilio\.Device/, 'SDK bundle must expose the browser Device constructor');
});
