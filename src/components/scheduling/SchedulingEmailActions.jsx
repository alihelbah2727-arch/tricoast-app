import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Mail, Loader2, ChevronDown } from 'lucide-react';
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
  const [sending, setSending] = useState(null);

  const startDate = getStartDate(quote);
  const startDateStr = formatDate(startDate);
  const customerEmail = quote.customer_email;
  const customerName = quote.customer_name;
  const quoteNumber = quote.quote_number;
  const repName = quote.sales_rep_name || 'your sales representative';
  const repEmail = quote.sales_rep_email;
  const renovationType = quote.renovation_type || 'your renovation';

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
      label: 'Contact Customer — Tentative Start Date',
      disabled: !customerEmail,
      tooltip: !customerEmail ? 'No customer email on file' : null,
      send: () => sendEmail('tentative', {
        to: customerEmail,
        subject: `Tentative Start Date for Your ${renovationType} — ${quoteNumber}`,
        body: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
<h2 style="color:#333;">Hello ${customerName},</h2>
<p>We are excited to let you know that we have a <strong>tentative start date</strong> for your ${renovationType} project.</p>
<p style="font-size:18px;font-weight:bold;color:#e05c20;">Tentative Start Date: ${startDateStr}</p>
<p>Please note this date is <em>tentative</em> and subject to change based on scheduling and material availability. We will follow up with a confirmed date as soon as it is finalized.</p>
<p>If you have any questions, please don't hesitate to reach out.</p>
<p>Thank you for choosing us for your home renovation!</p>
<br/>
<p style="color:#666;">Best regards,<br/>${user?.full_name || 'The Scheduling Team'}<br/>Tri Coast Renovations</p>
</div>`,
      }),
    },
    {
      key: 'confirmed',
      label: 'Contact Customer — Confirmed Start Date',
      disabled: !customerEmail,
      tooltip: !customerEmail ? 'No customer email on file' : null,
      send: () => sendEmail('confirmed', {
        to: customerEmail,
        subject: `Confirmed Start Date for Your ${renovationType} — ${quoteNumber}`,
        body: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
<h2 style="color:#333;">Hello ${customerName},</h2>
<p>We are pleased to confirm the <strong>start date</strong> for your ${renovationType} project.</p>
<p style="font-size:18px;font-weight:bold;color:#16a34a;">Confirmed Start Date: ${startDateStr}</p>
<p>Our team will arrive as scheduled. Please ensure access to the work area is available on the day.</p>
<p>If you need to make any changes or have questions, please contact us as soon as possible so we can accommodate your needs.</p>
<br/>
<p style="color:#666;">Best regards,<br/>${user?.full_name || 'The Scheduling Team'}<br/>Tri Coast Renovations</p>
</div>`,
      }),
    },
    {
      key: 'confirmation',
      label: 'Send Confirmation Email',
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

  const isAnySending = !!sending;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          className="h-7 px-2 gap-1 text-xs font-medium"
          disabled={isAnySending}
        >
          {isAnySending
            ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
            : <Mail className="w-3.5 h-3.5" />}
          {!compact && 'Email'}
          <ChevronDown className="w-3 h-3 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Scheduling Emails</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {actions.map(action => (
          <DropdownMenuItem
            key={action.key}
            disabled={action.disabled || sending === action.key}
            onClick={action.send}
            className="text-xs flex items-center gap-2 cursor-pointer"
            title={action.tooltip}
          >
            {sending === action.key
              ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              : <Mail className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />}
            <span>{action.label}</span>
            {action.disabled && <span className="ml-auto text-muted-foreground/50 text-xs">No email</span>}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}