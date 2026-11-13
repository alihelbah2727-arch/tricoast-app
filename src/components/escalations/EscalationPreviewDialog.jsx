import React from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { AlertTriangle, MapPin, ExternalLink } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

const PRIORITY_COLORS = {
  Critical: 'bg-red-100 text-red-700',
  High: 'bg-orange-100 text-orange-700',
  Medium: 'bg-amber-100 text-amber-700',
  Low: 'bg-slate-100 text-slate-600',
};

const STATUS_COLORS = {
  Open: 'bg-red-100 text-red-700',
  'In Progress': 'bg-amber-100 text-amber-700',
  Resolved: 'bg-emerald-100 text-emerald-700',
  Closed: 'bg-slate-100 text-slate-600',
};

function Field({ label, value }) {
  if (!value) return null;
  return (
    <div>
      <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1">{label}</p>
      <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{value}</p>
    </div>
  );
}

/**
 * Read-only preview of one escalation, opened from a job's details panel.
 * Shows everything captured on the record and links through to the Escalations hub.
 */
export default function EscalationPreviewDialog({ escalation, open, onOpenChange }) {
  const navigate = useNavigate();
  const e = escalation;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        {e && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-start gap-2 pr-6">
                <AlertTriangle className="w-4 h-4 text-orange-600 mt-0.5 shrink-0" />
                <span className="text-base">{e.title}</span>
              </DialogTitle>
            </DialogHeader>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${PRIORITY_COLORS[e.priority] || 'bg-muted text-muted-foreground'}`}>{e.priority || 'Medium'}</span>
              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS_COLORS[e.status] || 'bg-muted text-muted-foreground'}`}>{e.status || 'Open'}</span>
              {e.validity && (
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${e.validity === 'Valid' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{e.validity}</span>
              )}
              {e.quote_number && <span className="text-xs font-mono text-primary">#{e.quote_number}</span>}
            </div>

            <div className="space-y-4">
              {e.customer_name && (
                <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
                  <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-primary" />
                  <span className="font-medium text-foreground">{e.customer_name}</span>
                </div>
              )}

              <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
                {e.date_raised && <span>Raised: {format(new Date(e.date_raised), 'MMM d, yyyy')}</span>}
                {e.resolved_date && <span>Resolved: {format(new Date(e.resolved_date), 'MMM d, yyyy')}</span>}
                {e.date_resolved && <span>Date resolved: {format(new Date(e.date_resolved), 'MMM d, yyyy')}</span>}
                {e.assigned_to && <span>Assigned: {e.assigned_to}</span>}
              </div>

              <Field label="Issue" value={e.description} />
              <Field label="Investigation" value={e.investigation} />
              <Field label="Escalation Notes" value={e.escalation_notes} />
              <Field label="Resolution" value={e.resolution} />

              {e.resolution_notes && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                  <p className="text-xs font-semibold text-emerald-700 mb-1">Resolution Notes</p>
                  <p className="text-xs text-emerald-700 whitespace-pre-wrap">{e.resolution_notes}</p>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => { onOpenChange?.(false); navigate('/escalations'); }}
              >
                <ExternalLink className="w-3.5 h-3.5" /> Open Escalations
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}