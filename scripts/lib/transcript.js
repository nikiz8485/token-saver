'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

// New tokens per assistant message (input + cache_creation + output; cache re-reads excluded so the
// unit matches the direct savings), deduped by requestId (last line wins).
function sumTokens(file) {
  const byReq = new Map();
  let n = 0;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    let j;
    try { j = JSON.parse(line); } catch { continue; }
    const u = j && j.message && j.message.usage;
    if (!u || j.type === 'user') continue;
    const t = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0);
    byReq.set(j.requestId || `line${n++}`, t);
  }
  let total = 0;
  for (const t of byReq.values()) total += t;
  return total;
}

// Same, cached by size+mtime so the status line stays fast.
function cachedSum(file, cacheDir) {
  const st = fs.statSync(file);
  const cf = path.join(cacheDir, crypto.createHash('sha1').update(file).digest('hex').slice(0, 12) + '.json');
  try {
    const c = JSON.parse(fs.readFileSync(cf, 'utf8'));
    if (c.size === st.size && c.mtimeMs === st.mtimeMs) return c.total;
  } catch { /* miss */ }
  const total = sumTokens(file);
  try {
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(cf, JSON.stringify({ size: st.size, mtimeMs: st.mtimeMs, total }));
  } catch { /* ignore */ }
  return total;
}

function findTranscript(session, home = os.homedir()) {
  const root = path.join(home, '.claude', 'projects');
  try {
    for (const d of fs.readdirSync(root)) {
      const p = path.join(root, d, `${session}.jsonl`);
      if (fs.existsSync(p)) return p;
    }
  } catch { /* none */ }
  return null;
}

module.exports = { sumTokens, cachedSum, findTranscript };
