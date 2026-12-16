'use strict';
const { ext } = require('./estimate');

const CODE = [
  /^\s*(export\s+)?(default\s+)?(declare\s+)?(abstract\s+)?(async\s+)?(function\*?|class|interface|type|enum|namespace|module)\s+\w+/,
  /^export\s+(declare\s+)?(const|let|var)\s+\w+/, // top-level exported values (incl. .d.ts)
  /^\s*(export\s+)?(const|let|var)\s+\w+\s*=\s*(async\s*)?(\([^)]*\)|\w+)\s*=>/,
  /^\s*(async\s+)?(def|class)\s+\w+/,
  /^\s*(pub(\([^)]*\))?\s+)?(async\s+)?(unsafe\s+)?(fn|struct|enum|impl|trait|mod)\b/,
  /^(func|type)\s+/,
  /^\s*((public|private|protected|internal|abstract|final|static|sealed|open|data)\s+)*(class|interface|fun|record|object)\s+\w+/,
];
const MD = /^#{1,3}\s+\S/;
const YAML = /^[A-Za-z_][\w.-]*\s*:/;
const TOML = /^(\[[^\]]+\]|[A-Za-z_][\w.-]*\s*=)/;

function outline(text, file, max = 60) {
  const e = ext(file);
  const tests = /^(md|markdown|mdx)$/.test(e) ? [MD] : /^(ya?ml)$/.test(e) ? [YAML] : e === 'toml' ? [TOML] : CODE;
  const hits = [];
  text.split('\n').forEach((line, i) => {
    if (tests.some((r) => r.test(line))) hits.push(`L${i + 1}: ${line.trim().slice(0, 100)}`);
  });
  return { lines: hits.slice(0, max), more: Math.max(0, hits.length - max) };
}

module.exports = { outline };
