import React, { useState } from 'react';
import { Mail, Phone, MapPin, UserCheck, Pencil, Trash2, PhoneCall, CalendarClock, GitBranch, CalendarCheck, Send, CalendarPlus, HardHat, History, ChevronDown, ChevronUp } from 'lucide-react';
import { formatDateDisplay, formatDateWithTime } from '@/lib/dateUtils';
import { format } from 'date-fns';

const STATUS_COLORS = {
  New: { bg: '#eff6ff', text: '#1d4ed8', dot: '#3b82f6' },
  'In Progress': { bg: '#fffbeb', text: '#b45309', dot: '#f59e0b' },
  'On Hold': { bg: '#f8fafc', text: '#475569', dot: '#94a3b8' },
  Pending: { bg: '#faf5ff', text: '#7e22ce', dot: '#a855f7' },
  Lost: { bg: '#fef2f2', text: '#b91c1c', dot: '#ef4444' },
  Sold: { bg: '#f0fdf4', text: '#15803d', dot: '#22c55e' },
  'No Opportunity': { bg: '#f8fafc', text: '#475569', dot: '#94a3b8' },
};

const ACTION_LABELS = {
  quote_created: 'Quote created',
  quote_updated: 'Quote updated',
  status_changed: 'Status changed',
  materials_updated: 'Materials updated',
  services_updated: 'Services updated',
  custom_item_pending: 'Custom item pending',
  custom_item_approved: 'Custom item approved',
  custom_item_rejected: 'Custom item rejected',
  materials_complete: 'Materials complete',
};

