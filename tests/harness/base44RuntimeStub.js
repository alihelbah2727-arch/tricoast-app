// Resolution target for `base44:runtime` (wired in vite.config.js test.alias).
// Functions use: `secrets.get(name)` (sync) and `waitUntil(promise)`.

import { currentEnv } from './context.js';

export const secrets = {
  get(name) {
    const env = currentEnv();
    const v = env.secrets[name];
    return v === undefined ? undefined : v;
  },
  has(name) {
    return currentEnv().secrets[name] !== undefined;
  },
};

export function waitUntil(promise) {
  currentEnv().waitUntil(promise);
}

export default { secrets, waitUntil };
