'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { dataDir } = require('./config');

const hash = (s) => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 12);
const safe = (s) => String(s).replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 120);
const stateDir = () => path.join(dataDir(), 'state');
const stateFile = (session, agent) => path.join(stateDir(), safe(`${session}_${agent || 'main'}`) + '.json');

// reads: key -> {mtimeMs,size,est}; denies: key -> {mtimeMs,size,pending?,overridden?}. Keys use path hashes only.
function load(session, agent) {
  try { return { reads: {}, denies: {}, ...JSON.parse(fs.readFileSync(stateFile(session, agent), 'utf8')) }; } catch { return { reads: {}, denies: {} }; }
}
function save(session, agent, st) {
  fs.mkdirSync(stateDir(), { recursive: true });
  fs.writeFileSync(stateFile(session, agent), JSON.stringify(st));
}
function reset(session, agent) {
  try { fs.unlinkSync(stateFile(session, agent)); } catch { /* none */ }
}
function cleanup(days = 7) {
  try {
    const cutoff = Date.now() - days * 86400000;
    for (const f of fs.readdirSync(stateDir())) {
      const p = path.join(stateDir(), f);
      if (fs.statSync(p).mtimeMs < cutoff) fs.unlinkSync(p);
    }
  } catch { /* none */ }
}

module.exports = { hash, load, save, reset, cleanup };
