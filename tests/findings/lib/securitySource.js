// Shared helpers for the static security-finding tests (tests/findings/security-*.test.js).
// Pure Node: reads source files from disk, strips comments, parses JSONC.
// No backend, no network, no dependencies beyond Node built-ins.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const repoPath = (...parts) => path.join(REPO_ROOT, ...parts);

export const readRepoFile = (...parts) => fs.readFileSync(repoPath(...parts), 'utf8');

/**
 * Remove // and /* *\/ comments from JS/TS/JSONC source while leaving string
 * literals ('...', "...", `...` including nested ${ } template expressions)
 * untouched. Regex literals are not specially handled; good enough for a
 * static sweep (a stray regex containing // only ever removes code from one
 * line, which can make a check miss, not invent a match).
 */
export function stripComments(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  // Stack of contexts: 'code' | 'tpl'. Inside a template we track ${ } depth.
  const stack = [{ kind: 'code', braces: 0 }];
  while (i < n) {
    const ctx = stack[stack.length - 1];
    const c = src[i];
    const d = src[i + 1];
    if (ctx.kind === 'tpl') {
      if (c === '\\') { out += c + (d ?? ''); i += 2; continue; }
      if (c === '`') { out += c; i++; stack.pop(); continue; }
      if (c === '$' && d === '{') { out += '${'; i += 2; stack.push({ kind: 'code', braces: 0, inTpl: true }); continue; }
      out += c; i++; continue;
    }
    // code context
    if (c === '/' && d === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && d === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      // keep newlines so line numbers survive
      out += src.slice(i, stop).replace(/[^\n]/g, '');
      i = stop;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== '\n') { if (src[j] === '\\') j++; j++; }
      out += src.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (c === '`') { out += c; i++; stack.push({ kind: 'tpl' }); continue; }
    if (c === '{') { ctx.braces++; out += c; i++; continue; }
    if (c === '}') {
      if (ctx.inTpl && ctx.braces === 0) { stack.pop(); out += c; i++; continue; }
      ctx.braces--; out += c; i++; continue;
    }
    out += c; i++;
  }
  return out;
}

/** Parse JSONC: strips comments (string-aware) and trailing commas, then JSON.parse. */
export function parseJsonc(text) {
  const noComments = stripComments(text);
  // Remove trailing commas before } or ] — only outside strings.
  let out = '';
  let inStr = false;
  for (let i = 0; i < noComments.length; i++) {
    const c = noComments[i];
    if (inStr) {
      out += c;
      if (c === '\\') { out += noComments[++i] ?? ''; continue; }
      if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === ',') {
      let j = i + 1;
      while (j < noComments.length && /\s/.test(noComments[j])) j++;
      if (noComments[j] === '}' || noComments[j] === ']') continue;
    }
    out += c;
  }
  return JSON.parse(out);
}

/** [{ name, file, src (comments stripped), raw }] for every base44/functions/<name>/entry.ts */
export function listFunctionEntries() {
  const dir = repoPath('base44', 'functions');
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(dir, d.name, 'entry.ts')))
    .map((d) => {
      const file = path.join(dir, d.name, 'entry.ts');
      const raw = fs.readFileSync(file, 'utf8');
      return { name: d.name, file, raw, src: stripComments(raw) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** [{ name (file basename without .jsonc), file, json }] for every *.jsonc in a base44 subfolder */
export function listJsonc(subdir) {
  const dir = repoPath('base44', subdir);
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.jsonc'))
    .sort()
    .map((f) => {
      const file = path.join(dir, f);
      return { name: f.replace(/\.jsonc$/, ''), file, json: parseJsonc(fs.readFileSync(file, 'utf8')) };
    });
}
