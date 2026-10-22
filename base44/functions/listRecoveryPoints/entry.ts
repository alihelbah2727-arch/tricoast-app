// Lists the verified recovery points (daily and monthly) and reads one backup manifest.
// Read-only: it never writes to S3 or to any entity. AWS credentials stay on the server.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { manifestKeyFor } from '../../shared/backupPlan.ts';
import { readAwsConfig, createS3Client, getObjectAsString } from '../../shared/s3BackupClient.ts';

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || 'list');

    if (action === 'list') {
      const runsPage = await base44.asServiceRole.entities.BackupRun.filter(
        { status: 'completed', verified: true },
        { sort: '-created_date', limit: 60 }
      );
      const daily = (runsPage.items || []).map((run: any) => ({
        kind: 'daily',
        run_id: run.id,
        date: run.run_date,
        prefix: run.prefix,
        trigger: run.trigger || 'manual',
        records: Number(run.exported_records || 0),
        entities: Number(run.entities_completed || 0),
        bytes: Number(run.exported_bytes || 0),
        completed_at: run.completed_at || null,
      }));

      const monthlyPage = await base44.asServiceRole.entities.MonthlyBackup.filter(
        { status: 'completed', verified: true },
        { sort: '-created_date', limit: 24 }
      );
      const monthly = (monthlyPage.items || []).map((month: any) => ({
        kind: 'monthly',
        run_id: month.source_run_id || '',
        date: month.month_key,
        prefix: month.target_prefix,
        trigger: 'monthly',
        records: 0,
        entities: 0,
        bytes: Number(month.bytes_copied || 0),
        completed_at: month.completed_at || null,
      }));

      return Response.json({ ok: true, points: [...daily, ...monthly] });
    }

    if (action === 'manifest') {
      const prefix = String(body.prefix || '');
      if (!prefix.startsWith('backups/')) return Response.json({ error: 'Invalid recovery point' }, { status: 400 });

      const { config, missing } = readAwsConfig((name) => secrets.get(name));
      if (missing.length) return Response.json({ error: 'Missing AWS configuration secret(s): ' + missing.join(', ') }, { status: 500 });

      const s3 = createS3Client(config);
      const got = await getObjectAsString(s3, config, manifestKeyFor(prefix));
      if (!got.ok) return Response.json({ ok: false, error: got.error || 'Manifest could not be read' });

      let manifest: any;
      try {
        manifest = JSON.parse(got.text);
      } catch (e) {
        return Response.json({ ok: false, error: 'Manifest is not valid JSON' });
      }

      return Response.json({
        ok: true,
        manifest: {
          backup: manifest.backup || null,
          totals: manifest.totals || null,
          verification_status: manifest.verification_status || '',
          entities: (manifest.entities || []).map((entry: any) => ({
            name: entry.name,
            records: Number(entry.records ?? 0),
            parts: Number(entry.parts ?? 0),
            status: entry.status,
            verified: !!entry.verified,
            completeness: entry.completeness || '',
          })),
        },
      });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error: any) {
    return Response.json({ error: String((error && error.message) || error) }, { status: 500 });
  }
}