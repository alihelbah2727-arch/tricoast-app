import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

const GITHUB_API = 'https://api.github.com';
const OWNER = 'tritech647';
const REPO = 'tri-coast-os';
const BRANCH = 'main';

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('github');
    const headers = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'tricoast-os-base44'
    };

    // Recent commits on main (used as the activity log of automated saves/pushes)
    const commitsRes = await fetch(`${GITHUB_API}/repos/${OWNER}/${REPO}/commits?sha=${BRANCH}&per_page=30`, {
      headers,
      signal: AbortSignal.timeout(15000)
    });
    if (!commitsRes.ok) {
      const txt = await commitsRes.text();
      return Response.json({ error: `GitHub commits request failed: ${commitsRes.status}`, details: txt }, { status: 502 });
    }
    const rawCommits = (await commitsRes.json()) as Array<any>;

    // Repo hooks — presence of a Base44 webhook indicates the native auto-sync is active
    let nativeSyncActive = false;
    let webhooks: any = null;
    try {
      const hooksRes = await fetch(`${GITHUB_API}/repos/${OWNER}/${REPO}/hooks`, {
        headers,
        signal: AbortSignal.timeout(15000)
      });
      if (hooksRes.ok) {
        const hooks = (await hooksRes.json()) as Array<any>;
        webhooks = hooks.map((h) => ({
          url: h.config?.url,
          active: h.active,
          events: h.events,
          name: h.name
        }));
        nativeSyncActive = hooks.some(
          (h) => h.active !== false && (h.config?.url?.includes('base44') || h.name === 'web')
        );
      }
    } catch {
      // ignore hook lookup failures — commits are the primary signal
    }

    const commits = rawCommits.map((c) => ({
      sha: c.sha?.slice(0, 7),
      full_sha: c.sha,
      message: c.commit?.message?.split('\n')[0],
      author: c.commit?.author?.name,
      author_login: c.author?.login,
      author_avatar: c.author?.avatar_url,
      date: c.commit?.author?.date,
      html_url: c.html_url,
      verified: c.commit?.verification?.verified === true
    }));

    return Response.json({
      repo: `${OWNER}/${REPO}`,
      branch: BRANCH,
      native_sync_active: nativeSyncActive,
      webhooks,
      commits
    });
  } catch (error) {
    return Response.json({ error: error?.message || 'Unexpected error' }, { status: 500 });
  }
}