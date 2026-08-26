import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
  Check, Circle, Send, Loader2, CheckCircle2, ClipboardList,
  AlertTriangle, PartyPopper, ChevronDown, ChevronUp, ExternalLink
} from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';

const STEPS = [
  {
    key: 'welcome_letter',
    label: 'Welcome Letter Sent',
    description: 'Send the initial welcome letter to the subcontractor.',
    templateCategory: 'Welcome Letter',
    canSendEmail: true,
  },
  {
    key: 'backcheck',
    label: 'Background Check',
    description: 'Request and confirm background check (Backcheck) is completed.',
    templateCategory: 'Backcheck',
    canSendEmail: true,
  },
  {
    key: 'nda_signed',
    label: 'NDA Signed',
    description: 'Non-Disclosure Agreement sent and signed by the subcontractor.',
    templateCategory: 'NDA',
    canSendEmail: true,
  },
  {
    key: 'it_os_training',
    label: 'IT & OS Training',
    description: 'Subcontractor has completed system and operations training.',
    templateCategory: 'IT & OS Training',
    canSendEmail: true,
  },
  {
    key: 'business_cards',
    label: 'Business Card Request',
    description: 'Business card information collected and request submitted.',
    templateCategory: 'Business Cards',
    canSendEmail: true,
  },
  {
    key: 'compliance_docs',
    label: 'Compliance Documents',
    description: 'Insurance, WSIB, and license documents received and verified.',
    templateCategory: 'Compliance',
    canSendEmail: false,
  },
];