function getInitials(name) {
  if (!name) return '?';
  const parts = name.trim().split(' ');
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function LeadCard({ lead, isAdmin, onOpen, onEdit, onDelete, isChild = false, quotes = [], activityLogs = [], childLeads = [] }) {
  const [showActivity, setShowActivity] = useState(false);
  const [showChildren, setShowChildren] = useState(true);
  const statusStyle = STATUS_COLORS[lead.status] || { bg: '#f8fafc', text: '#475569', dot: '#94a3b8' };
  const initials = getInitials(lead.customer_name);

  // Derive quote-related info
  const sentQuote = quotes.find(q => ['Sent', 'Sold', 'Sold Paid in Full'].includes(q.status));
  const quoteSentDate = sentQuote?.updated_date || sentQuote?.quote_date;

  // Lead received date
  const leadReceivedDate = lead.date_lead_captured || lead.created_date;

  // Contractors assigned across all quotes (unique names)
  const contractors = [...new Set(
    quotes.flatMap(q => [q.assigned_contractor_name].filter(Boolean))
  )];
  // Also pull from service line items via quote data if available
  const contractorDisplay = contractors.length > 0 ? contractors.join(', ') : null;

  const recentLogs = activityLogs.slice(0, 5);

  return (
    <div
      className="relative rounded-xl cursor-pointer hover:shadow-lg transition-all duration-200 overflow-hidden group"
      style={{
        background: isChild
          ? 'linear-gradient(135deg, #e8ecf8 0%, #eef0f8 40%, #f5f6ff 100%)'
          : 'linear-gradient(135deg, #dde3f0 0%, #eef0f8 40%, #f8f9ff 100%)',
        boxShadow: '0 2px 12px 0 rgba(100,110,160,0.08)',
      }}
      onClick={() => onOpen(lead)}
    >
      <div className="p-3">
        {/* Header row: avatar + name/reno + status + actions */}
        <div className="flex items-start gap-2 mb-2">
          {/* Avatar */}
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-white font-bold text-[10px]"
            style={{ background: 'linear-gradient(135deg, #b0b8d8 0%, #7c84b8 100%)', boxShadow: '0 0 0 2px rgba(255,255,255,0.7)' }}
          >
            {isChild ? <GitBranch className="w-3.5 h-3.5" /> : initials}
          </div>

          {/* Name + reno type */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {lead.lead_number && (
                <span className="text-[10px] font-mono font-semibold text-primary bg-primary/10 px-1.5 py-0.5 rounded">#{lead.lead_number}</span>
              )}
              <p className="font-semibold text-[13px] text-slate-800 truncate">{lead.customer_name}</p>
              {/* Status badge */}
              <span
                className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full"
                style={{ background: statusStyle.bg, color: statusStyle.text }}
              >
                <span className="w-1 h-1 rounded-full inline-block" style={{ background: statusStyle.dot }} />
                {lead.status}
              </span>
            </div>
            {lead.renovation_type && (
              <p className="text-[10px] text-slate-500 mt-0.5 truncate">{lead.renovation_type}</p>
            )}
          </div>

          {/* Action buttons (shown on hover) */}
          <div
            className="flex gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
            onClick={e => e.stopPropagation()}
          >
            <button className="p-1 rounded-lg hover:bg-white/60 text-slate-400 hover:text-slate-700 transition-colors" onClick={() => onEdit(lead)}>
              <Pencil className="w-3 h-3" />
            </button>
            {isAdmin && (
              <button className="p-1 rounded-lg hover:bg-white/60 text-slate-400 hover:text-red-500 transition-colors" onClick={() => onDelete(lead.id)}>
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Contact details */}
        <div className="space-y-0.5 mb-2 ml-10">
          {lead.email && (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
              <Mail className="w-3 h-3 shrink-0 text-blue-500" />
              <span className="truncate">{lead.email}</span>
            </div>
          )}
          {lead.phone && (
            <a href={`tel:${lead.phone.replace(/\D/g, '')}`} className="flex items-center gap-1.5 text-[11px] text-slate-600 hover:text-blue-600 hover:underline">
              <Phone className="w-3 h-3 shrink-0 text-green-500" />
              <span className="truncate">{lead.phone}</span>
            </a>
          )}
          {lead.address && (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
              <MapPin className="w-3 h-3 shrink-0 text-red-500" />
              <span className="truncate">{lead.address}</span>
            </div>
          )}
        </div>

        {/* Date & contractor info row */}
        <div className="ml-10 mb-2 flex flex-wrap gap-1.5">
          {leadReceivedDate && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
              <CalendarPlus className="w-3 h-3 shrink-0 text-slate-500" />
              Received: {formatDateDisplay(leadReceivedDate)}
            </span>
          )}
          {quoteSentDate && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
              <Send className="w-3 h-3 shrink-0" />
              Sent: {formatDateDisplay(quoteSentDate)}
            </span>
          )}
          {contractorDisplay && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-orange-700 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-md">
              <HardHat className="w-3 h-3 shrink-0" />
              <span className="truncate max-w-[120px]">{contractorDisplay}</span>
            </span>
          )}
        </div>

        {/* Site visit badge */}
        {lead.site_visit_date && (
          <div className="ml-10 mb-2 inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
            <CalendarCheck className="w-3 h-3 shrink-0" />
            {formatDateDisplay(lead.site_visit_date)}
            {lead.quote_created_from_site_visit && (
              <span className="ml-0.5 bg-emerald-600 text-white text-[9px] px-1 py-0.5 rounded-full leading-none">Quote</span>
            )}
          </div>
        )}

        {/* Footer: store + assigned rep */}
        <div className="flex items-center justify-between pt-1.5 border-t border-slate-200/60 ml-10">
          <div className="text-[10px] text-slate-400">
            {lead.store_number && <span>Store {lead.store_number}</span>}
          </div>
          {lead.assigned_to_name && (
            <div className="flex items-center gap-1 text-[10px] font-medium text-slate-600 bg-white/60 px-1.5 py-0.5 rounded-full">
              <UserCheck className="w-2.5 h-2.5 text-slate-400" />
              <span className="truncate max-w-[120px]">{lead.assigned_to_name}</span>
            </div>
          )}
        </div>

        {/* Quick action buttons */}
        <div className="mt-2 flex gap-1.5" onClick={e => e.stopPropagation()}>
          {lead.phone && (
            <a
              href={`tel:${lead.phone.replace(/\D/g, '')}`}
              className="flex-1 flex items-center justify-center gap-1 h-6 rounded-lg text-[10px] font-medium text-slate-600 bg-white/50 hover:bg-white/80 border border-white/70 transition-all"
            >
              <PhoneCall className="w-3 h-3" /> Call
            </a>
          )}
          <button
            className="flex-1 flex items-center justify-center gap-1 h-6 rounded-lg text-[10px] font-medium text-slate-600 bg-white/50 hover:bg-white/80 border border-white/70 transition-all"
            onClick={() => onOpen(lead)}
          >
            <CalendarClock className="w-3 h-3" /> Follow-up
          </button>
          {lead.email && (
            <button
              className="flex-1 flex items-center justify-center gap-1 h-6 rounded-lg text-[10px] font-medium text-slate-600 bg-white/50 hover:bg-white/80 border border-white/70 transition-all"
              onClick={() => onOpen(lead)}
            >
              <Mail className="w-3 h-3" /> Email
            </button>
          )}
        </div>

        {/* Notes */}
        {lead.notes && (
          <p className="text-[10px] text-slate-400 mt-1.5 italic line-clamp-2 ml-10">{lead.notes}</p>
        )}

        {/* Activity Log Toggle */}
        {recentLogs.length > 0 && (
          <div className="mt-2 pt-1.5 border-t border-slate-200/60" onClick={e => e.stopPropagation()}>
            <button
              className="flex items-center gap-1 text-[10px] font-medium text-slate-500 hover:text-slate-700 transition-colors w-full"
              onClick={() => setShowActivity(a => !a)}
            >
              <History className="w-3 h-3" />
              Quote Activity ({recentLogs.length})
              {showActivity ? <ChevronUp className="w-3 h-3 ml-auto" /> : <ChevronDown className="w-3 h-3 ml-auto" />}
            </button>
            {showActivity && (
              <div className="mt-1 space-y-1 max-h-32 overflow-y-auto">
                {recentLogs.map((log, i) => (
                  <div key={i} className="flex items-start gap-1.5 text-[10px] p-1.5 rounded bg-white/50 border border-slate-200/60">
                    <span className="shrink-0 w-1.5 h-1.5 rounded-full bg-primary/50 mt-1" />
                    <div className="min-w-0">
                      <span className="font-medium text-slate-700">{ACTION_LABELS[log.action] || log.action}</span>
                      {log.description && <p className="text-slate-500 truncate">{log.description}</p>}
                      {log.created_date && <p className="text-slate-400">{formatDateWithTime(log.created_date)}</p>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Conversation timeline */}
        {lead.conversation && lead.conversation.length > 0 && (
          <div className="mt-2 pt-1.5 border-t border-slate-200/60 space-y-1">
            <p className="text-[10px] font-medium text-slate-500">Conversation ({lead.conversation.length})</p>
            <div className="space-y-0.5 max-h-20 overflow-y-auto">
              {lead.conversation.map((msg, i) => (
                <div key={i} className={`text-[10px] p-1.5 rounded border-l-2 ${
                  msg.sender_role === 'client' ? 'bg-blue-50/60 border-blue-300' : 'bg-amber-50/60 border-amber-300'
                }`}>
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                     <p className="font-semibold text-slate-700 text-[10px]">{msg.sender}</p>
                     {msg.timestamp && (
                       <p className="text-slate-400 text-[9px]">{formatDateWithTime(msg.timestamp)}</p>
                     )}
                   </div>
                  <p className="text-slate-500 line-clamp-2 text-[10px]">{msg.content}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Child leads */}
        {childLeads.length > 0 && (
          <div className="mt-2 pt-1.5 border-t border-slate-200/60" onClick={e => e.stopPropagation()}>
            <button
              className="flex items-center gap-1 text-[10px] font-medium text-slate-500 hover:text-slate-700 transition-colors w-full mb-1.5"
              onClick={() => setShowChildren(c => !c)}
            >
              <GitBranch className="w-3 h-3" />
              Related Jobs ({childLeads.length})
              {showChildren ? <ChevronUp className="w-3 h-3 ml-auto" /> : <ChevronDown className="w-3 h-3 ml-auto" />}
            </button>
            {showChildren && (
              <div className="space-y-1.5">
                {childLeads.map(child => {
                  const childStatus = STATUS_COLORS[child.status] || { bg: '#f8fafc', text: '#475569', dot: '#94a3b8' };
                  return (
                    <div
                      key={child.id}
                      className="flex items-center gap-2 p-2 rounded-lg cursor-pointer hover:bg-white/60 transition-colors border border-slate-200/60 bg-white/30"
                      onClick={() => onOpen(child)}
                    >
                      <div className="w-5 h-5 rounded-full flex items-center justify-center shrink-0" style={{ background: 'linear-gradient(135deg, #b0b8d8 0%, #7c84b8 100%)' }}>
                        <GitBranch className="w-2.5 h-2.5 text-white" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[10px] font-semibold text-slate-700 truncate">{child.renovation_type || child.customer_name}</p>
                        {child.address && <p className="text-[9px] text-slate-400 truncate">{child.address}</p>}
                      </div>
                      <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold px-1.5 py-0.5 rounded-full shrink-0" style={{ background: childStatus.bg, color: childStatus.text }}>
                        <span className="w-1 h-1 rounded-full inline-block" style={{ background: childStatus.dot }} />
                        {child.status}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}