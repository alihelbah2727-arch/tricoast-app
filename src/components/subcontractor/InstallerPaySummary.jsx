import React from 'react';

const money = (val) => {
  const n = Number(val || 0);
  const body = Math.abs(n).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (n < 0 ? '-$' : '$') + body;
};

/**
 * The subcontractor's Labour money at a glance: what the trade is worth, what
 * the installers are paid out of it, and what is left for the company.
 */
export default function InstallerPaySummary({ labourTotal, installerPay }) {
  const balance = Number(labourTotal || 0) - Number(installerPay || 0);

  return (
    <div className="rounded-lg border border-border/60 bg-white p-3 space-y-1.5">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>Labour total</span>
        <span className="tabular-nums">{money(labourTotal)}</span>
      </div>
      <div className="flex items-center justify-between text-xs text-amber-800">
        <span>Installer pay</span>
        <span className="tabular-nums">-{money(installerPay)}</span>
      </div>
      <div className="flex items-center justify-between border-t pt-1.5 text-sm font-bold text-foreground">
        <span>Your balance</span>
        <span className={`tabular-nums ${balance < 0 ? 'text-destructive' : ''}`}>{money(balance)}</span>
      </div>
    </div>
  );
}