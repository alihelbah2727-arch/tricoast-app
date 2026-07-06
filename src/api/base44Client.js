import { createClient } from '@base44/sdk';
import { appParams } from '@/lib/app-params';

const { appId, token, functionsVersion, appBaseUrl } = appParams;

// Patch fetch globally to guard against empty response bodies that cause
// "SyntaxError: Unexpected end of input" when the SDK tries to JSON.parse("")
const _origFetch = window.fetch.bind(window);
window.fetch = async (...args) => {
  const response = await _origFetch(...args);
  const origJson = response.json.bind(response);
  response.json = async () => {
    const text = await response.clone().text();
    if (!text || !text.trim()) return {};
    return origJson();
  };
  return response;
};

//Create a client with authentication required
export const base44 = createClient({
  appId,
  token,
  functionsVersion,
  serverUrl: '',
  requiresAuth: false,
  appBaseUrl
});