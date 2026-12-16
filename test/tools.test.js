'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { run, file, env } = require('./helpers');
const { sumTokens } = require('../scripts/lib/transcript');

function transcript(e) {
  const u = (i, o) => ({ type: 'assistant', requestId: 'r' + i, message: { usage: { input_tokens: i, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: o } } });
  const lines = [u(1, 5), u(1, 10), { type: 'user', message: { role: 'user', content: 'x' } }, u(100, 20)]; // r1 twice: last wins
  return file(e, 't.jsonl', lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
}

test('transcript tokens deduped by requestId', () => {
  const e = env();
  assert.strictEqual(sumTokens(transcript(e)), 1 + 10 + 100 + 20);
});

test('stats prints totals and session percentage', () => {
  const e = env();
  fs.mkdirSync(e.data, { recursive: true });
  const ev = { ts: Date.now(), session: 'abc12345', agent: 'main', kind: 'large-file', path_hash: 'h', est_tokens: 1131, reason_tokens: 31, status: 'denied' };
  fs.writeFileSync(path.join(e.data, 'events.jsonl'), JSON.stringify(ev) + '\n');
  const r = run('stats.js', e, '', ['--transcript', transcript(e)]);
  assert.match(r.out, /saved all time:\s+≈1\.1k/);
  assert.match(r.out, /large-file: 1 denies/);
  assert.match(r.out, /saved ≈1\.1k tokens = 89\.\d% of this session/);
});

test('check on a fake home', () => {
  const e = env();
  const home = path.join(e.dir, 'home');
  const proj = path.join(home, 'proj');
  const plug = path.join(e.dir, 'plug');
  fs.mkdirSync(path.join(home, '.claude', 'plugins'), { recursive: true });
  fs.mkdirSync(proj, { recursive: true });
  fs.mkdirSync(path.join(plug, 'skills', 'foo'), { recursive: true });
  fs.writeFileSync(path.join(home, '.claude', 'CLAUDE.md'), 'a'.repeat(400) + '\n@extra.md\n');
  fs.writeFileSync(path.join(home, '.claude', 'extra.md'), 'b'.repeat(800));
  fs.writeFileSync(path.join(proj, 'CLAUDE.md'), 'c'.repeat(40));
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify({ enabledPlugins: { 'foo@m': true, 'off@m': false } }));
  fs.writeFileSync(path.join(home, '.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'foo@m': [{ installPath: plug }] } }));
  fs.writeFileSync(path.join(plug, 'skills', 'foo', 'SKILL.md'), '---\nname: foo\ndescription: ' + 'd'.repeat(97) + '\n---\nbody body body');
  fs.writeFileSync(path.join(home, '.mcp.json'), '{}');
  fs.writeFileSync(path.join(proj, '.mcp.json'), JSON.stringify({ mcpServers: { srv1: {} } }));
  const r = run('check.js', e, '', ['--home', home, '--cwd', proj]);
  assert.match(r.out, /user CLAUDE\.md\s+\d+/);
  assert.match(r.out, /import\s+200\s+~\/\.claude\/extra\.md/);
  assert.match(r.out, /project memory\s+10\s/);
  assert.match(r.out, /plugin foo@m\s+25\s/);
  assert.match(r.out, /TOTAL\s+\d+/);
  assert.match(r.out, /srv1/);
  assert.match(r.out, /Trim first/);
  assert.ok(r.out.indexOf('import') < r.out.indexOf('plugin foo'), 'sorted by tokens');
});

test('level.js sets and prints', () => {
  const e = env();
  let r = run('level.js', e, '', ['high']);
  assert.match(r.out, /^high: large-file guard > 3000/);
  r = run('level.js', e, '');
  assert.match(r.out, /^high:/);
  assert.strictEqual(run('level.js', e, '', ['bogus']).code, 1);
});

test('statusline: without/with rate_limits and chain', () => {
  const e = env();
  fs.mkdirSync(e.data, { recursive: true });
  const ev = { ts: Date.now(), session: 's1', agent: 'main', kind: 'large-file', path_hash: 'h', est_tokens: 1000, reason_tokens: 0, status: 'denied' };
  fs.writeFileSync(path.join(e.data, 'events.jsonl'), JSON.stringify(ev) + '\n');
  const tp = file(e, 't.jsonl', JSON.stringify({ type: 'assistant', requestId: 'r', message: { usage: { input_tokens: 900, output_tokens: 0 } } }) + '\n');
  let r = run('statusline.js', e, { session_id: 's1', transcript_path: tp });
  assert.strictEqual(r.out, 'token-saver: saved ≈1.0k');
  r = run('statusline.js', e, { session_id: 's1', transcript_path: tp, rate_limits: { five_hour: { used_percentage: 40 } } });
  assert.strictEqual(r.out, 'token-saver: saved ≈1.0k (≈21.1% of 5h limit, est.)'); // 40 * 1000/1900
  const empty = file(e, 'empty.jsonl', '');
  r = run('statusline.js', e, { session_id: 's1', transcript_path: empty, rate_limits: { five_hour: { used_percentage: 40 } } });
  assert.strictEqual(r.out, 'token-saver: saved ≈1.0k'); // no session tokens -> no limit share
  r = run('statusline.js', e, { session_id: 's1' }, [], { TOKEN_SAVER_STATUSLINE_CHAIN: 'echo prev' });
  assert.strictEqual(r.out, 'prev | token-saver: saved ≈1.0k');
  r = run('statusline.js', e, 'garbage', [], { TOKEN_SAVER_STATUSLINE_CHAIN: 'echo prev' });
  assert.strictEqual(r.out, 'prev');
});
