import React from 'react';
import { format } from 'date-fns';
import { AlertTriangle, Ban } from 'lucide-react';

const fmtDate = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : format(d, 'MMM d, yyyy');
};

function DetailList({ icon: Icon, tone, title, empty, rows, renderRow }) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <Icon className={`w-4 h-4 ${tone}`} />
        <h4 className="text-sm font-semibold">{title}</h4>
        <span className="text-xs text-muted-foreground">({rows.length})</span>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="divide-y rounded-lg border bg-card">
          {rows.slice(0, 10).map((row, index) => (
            <div key={row.id || index} className="flex items-baseline justify-between gap-3 px-3 py-2 text-sm">
              {renderRow(row)}
            </div>
          ))}
          {rows.length > 10 && (
            <div className="px-3 py-2 text-xs text-muted-foreground">
              +{rows.length - 10} more in the HR Portal
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Reporting → Overview: the expanded detail behind the HR Portal card. Lists the
 * two exceptions the card counts — credentials expiring in the next 30 days and
 * restricted installers — so they can be reviewed without leaving the overview.
 */
export default function HRPortalDetails({ installers = [], credentials = [] }) {
  const today = new Date();
  const in30Days = new Date();
  in30Days.setDate(today.getDate() + 30);

  const expiring = credentials
    .filter((c) => {
      if (!c.expiry_date) return false;
      const exp = new Date(c.expiry_date);
      return exp >= today && exp <= in30Days;
    })
    .sort((a, b) => new Date(a.expiry_date) - new Date(b.expiry_date));

  const restricted = installers.filter((i) => i.is_restricted);

  return (
    <>
      <DetailList
        icon={AlertTriangle}
        tone="text-amber-600"
        title="Credentials expiring in the next 30 days"
        empty="No credentials expire in the next 30 days."
        rows={expiring}
        renderRow={(cred) => (
          <>
            <span className="min-w-0">
              <span className="font-medium">{cred.owner_name || 'Unnamed'}</span>
              <span className="text-muted-foreground">
                {' · '}
                {cred.credential_label || cred.credential_type || 'Credential'}
              </span>
            </span>
            <span className="tabular-nums text-amber-700 shrink-0">{fmtDate(cred.expiry_date)}</span>
          </>
        )}
      />
      <DetailList
        icon={Ban}
        tone="text-red-600"
        title="Restricted installers"
        empty="No installers are restricted."
        rows={restricted}
        renderRow={(installer) => (
          <>
            <span className="min-w-0">
              <span className="font-medium">{installer.name}</span>
              {installer.trade && <span className="text-muted-foreground"> · {installer.trade}</span>}
            </span>
            <span className="text-xs text-red-700 shrink-0 max-w-[50%] text-right">
              {installer.restriction_reason || 'Restricted'}
            </span>
          </>
        )}
      />
    </>
  );
}