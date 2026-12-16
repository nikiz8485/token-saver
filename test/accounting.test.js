'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { run, read, file, bigJs, env, events, guard } = require('./helpers');
const ev = require('../scripts/lib/events');

const saved = (e) => { process.env.CLAUDE_PLUGIN_DATA = e.data; return ev.summarize(ev.read()).map((r) => r.saved); };

test('deny counts min(est,25000) - reason tokens', () => {
  const e = env();
  const p = file(e, 'big.js', bigJs());
  const d = read(e, p);
  const [x] = saved(e);
  const est = Math.ceil(fs.statSync(p).size / 4);
  assert.strictEqual(x, est - Math.ceil(d.reason.length / 4));
  const raw = fs.readFileSync(path.join(e.data, 'events.jsonl'), 'utf8');
  assert.ok(!raw.includes(e.work), 'no raw paths stored');
});

test('deny then override = 0', () => {
  const e = env();
  const p = file(e, 'big.js', bigJs());
  read(e, p); read(e, p);
  assert.deepStrictEqual(saved(e), [0]);
});

test('follow-up partial reads reduce saving, never negative', () => {
  const e = env();
  const p = file(e, 'big.js', bigJs());
  read(e, p);
  const full = saved(e)[0];
  read(e, p, { input: { offset: 1, limit: 100 } }); // 10% of ~12k
  const after = saved(e)[0];
  assert.ok(after < full && after > 0);
  for (let i = 0; i < 12; i++) read(e, p, { input: { offset: 1 + i, limit: 1000 } });
  assert.deepStrictEqual(saved(e), [0]);
});

test('repeat deny saves the recorded est minus reason', () => {
  const e = env();
  const p = file(e, 'a.js', 'a'.repeat(4000) + '\n');
  read(e, p);
  const d = read(e, p);
  assert.deepStrictEqual(saved(e), [Math.ceil(4001 / 4) - Math.ceil(d.reason.length / 4)]);
});
