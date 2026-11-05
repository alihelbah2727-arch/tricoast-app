import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchPublishedBuild } from '../../shared/publishedVersion.ts';

// The live build token barely changes, so a short server-side cache keeps every
// signed-in session from re-fetching the published site on each check.
let cache = { version: null as string | null, at: 0 };
const CACHE_MS = 60 * 1000;

/**
 * Returns the build token of the currently published app so a running session
 * can tell whether it is out of date. Any signed-in user may call it.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    if (cache.version && Date.now() - cache.at < CACHE_MS) {
      return Response.json({ version: cache.version });
    }

    const published = await fetchPublishedBuild();
    cache = { version: published?.version || null, at: Date.now() };
    return Response.json({ version: cache.version });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}