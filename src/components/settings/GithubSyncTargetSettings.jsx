import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { GitBranch, Save } from 'lucide-react';

const REPO_KEY = 'github_sync_repo';
const BRANCH_KEY = 'github_sync_branch';
const DEFAULT_REPO = 'tritech647/Tricoast-Os';
const DEFAULT_BRANCH = 'main';

/** Admin control over which GitHub repository and branch the sync activity reads from. */
export default function GithubSyncTargetSettings({ onSaved }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role === 'admin';
  const [repo, setRepo] = useState(DEFAULT_REPO);
  const [branch, setBranch] = useState(DEFAULT_BRANCH);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    (async () => {
      try {
        const rows = await base44.entities.AppSettings.filter({ key: { $in: [REPO_KEY, BRANCH_KEY] } });
        (rows || []).forEach((row) => {
          if (row.key === REPO_KEY && row.value) setRepo(row.value);
          if (row.key === BRANCH_KEY && row.value) setBranch(row.value);
        });
      } catch (_) {
        /* keep the defaults when the setting cannot be read */
      }
    })();
  }, [isAdmin]);

  if (!isAdmin) return null;

  const save = async () => {
    const cleanRepo = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
    const parts = cleanRepo.split('/').filter(Boolean);
    if (parts.length !== 2) {
      toast({ title: 'Repository must look like owner/name', variant: 'destructive' });
      return;
    }
    const cleanBranch = branch.trim() || DEFAULT_BRANCH;
    const fullRepo = `${parts[0]}/${parts[1]}`;
    setSaving(true);
    try {
      const rows = await base44.entities.AppSettings.filter({ key: { $in: [REPO_KEY, BRANCH_KEY] } });
      const existing = {};
      (rows || []).forEach((row) => {
        existing[row.key] = row;
      });
      const write = async (key, value) => {
        if (existing[key]?.id) await base44.entities.AppSettings.update(existing[key].id, { value });
        else await base44.entities.AppSettings.create({ key, value });
      };
      await write(REPO_KEY, fullRepo);
      await write(BRANCH_KEY, cleanBranch);
      setRepo(fullRepo);
      setBranch(cleanBranch);
      toast({ title: `GitHub sync set to ${fullRepo} on ${cleanBranch}` });
      onSaved?.();
      // Give the setting write a moment to land before the panel reads it back.
      setTimeout(() => onSaved?.(), 1500);
    } catch (e) {
      toast({ title: 'Could not save the GitHub sync target', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-6">
      <div className="flex items-center justify-between mb-5 gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <GitBranch className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Sync Target</h2>
            <p className="text-sm text-muted-foreground">Repository and branch the sync activity below reads from</p>
          </div>
        </div>
        <Button size="sm" onClick={save} disabled={saving} className="gap-1.5">
          <Save className="w-4 h-4" />
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="github-sync-repo">Repository</Label>
          <Input
            id="github-sync-repo"
            value={repo}
            onChange={(e) => setRepo(e.target.value)}
            placeholder="owner/name"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="github-sync-branch">Branch</Label>
          <Input
            id="github-sync-branch"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            placeholder="main"
          />
        </div>
      </div>
    </Card>
  );
}