import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

const GITHUB_API = 'https://api.github.com';
const OWNER = 'tritech647';
const REPO = 'Tricoast-Os';

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json();
    const branch = body.branch;
    const title = body.title || 'Sync Tri Coast OS app source';
    const prBody = body.body || '';
    if (!branch) return Response.json({ error: 'branch is required' }, { status: 400 });

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('github');
    const headers = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'tricoast-os-base44'
    };

    const prRes = await fetch(`${GITHUB_API}/repos/${OWNER}/${REPO}/pulls`, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        title,
        head: branch,
        base: 'main',
        body: prBody,
        draft: true
      })
    });

    if (!prRes.ok) {
      const txt = await prRes.text();
      // If a PR already exists for this branch, fetch and return it.
      if (prRes.status === 422) {
        const listRes = await fetch(`${GITHUB_API}/repos/${OWNER}/${REPO}/pulls?head=${OWNER}:${branch}&state=open`, {
          headers,
          signal: AbortSignal.timeout(15000)
        });
        if (listRes.ok) {
          const list = await listRes.json();
          if (Array.isArray(list) && list.length > 0) {
            return Response.json({ ok: true, pr_number: list[0].number, pr_url: list[0].html_url, existing: true });
          }
        }
      }
      return Response.json({ error: `PR creation failed: ${prRes.status}`, details: txt }, { status: 502 });
    }

    const pr = await prRes.json();
    return Response.json({
      ok: true,
      pr_number: pr.number,
      pr_url: pr.html_url,
      draft: pr.draft,
      branch,
      base: 'main'
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}