'use strict';
// Status line: optional chained command output, then our savings. Fails open.
const fs = require('fs');
const cp = require('child_process');
const path = require('path');
const cfg = require('./lib/config');
const events = require('./lib/events');
const { cachedSum } = require('./lib/transcript');

let input = '';
try { input = fs.readFileSync(0, 'utf8'); } catch { /* ignore */ }
const parts = [];
try {
  const chain = process.env.TOKEN_SAVER_STATUSLINE_CHAIN || cfg.readConfig().chain;
  if (chain) {
    const r = cp.spawnSync(chain, { shell: true, input, encoding: 'utf8', timeout: 2000 });
    if (r.stdout && r.stdout.trim()) parts.push(r.stdout.trim());
  }
} catch { /* ignore */ }
try {
  const j = JSON.parse(input);
  const saved = events.summarize(events.read().filter((e) => e.session === j.session_id)).reduce((a, r) => a + r.saved, 0);
  let line = `token-saver: saved ≈${events.fmt(saved)}`;
  const used = j.rate_limits && j.rate_limits.five_hour && j.rate_limits.five_hour.used_percentage;
  if (typeof used === 'number' && j.transcript_path) {
    const tokens = cachedSum(j.transcript_path, path.join(cfg.dataDir(), 'cache'));
    if (tokens > 0 && saved > 0) line += ` (≈${((used * saved) / (tokens + saved)).toFixed(1)}% of 5h limit, est.)`;
  }
  parts.push(line);
} catch { /* ignore */ }
process.stdout.write(parts.join(' | '));
