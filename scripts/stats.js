'use strict';
const os = require('os');
const cfg = require('./lib/config');
const events = require('./lib/events');
const { sumTokens, findTranscript } = require('./lib/transcript');

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const f = events.fmt;
const all = events.read();
const recs = events.summarize(all);
const sum = (rs) => rs.reduce((a, r) => a + r.saved, 0);
const now = Date.now();
const today = new Date(); today.setHours(0, 0, 0, 0);

console.log(`token-saver stats (level: ${cfg.level()}, estimates: bytes/4)`);
console.log(`saved today:      ≈${f(sum(recs.filter((r) => r.ts >= today.getTime())))} tokens`);
console.log(`saved last 7 days: ≈${f(sum(recs.filter((r) => r.ts >= now - 7 * 86400000)))} tokens`);
console.log(`saved all time:   ≈${f(sum(recs))} tokens`);
console.log(`denies: ${recs.length}, overridden by retry: ${recs.filter((r) => r.overridden).length}`);
for (const k of ['large-file', 'repeat', 'bash-cat']) {
  const rs = recs.filter((r) => r.kind === k);
  if (rs.length) console.log(`  ${k}: ${rs.length} denies, ≈${f(sum(rs))} tokens saved`);
}

const session = (all.length && all[all.length - 1].session) || null;
if (session) {
  const mine = sum(recs.filter((r) => r.session === session));
  const tp = opt('--transcript') || findTranscript(session, opt('--home') || os.homedir());
  console.log(`\nsession ${session.slice(0, 8)}: saved ≈${f(mine)} tokens`);
  try {
    const total = sumTokens(tp);
    console.log(`new tokens in this session (cache re-reads excluded): ≈${f(total)}`);
    if (total > 0) console.log(`saved ≈${f(mine)} tokens = ${((mine / (total + mine)) * 100).toFixed(1)}% of this session's tokens (saved / (processed + saved))`);
  } catch { console.log('transcript not found, no percentage (use --transcript <path>)'); }
}
console.log('\nOnly direct tokens are counted; re-sending in later turns is not, so real savings are higher.');
