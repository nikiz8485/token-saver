'use strict';
const cfg = require('./lib/config');

const arg = process.argv[2];
if (arg) {
  if (arg !== 'on' && arg !== 'off') {
    console.error('Unknown argument "' + arg + '". Use: on, off');
    process.exit(1);
  }
  cfg.writeConfig({ delegate: arg === 'on' });
}
console.log('delegation: ' + (cfg.delegate() ? 'on' : 'off'));
const env = process.env.TOKEN_SAVER_DELEGATE;
if (env) console.log(`(TOKEN_SAVER_DELEGATE=${env} overrides config.json)`);
if (arg) console.log('Takes effect in the next session.');
