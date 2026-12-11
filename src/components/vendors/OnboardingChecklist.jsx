import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { CheckCircle2, Circle, ShieldCheck, UserCircle, Mail, Loader2, ClipboardList } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';

export default function OnboardingChecklist({ vendor, onMarkActive }) {
  const queryClient = useQueryClient();
  const [sendingEmail, setSendingEmail] = useState(false);
  const [markingActive, setMarkingActive] = useState(false);

  // Both steps are yes/no answers, so the reads return counts rather than the
  // credential and installer records themselves.
  const { data: credentialCounts } = useQuery({
    queryKey: ['credentials', vendor.id, 'count'],
    queryFn: async () => {
      const [total, active] = await Promise.all([
        base44.entities.VendorCredential.count({ owner_id: vendor.id }),
        base44.entities.VendorCredential.count({
          owner_id: vendor.id,
          status: { $in: ['Active', 'No Expiry'] },
        }),
      ]);
      return { total, active };
    },
    enabled: !!vendor.id,
  });

  const { data: installerCount = 0 } = useQuery({
    queryKey: ['installers', vendor.id, 'count'],
    queryFn: () => base44.entities.Installer.count({ vendor_id: vendor.id }),
    enabled: !!vendor.id,
  });

  const hasInstallers = installerCount > 0;
  const hasCredentials = (credentialCounts?.total || 0) > 0;
  const credentialsAllActive = hasCredentials && credentialCounts.active === credentialCounts.total;
  const welcomeEmailSent = vendor.welcome_email_sent;

  const tasks = [
    {
      id: 'profile',
      label: 'Company profile completed',
      description: 'Name, trade, contact details and email on file.',
      done: !!(vendor.name && vendor.trade && vendor.email),
    },
    {
      id: 'installer',
      label: 'At least one installer added',
      description: 'Individual installers listed under this vendor.',
      done: hasInstallers,
    },
    {
      id: 'credentials',
      label: 'Compliance documents uploaded',
      description: 'Required credentials (insurance, licenses, WSIB) on file.',
      done: hasCredentials,
    },
    {
      id: 'credentials_valid',
      label: 'All credentials active & valid',
      description: 'No expired or missing documents.',
      done: credentialsAllActive,
    },
    {
      id: 'welcome',
      label: 'Welcome email sent',
      description: 'Vendor has been notified of onboarding requirements.',
      done: welcomeEmailSent,
    },
  ];

  const completedCount = tasks.filter(t => t.done).length;
  const allDone = completedCount === tasks.length;

  const handleSendWelcome = async () => {
    if (!vendor.email) { toast.error('No email on file for this vendor.'); return; }
    setSendingEmail(true);
    try {
      await base44.integrations.Core.SendEmail({
        to: vendor.email,
        subject: `Welcome to Our Vendor Network — ${vendor.name}`,
        body: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
            <h2 style="color:#1B2A4A;">Welcome to Trico Astro Renovations!</h2>
            <p>Dear ${vendor.contact_person || vendor.name},</p>
            <p>We're pleased to welcome you as an approved vendor partner. To complete your onboarding, we require the following documents on file:</p>
            <ul style="line-height:2;">
              <li>Liability Insurance Certificate</li>
              <li>WSIB/WCB Clearance Certificate</li>
              <li>Trade License (if applicable)</li>
              <li>HST Registration Number</li>
              <li>Business License</li>
            </ul>
            <p>Please send copies of these documents to our operations team at <a href="mailto:operations@tricoastrenovations.com">operations@tricoastrenovations.com</a>.</p>
            <p>We look forward to working with you.</p>
            <p>Regards,<br/>Trico Astro Renovations Operations Team</p>
          </div>
        `,
      });
      await base44.entities.Vendor.update(vendor.id, { welcome_email_sent: true });
      queryClient.invalidateQueries({ queryKey: ['vendors'] });
      toast.success('Welcome email sent!');
    } catch {
      toast.error('Failed to send welcome email.');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleMarkActive = async () => {
    setMarkingActive(true);
    try {
      await base44.entities.Vendor.update(vendor.id, {
        onboarding_status: 'Active',
        onboarding_completed_date: format(new Date(), 'yyyy-MM-dd'),
      });
      queryClient.invalidateQueries({ queryKey: ['vendors'] });
      toast.success(`${vendor.name} marked as Active!`);
      if (onMarkActive) onMarkActive();
    } catch {
      toast.error('Failed to update vendor status.');
    } finally {
      setMarkingActive(false);
    }
  };

  return (
    <div className="p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ClipboardList className="w-5 h-5 text-primary" />
          <h3 className="text-base font-semibold">Onboarding Checklist</h3>
        </div>
        <span className="text-xs font-medium text-muted-foreground bg-muted px-2.5 py-1 rounded-full">
          {completedCount}/{tasks.length} complete
        </span>
      </div>

      {/* Progress bar */}
      <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
        <div
          className="h-full bg-primary rounded-full transition-all duration-500"
          style={{ width: `${(completedCount / tasks.length) * 100}%` }}
        />
      </div>

      {/* Task list */}
      <div className="space-y-2">
        {tasks.map(task => (
          <div key={task.id} className={`flex items-start gap-3 p-3 rounded-lg border ${task.done ? 'bg-emerald-50 border-emerald-200' : 'bg-card border-border'}`}>
            {task.done
              ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              : <Circle className="w-5 h-5 text-muted-foreground shrink-0 mt-0.5" />
            }
            <div className="flex-1 min-w-0">
              <p className={`text-sm font-medium ${task.done ? 'text-emerald-800 line-through decoration-emerald-400' : 'text-foreground'}`}>{task.label}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{task.description}</p>
            </div>
            {task.id === 'welcome' && !task.done && (
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1 shrink-0" onClick={handleSendWelcome} disabled={sendingEmail}>
                {sendingEmail ? <Loader2 className="w-3 h-3 animate-spin" /> : <Mail className="w-3 h-3" />}
                Send
              </Button>
            )}
          </div>
        ))}
      </div>

      {/* Mark active */}
      <div className={`rounded-lg border p-4 ${allDone ? 'bg-emerald-50 border-emerald-200' : 'bg-muted/30 border-dashed'}`}>
        {allDone ? (
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-emerald-800">All tasks complete!</p>
              <p className="text-xs text-emerald-700 mt-0.5">This vendor is ready to be marked as Active.</p>
            </div>
            <Button size="sm" className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white" onClick={handleMarkActive} disabled={markingActive}>
              {markingActive ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              Mark Active
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">Complete all tasks to activate this vendor, or mark active manually.</p>
            <Button size="sm" variant="outline" className="h-7 text-xs shrink-0" onClick={handleMarkActive} disabled={markingActive}>
              {markingActive ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
              Skip & Activate
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}