import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Installer Matching — upload a badge list, review the match report, import.
 *
 * Grounded in src/pages/InstallerMatching.jsx:
 *  - the h1 "Installer Matching" and the "Match installers from Excel to
 *    subcontractors" helper line;
 *  - "Download Template" (a client-side CSV named installers_template.csv);
 *  - the Upload Badge List card ("Click to upload Excel file", ".xlsx" hint) and
 *    its hidden file input;
 *  - uploading stores the file (Core.UploadFile) and immediately calls
 *    matchInstallersToSubcontractors with { file_url };
 *  - the Matching Summary card (Total Rows / Matched Installers / Unmatched /
 *    Warnings), the "Matched Subcontractors (<n>)" card, the "Unmatched
 *    Companies" card and the "Warnings" card;
 *  - "Import <n> Installers" appends the matched installers onto each
 *    subcontractor and is disabled when nothing matched;
 *  - "Download Report" appears only once a report exists, and Cancel returns to
 *    the upload state.
 */

const REPORT = () => ({
  summary: { totalRows: 4, matchedInstallers: 3, unmatchedInstallers: 1, warningsCount: 1 },
  groupedMatches: [
    {
      subcontractorId: 'sub-1',
      subcontractorName: 'Lucky 05',
      installers: [
        { name: 'John Doe', trade: 'General', email: 'john@example.invalid', phone: '416-555-0000', license_expiry: '2027-03-01', notes: 'EntuitiveID: 12345' },
        { name: 'Jane Roe', trade: 'General', email: 'jane@example.invalid', phone: '416-555-0001', license_expiry: '2027-04-01' },
      ],
    },
  ],
  noMatches: [{ companyName: 'Unknown Co', installers: [{ name: 'Sam Doe' }] }],
  warnings: [{ row: 7, reason: 'Missing badge expiry date' }],
});

const EMPTY_REPORT = () => ({
  summary: { totalRows: 1, matchedInstallers: 0, unmatchedInstallers: 1, warningsCount: 0 },
  groupedMatches: [],
  noMatches: [{ companyName: 'Unknown Co', installers: [{ name: 'Sam Doe' }] }],
  warnings: [],
});

const SUBS = () => [{ id: 'sub-1', company_name: 'Lucky 05', installers: [] }];

async function openMatching(page, opts = {}) {
  const app = await mockApp(page, {
    subcontractors: SUBS(),
    installerMatchReport: REPORT(),
    ...opts,
  });
  await app.open('/installer-matching');
  await expect(page.getByRole('heading', { name: 'Installer Matching', level: 1 })).toBeVisible();
  return app;
}

async function uploadBadgeList(page, app) {
  await page.locator('input[type="file"]').setInputFiles({
    name: 'installers.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from('fixture-badge-list'),
  });
  return app.waitForWrite((w) => w.fn === 'matchInstallersToSubcontractors');
}

test.describe('installer matching — upload', () => {
  test('names the tool and what it matches', async ({ page }) => {
    await openMatching(page);
    await expect(page.getByText('Match installers from Excel to subcontractors')).toBeVisible();
  });

  test('offers the badge-list upload and its accepted format', async ({ page }) => {
    await openMatching(page);
    await expect(page.getByText('Upload Badge List')).toBeVisible();
    await expect(page.getByText('Click to upload Excel file')).toBeVisible();
    await expect(page.getByText('Supports .xlsx format')).toBeVisible();
  });

  test('downloads a CSV template to fill in', async ({ page }) => {
    await openMatching(page);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download Template/ }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('installers_template.csv');
  });

  test('no report controls exist before a file is analysed', async ({ page }) => {
    await openMatching(page);
    await expect(page.getByRole('button', { name: /Download Report/ })).toHaveCount(0);
    await expect(page.getByText('Matching Summary')).toHaveCount(0);
  });

  test('uploading a file sends it to the matching function', async ({ page }) => {
    const app = await openMatching(page);
    const call = await uploadBadgeList(page, app);
    expect(String(call.body.file_url)).toContain('fixture-upload');
  });
});

test.describe('installer matching — report', () => {
  test('summarises rows, matches, misses and warnings', async ({ page }) => {
    const app = await openMatching(page);
    await uploadBadgeList(page, app);
    await expect(page.getByText('Matching Summary')).toBeVisible();
    await expect(page.getByText('Total Rows')).toBeVisible();
    await expect(page.getByText('4')).toBeVisible();
    await expect(page.getByText('Matched Installers')).toBeVisible();
    await expect(page.getByText('3')).toBeVisible();
  });

  test('lists each subcontractor with its installers', async ({ page }) => {
    const app = await openMatching(page);
    await uploadBadgeList(page, app);
    await expect(page.getByText('Matched Subcontractors (1)')).toBeVisible();
    await expect(page.getByText('Lucky 05')).toBeVisible();
    await expect(page.getByText('2 installer(s)')).toBeVisible();
    await expect(page.getByText('John Doe, Jane Roe')).toBeVisible();
  });

  test('names the companies with no matching subcontractor', async ({ page }) => {
    const app = await openMatching(page);
    await uploadBadgeList(page, app);
    await expect(page.getByText('Unmatched Companies (1)')).toBeVisible();
    await expect(page.getByText('Unknown Co')).toBeVisible();
    await expect(page.getByText('1 installer(s) - No matching subcontractor found')).toBeVisible();
  });

  test('surfaces the rows that produced warnings', async ({ page }) => {
    const app = await openMatching(page);
    await uploadBadgeList(page, app);
    await expect(page.getByText('Warnings (1)')).toBeVisible();
    await expect(page.getByText('Row 7: Missing badge expiry date')).toBeVisible();
  });

  test('Download Report appears once a report exists', async ({ page }) => {
    const app = await openMatching(page);
    await uploadBadgeList(page, app);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download Report/ }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^installer_matching_report_\d{4}-\d{2}-\d{2}\.csv$/);
  });

  test('Import is labelled with the number of matched installers', async ({ page }) => {
    const app = await openMatching(page);
    await uploadBadgeList(page, app);
    await expect(page.getByRole('button', { name: 'Import 3 Installers' })).toBeEnabled();
  });

  test('import appends the installers onto each subcontractor', async ({ page }) => {
    const app = await openMatching(page);
    await uploadBadgeList(page, app);
    await page.getByRole('button', { name: 'Import 3 Installers' }).click();
    const write = await app.waitForWrite((w) => w.entity === 'Subcontractor' && w.method === 'PUT');
    expect(write.suffix).toBe('sub-1');
    expect(write.body.installers).toHaveLength(2);
    expect(write.body.installers[0].name).toBe('John Doe');
  });

  test('Cancel drops the report and returns to the upload state', async ({ page }) => {
    const app = await openMatching(page);
    await uploadBadgeList(page, app);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByText('Upload Badge List')).toBeVisible();
    await expect(page.getByText('Matching Summary')).toHaveCount(0);
  });

  test('import cannot run when nothing matched', async ({ page }) => {
    const app = await openMatching(page, { installerMatchReport: EMPTY_REPORT() });
    await uploadBadgeList(page, app);
    await expect(page.getByRole('button', { name: 'Import 0 Installers' })).toBeDisabled();
  });
});