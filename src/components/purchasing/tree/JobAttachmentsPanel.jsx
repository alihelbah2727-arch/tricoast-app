import React from 'react';
import { Paperclip, FileText, ExternalLink } from 'lucide-react';

function fmt(d) {
  if (!d) return null;
  try { return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); }
  catch { return d; }
}

export default function JobAttachmentsPanel({ orders }) {
  const all = (orders || []).flatMap(o => (o.hd_order_attachments || []).map(a => ({ ...a, order_number: o.order_number })));
  if (all.length === 0) return null;
  const bySection = { finished: [], rough: [] };
  all.forEach(a => { (bySection[a.section] = bySection[a.section] || []).push(a); });

  return (
    <div className="border border-border rounded-lg p-2.5 bg-card">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
        <Paperclip className="w-3.5 h-3.5" /> HD Order Attachments ({all.length})
      </div>
      <div className="space-y-2">
        {['finished', 'rough'].filter(s => bySection[s].length).map(section => (
          <div key={section}>
            <div className="text-[10px] font-medium text-muted-foreground capitalize mb-1">{section}</div>
            <div className="space-y-1">
              {bySection[section].map((a, i) => (
                <a
                  key={i}
                  href={a.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 text-[11px] py-1 px-1.5 rounded hover:bg-muted/50 group"
                >
                  <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="truncate flex-1">{a.name || 'attachment'}</span>
                  {a.uploaded_at && <span className="text-[10px] text-muted-foreground shrink-0">{fmt(a.uploaded_at)}</span>}
                  <ExternalLink className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100 shrink-0" />
                </a>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}