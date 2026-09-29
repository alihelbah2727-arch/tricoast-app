import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Paperclip, FileText, ExternalLink, ImageIcon, PenLine, Package, Loader2 } from 'lucide-react';

function fmt(d) {
  if (!d) return null;
  try { return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); }
  catch { return d; }
}

const QUOTE_TYPE_META = {
  Drawing: { label: 'Drawing', icon: PenLine, color: 'text-blue-700 bg-blue-50' },
  Photo: { label: 'Photo', icon: ImageIcon, color: 'text-emerald-700 bg-emerald-50' },
  Material: { label: 'Material', icon: Package, color: 'text-amber-700 bg-amber-50' },
  'Home Depot Orders': { label: 'HD Order', icon: FileText, color: 'text-slate-700 bg-slate-100' },
  Visualizer: { label: 'Visualizer', icon: FileText, color: 'text-slate-700 bg-slate-100' },
  Other: { label: 'Other', icon: FileText, color: 'text-slate-700 bg-slate-100' },
};

function AttachmentRow({ name, url, date, typeKey }) {
  const meta = QUOTE_TYPE_META[typeKey] || QUOTE_TYPE_META.Other;
  const Icon = meta.icon;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      title={name || 'attachment'}
      className="flex items-center gap-1.5 text-[11px] py-1 px-1.5 rounded hover:bg-muted/50 group"
    >
      <Icon className="w-3.5 h-3.5 text-primary shrink-0" />
      <span className="truncate flex-1">{name || 'attachment'}</span>
      <span className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-medium shrink-0 ${meta.color}`}>
        <Icon className="w-2.5 h-2.5" />{meta.label}
      </span>
      {date && <span className="text-[10px] text-muted-foreground shrink-0">{fmt(date)}</span>}
      <ExternalLink className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100 shrink-0" />
    </a>
  );
}

export default function JobAttachmentsPanel({ orders, quoteId }) {
  const { data: quoteAttachments = [], isLoading } = useQuery({
    queryKey: ['job-attachments', quoteId],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });

  const hdAttachments = (orders || []).flatMap(o => (o.hd_order_attachments || []).map(a => ({ ...a, order_number: o.order_number })));

  const total = quoteAttachments.length + hdAttachments.length;

  return (
    <div className="border border-border rounded-lg p-2.5 bg-card">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
        <Paperclip className="w-3.5 h-3.5" /> Attachments ({total})
      </div>
      {isLoading ? (
        <div className="flex justify-center py-2">
          <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
        </div>
      ) : total === 0 ? (
        <p className="text-[11px] text-muted-foreground py-2 text-center">No attachments for this job.</p>
      ) : (
        <div className="space-y-2">
          {quoteAttachments.length > 0 && (
            <div>
              <div className="text-[10px] font-medium text-muted-foreground mb-1">Job Files</div>
              <div className="space-y-1">
                {quoteAttachments.map(a => (
                  <AttachmentRow
                    key={a.id}
                    name={a.file_name}
                    url={a.file_url}
                    date={a.created_date}
                    typeKey={a.attachment_type}
                  />
                ))}
              </div>
            </div>
          )}
          {hdAttachments.length > 0 && (
            <div>
              <div className="text-[10px] font-medium text-muted-foreground mb-1">HD Order Documents</div>
              <div className="space-y-1">
                {hdAttachments.map((a, i) => (
                  <AttachmentRow
                    key={i}
                    name={a.name}
                    url={a.url}
                    date={a.uploaded_at}
                    typeKey="Home Depot Orders"
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}