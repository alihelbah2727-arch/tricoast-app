import React from 'react';
import { Mail, Phone, MapPin, UserCheck, Pencil, Trash2, PhoneCall, CalendarClock, GitBranch, CalendarCheck } from 'lucide-react';
import { formatDateDisplay, formatDateWithTime } from '@/lib/dateUtils';

const STATUS_COLORS = {
  New: { bg: '#eff6ff', text: '#1d4ed8', dot: '#3b82f6' },
  'In Progress': { bg: '#fffbeb', text: '#b45309', dot: '#f59e0b' },
  'On Hold': { bg: '#f8fafc', text: '#475569', dot: '#94a3b8' },
  Pending: { bg: '#faf5ff', text: '#7e22ce', dot: '#a855f7' },
  Lost: { bg: '#fef2f2', text: '#b91c1c', dot: '#ef4444' },
  Sold: { bg: '#f0fdf4', text: '#15803d', dot: '#22c55e' },
  'No Opportunity': { bg: '#f8fafc', text: '#475569', dot: '#94a3b8' },
};

function getInitials(name) {
  if (!name) return '?';
  const parts = name.trim().split(' ');
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function LeadCard({ lead, isAdmin, onOpen, onEdit, onDelete, isChild = false }) {
  const statusStyle = STATUS_COLORS[lead.status] || { bg: '#f8fafc', text: '#475569', dot: '#94a3b8' };
  const initials = getInitials(lead.customer_name);

  return (
    <div
      className="relative rounded-2xl cursor-pointer hover:shadow-xl transition-all duration-200 overflow-hidden group"
      style={{
        background: isChild
          ? 'linear-gradient(135deg, #e8ecf8 0%, #eef0f8 40%, #f5f6ff 100%)'
          : 'linear-gradient(135deg, #dde3f0 0%, #eef0f8 40%, #f8f9ff 100%)',
        boxShadow: '0 4px 24px 0 rgba(100,110,160,0.10)',
      }}
      onClick={() => onOpen(lead)}
    >
      <div className="p-4">
        {/* Header row: avatar + name/reno + status + actions */}
        <div className="flex items-start gap-3 mb-3">
          {/* Avatar */}
          <div
            className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 text-white font-bold text-sm"
            style={{ background: 'linear-gradient(135deg, #b0b8d8 0%, #7c84b8 100%)', boxShadow: '0 0 0 2px rgba(255,255,255,0.7)' }}
          >
            {isChild ? <GitBranch className="w-4 h-4" /> : initials}
          </div>

          {/* Name + reno type */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-bold text-sm text-slate-800">{lead.customer_name}</p>
              {/* Status badge */}
              <span
                className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full"
                style={{ background: statusStyle.bg, color: statusStyle.text }}
              >
                <span className="w-1.5 h-1.5 rounded-full inline-block" style={{ background: statusStyle.dot }} />
                {lead.status}
              </span>
            </div>
            {lead.renovation_type && (
              <p className="text-xs text-slate-500 mt-0.5">{lead.renovation_type}</p>
            )}
          </div>

          {/* Action buttons (shown on hover) */}
          <div
            className="flex gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
            onClick={e => e.stopPropagation()}
          >
            <button className="p-1.5 rounded-lg hover:bg-white/60 text-slate-400 hover:text-slate-700 transition-colors" onClick={() => onEdit(lead)}>
              <Pencil className="w-3.5 h-3.5" />
            </button>
            {isAdmin && (
              <button className="p-1.5 rounded-lg hover:bg-white/60 text-slate-400 hover:text-red-500 transition-colors" onClick={() => onDelete(lead.id)}>
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Contact details */}
        <div className="space-y-1 mb-3 ml-14">
          {lead.email && (
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <Mail className="w-3.5 h-3.5 shrink-0 text-blue-500" />
              <span className="truncate">{lead.email}</span>
            </div>
          )}
          {lead.phone && (
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <Phone className="w-3.5 h-3.5 shrink-0 text-green-500" />
              <span>{lead.phone}</span>
            </div>
          )}
          {lead.address && (
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <MapPin className="w-3.5 h-3.5 shrink-0 text-red-500" />
              <span className="truncate">{lead.address}</span>
            </div>
          )}
        </div>

        {/* Site visit badge */}
         {lead.site_visit_date && (
           <div className="ml-14 mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
             <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
             Site Visit: {formatDateDisplay(lead.site_visit_date)}
             {lead.quote_created_from_site_visit && (
               <span className="ml-1 bg-emerald-600 text-white text-[10px] px-1.5 py-0.5 rounded-full leading-none">Quote Created</span>
             )}
           </div>
         )}

        {/* Footer: store + assigned rep */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 ml-14">
          <div className="text-xs text-slate-400">
            {lead.store_number && <span>Store {lead.store_number}</span>}
          </div>
          {lead.assigned_to_name && (
            <div className="flex items-center gap-1 text-xs font-medium text-slate-600 bg-white/60 px-2 py-0.5 rounded-full">
              <UserCheck className="w-3 h-3 text-slate-400" />
              {lead.assigned_to_name}
            </div>
          )}
        </div>

        {/* Quick action buttons */}
        <div className="mt-3 flex gap-2" onClick={e => e.stopPropagation()}>
          <button
            className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-xl text-xs font-medium text-slate-600 bg-white/50 hover:bg-white/80 border border-white/70 transition-all"
            onClick={() => onOpen(lead)}
          >
            <PhoneCall className="w-3.5 h-3.5" /> Log Call
          </button>
          <button
            className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-xl text-xs font-medium text-slate-600 bg-white/50 hover:bg-white/80 border border-white/70 transition-all"
            onClick={() => onOpen(lead)}
          >
            <CalendarClock className="w-3.5 h-3.5" /> Follow-up
          </button>
          {lead.email && (
            <button
              className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-xl text-xs font-medium text-slate-600 bg-white/50 hover:bg-white/80 border border-white/70 transition-all"
              onClick={() => onOpen(lead)}
            >
              <Mail className="w-3.5 h-3.5" /> Email
            </button>
          )}
        </div>

        {/* Notes */}
        {lead.notes && (
          <p className="text-xs text-slate-400 mt-2 italic line-clamp-2 ml-14">{lead.notes}</p>
        )}

        {/* Conversation timeline */}
        {lead.conversation && lead.conversation.length > 0 && (
          <div className="mt-3 pt-2 border-t border-slate-200/60 space-y-2">
            <p className="text-xs font-medium text-slate-500">Conversation ({lead.conversation.length})</p>
            <div className="space-y-1.5 max-h-28 overflow-y-auto">
              {lead.conversation.map((msg, i) => (
                <div key={i} className={`text-xs p-2 rounded-lg border-l-2 ${
                  msg.sender_role === 'client' ? 'bg-blue-50/60 border-blue-300' : 'bg-amber-50/60 border-amber-300'
                }`}>
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                     <p className="font-semibold text-slate-700">{msg.sender}</p>
                     {msg.timestamp && (
                       <p className="text-slate-400 text-[11px]">{formatDateWithTime(msg.timestamp)}</p>
                     )}
                   </div>
                  <p className="text-slate-500 line-clamp-2">{msg.content}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}