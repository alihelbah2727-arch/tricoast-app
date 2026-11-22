import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, LifeBuoy, FlaskConical } from 'lucide-react';
import RecoveryPointList from './RecoveryPointList';
import ManifestEntityTable from './ManifestEntityTable';
import RecordPreviewDialog from './RecordPreviewDialog';
import RestoreDrillConfirm from './RestoreDrillConfirm';
import RestoreDrillResult from './RestoreDrillResult';
import RestoreDrillHistory, { DRILL_QK } from './RestoreDrillHistory';
import RestoreLimitations from './RestoreLimitations';

const SAMPLE_SIZE = 5;
const unwrap = (res) => res?.data ?? res;

export default function RestoreRecoveryPanel() {
  const qc = useQueryClient();
  const [point, setPoint] = useState(null);
  const [previewEntity, setPreviewEntity] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [drill, setDrill] = useState(null);

  const pointsQuery = useQuery({
    queryKey: ['recovery-points'],
    queryFn: async () => unwrap(await base44.functions.invoke('listRecoveryPoints', { action: 'list' })).points || [],
  });

  const manifestQuery = useQuery({
    queryKey: ['recovery-manifest', point?.prefix],
    enabled: !!point,
    queryFn: async () => unwrap(await base44.functions.invoke('listRecoveryPoints', { action: 'manifest', prefix: point.prefix })),
  });

  const runDrill = useMutation({
    mutationFn: async (confirmation) =>
      unwrap(await base44.functions.invoke('runRestoreDrill', {
        prefix: point.prefix, run_id: point.run_id, kind: point.kind, date: point.date,
        sample_size: SAMPLE_SIZE, target: 'isolated', confirmation,
      })),
    onSuccess: (data) => {
      setDrill(data.ok ? { ok: true, result: data.result } : { ok: false, error: data.error });
      setConfirmOpen(false);
      qc.invalidateQueries({ queryKey: DRILL_QK });
    },
    onError: (err) => {
      setDrill({ ok: false, error: String(err?.response?.data?.error || err?.message || err) });
      setConfirmOpen(false);
    },
  });

  const manifest = manifestQuery.data?.ok ? manifestQuery.data.manifest : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <LifeBuoy className="w-5 h-5 text-primary" />
          <div>
            <CardTitle>Restore &amp; Recovery</CardTitle>
            <CardDescription>
              Browse verified recovery points, inspect manifests, preview backed-up records and run an isolated test restore. Administrators only.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <RestoreLimitations />

        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">1. Choose a verified recovery point</p>
          {pointsQuery.isLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <RecoveryPointList
              points={pointsQuery.data || []}
              selectedPrefix={point?.prefix}
              onSelect={(p) => { setPoint(p); setDrill(null); }}
            />
          )}
        </div>

        {point && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">2. Manifest — entities, record counts and verification</p>
            {manifestQuery.isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : manifest ? (
              <ManifestEntityTable manifest={manifest} onPreview={setPreviewEntity} />
            ) : (
              <p className="text-sm text-red-700">{manifestQuery.data?.error || 'The manifest could not be read.'}</p>
            )}
          </div>
        )}

        {point && manifest && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">3. Isolated test restore (sample of {SAMPLE_SIZE} records per entity)</p>
            <Button onClick={() => setConfirmOpen(true)} disabled={runDrill.isPending}>
              <FlaskConical className="w-4 h-4" /> Run isolated test restore…
            </Button>
            {drill && !drill.ok && <p className="text-sm text-red-700">Test restore failed: {drill.error}</p>}
            {drill?.ok && <RestoreDrillResult result={drill.result} />}
          </div>
        )}

        <RestoreDrillHistory />
      </CardContent>

      <RecordPreviewDialog prefix={point?.prefix} entity={previewEntity} onClose={() => setPreviewEntity(null)} />
      <RestoreDrillConfirm
        open={confirmOpen}
        point={point}
        sampleSize={SAMPLE_SIZE}
        running={runDrill.isPending}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={(phrase) => runDrill.mutate(phrase)}
      />
    </Card>
  );
}