'use strict';
// PreToolUse hook for Read|Bash. Fails open: any problem -> no output, exit 0.
const fs = require('fs');
const path = require('path');
const cfg = require('./lib/config');
const est = require('./lib/estimate');
const { outline } = require('./lib/outline');
const S = require('./lib/state');
const events = require('./lib/events');

const BASH_CAT = /^(cat|less|more)\s+(?:"([^"$`\\]+)"|'([^']+)'|([^\s"'$`\\|&;<>*?\[\](){}!~#]+))$/;

function main() {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const lvl = cfg.LEVELS[cfg.level()];
  const ti = input.tool_input || {};
  const session = input.session_id || 'nosession';
  const agent = input.agent_id || 'main';
  let file;
  let isBash = false;
  if (input.tool_name === 'Read' && typeof ti.file_path === 'string') file = ti.file_path;
  else if (input.tool_name === 'Bash' && lvl.bash && typeof ti.command === 'string') {
    const m = BASH_CAT.exec(ti.command.trim());
    if (!m) return;
    const tok = m[2] || m[3] || m[4];
    if (tok.startsWith('-')) return;
    file = path.resolve(input.cwd || process.cwd(), tok);
    isBash = true;
  } else return;
  if (est.isBinaryName(file)) return;
  if (!lvl.large && !lvl.repeat) return;

  const st = fs.statSync(file);
  if (!st.isFile()) return;
  const ranged = ti.offset != null || ti.limit != null;
  if (ti.pages != null) return;
  if (!ranged && st.size > est.MAX_BYTES) return; // Claude Code refuses it itself
  if (ranged && st.size > 2 * 1024 * 1024) return;

  const buf = fs.readFileSync(file);
  if (est.hasNul(buf)) return;
  const text = buf.toString('utf8');
  const h = S.hash(file);
  const state = S.load(session, agent);
  const base = { session, agent, path_hash: h };
  let reason = null;
  let dirty = false;
  let forced = false; // user forced a large read: exempt from the repeat guard

  const deny = (kind, key, estTokens, why) => {
    state.denies[key] = { mtimeMs: st.mtimeMs, size: st.size, pending: true };
    events.append({ ...base, kind, est_tokens: estTokens, reason_tokens: Math.ceil(why.length / 4), status: 'denied' });
    reason = why;
    dirty = true;
  };

  // 1. large-file guard (whole file only; Bash cat is always whole)
  if (lvl.large && !ranged) {
    const total = est.estTokens(st.size);
    if (total > lvl.large) {
      const kind = isBash ? 'bash-cat' : 'large-file';
      const key = `${kind}:${h}`;
      const d = state.denies[key];
      if (d && d.mtimeMs === st.mtimeMs && d.size === st.size) {
        forced = true;
        if (!d.overridden) { // identical retry: allow, count nothing
          d.overridden = true;
          events.append({ ...base, kind, est_tokens: total, reason_tokens: 0, status: 'overridden' });
          dirty = true;
        }
      } else {
        const o = outline(text, file);
        const lines = est.countLines(text);
        const body = o.lines.length ? o.lines.map((l) => `  ${l}`).join('\n') + (o.more ? `\n  (+${o.more} more)` : '') : `  (no declarations or headings detected; read it in chunks, e.g. offset 1 limit 400)`;
        deny(kind, key, total,
          `token-saver: ${path.basename(file)} is large (${st.size} bytes, ${lines} lines, ~${total} tokens). Outline:\n${body}\n` +
          (isBash ? 'Use the Read tool with offset/limit for the ranges you need, or Grep. ' : '') +
          'Read only the ranges you need (offset/limit) or use Grep. To read the whole file anyway, repeat the exact same ' + (isBash ? 'command.' : 'Read call.'));
      }
    }
  }

  // Bash cat only gets the large-file guard
  if (!reason && !forced && !isBash && lvl.repeat) {
    const readKey = `${h}|${ti.offset ?? ''}|${ti.limit ?? ''}`;
    const sig = { mtimeMs: st.mtimeMs, size: st.size };
    const prev = state.reads[readKey];
    const dk = `repeat:${readKey}`;
    if (prev && prev.mtimeMs === sig.mtimeMs && prev.size === sig.size && !(state.denies[dk] || {}).overridden) {
      const d = state.denies[dk];
      if (d && d.pending) { // identical retry right after the deny
        d.pending = false;
        events.append({ ...base, kind: 'repeat', est_tokens: prev.est, reason_tokens: 0, status: 'overridden' });
      } else {
        deny('repeat', dk, prev.est, 'token-saver: Unchanged since you read it earlier in this session (same range). Use the content you already have. Repeat the call once more to force a re-read.');
      }
    }
    if (!reason) {
      const e = est.rangeTokens(st.size, est.countLines(text), ti.offset, ti.limit);
      state.reads[readKey] = { ...sig, est: e };
      dirty = true;
      if (ranged) { // follow-up of a large-file deny: the model did what we asked, reduce the saving
        for (const kind of ['large-file', 'bash-cat']) {
          const d = state.denies[`${kind}:${h}`];
          if (d && !d.overridden && d.mtimeMs === st.mtimeMs) {
            events.append({ ...base, kind: 'followup', est_tokens: -e, reason_tokens: 0, status: 'counted' });
            break;
          }
        }
      }
    }
  }

  if (dirty) { S.save(session, agent, state); S.cleanup(); }
  if (reason) {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }));
  }
}

try { main(); } catch { /* fail open */ }
