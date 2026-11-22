// Read-only preview of the records inside one backed-up entity. It reads a single part
// file from S3 and returns a bounded page of records. It never writes anywhere.
// Sensitive entities are withheld from the preview so a card number or passcode in a
// backup is never shown on screen.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { BACKUP_ENTITY_NAMES, entityPartKey } from '../../shared/backupPlan.ts';
import { readAwsConfig, createS3Client, getObjectAsString } from '../../shared/s3BackupClient.ts';
import { writeBackupAudit } from '../../shared/backupAutomation.ts';

const PAGE = 25;
const WITHHELD = new Set(['CustomerCardVault', 'AppPasscode', 'RolePIN', 'VendorCredential', 'SecuritySettings']);
const HIDDEN_FIELDS = /(password|passcode|pin|secret|token|card|cvv|signature)/i;

function mask(record: any) {
  const out: any = {};
  for (const key of Object.keys(record || {})) {
    out[key] = HIDDEN_FIELDS.test(key) ? '[hidden]' : record[key];
  }
  return out;
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const prefix = String(body.prefix || '');
    const entity = String(body.entity || '');
    const part = Math.max(1, Number(body.part || 1));
    const offset = Math.max(0, Number(body.offset || 0));

    if (!prefix.startsWith('backups/')) return Response.json({ error: 'Invalid recovery point' }, { status: 400 });
    if (!BACKUP_ENTITY_NAMES.includes(entity)) return Response.json({ error: 'Unknown entity' }, { status: 400 });
    if (WITHHELD.has(entity)) {
      return Response.json({ ok: true, withheld: true, records: [], total_in_part: 0, message: entity + ' holds sensitive data, so its records are not previewed.' });
    }

    const { config, missing } = readAwsConfig((name) => secrets.get(name));
    if (missing.length) return Response.json({ error: 'Missing AWS configuration secret(s): ' + missing.join(', ') }, { status: 500 });

    const s3 = createS3Client(config);
    const got = await getObjectAsString(s3, config, entityPartKey(prefix, entity, part));
    if (!got.ok) return Response.json({ ok: false, error: got.error || 'Part could not be read' });

    let parsed: any;
    try {
      parsed = JSON.parse(got.text);
    } catch (e) {
      return Response.json({ ok: false, error: 'Part file is not valid JSON' });
    }
    const all: any[] = Array.isArray(parsed.records) ? parsed.records : [];

    if (offset === 0 && part === 1) {
      await writeBackupAudit(base44, 'recovery_preview', {
        message: 'Backup preview opened for ' + entity + ' (' + prefix + ')',
        actor_email: user.email,
        detail: { prefix, entity },
      });
    }

    return Response.json({
      ok: true,
      withheld: false,
      total_in_part: all.length,
      offset,
      records: all.slice(offset, offset + PAGE).map(mask),
    });
  } catch (error: any) {
    return Response.json({ error: String((error && error.message) || error) }, { status: 500 });
  }
}