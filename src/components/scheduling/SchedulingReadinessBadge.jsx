import React, { useState } from 'react';
import { CheckCircle2, AlertCircle, Clock, RefreshCw, FileSignature, Wrench, Image } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

const CHECK_CONFIG = [
  { key: 'has_signed_contract', label: 'Signed Contract', icon: FileSignature },
  { key: 'has_scope_items',     label: 'Scope Line Items', icon: Wrench },
  { key: 'has_attachments',     label: 'Photos / Drawings', icon: Image },
];

export default function SchedulingReadinessBadge({ quote, onRefreshed }) {
  const [loading, setLoading] = useState(false);

  const isReady = quote.scheduling_ready === true;
  const wasChecked = quote.scheduling_ready !== undefined && quote.scheduling_ready !== null;
  const missingText = quote.scheduling_ready_missing || '';
  const missingItems = missingText ? missingText.split(', ') : [];

  const runCheck = async (e) => {
    e.stopPropagation();
    setLoading(true);
    const res = await base44.functions.invoke('checkSchedulingReadiness', { quote_id: quote.id });
    setLoading(false);
    if (res.data?.is_ready) {
      toast.success('Quote is ready to schedule!');
    } else {
      toast.warning(`Missing: ${res.data?.missing?.join(', ')}`);
    }
    if (onRefreshed) onRefreshed();
  };

  if (!wasChecked) {
    return (
      <button
        onClick={runCheck}
        disabled={loading}
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-dashed border-muted-foreground/40 text-xs text-muted-foreground hover:border-teal-400 hover:text-teal-700 transition-colors"
      >
        {loading
          ? <RefreshCw className="w-3 h-3 animate-spin" />
          : <Clock className="w-3 h-3" />
        }
        Check Readiness
      </button>
    );
  }

  if (isReady) {
    return (
      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 font-medium">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Ready to Schedule
        <button
          onClick={runCheck}
          disabled={loading}
          className="ml-0.5 hover:text-emerald-900 transition-colors"
          title="Re-check"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
    );
  }

  // Not ready — show popover with missing items
  return (
    <div className="relative group">
      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs text-amber-700 font-medium cursor-pointer">
        <AlertCircle className="w-3.5 h-3.5" />
        Not Ready ({missingItems.length} missing)
        <button
          onClick={runCheck}
          disabled={loading}
          className="ml-0.5 hover:text-amber-900 transition-colors"
          title="Re-check"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Hover tooltip with checklist */}
      <div className="absolute bottom-full right-0 mb-2 hidden group-hover:block z-20 w-56 bg-white border border-border rounded-xl shadow-lg p-3">
        <p className="text-xs font-semibold text-foreground mb-2">Scheduling Checklist</p>
        <ul className="space-y-1.5">
          {CHECK_CONFIG.map(({ key, label, icon: Icon }) => {
            const isMissing = missingItems.some(m => label.toLowerCase().includes(m.toLowerCase()) || m.toLowerCase().includes(label.toLowerCase().split(' ')[0]));
            // We can infer pass/fail from the missing list
            const passed = missingItems.length === 0 || !missingText.toLowerCase().includes(label.toLowerCase().split(' ')[0].toLowerCase());
            return (
              <li key={key} className={`flex items-center gap-2 text-xs ${passed ? 'text-emerald-700' : 'text-amber-700'}`}>
                {passed
                  ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  : <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                }
                <Icon className="w-3 h-3 shrink-0 opacity-60" />
                {label}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}