import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Mail, Loader2, ChevronDown, CheckCircle2, Circle } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

function getStartDate(quote) {
  const dates = quote.trade_start_dates || {};
  const allDates = Object.values(dates).filter(v => v).map(v => {
    if (typeof v === 'object' && v.date) return v.date;
    return v;
  }).sort();
  return allDates[0] || null;
}

function formatDate(dateStr) {
  if (!dateStr) return 'TBD';
  try {
    return format(new Date(dateStr + 'T12:00:00'), 'MMMM d, yyyy');
  } catch {
    return dateStr;
  }
}

export default function SchedulingEmailActions({ quote, compact = false }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [sending, setSending] = useState(null);

  const startDate = getStartDate(quote);
  const startDateStr = formatDate(startDate);
  const customerEmail = quote.customer_email;
  const customerName = quote.customer_name;
  const quoteNumber = quote.quote_number;
  const repName = quote.sales_rep_name || 'your sales representative';
  const repEmail = quote.sales_rep_email;
  const renovationType = quote.renovation_type || 'your renovation';

  const tentativeDone = !!quote.called_tentative_start;
  const confirmedDone = !!quote.called_confirmed_start;

  const toggleCallAction = async (key, field, currentValue, label) => {
    setSending(key);
    try {
      await base44.entities.Quote.update(quote.id, { [field]: !currentValue });
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      toast.success(currentValue ? `${label} unmarked` : `${label} marked as done`);
    } catch (err) {
      toast.error('Failed to update: ' + (err?.message || 'Unknown error'));
    } finally {
      setSending(null);
    }
  };

  const sendEmail = async (key, { to, subject, body }) => {
    if (!to) {
      toast.error('No recipient email address on file.');
      return;
    }
    setSending(key);
    try {
      await base44.integrations.Core.SendEmail({ to, subject, body });
      toast.success('Email sent successfully');
    } catch (err) {
      toast.error('Failed to send email: ' + (err?.message || 'Unknown error'));
    } finally {
      setSending(null);
    }
  };

  const actions = [
    {
      key: 'tentative',
      label: 'Contacted Customer — Tentative Start Date',
      isCall: true,
      done: tentativeDone,
      send: () => toggleCallAction('tentative', 'called_tentative_start', tentativeDone, 'Tentative call'),
    },
    {
      key: 'confirmed',
      label: 'Contacted Customer — Confirmed Start Date',
      isCall: true,
      done: confirmedDone,
      send: () => toggleCallAction('confirmed', 'called_confirmed_start', confirmedDone, 'Confirmed call'),
    },
    {
      key: 'confirmation',
      label: 'Send Confirmation Email',
      icon: Mail,
      disabled: !customerEmail,
      tooltip: !customerEmail ? 'No customer email on file' : null,
      send: () => sendEmail('confirmation', {
        to: customerEmail,
        subject: `Project Confirmation — ${renovationType} (${quoteNumber})`,
        body: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
<h2 style="color:#333;">Hello ${customerName},</h2>
<p>This email confirms that your <strong>${renovationType}</strong> project is scheduled and ready to proceed.</p>
<table style="width:100%;border-collapse:collapse;margin:16px 0;">
  <tr><td style="padding:8px;border:1px solid #eee;color:#666;">Quote Number</td><td style="padding:8px;border:1px solid #eee;font-weight:bold;">${quoteNumber}</td></tr>
  <tr><td style="padding:8px;border:1px solid #eee;color:#666;">Project Type</td><td style="padding:8px;border:1px solid #eee;">${renovationType}</td></tr>
  <tr><td style="padding:8px;border:1px solid #eee;color:#666;">Start Date</td><td style="padding:8px;border:1px solid #eee;font-weight:bold;color:#e05c20;">${startDateStr}</td></tr>
  ${repName ? `<tr><td style="padding:8px;border:1px solid #eee;color:#666;">Sales Rep</td><td style="padding:8px;border:1px solid #eee;">${repName}</td></tr>` : ''}
</table>
<p>Please keep this email for your records. If you have any questions or concerns, feel free to reply to this email or contact your sales representative.</p>
<br/>
<p style="color:#666;">Best regards,<br/>${user?.full_name || 'The Scheduling Team'}<br/>Tri Coast Renovations</p>
</div>`,
      }),
    },
    {
      key: 'ism',
      label: 'Send Email to ISM',
      icon: Mail,
      disabled: !repEmail,
      tooltip: !repEmail ? 'No sales rep email on file' : null,
      send: () => sendEmail('ism', {
        to: repEmail,
        subject: `Job Scheduled — ${customerName} (${quoteNumber})`,
        body: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
<h2 style="color:#333;">Job Scheduled — Action Required</h2>
<p>Hello ${repName},</p>
<p>This is to inform you that the following job has been scheduled by the operations team.</p>
<table style="width:100%;border-collapse:collapse;margin:16px 0;">
  <tr><td style="padding:8px;border:1px solid #eee;color:#666;">Customer</td><td style="padding:8px;border:1px solid #eee;font-weight:bold;">${customerName}</td></tr>
  <tr><td style="padding:8px;border:1px solid #eee;color:#666;">Quote Number</td><td style="padding:8px;border:1px solid #eee;">${quoteNumber}</td></tr>
  <tr><td style="padding:8px;border:1px solid #eee;color:#666;">Project Type</td><td style="padding:8px;border:1px solid #eee;">${renovationType}</td></tr>
  <tr><td style="padding:8px;border:1px solid #eee;color:#666;">Start Date</td><td style="padding:8px;border:1px solid #eee;font-weight:bold;color:#e05c20;">${startDateStr}</td></tr>
  ${quote.customer_address ? `<tr><td style="padding:8px;border:1px solid #eee;color:#666;">Address</td><td style="padding:8px;border:1px solid #eee;">${quote.customer_address}</td></tr>` : ''}
  ${quote.district ? `<tr><td style="padding:8px;border:1px solid #eee;color:#666;">District</td><td style="padding:8px;border:1px solid #eee;">${quote.district}</td></tr>` : ''}
</table>
<p>Please ensure the customer has been contacted and all preparations are in place.</p>
<br/>
<p style="color:#666;">Operations Scheduling Team<br/>Tri Coast Renovations</p>
</div>`,
      }),
    },
  ];

  const anyCallDone = tentativeDone || confirmedDone;
  const isAnySending = !!sending;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          className={`h-7 px-2 gap-1 text-xs font-medium ${anyCallDone ? 'border-teal-300 text-teal-700 bg-teal-50' : ''}`}
          disabled={isAnySending}
        >
          {isAnySending
            ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
            : <CheckCircle2 className={`w-3.5 h-3.5 ${anyCallDone ? 'text-teal-600' : ''}`} />}
          {!compact && 'Actions'}
          <ChevronDown className="w-3 h-3 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Scheduling Actions</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {actions.map(action => {
          const Icon = action.isCall
            ? (action.done ? CheckCircle2 : Circle)
            : action.icon;
          return (
            <DropdownMenuItem
              key={action.key}
              disabled={action.disabled || sending === action.key}
              onClick={action.send}
              className={`text-xs flex items-center gap-2 cursor-pointer ${action.isCall && action.done ? 'bg-teal-50/60' : ''}`}
              title={action.tooltip}
            >
              {sending === action.key
                ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                : <Icon className={`w-3.5 h-3.5 shrink-0 ${action.isCall ? (action.done ? 'text-teal-600' : 'text-muted-foreground') : 'text-muted-foreground'}`} />}
              <span className={action.isCall && action.done ? 'line-through text-muted-foreground' : action.isCall ? 'font-medium' : ''}>
                {action.label}
              </span>
              {action.isCall && (
                <span className={`ml-auto text-xs px-1.5 py-0.5 rounded ${action.done ? 'text-teal-700 bg-teal-100' : 'text-muted-foreground bg-muted'}`}>
                  {action.done ? 'Done ✓' : 'Mark done'}
                </span>
              )}
              {action.disabled && <span className="ml-auto text-muted-foreground/50 text-xs">No email</span>}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}