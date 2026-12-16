'use strict';
// Read-only report of fixed per-session token overhead (chars/4).
const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const home = path.resolve(opt('--home', os.homedir()));
const cwd = path.resolve(opt('--cwd', process.cwd()));
const rows = [];
const tok = (s) => Math.ceil(s.length / 4);
const rd = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };
const rj = (p) => { try { return JSON.parse(rd(p)); } catch { return null; } };
const short = (p) => (p.startsWith(home) ? '~' + p.slice(home.length) : p);
const seen = new Set();

function addMd(label, p, depth = 0) {
  if (seen.has(p)) return;
  const t = rd(p);
  if (t === null) return;
  seen.add(p);
  rows.push({ item: label, src: short(p), t: tok(t) });
  if (depth >= 3) return;
  for (const line of t.split('\n')) {
    const m = /^@(\S+)/.exec(line);
    if (m) addMd('  import', path.resolve(path.dirname(p), m[1].replace(/^~(?=\/)/, home)), depth + 1);
  }
}

addMd('user CLAUDE.md', path.join(home, '.claude', 'CLAUDE.md'));
let dir = cwd;
for (;;) {
  for (const n of ['CLAUDE.md', 'CLAUDE.local.md', path.join('.claude', 'CLAUDE.md')]) addMd('project memory', path.join(dir, n));
  const up = path.dirname(dir);
  if (dir === home || up === dir || !cwd.startsWith(home)) break;
  dir = up;
}
addMd('auto memory', path.join(home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), 'memory', 'MEMORY.md'));

// plugins: only name/description text is a fixed cost (bodies load on use)
const desc = (text) => {
  const fm = /^---\n([\s\S]*?)\n---/.exec(text);
  const get = (k) => { const m = fm && new RegExp(`^${k}:\\s*(.*)$`, 'm').exec(fm[1]); return m ? m[1].replace(/^["']|["']$/g, '') : ''; };
  return { name: get('name'), description: get('description') };
};
// user settings, then project settings from home down to cwd (later wins)
const ep = { ...((rj(path.join(home, '.claude', 'settings.json')) || {}).enabledPlugins || {}) };
const dirs = [];
for (let d = cwd; ; d = path.dirname(d)) { dirs.unshift(d); if (d === home || path.dirname(d) === d || !cwd.startsWith(home)) break; }
for (const d of dirs) for (const n of ['settings.json', 'settings.local.json']) Object.assign(ep, (rj(path.join(d, '.claude', n)) || {}).enabledPlugins || {});
const enabled = Object.entries(ep).filter(([, v]) => v).map(([k]) => k);
const installed = (rj(path.join(home, '.claude', 'plugins', 'installed_plugins.json')) || {}).plugins || {};
for (const id of enabled) {
  const e = installed[id];
  const root = Array.isArray(e) ? e[0] && e[0].installPath : e && e.installPath;
  if (!root) continue;
  let chars = 0;
  const list = (d) => { try { return fs.readdirSync(path.join(root, d)); } catch { return []; } };
  // default skills/ plus extra skill dirs declared in the manifest ("skills": string or array)
  const man = rj(path.join(root, '.claude-plugin', 'plugin.json')) || {};
  const skillDirs = new Set(['skills', ...[].concat(man.skills || []).filter((x) => typeof x === 'string').map((x) => path.normalize(x))]);
  for (const sd of skillDirs) for (const s of list(sd)) {
    const t = rd(path.join(root, sd, s, 'SKILL.md'));
    if (t !== null) { const d = desc(t); if (!/^disable-model-invocation:\s*true/m.test(t)) chars += d.name.length + d.description.length; }
  }
  for (const d of ['commands', 'agents']) for (const f of list(d)) { const t = rd(path.join(root, d, f)); if (t !== null) chars += desc(t).description.length + path.basename(f, '.md').length; }
  rows.push({ item: `plugin ${id}`, src: short(root), t: Math.ceil(chars / 4) });
}

try {
  if (require('./lib/config').delegate()) rows.push({ item: 'token-saver delegation context', src: 'SessionStart hook', t: tok(require('./lib/delegate').TEXT) });
} catch { /* ignore */ }

const mcp = new Set();
const cj = rj(path.join(home, '.claude.json')) || {};
for (const n of Object.keys(cj.mcpServers || {})) mcp.add(n);
for (const n of Object.keys(((cj.projects || {})[cwd] || {}).mcpServers || {})) mcp.add(n);
for (const n of Object.keys((rj(path.join(cwd, '.mcp.json')) || {}).mcpServers || {})) mcp.add(n);

rows.sort((a, b) => b.t - a.t);
const w = Math.max(4, ...rows.map((r) => r.item.length));
console.log('Fixed per-session overhead (estimate: chars/4)\n');
console.log(`${'item'.padEnd(w)}  ${'≈tokens'.padStart(8)}  source`);
for (const r of rows) console.log(`${r.item.padEnd(w)}  ${String(r.t).padStart(8)}  ${r.src}`);
console.log(`${'TOTAL'.padEnd(w)}  ${String(rows.reduce((a, r) => a + r.t, 0)).padStart(8)}`);
console.log(`\nMCP servers: ${mcp.size ? [...mcp].join(', ') : 'none found'} (tool definitions not measurable offline)`);
console.log('Not measured: text that other plugin hooks inject at session start or per prompt.');
const top = rows.filter((r) => r.t > 0).slice(0, 3);
if (top.length) console.log('\nTrim first: ' + top.map((r) => `${r.item.trim()} (${r.src}, ≈${r.t})`).join('; '));
