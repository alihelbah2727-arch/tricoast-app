import { describe, expect, it } from 'vitest';
import { backupRunProgress } from '../src/lib/backupFormat.js';

function run(overrides = {}) {
  return {
    status: 'exporting',
    entity_total: 4,
    entity_progress: [
      { name: 'A', status: 'completed' },
      { name: 'B', status: 'pending' },
      { name: 'C', status: 'pending' },
      { name: 'D', status: 'pending' },
    ],
    file_archive: { status: 'pending', refs_found: 0, archived: 0 },
    archived_file_count: 0,
    ...overrides,
  };
}

describe('backup run progress', () => {
  it('reports nothing for a dashboard with no runs', () => {
    expect(backupRunProgress(null)).toMatchObject({ percent: 0, stage: 'none' });
  });

  it('counts an exporting run inside the export stage', () => {
    const progress = backupRunProgress(run());
    expect(progress.stage).toBe('exporting');
    expect(progress.percent).toBe(20); // 1 of 4 data sets exported = 25% of the 80% export stage
    expect(progress.detail).toBe('1 of 4 data sets');
  });

  it('counts a failed entity as settled so the bar cannot stall', () => {
    const progress = backupRunProgress(
      run({
        entity_progress: [
          { name: 'A', status: 'completed' },
          { name: 'B', status: 'failed' },
          { name: 'C', status: 'pending' },
          { name: 'D', status: 'pending' },
        ],
      })
    );
    expect(progress.percent).toBe(40);
  });

  it('switches to the attachment stage once files are being copied', () => {
    const progress = backupRunProgress(
      run({
        entity_progress: [
          { name: 'A', status: 'completed' },
          { name: 'B', status: 'completed' },
          { name: 'C', status: 'completed' },
          { name: 'D', status: 'completed' },
        ],
        file_archive: { status: 'archiving', refs_found: 10, archived: 5 },
        archived_file_count: 5,
      })
    );
    expect(progress.stage).toBe('attachments');
    expect(progress.label).toBe('Copying attachments');
    expect(progress.percent).toBe(90); // half of the 20% attachment band on top of the export stage
    expect(progress.detail).toBe('5 of 10 files · 4 of 4 data sets');
  });

  it('holds just short of 100% while uploads are verified', () => {
    const verifying = backupRunProgress(run({ status: 'verifying' }));
    expect(verifying.percent).toBe(95);
    expect(verifying.label).toBe('Verifying uploads');
    expect(backupRunProgress(run({ status: 'exported' })).percent).toBe(90);
  });

  it('reaches 100% only when the run is finished', () => {
    const completed = backupRunProgress(
      run({
        status: 'completed',
        file_archive: { status: 'complete', refs_found: 8, archived: 8 },
        archived_file_count: 8,
      })
    );
    expect(completed.percent).toBe(100);
    expect(completed.detail).toBe('1 of 4 data sets · 8 of 8 attachments');
    expect(backupRunProgress(run({ status: 'partial' })).percent).toBe(100);
  });
});