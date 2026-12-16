'use strict';
const fs = require('fs');
const path = require('path');
const { dataDir } = require('./config');
const { MAX_READ_TOKENS } = require('./estimate');

const file = () => path.join(dataDir(), 'events.jsonl');

function append(ev) {
  fs.mkdirSync(dataDir(), { recursive: true });
  fs.appendFileSync(file(), JSON.stringify({ ts: Date.now(), ...ev }) + '\n');
}

function read() {
  try {
    return fs.readFileSync(file(), 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch { return []; }
}

// Replays events into one record per deny. Saving = min(est,25000) - reason tokens (>=0);
// overridden -> 0; follow-up partial reads subtract their tokens (floor 0).
function summarize(events) {
  const recs = [];
  const open = new Map(); // session|agent|kind|hash -> last deny rec
  const lastBig = new Map(); // session|agent|hash -> last large-file/bash-cat rec
  for (const e of events) {
    const k = [e.session, e.agent, e.path_hash];
    if (e.status === 'denied') {
      const rec = { ts: e.ts, session: e.session, agent: e.agent, kind: e.kind, overridden: false, saved: Math.max(0, Math.min(e.est_tokens, MAX_READ_TOKENS) - (e.reason_tokens || 0)) };
      recs.push(rec);
      open.set([...k, e.kind].join('|'), rec);
      if (e.kind !== 'repeat') lastBig.set(k.join('|'), rec);
    } else if (e.status === 'overridden') {
      const rec = open.get([...k, e.kind].join('|'));
      if (rec) { rec.overridden = true; rec.saved = 0; }
    } else if (e.kind === 'followup') {
      const rec = lastBig.get(k.join('|'));
      if (rec) rec.saved = Math.max(0, rec.saved + e.est_tokens); // est_tokens is negative
    }
  }
  return recs;
}

const fmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)));

module.exports = { append, read, summarize, fmt };
