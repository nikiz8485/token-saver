'use strict';
// SessionStart hook: reset per-session read records, install statusline copy. Fails open.
const fs = require('fs');
const path = require('path');
const cfg = require('./lib/config');
const S = require('./lib/state');

let input = {};
try {
  input = JSON.parse(fs.readFileSync(0, 'utf8')) || {};
  if (['clear', 'compact', 'startup'].includes(input.source)) S.reset(input.session_id || 'nosession', 'main');
} catch { /* ignore */ }
try {
  const bin = path.join(cfg.dataDir(), 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'statusline.js'), path.join(bin, 'statusline.js'));
  fs.cpSync(path.join(__dirname, 'lib'), path.join(bin, 'lib'), { recursive: true });
} catch { /* ignore */ }
try {
  if (cfg.delegate() && !input.agent_type) {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: require('./lib/delegate').TEXT } }) + '\n');
  }
} catch { /* ignore */ }
