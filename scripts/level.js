'use strict';
const cfg = require('./lib/config');

const arg = process.argv[2];
if (arg) {
  if (!cfg.LEVELS[arg]) {
    console.error(`Unknown level "${arg}". Use: ${Object.keys(cfg.LEVELS).join(', ')}`);
    process.exit(1);
  }
  cfg.writeConfig({ level: arg });
}
const env = process.env.TOKEN_SAVER_LEVEL;
console.log(cfg.describe(cfg.level()));
if (env) console.log(`(TOKEN_SAVER_LEVEL=${env} overrides config.json)`);
