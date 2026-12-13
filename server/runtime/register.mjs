// Install the module hooks (see hooks.mjs). Import this before loading any
// base44/functions/<name>/entry.ts. Idempotent. Under vitest the same mapping
// comes from test.alias in vite.config.js, so nothing is installed there.
import module from 'node:module';
import * as hooks from './hooks.mjs';

const KEY = Symbol.for('tricoast.server.hooksInstalled');
if (!globalThis[KEY] && !process.env.VITEST) {
  globalThis[KEY] = true;
  if (typeof module.registerHooks === 'function') {
    module.registerHooks({ resolve: hooks.resolve, load: hooks.load });
  } else {
    module.register(new URL('./hooks.mjs', import.meta.url));
  }
}
