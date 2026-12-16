'use strict';
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const S = (n) => path.join(__dirname, '..', 'scripts', n);

function env() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-'));
  const data = path.join(dir, 'data');
  const work = path.join(dir, 'work');
  fs.mkdirSync(work);
  return { dir, data, work, env: { ...process.env, CLAUDE_PLUGIN_DATA: data, TOKEN_SAVER_LEVEL: '', HOME: dir } };
}

function run(script, e, stdin, args = [], extra = {}) {
  const r = cp.spawnSync('node', [S(script), ...args], { input: typeof stdin === 'string' ? stdin : JSON.stringify(stdin || {}), env: { ...e.env, ...extra }, encoding: 'utf8' });
  return { out: r.stdout, err: r.stderr, code: r.status };
}

// returns parsed decision: null (allow) or {reason}
function guard(e, payload, extra) {
  const r = run('guard.js', e, { session_id: 's1', cwd: e.work, hook_event_name: 'PreToolUse', ...payload }, [], extra);
  if (r.code !== 0) throw new Error('exit ' + r.code + r.err);
  if (!r.out) return null;
  const j = JSON.parse(r.out).hookSpecificOutput;
  if (j.permissionDecision !== 'deny') throw new Error('bad output');
  return { reason: j.permissionDecisionReason };
}
const read = (e, file, more = {}, extra) => guard(e, { tool_name: 'Read', tool_input: { file_path: file, ...more.input }, ...more.top }, extra);
const bash = (e, command, extra) => guard(e, { tool_name: 'Bash', tool_input: { command } }, extra);

function file(e, name, content) {
  const p = path.join(e.work, name);
  fs.writeFileSync(p, content);
  return p;
}
// ~12000 tokens of JS: functions on known lines
const bigJs = () => Array.from({ length: 1000 }, (_, i) => `function fn${i}() { return ${i}; } // padding padding`).join('\n') + '\n';

const events = (e) => { try { return fs.readFileSync(path.join(e.data, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };

module.exports = { run, guard, read, bash, file, bigJs, env, events, S };
