'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { run, read, bash, file, bigJs, env, events, guard } = require('./helpers');

test('small file allowed', () => {
  const e = env();
  assert.strictEqual(read(e, file(e, 'a.js', 'const a = 1;\n')), null);
});

test('big text file denied with correct outline line numbers, retry allowed', () => {
  const e = env();
  const p = file(e, 'big.js', bigJs());
  const d = read(e, p);
  assert.ok(d);
  assert.match(d.reason, /1000 lines/);
  assert.match(d.reason, /L1: function fn0\(\)/);
  assert.match(d.reason, /L60: function fn59\(\)/);
  assert.doesNotMatch(d.reason, /L61:/);
  assert.match(d.reason, /\(\+940 more\)/);
  assert.match(d.reason, /repeat the exact same Read call/);
  assert.strictEqual(read(e, p), null); // escape hatch
  assert.strictEqual(read(e, p), null);
});

test('binary file (NUL) and binary extension allowed', () => {
  const e = env();
  const buf = Buffer.alloc(100000, 65); buf[10] = 0;
  assert.strictEqual(read(e, file(e, 'x.dat', buf)), null);
  assert.strictEqual(read(e, file(e, 'x.png', 'a'.repeat(100000))), null);
});

test('file >256KB allowed and nothing counted', () => {
  const e = env();
  assert.strictEqual(read(e, file(e, 'huge.txt', 'a\n'.repeat(200000))), null);
  assert.strictEqual(events(e).length, 0);
});

test('offset/limit read allowed even for big file', () => {
  const e = env();
  const p = file(e, 'big.js', bigJs());
  assert.strictEqual(read(e, p, { input: { offset: 10, limit: 20 } }), null);
});

test('repeat read denied, retry allowed, modified file allowed', () => {
  const e = env();
  const p = file(e, 'a.js', 'x\n');
  assert.strictEqual(read(e, p), null);
  const d = read(e, p);
  assert.ok(d);
  assert.match(d.reason, /Unchanged since you read it/);
  assert.strictEqual(read(e, p), null); // retry
  assert.ok(read(e, p)); // denied again after retry
  fs.writeFileSync(p, 'y y\n');
  fs.utimesSync(p, new Date(), new Date(Date.now() + 5000));
  assert.strictEqual(read(e, p), null);
});

test('different range and different agent not blocked', () => {
  const e = env();
  const p = file(e, 'a.js', 'x\ny\nz\n');
  assert.strictEqual(read(e, p), null);
  assert.strictEqual(read(e, p, { input: { offset: 2, limit: 1 } }), null);
  assert.strictEqual(read(e, p, { top: { agent_id: 'sub1' } }), null);
  assert.ok(read(e, p));
});

test('session.js compact resets, clear too; resume does not', () => {
  const e = env();
  const p = file(e, 'a.js', 'x\n');
  read(e, p);
  run('session.js', e, { session_id: 's1', source: 'resume' });
  assert.ok(read(e, p));
  run('session.js', e, { session_id: 's1', source: 'compact' });
  assert.strictEqual(read(e, p), null);
  assert.ok(fs.existsSync(path.join(e.data, 'bin', 'statusline.js')));
  assert.ok(fs.existsSync(path.join(e.data, 'bin', 'lib', 'events.js')));
});

test('bash cat denied at normal, allowed at low; pipes and flags allowed', () => {
  const e = env();
  file(e, 'big.txt', bigJs());
  const d = bash(e, 'cat big.txt');
  assert.ok(d);
  assert.match(d.reason, /Read tool with offset\/limit/);
  assert.strictEqual(bash(e, 'cat big.txt'), null); // retry
  const e2 = env(); file(e2, 'big.txt', bigJs());
  assert.strictEqual(bash(e2, 'cat big.txt', { TOKEN_SAVER_LEVEL: 'low' }), null);
  assert.strictEqual(bash(e2, 'cat big.txt | head'), null);
  assert.strictEqual(bash(e2, 'cat -n big.txt'), null);
  assert.strictEqual(bash(e2, 'cat big.txt big.txt'), null);
  assert.ok(bash(e2, 'cat "big.txt"'));
});

test('levels: off allows all, high lowers threshold, low raises it', () => {
  const e = env();
  const p = file(e, 'mid.js', 'a'.repeat(20000) + '\n'); // ~5000 tokens
  assert.strictEqual(read(e, p), null); // normal 8000
  const e2 = env(); const p2 = file(e2, 'mid.js', 'a'.repeat(20000) + '\n');
  assert.ok(read(e2, p2, {}, { TOKEN_SAVER_LEVEL: 'high' }));
  const e3 = env(); const p3 = file(e3, 'big.js', bigJs());
  assert.strictEqual(read(e3, p3, {}, { TOKEN_SAVER_LEVEL: 'off' }), null);
  assert.strictEqual(read(e3, p3, {}, { TOKEN_SAVER_LEVEL: 'off' }), null);
  assert.strictEqual(read(e3, p3, {}, { TOKEN_SAVER_LEVEL: 'low' }), null); // 12k < 20k
});

test('fail open: malformed stdin, unknown tool, missing file', () => {
  const e = env();
  let r = run('guard.js', e, '{not json');
  assert.deepStrictEqual([r.out, r.code], ['', 0]);
  r = run('guard.js', e, '');
  assert.deepStrictEqual([r.out, r.code], ['', 0]);
  assert.strictEqual(guard(e, { tool_name: 'Edit', tool_input: { file_path: '/x' } }), null);
  assert.strictEqual(read(e, path.join(e.work, 'nope.txt')), null);
});
