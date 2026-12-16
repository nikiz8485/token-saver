'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { run, env, S } = require('./helpers');
const { TEXT } = require('../scripts/lib/delegate');

const cfgFile = (e) => path.join(e.data, 'config.json');
const writeCfg = (e, o) => { fs.mkdirSync(e.data, { recursive: true }); fs.writeFileSync(cfgFile(e), JSON.stringify(o)); };

test('session prints routing context by default', () => {
  const e = env();
  const r = run('session.js', e, { session_id: 's', source: 'startup' });
  assert.strictEqual(r.code, 0);
  const j = JSON.parse(r.out);
  assert.strictEqual(j.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.strictEqual(j.hookSpecificOutput.additionalContext, TEXT);
});

test('session prints nothing when disabled or in subagent', () => {
  let e = env();
  assert.strictEqual(run('session.js', e, { source: 'startup' }, [], { TOKEN_SAVER_LEVEL: 'off' }).out, '');
  assert.strictEqual(run('session.js', e, { source: 'startup' }, [], { TOKEN_SAVER_DELEGATE: '0' }).out, '');
  assert.strictEqual(run('session.js', e, { source: 'startup', agent_type: 'coder' }).out, '');
  e = env();
  writeCfg(e, { delegate: false });
  assert.strictEqual(run('session.js', e, { source: 'startup' }).out, '');
  assert.ok(run('session.js', e, { source: 'startup' }, [], { TOKEN_SAVER_DELEGATE: 'on' }).out.includes('hookSpecificOutput'));
});

test('delegate.js on/off writes config', () => {
  const e = env();
  let r = run('delegate.js', e, '', ['off']);
  assert.match(r.out, /delegation: off/);
  assert.match(r.out, /next session/);
  assert.strictEqual(JSON.parse(fs.readFileSync(cfgFile(e), 'utf8')).delegate, false);
  r = run('delegate.js', e, '', ['on']);
  assert.match(r.out, /delegation: on/);
  assert.strictEqual(JSON.parse(fs.readFileSync(cfgFile(e), 'utf8')).delegate, true);
  r = run('delegate.js', e, '', ['off'], { TOKEN_SAVER_DELEGATE: '1' });
  assert.match(r.out, /overrides/);
  assert.match(run('level.js', e, '').out, /delegation off/);
});

test('delegate.js bad arg exits 1', () => {
  const r = run('delegate.js', env(), '', ['maybe']);
  assert.strictEqual(r.code, 1);
  assert.match(r.err, /Unknown/);
});

test('agents have frontmatter', () => {
  const dir = path.join(__dirname, '..', 'agents');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
  assert.ok(files.length >= 2);
  for (const f of files) {
    const fm = /^---\n([\s\S]*?)\n---/.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
    assert.ok(fm, f);
    assert.match(fm[1], /^name: \S+/m);
    assert.match(fm[1], /^description: \S+/m);
    assert.match(fm[1], /^model: (sonnet|haiku)$/m);
  }
});

test('check lists delegation row', () => {
  const e = env();
  const home = path.join(e.dir, 'home');
  fs.mkdirSync(home, { recursive: true });
  assert.match(run('check.js', e, '', ['--home', home, '--cwd', home]).out, /token-saver delegation context\s+141/);
  assert.doesNotMatch(run('check.js', e, '', ['--home', home, '--cwd', home], { TOKEN_SAVER_DELEGATE: '0' }).out, /delegation context/);
});
