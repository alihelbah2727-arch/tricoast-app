// Resolution target for every `npm:@base44/sdk@<version>` import in base44/
// (wired in vite.config.js test.alias). Same exported names the functions use,
// backed by the active fake Base44 env.

import { currentEnv } from './context.js';
import { Base44Error } from './fakeBase44.js';

export { Base44Error };

export function createClientFromRequest(request) {
  const env = currentEnv();
  // The real SDK requires the platform-injected app-id header.
  if (!request?.headers?.get('Base44-App-Id')) {
    throw new Error('Base44-App-Id header is required, but is was not found on the request');
  }
  return env.clientFromRequest(request);
}

export function createClient(config = {}) {
  const env = currentEnv();
  if (config.serviceToken) return env.clientFor(null);
  return env.anonymousClient;
}

export default { createClientFromRequest, createClient };
