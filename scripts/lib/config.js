'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

// large: whole-file threshold in estimated tokens (null = guard off)
const LEVELS = {
  off: { large: null, repeat: false, bash: false },
  low: { large: 20000, repeat: true, bash: false },
  normal: { large: 8000, repeat: true, bash: true },
  high: { large: 3000, repeat: true, bash: true },
};

const dataDir = () => process.env.CLAUDE_PLUGIN_DATA || path.join(os.homedir(), '.claude', 'token-saver-data');
const configFile = () => path.join(dataDir(), 'config.json');

function readConfig() {
  try { return JSON.parse(fs.readFileSync(configFile(), 'utf8')) || {}; } catch { return {}; }
}

function writeConfig(patch) {
  fs.mkdirSync(dataDir(), { recursive: true });
  fs.writeFileSync(configFile(), JSON.stringify({ ...readConfig(), ...patch }, null, 2) + '\n');
}

function level() {
  const l = process.env.TOKEN_SAVER_LEVEL || readConfig().level;
  return LEVELS[l] ? l : 'normal';
}

function delegate() {
  const e = String(process.env.TOKEN_SAVER_DELEGATE || '').toLowerCase();
  if (['0', 'off', 'false'].includes(e)) return false;
  if (['1', 'on', 'true'].includes(e)) return true;
  const c = readConfig().delegate;
  return typeof c === 'boolean' ? c : level() !== 'off';
}

const describe = (l) => {
  const v = LEVELS[l];
  return `${l}: large-file guard ${v.large ? `> ${v.large} est. tokens` : 'off'}, repeat-read guard ${v.repeat ? 'on' : 'off'}, Bash cat guard ${v.bash ? 'on' : 'off'}, delegation ${delegate() ? 'on' : 'off'}`;
};

module.exports = { LEVELS, dataDir, readConfig, writeConfig, level, delegate, describe };
