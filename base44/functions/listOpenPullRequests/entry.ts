import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

const GITHUB_API = 'https://api.github.com';

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('github');
    const headers = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'tricoast-os-base44'
    };

    // Fetch repositories the user owns (paginated, capped at 100).
    const repoRes = await fetch(`${GITHUB_API}/user/repos?affiliation=owner&per_page=100&sort=updated`, {
      headers,
      signal: AbortSignal.timeout(15000)
    });
    if (!repoRes.ok) {
      const txt = await repoRes.text();
      return Response.json({ error: `GitHub repos request failed: ${repoRes.status}`, details: txt }, { status: 502 });
    }
    const repos = await repoRes.json() as Array<any>;

    // Fetch open PRs for each repo in batches of 6 (Worker connection limit).
    const pullRequests: any[] = [];
    for (let i = 0; i < repos.length; i += 6) {
      const batch = repos.slice(i, i + 6);
      const results = await Promise.allSettled(batch.map((repo) =>
        fetch(`${GITHUB_API}/repos/${repo.owner.login}/${repo.name}/pulls?state=open&per_page=100`, {
          headers,
          signal: AbortSignal.timeout(15000)
        }).then((r) => r.ok ? r.json() : [])
      ));
      results.forEach((res, idx) => {
        if (res.status === 'fulfilled' && Array.isArray(res.value)) {
          const repo = batch[idx];
          for (const pr of res.value) {
            pullRequests.push({
              id: pr.id,
              number: pr.number,
              title: pr.title,
              state: pr.state,
              draft: pr.draft,
              html_url: pr.html_url,
              created_at: pr.created_at,
              updated_at: pr.updated_at,
              author: pr.user ? { login: pr.user.login, html_url: pr.user.html_url } : null,
              head: { ref: pr.head?.ref, label: pr.head?.label },
              base: { ref: pr.base?.ref, label: pr.base?.label },
              repo: { name: repo.name, full_name: repo.full_name, private: repo.private, html_url: repo.html_url }
            });
          }
        }
      });
    }

    return Response.json({
      total_repos: repos.length,
      total_open_prs: pullRequests.length,
      repositories: repos.map((r) => ({ name: r.name, full_name: r.full_name, private: r.private, html_url: r.html_url })),
      pull_requests: pullRequests
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}