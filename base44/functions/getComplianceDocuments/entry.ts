import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

// Company-wide compliance certificates (WSIB / WorkSafeBC / WCB / CNESST) shown
// as a quick view on the Scheduling Hub. Read through the service role so
// scheduling users can see these certificates without gaining access to the rest
// of the HR document repository (personal tax forms, IDs, contracts). Only
// company-wide files are returned — never an employee's own document.
const COMPLIANCE_CATEGORY = 'WSIB / WorkSafeBC / WCB / CNESST';

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const rows = await base44.asServiceRole.entities.HRDocument.filter(
      { category: COMPLIANCE_CATEGORY },
      '-created_date',
      100
    );

    const documents = (rows || [])
      .filter((d: any) => !d.employee_id)
      .map((d: any) => ({
        id: d.id,
        file_name: d.file_name || 'Compliance certificate',
        file_url: d.file_url || '',
        file_type: d.file_type || '',
        file_size: d.file_size || 0,
        uploaded_date: d.uploaded_date || '',
        notes: d.notes || '',
      }))
      .filter((d: any) => d.file_url);

    return Response.json({ documents });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}