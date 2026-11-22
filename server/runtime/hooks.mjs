// Node module customization hooks that let the Deno-style backend code under
// base44/ run inside the Node server process. Same mapping as the vitest-only
// `test.alias` in vite.config.js:
//
//   npm:@base44/sdk@<v>  -> server/platform/sdkStub.js   (in-process Base44 client)
//   base44:runtime        -> server/platform/runtimeStub.js
//   npm:resend|stripe|qrcode|cheerio|aws4fetch|spark-md5@<v> -> server/platform/stubs/*
//   npm:<pkg>@<v>         -> <pkg> from repo/node_modules (e.g. xlsx)
//   *.ts                  -> transpiled with esbuild (type annotations removed)
//
// Installed with module.registerHooks (synchronous, in-thread) by register.mjs.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { transformSync } from 'esbuild';

const PLATFORM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../platform');
const REPO_ROOT = path.resolve(PLATFORM, '../..');
const REPO_PARENT_URL = pathToFileURL(path.join(REPO_ROOT, 'package.json')).href;
const toUrl = (rel) => pathToFileURL(path.join(PLATFORM, rel)).href;

const STUBBED = new Set(['resend', 'stripe', 'qrcode', 'cheerio', 'aws4fetch', 'spark-md5']);

export function mapSpecifier(specifier) {
  if (/^npm:@base44\/sdk(@.*)?$/.test(specifier)) return { url: toUrl('sdkStub.js') };
  if (specifier === 'base44:runtime') return { url: toUrl('runtimeStub.js') };
  const npm = /^npm:((?:@[^/@]+\/)?[^@/]+)(?:@[^/]*)?(\/.*)?$/.exec(specifier);
  if (npm) {
    const [, pkg, subpath = ''] = npm;
    if (STUBBED.has(pkg)) return { url: toUrl(`stubs/${pkg}.js`) };
    return { bare: `${pkg}${subpath}` };
  }
  return null;
}

export function resolve(specifier, context, nextResolve) {
  const mapped = mapSpecifier(specifier);
  if (mapped?.url) return { url: mapped.url, format: 'module', shortCircuit: true };
  if (mapped?.bare) return nextResolve(mapped.bare, { ...context, parentURL: REPO_PARENT_URL });
  return nextResolve(specifier, context);
}

export function load(url, context, nextLoad) {
  if (url.startsWith('file:') && url.endsWith('.ts')) {
    const file = fileURLToPath(url);
    const source = fs.readFileSync(file, 'utf8');
    const { code } = transformSync(source, {
      loader: 'ts',
      format: 'esm',
      target: 'node22',
      sourcefile: file,
      sourcemap: 'inline',
    });
    return { format: 'module', source: code, shortCircuit: true };
  }
  return nextLoad(url, context);
}
