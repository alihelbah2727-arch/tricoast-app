import { ArrowDownLeft, Ban, CheckCircle2, Clock, Loader2, Send, XCircle } from 'lucide-react';

/**
 * One place where an email status is turned into a label, icon and colour, so the
 * Email Delivery Log and the Communication tab always describe a send the same way.
 */
const STATUS_MAP = {
  pending: { label: 'Pending', Icon: Clock, className: 'text-amber-700 bg-amber-50 border-amber-200' },
  sending: { label: 'Submitting', Icon: Loader2, className: 'text-blue-700 bg-blue-50 border-blue-200' },
  sent: { label: 'Sent', Icon: Send, className: 'text-sky-700 bg-sky-50 border-sky-200' },
  delivered: { label: 'Delivered', Icon: CheckCircle2, className: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  // 'success' is a legacy direct send: the mail provider accepted the message, which is not
  // confirmation of delivery. "Delivered" is reserved for a confirmed delivery event.
  success: { label: 'Sent', Icon: Send, className: 'text-sky-700 bg-sky-50 border-sky-200' },
  cancelled: { label: 'Cancelled', Icon: Ban, className: 'text-slate-700 bg-slate-100 border-slate-200' },
  failed: { label: 'Failed', Icon: XCircle, className: 'text-red-700 bg-red-50 border-red-200' },
};

export default function EmailStatusBadge({ status, direction }) {
  if (direction === 'inbound') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full border text-teal-700 bg-teal-50 border-teal-200">
        <ArrowDownLeft className="w-3 h-3" /> Reply
      </span>
    );
  }

  const meta = STATUS_MAP[status] || STATUS_MAP.success;
  const { Icon } = meta;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full border ${meta.className}`}>
      <Icon className={`w-3 h-3 ${status === 'sending' ? 'animate-spin' : ''}`} />
      {meta.label}
    </span>
  );
}