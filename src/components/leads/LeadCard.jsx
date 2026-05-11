import React from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Mail, Phone, MapPin, UserCheck, Pencil, Trash2, PhoneCall, CalendarClock, GitBranch, CalendarCheck } from 'lucide-react';
import { format } from 'date-fns';

const STATUS_COLORS = {
  New: 'bg-blue-50 text-blue-700',
  'In Progress': 'bg-amber-50 text-amber-700',
  'On Hold': 'bg-slate-100 text-slate-700',
  Pending: 'bg-purple-50 text-purple-700',
  Lost: 'bg-red-50 text-red-700',
  Sold: 'bg-emerald-50 text-emerald-700',
  'No Opportunity': 'bg-slate-100 text-slate-700',
};

export default function LeadCard({ lead, isAdmin, onOpen, onEdit, onDelete, isChild = false }) {
  return (
    <Card
      className={`p-5 hover:shadow-md transition-shadow cursor-pointer ${isChild ? 'bg-muted/20' : ''}`}
      onClick={() => onOpen(lead)}
    >
      <div className="flex items-start justify-between mb-3">
        <div>
          <div className="flex items-center gap-1.5">
            {isChild && <GitBranch className="w-3.5 h-3.5 text-primary/50 shrink-0" />}
            <p className="font-semibold text-sm">{lead.customer_name}</p>
          </div>
          {lead.renovation_type && (
            <p className="text-xs text-muted-foreground">{lead.renovation_type}</p>
          )}
        </div>
        <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[lead.status] || 'bg-muted text-muted-foreground'}`}>
            {lead.status}
          </span>
          {isAdmin && (
            <>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEdit(lead)}>
                <Pencil className="w-3 h-3" />
              </Button>
              <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => onDelete(lead.id)}>
                <Trash2 className="w-3 h-3" />
              </Button>
            </>
          )}
          {!isAdmin && (
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEdit(lead)}>
              <Pencil className="w-3 h-3" />
            </Button>
          )}
        </div>
      </div>

      <div className="space-y-1.5 text-sm text-muted-foreground mb-3">
        {lead.email && (
          <div className="flex items-center gap-2">
            <Mail className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{lead.email}</span>
          </div>
        )}
        {lead.phone && (
          <div className="flex items-center gap-2">
            <Phone className="w-3.5 h-3.5 shrink-0" />
            <span>{lead.phone}</span>
          </div>
        )}
        {lead.address && (
          <div className="flex items-center gap-2">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{lead.address}</span>
          </div>
        )}
      </div>

      {lead.site_visit_date && (
        <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg mb-2">
          <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
          Site Visit: {format(new Date(lead.site_visit_date + 'T00:00:00'), 'MMM d, yyyy')}
          {lead.quote_created_from_site_visit && (
            <span className="ml-1 bg-emerald-600 text-white text-[10px] px-1.5 py-0.5 rounded-full leading-none">Quote Created</span>
          )}
        </div>
      )}

      <div className="border-t pt-2 flex items-center justify-between">
        <div className="text-xs text-muted-foreground">
          {lead.store_name && <span>Store: {lead.store_number}</span>}
        </div>
        {lead.assigned_to_name && (
          <div className="flex items-center gap-1 text-xs font-medium text-secondary bg-secondary/10 px-2 py-0.5 rounded-full">
            <UserCheck className="w-3 h-3" />
            {lead.assigned_to_name}
          </div>
        )}
      </div>

      {/* Quick action buttons */}
      <div className="mt-3 flex gap-2" onClick={e => e.stopPropagation()}>
        <Button variant="outline" size="sm" className="flex-1 h-8 text-xs gap-1.5" onClick={() => onOpen(lead)}>
          <PhoneCall className="w-3.5 h-3.5" /> Log Call
        </Button>
        <Button variant="outline" size="sm" className="flex-1 h-8 text-xs gap-1.5" onClick={() => onOpen(lead)}>
          <CalendarClock className="w-3.5 h-3.5" /> Follow-up
        </Button>
        {lead.email && (
          <Button variant="outline" size="sm" className="flex-1 h-8 text-xs gap-1.5" onClick={() => onOpen(lead)}>
            <Mail className="w-3.5 h-3.5" /> Email
          </Button>
        )}
      </div>

      {lead.notes && (
        <p className="text-xs text-muted-foreground mt-2 italic line-clamp-2">{lead.notes}</p>
      )}

      {lead.conversation && lead.conversation.length > 0 && (
        <div className="mt-3 pt-2 border-t space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Conversation Timeline ({lead.conversation.length})</p>
          <div className="space-y-2 max-h-32 overflow-y-auto">
            {lead.conversation.map((msg, i) => (
              <div key={i} className={`text-xs p-2 rounded border-l-2 ${
                msg.sender_role === 'client' ? 'bg-blue-50/50 border-blue-200' : 'bg-amber-50/50 border-amber-200'
              }`}>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="font-medium text-foreground">{msg.sender}</p>
                  {msg.timestamp && (
                    <p className="text-xs text-muted-foreground">
                      {new Date(msg.timestamp).toLocaleDateString()}
                    </p>
                  )}
                </div>
                <p className="text-muted-foreground line-clamp-2">{msg.content}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}