import { describe, expect, it } from 'vitest';
import {
  archivedFileKey,
  classifyFileRef,
  collectFileRefs,
  fileRefName,
  filesIndexKey,
  normalizeArchiveState,
  refsKeyFor,
} from '../base44/shared/backupFiles.ts';

// Attachments are only backed up if the pipeline actually finds the references records hold.
// These cover the two storage shapes the app writes and the nesting real records use.
describe('backup file references', () => {
  it('recognises private file_uri values and public file URLs', () => {
    expect(classifyFileRef('mp/private/69ebcaa8425be0da00726f40/709534f75_ClearAll.png')).toBe('private');
    expect(
      classifyFileRef(
        'https://base44.app/api/apps/69ebcaa8425be0da00726f40/files/mp/public/69ebcaa8425be0da00726f40/5f4215d2e9_Scan.pdf'
      )
    ).toBe('public');
  });

  it('ignores ordinary strings, emails and quote numbers', () => {
    expect(classifyFileRef('benny@tricoastrenos.com')).toBe('');
    expect(classifyFileRef('Q260629-1192')).toBe('');
    expect(classifyFileRef('https://example.com/other/path.pdf')).toBe('');
    expect(classifyFileRef('')).toBe('');
  });

  it('strips the storage hash from the stored filename', () => {
    expect(fileRefName('mp/private/app/709534f75_This screen hit an error.png')).toBe(
      'This screen hit an error.png'
    );
    expect(fileRefName('https://base44.app/files/mp/public/app/61e8f1f969_photo_iOS.jpg?x=1')).toBe(
      'photo_iOS.jpg'
    );
  });

  it('collects references nested in arrays and sub-objects, without duplicates', () => {
    const record = {
      id: 'abc',
      customer_email: 'someone@example.com',
      lead_documents: [
        { name: 'a', url: 'https://base44.app/api/apps/1/files/mp/public/1/aaa111_Signed.pdf' },
        { name: 'note', type: 'note', content: 'no file here' },
      ],
      installers: [
        {
          name: 'Installer',
          home_depot_badge_document_url: 'mp/private/1/bbb222_Badge.png',
          documents: [{ url: 'mp/private/1/bbb222_Badge.png' }],
        },
      ],
    };
    const refs = new Map();
    collectFileRefs(record, refs);
    expect(Array.from(refs.keys()).sort()).toEqual([
      'https://base44.app/api/apps/1/files/mp/public/1/aaa111_Signed.pdf',
      'mp/private/1/bbb222_Badge.png',
    ]);
    expect(refs.get('mp/private/1/bbb222_Badge.png').kind).toBe('private');
  });

  it('names archive keys under the run folder and keeps names safe', () => {
    const prefix = 'backups/daily/2026-11-27/run-abc/';
    expect(refsKeyFor(prefix, 'QuoteAttachment', 2)).toBe(
      prefix + 'files/refs/QuoteAttachment/part-0002.json'
    );
    expect(filesIndexKey(prefix)).toBe(prefix + 'files/index.json');
    expect(archivedFileKey(prefix, 0, 'Scan from 2026-11-26 8:13 PM.pdf')).toBe(
      prefix + 'files/objects/000001_Scan_from_2026-11-26_8_13_PM.pdf'
    );
  });

  it('normalizes a missing or unknown archive state to pending', () => {
    expect(normalizeArchiveState(null).status).toBe('pending');
    expect(normalizeArchiveState({ status: 'nonsense' }).status).toBe('pending');
    expect(normalizeArchiveState({ status: 'complete', archived: 4, bytes: 900 }).bytes).toBe(900);
  });
});