export default function OnboardingChecklist({ subcontractor }) {
  const queryClient = useQueryClient();
  const checklist = subcontractor.onboarding_checklist || {};
  const completedCount = STEPS.filter(s => checklist[s.key]).length;
  const allDone = completedCount === STEPS.length;

  const [sendingStep, setSendingStep] = useState(null);
  const [emailDialogStep, setEmailDialogStep] = useState(null);
  const [emailPreview, setEmailPreview] = useState({ subject: '', body: '' });
  const [expandedStep, setExpandedStep] = useState(null);
  const [notes, setNotes] = useState(subcontractor.onboarding_notes || '');
  const [savingNotes, setSavingNotes] = useState(false);
  const [completingOnboarding, setCompletingOnboarding] = useState(false);

  const { data: templates = [] } = useQuery({
    queryKey: ['DocumentTemplate'],
    queryFn: () => base44.entities.DocumentTemplate.list(),
  });

  const updateMutation = useMutation({
    mutationFn: (data) => base44.entities.Subcontractor.update(subcontractor.id, data),
    onMutate: async (data) => {
      await queryClient.cancelQueries({ queryKey: ['subcontractors'] });
      const previous = queryClient.getQueriesData({ queryKey: ['subcontractors'] });
      queryClient.setQueriesData({ queryKey: ['subcontractors'] }, (old) => {
        if (!Array.isArray(old)) return old;
        return old.map(s => (s.id === subcontractor.id ? { ...s, ...data } : s));
      });
      return { previous };
    },
    onError: (_err, _data, context) => {
      if (context?.previous) {
        context.previous.forEach(([queryKey, data]) => queryClient.setQueryData(queryKey, data));
      }
      toast.error('Failed to update — reverting.');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['subcontractors'] }),
  });

  const toggleStep = (key) => {
    const updated = { ...checklist, [key]: !checklist[key] };
    updateMutation.mutate({ onboarding_checklist: updated });
  };

  const handleSendEmail = async (step) => {
    if (!subcontractor.email) {
      toast.error('No email address on file for this subcontractor.');
      return;
    }
    // Find matching template
    const template = templates.find(
      t => t.category === step.templateCategory && t.is_active !== false
    );
    const subject = template?.subject || `${step.label} — ${subcontractor.name}`;
    const body = template?.content ||
      `<p>Dear ${subcontractor.name || 'Subcontractor'},</p><p>Please complete the required step: <strong>${step.label}</strong>.</p><p>Thank you,<br/>Tricoast Renovations</p>`;

    setEmailPreview({ subject, body });
    setEmailDialogStep(step);
  };

  const confirmSendEmail = async () => {
    const step = emailDialogStep;
    setSendingStep(step.key);
    setEmailDialogStep(null);
    try {
      await base44.functions.invoke('sendOnboardingEmail', {
        to: subcontractor.email,
        subject: emailPreview.subject,
        body: emailPreview.body,
        subcontractor_name: subcontractor.name,
      });
      const updated = { ...checklist, [step.key]: true };
      updateMutation.mutate({ onboarding_checklist: updated });
      toast.success(`Onboarding email sent to ${subcontractor.email}`);
    } catch (err) {
      console.error('sendOnboardingEmail failed', err);
      const msg = err?.response?.data?.error || err?.message || 'Failed to send email';
      toast.error(`Email failed: ${msg}`);
    } finally {
      setSendingStep(null);
    }
  };

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    await base44.entities.Subcontractor.update(subcontractor.id, { onboarding_notes: notes });
    queryClient.invalidateQueries({ queryKey: ['subcontractors'] });
    setSavingNotes(false);
    toast.success('Notes saved');
  };

  const handleCompleteOnboarding = async () => {
    setCompletingOnboarding(true);
    await base44.entities.Subcontractor.update(subcontractor.id, {
      onboarding_status: 'Active',
      onboarding_completed_date: new Date().toISOString().split('T')[0],
    });
    queryClient.invalidateQueries({ queryKey: ['subcontractors'] });
    setCompletingOnboarding(false);
    toast.success(`${subcontractor.name} has been marked as Active!`);
  };

  return (
    <div className="space-y-4">
      {/* Progress Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-primary" />
          <h4 className="text-sm font-semibold">Onboarding Checklist</h4>
        </div>
        <span className="text-xs font-medium text-muted-foreground">
          {completedCount} / {STEPS.length} complete
        </span>
      </div>

      {/* Progress bar */}
      <div className="w-full bg-muted rounded-full h-2">
        <div
          className="bg-primary h-2 rounded-full transition-all duration-500"
          style={{ width: `${(completedCount / STEPS.length) * 100}%` }}
        />
      </div>

      {/* Steps */}
      <div className="space-y-2">
        {STEPS.map((step) => {
          const done = !!checklist[step.key];
          const isExpanded = expandedStep === step.key;
          const template = templates.find(t => t.category === step.templateCategory && t.is_active !== false);

          return (
            <div
              key={step.key}
              className={`rounded-lg border transition-colors ${done ? 'bg-emerald-50/50 border-emerald-200' : 'bg-card border-border'}`}
            >
              <div className="flex items-center gap-3 p-3">
                {/* Checkbox */}
                <button
                  onClick={() => toggleStep(step.key)}
                  className={`shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors ${
                    done
                      ? 'bg-emerald-500 border-emerald-500 text-white'
                      : 'border-muted-foreground/40 hover:border-primary'
                  }`}
                  disabled={updateMutation.isPending}
                >
                  {done && <Check className="w-3 h-3" />}
                </button>

                {/* Label */}
                <div className="flex-1 min-w-0">
                  <p className={`text-sm font-medium ${done ? 'line-through text-muted-foreground' : ''}`}>
                    {step.label}
                  </p>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1 shrink-0">
                  {step.canSendEmail && !done && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs gap-1 text-primary hover:bg-primary/10"
                      onClick={() => handleSendEmail(step)}
                      disabled={sendingStep === step.key}
                    >
                      {sendingStep === step.key
                        ? <Loader2 className="w-3 h-3 animate-spin" />
                        : <Send className="w-3 h-3" />}
                      Send
                    </Button>
                  )}
                  {template?.file_url && (
                    <a
                      href={template.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-primary hover:bg-muted transition-colors"
                      title="View template"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <button
                    onClick={() => setExpandedStep(isExpanded ? null : step.key)}
                    className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                  >
                    {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                </div>
              </div>

              {/* Expanded detail */}
              {isExpanded && (
                <div className="px-4 pb-3 pt-0 ml-8 text-xs text-muted-foreground space-y-1 border-t border-border/50">
                  <p className="mt-2">{step.description}</p>
                  {template ? (
                    <p className="text-primary font-medium">✓ Template found: "{template.title}"</p>
                  ) : (
                    <p className="text-amber-600 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      No template found for "{step.templateCategory}". 
                      <a href="/document-templates" className="underline hover:no-underline">Create one</a>
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Notes */}
      <div className="space-y-1.5 pt-2 border-t">
        <Label className="text-xs text-muted-foreground">Onboarding Notes</Label>
        <Textarea
          value={notes}
          onChange={e => setNotes(e.target.value)}
          rows={3}
          placeholder="Internal notes about this subcontractor's onboarding..."
        />
        <div className="flex justify-end">
          <Button
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            onClick={handleSaveNotes}
            disabled={savingNotes || notes === (subcontractor.onboarding_notes || '')}
          >
            {savingNotes ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : null}
            Save Notes
          </Button>
        </div>
      </div>

      {/* Complete Onboarding CTA */}
      {allDone && subcontractor.onboarding_status === 'Onboarding' && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-4 text-center space-y-2">
          <div className="flex items-center justify-center gap-2 text-emerald-700 font-semibold text-sm">
            <PartyPopper className="w-4 h-4" />
            All steps complete!
          </div>
          <p className="text-xs text-emerald-600">You can now mark this subcontractor as Active.</p>
          <Button
            className="bg-emerald-600 hover:bg-emerald-700 text-white h-8 text-sm"
            onClick={handleCompleteOnboarding}
            disabled={completingOnboarding}
          >
            {completingOnboarding ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />}
            Mark as Active
          </Button>
        </div>
      )}

      {/* Already active */}
      {subcontractor.onboarding_status === 'Active' && subcontractor.onboarding_completed_date && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 flex items-center gap-2 text-emerald-700 text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Onboarding completed on {format(new Date(subcontractor.onboarding_completed_date), 'MMM d, yyyy')}</span>
        </div>
      )}

      {/* Email preview dialog */}
      <Dialog open={!!emailDialogStep} onOpenChange={() => setEmailDialogStep(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Send Email — {emailDialogStep?.label}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">To</p>
              <p className="font-medium">{subcontractor.email}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">Subject</p>
              <p>{emailPreview.subject}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">Preview</p>
              <div
                className="border rounded p-3 text-xs text-muted-foreground bg-muted/30 max-h-40 overflow-y-auto"
                dangerouslySetInnerHTML={{ __html: emailPreview.body }}
              />
            </div>
            <p className="text-xs text-amber-600 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" />
              Sending this email will also mark the step as complete.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEmailDialogStep(null)}>Cancel</Button>
            <Button onClick={confirmSendEmail} className="gap-1.5">
              <Send className="w-3.5 h-3.5" /> Send Email
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}