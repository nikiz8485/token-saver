'use strict';
const path = require('path');

const MAX_READ_TOKENS = 25000; // Read tool cap per call
const MAX_BYTES = 256 * 1024; // Claude Code refuses whole files above this
const BINARY_EXT = new Set('png jpg jpeg gif webp bmp ico pdf ipynb zip gz tar 7z exe dll so dylib bin wasm mp3 mp4 mov woff woff2 ttf otf sqlite db'.split(' '));

const estTokens = (bytes) => Math.ceil(bytes / 4);
const ext = (file) => path.extname(file).slice(1).toLowerCase();
const isBinaryName = (file) => BINARY_EXT.has(ext(file));
const hasNul = (buf) => buf.subarray(0, 8192).includes(0);
const countLines = (text) => (text.length === 0 ? 0 : (text.match(/\n/g) || []).length + (text.endsWith('\n') ? 0 : 1));

// Tokens a Read of this range returns: whole file = min(est, 25000);
// range = whole-file estimate scaled by the fraction of lines read (default limit 2000 lines).
function rangeTokens(size, totalLines, offset, limit) {
  const whole = estTokens(size);
  if (offset == null && limit == null) return Math.min(whole, MAX_READ_TOKENS);
  if (!totalLines) return 0;
  const start = Math.max(1, Number(offset) || 1);
  const n = Math.max(0, Math.min(Number(limit) || 2000, totalLines - start + 1));
  return Math.min(MAX_READ_TOKENS, Math.ceil((whole * n) / totalLines));
}

module.exports = { MAX_READ_TOKENS, MAX_BYTES, estTokens, isBinaryName, hasNul, countLines, rangeTokens, ext };
