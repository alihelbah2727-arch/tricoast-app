import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

const GITHUB_API = 'https://api.github.com';
const OWNER = 'tritech647';
const REPO = 'Tricoast-Os';

function ghHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'tricoast-os-base44'
  };
}

async function ensureBranch(headers, branch) {
  // Try to get the branch ref.
  const branchRes = await fetch(`${GITHUB_API}/repos/${OWNER}/${REPO}/git/refs/heads/${branch}`, {
    headers,
    signal: AbortSignal.timeout(15000)
  });
  if (branchRes.ok) {
    const data = await branchRes.json();
    return { sha: data.object.sha, created: false };
  }
  // Branch doesn't exist — create it from main's HEAD.
  const mainRes = await fetch(`${GITHUB_API}/repos/${OWNER}/${REPO}/git/refs/heads/main`, {
    headers,
    signal: AbortSignal.timeout(15000)
  });
  if (!mainRes.ok) {
    const txt = await mainRes.text();
    throw new Error(`Could not resolve main branch: ${mainRes.status} ${txt}`);
  }
  const mainData = await mainRes.json();
  const mainSha = mainData.object.sha;
  const createRes = await fetch(`${GITHUB_API}/repos/${OWNER}/${REPO}/git/refs`, {
    method: 'POST',
    headers,
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: mainSha })
  });
  if (!createRes.ok && createRes.status !== 422) {
    const txt = await createRes.text();
    throw new Error(`Could not create branch: ${createRes.status} ${txt}`);
  }
  return { sha: mainSha, created: true };
}

async function getCommitTreeSha(headers, commitSha) {
  const res = await fetch(`${GITHUB_API}/repos/${OWNER}/${REPO}/git/commits/${commitSha}`, {
    headers,
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) throw new Error(`Could not fetch commit ${commitSha}: ${res.status}`);
  const data = await res.json();
  return data.tree.sha;
}

async function createBlobs(headers, files) {
  const blobs = [];
  for (let i = 0; i < files.length; i += 6) {
    const batch = files.slice(i, i + 6);
    const results = await Promise.allSettled(batch.map((f) =>
      fetch(`${GITHUB_API}/repos/${OWNER}/${REPO}/git/blobs`, {
        method: 'POST',
        headers,
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ content: f.content, encoding: 'utf-8' })
      }).then((r) => r.json())
    ));
    results.forEach((res, idx) => {
      if (res.status !== 'fulfilled' || !res.value || !res.value.sha) {
        throw new Error(`Blob creation failed for ${batch[idx].path}: ${res.reason || 'no sha'}`);
      }
      blobs.push({ path: batch[idx].path, mode: '100644', type: 'blob', sha: res.value.sha });
    });
  }
  return blobs;
}

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json();
    const branch = body.branch;
    const files = Array.isArray(body.files) ? body.files : [];
    const message = body.message || 'Sync app source';
    if (!branch) return Response.json({ error: 'branch is required' }, { status: 400 });
    if (files.length === 0) return Response.json({ error: 'files is required' }, { status: 400 });

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('github');
    const headers = ghHeaders(accessToken);

    const { sha: parentSha, created: branchCreated } = await ensureBranch(headers, branch);
    const baseTreeSha = await getCommitTreeSha(headers, parentSha);

    // Create blobs for this batch's files.
    const treeEntries = await createBlobs(headers, files);

    // Build a new tree on top of the current branch tree.
    const treeRes = await fetch(`${GITHUB_API}/repos/${OWNER}/${REPO}/git/trees`, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ base_tree: baseTreeSha, tree: treeEntries })
    });
    if (!treeRes.ok) {
      const txt = await treeRes.text();
      return Response.json({ error: `Tree creation failed: ${treeRes.status}`, details: txt }, { status: 502 });
    }
    const treeData = await treeRes.json();

    // Create the commit.
    const commitRes = await fetch(`${GITHUB_API}/repos/${OWNER}/${REPO}/git/commits`, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ message, tree: treeData.sha, parents: [parentSha] })
    });
    if (!commitRes.ok) {
      const txt = await commitRes.text();
      return Response.json({ error: `Commit creation failed: ${commitRes.status}`, details: txt }, { status: 502 });
    }
    const commitData = await commitRes.json();

    // Update the branch ref to the new commit.
    const refRes = await fetch(`${GITHUB_API}/repos/${OWNER}/${REPO}/git/refs/heads/${branch}`, {
      method: 'PATCH',
      headers,
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ sha: commitData.sha, force: true })
    });
    if (!refRes.ok) {
      const txt = await refRes.text();
      return Response.json({ error: `Branch ref update failed: ${refRes.status}`, details: txt }, { status: 502 });
    }

    return Response.json({
      ok: true,
      branch,
      branch_created: branchCreated,
      parent: parentSha,
      commit: commitData.sha,
      files_committed: files.length,
      commit_url: commitData.html_url
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}