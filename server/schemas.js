// Reads base44/entities/*.jsonc (JSON with comments) for entity names and the
// `default` values the platform fills in on create.

import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from './config.js';

const ENTITIES_DIR = path.join(REPO_ROOT, 'base44/entities');

/** Strip // and /* *\/ comments and trailing commas, leaving strings intact. */
export function parseJsonc(text) {
  let out = '';
  let i = 0;
  let inString = false;
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1];
    if (inString) {
      out += c;
      if (c === '\\') { out += n ?? ''; i += 2; continue; }
      if (c === '"') inString = false;
      i += 1;
    } else if (c === '"') {
      inString = true; out += c; i += 1;
    } else if (c === '/' && n === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
    } else if (c === '/' && n === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i += 1;
      i += 2;
    } else {
      out += c; i += 1;
    }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

let cache = null;
export function loadEntitySchemas() {
  if (cache) return cache;
  cache = new Map();
  for (const file of fs.readdirSync(ENTITIES_DIR).filter((f) => f.endsWith('.jsonc'))) {
    const name = file.replace(/\.jsonc$/, '');
    try {
      cache.set(name, parseJsonc(fs.readFileSync(path.join(ENTITIES_DIR, file), 'utf8')));
    } catch (err) {
      cache.set(name, { name, properties: {}, parseError: err.message });
    }
  }
  return cache;
}

const defaultsCache = new Map();
/** Top-level property defaults for an entity, or null if it declares none. */
export function entityDefaults(entity) {
  if (defaultsCache.has(entity)) return defaultsCache.get(entity);
  const schema = loadEntitySchemas().get(entity);
  const out = {};
  for (const [prop, def] of Object.entries(schema?.properties || {})) {
    if (def && Object.prototype.hasOwnProperty.call(def, 'default')) out[prop] = def.default;
  }
  const value = Object.keys(out).length ? out : null;
  defaultsCache.set(entity, value);
  return value;
}
