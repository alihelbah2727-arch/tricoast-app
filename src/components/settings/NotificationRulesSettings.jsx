import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Bell, Save, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';

const ALL_ROLES = [
  { value: 'admin', label: 'Admin' },
  { value: 'finance', label: 'Finance' },
  { value: 'scheduling', label: 'Scheduling' },
  { value: 'sales_manager', label: 'Sales Manager' },
  { value: 'user', label: 'Sales Rep' },
  { value: 'po_orderer', label: 'PO Orderer' },
  { value: 'project_manager', label: 'Project Manager' },
  { value: 'data_admin', label: 'Data Admin' },
  { value: 'contractor', label: 'Contractor' },
  { value: 'subcontractor', label: 'Subcontractor' },
  { value: 'hr', label: 'HR' },
];

const DEFAULT_RULES = [
  {
    notification_key: 'quote_sold',
    label: 'Quote Sold',
    description: 'Sent when a quote status changes to Sold.',
    enabled_roles: ['scheduling', 'finance', 'sales_manager'],
    enabled: true,
  },
  {
    notification_key: 'custom_line_item_pending',
    label: 'Custom Line Item Pending Approval',
    description: 'Sent when a custom line item is submitted for approval.',
    enabled_roles: ['admin', 'sales_manager'],
    enabled: true,
  },
  {
    notification_key: 'custom_line_item_stale',
    label: 'Custom Line Item Overdue (48h)',
    description: 'Sent when a custom line item has been pending approval for over 48 hours.',
    enabled_roles: ['admin', 'sales_manager'],
    enabled: true,
  },
  {
    notification_key: 'materials_complete',
    label: 'Materials Complete',
    description: 'Sent when all materials on a quote are filled in and ready for PO.',
    enabled_roles: ['po_orderer'],
    enabled: true,
  },
  {
    notification_key: 'materials_arrived',
    label: 'Materials Arrived On-Site',
    description: 'Sent when materials are confirmed as arrived at the job site.',
    enabled_roles: ['scheduling'],
    enabled: true,
  },
  {
    notification_key: 'payment_milestone',
    label: 'Payment Milestone',
    description: 'Sent when a payment milestone is recorded.',
    enabled_roles: ['finance', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'new_lead',
    label: 'New Lead Created',
    description: 'Sent when a new lead is added to the system.',
    enabled_roles: ['admin', 'sales_manager'],
    enabled: true,
  },
  {
    notification_key: 'documentation_flagged',
    label: 'Documentation Flagged',
    description: 'Sent when a quote\'s documentation is flagged for review.',
    enabled_roles: ['admin', 'finance'],
    enabled: true,
  },
  {
    notification_key: 'scheduling_if_materials_complete',
    label: 'Scheduling — Materials Complete',
    description: 'Sent to scheduling when all materials are confirmed for a sold quote.',
    enabled_roles: ['scheduling', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'payment_verification',
    label: 'Payment Verification (Deposit Confirmed)',
    description: 'Sent when a customer deposit (P1) is verified by finance.',
    enabled_roles: ['admin', 'finance', 'scheduling', 'po_orderer'],
    enabled: true,
  },
  {
    notification_key: 'trade_scheduled',
    label: 'Trade Scheduled',
    description: 'Sent when a trade start date is set for a sold job.',
    enabled_roles: ['admin', 'scheduling', 'finance'],
    enabled: true,
  },
  {
    notification_key: 'high_material_cost',
    label: 'High Material Cost Alert',
    description: 'Sent when a PO total exceeds the configured cost threshold.',
    enabled_roles: ['admin', 'finance', 'po_orderer'],
    enabled: true,
  },
  {
    notification_key: 'badge_expiry',
    label: 'Home Depot Badge Expiry',
    description: 'Sent when a subcontractor\'s Home Depot badge is expiring soon.',
    enabled_roles: ['admin', 'scheduling'],
    enabled: true,
  },
  {
    notification_key: 'credential_expiry',
    label: 'Credential / Insurance Expiry',
    description: 'Sent when a subcontractor\'s WSIB or liability insurance is expiring.',
    enabled_roles: ['admin', 'scheduling'],
    enabled: true,
  },
  {
    notification_key: 'quote_approval_request',
    label: 'Quote Submitted for Approval',
    description: 'Sent to managers when a quote is submitted for price approval.',
    enabled_roles: ['admin', 'sales_manager'],
    enabled: true,
  },
  {
    notification_key: 'scope_review_approved',
    label: 'Scope Review Approved',
    description: 'Sent when an admin approves a trade scope review request.',
    enabled_roles: ['admin', 'scheduling'],
    enabled: true,
  },
  {
    notification_key: 'po_orderer_material_change',
    label: 'PO Orderer — Material Change Alert',
    description: 'Sent to PO orderers when materials are added, updated, or removed on a sold quote.',
    enabled_roles: ['po_orderer', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'material_eta',
    label: 'Material ETA Reminder',
    description: 'Daily reminder sent when a material delivery ETA is approaching.',
    enabled_roles: ['scheduling', 'po_orderer'],
    enabled: true,
  },
  {
    notification_key: 'eta_changed',
    label: 'Material ETA Changed',
    description: 'Sent to scheduling when a material order delivery ETA is updated.',
    enabled_roles: ['scheduling', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'stale_new_lead',
    label: 'Stale New Lead Alert',
    description: 'Sent when a lead has been in "New" status for too long without action.',
    enabled_roles: ['admin', 'sales_manager'],
    enabled: true,
  },
  {
    notification_key: 'permit_required',
    label: 'Permit Required',
    description: 'Sent when a quote includes a permit charge requiring follow-up.',
    enabled_roles: ['admin', 'scheduling'],
    enabled: true,
  },
  {
    notification_key: 'pm_rough_materials_ready',
    label: 'PM — Rough Materials Ready for Review',
    description: 'Sent to the project manager when rough materials are generated and ready to approve.',
    enabled_roles: ['admin', 'project_manager'],
    enabled: true,
  },
  {
    notification_key: 'finance_non_compliance',
    label: 'Finance — Subcontractor Non-Compliance',
    description: 'Sent to finance when a subcontractor installer is flagged as restricted.',
    enabled_roles: ['finance', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'signed_contract',
    label: 'Signed Contract Uploaded',
    description: 'Sent when a signed contract is uploaded for a sold quote.',
    enabled_roles: ['admin', 'finance', 'scheduling'],
    enabled: true,
  },
  {
    notification_key: 'stale_payment_action',
    label: 'Stale Payment Action (5-Day)',
    description: 'Sent when a payment action has been pending for over 5 days without resolution.',
    enabled_roles: ['admin', 'finance'],
    enabled: true,
  },
  {
    notification_key: 'voc_review_request',
    label: 'VOC Review Request',
    description: 'Sent to the project manager when a Voice of Customer review is requested.',
    enabled_roles: ['admin', 'project_manager'],
    enabled: true,
  },
  {
    notification_key: 'unsent_trade_scopes',
    label: 'Unsent Trade Scopes Alert',
    description: 'Sent when a sold quote has trade scopes that haven\'t been sent to subcontractors.',
    enabled_roles: ['admin', 'scheduling'],
    enabled: true,
  },
  {
    notification_key: 'material_order_reminder',
    label: 'Material Order Reminder (2 Days Before Start)',
    description: 'Sent to PO orderers when a job starts in 2 days but materials haven\'t been ordered.',
    enabled_roles: ['po_orderer', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'contractor_job_assigned',
    label: 'Contractor Job Assigned',
    description: 'Sent to a subcontractor when a sold job is assigned to them.',
    enabled_roles: ['subcontractor', 'scheduling', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'job_start_date',
    label: 'Job Start Date Set',
    description: 'Sent when a start date is set on a sold job.',
    enabled_roles: ['scheduling', 'admin', 'sales_manager'],
    enabled: true,
  },
  {
    notification_key: 'customer_delivery_date',
    label: 'Customer Delivery Date Confirmed',
    description: 'Sent to the customer when their delivery date is confirmed by scheduling.',
    enabled_roles: ['scheduling', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'duplicate_lead',
    label: 'Duplicate Lead Alert',
    description: 'Sent to data admins when a potential duplicate lead is detected.',
    enabled_roles: ['data_admin', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'unaccepted_job',
    label: 'Unaccepted Contractor Job Alert',
    description: 'Sent when an assigned contractor has not yet accepted a job approaching its start date.',
    enabled_roles: ['admin', 'scheduling', 'sales_manager'],
    enabled: true,
  },
  {
    notification_key: 'overdue_materials',
    label: 'Overdue Required Materials (48h Before Start)',
    description: 'Sent when required materials are not received 48 hours before a job start date.',
    enabled_roles: ['admin', 'scheduling', 'project_manager'],
    enabled: true,
  },
  {
    notification_key: 'daily_summary',
    label: 'Daily Operations Summary',
    description: 'Daily digest of operations activity sent each morning.',
    enabled_roles: ['admin', 'scheduling'],
    enabled: true,
  },
  {
    notification_key: 'finance_weekly_digest',
    label: 'Finance Weekly Digest',
    description: 'Weekly summary of finance activity (payments, commissions, PO approvals).',
    enabled_roles: ['finance', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'weekly_rep_summary',
    label: 'Sales Rep Weekly Summary',
    description: 'Weekly performance summary sent to each sales rep.',
    enabled_roles: ['user', 'sales_manager', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'weekly_delivery_start_reminder',
    label: 'Weekly Delivery & Start Date Reminder (Purchasing)',
    description: 'Weekly reminder to purchasing of upcoming material deliveries and job start dates.',
    enabled_roles: ['po_orderer', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'weekly_missing_materials_report',
    label: 'Weekly Missing Materials Report',
    description: 'Weekly report of sold jobs still missing rough/finish materials.',
    enabled_roles: ['scheduling', 'po_orderer', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'support_request',
    label: 'Support Ticket Submitted',
    description: 'Sent to admins when a user submits a new support ticket.',
    enabled_roles: ['admin'],
    enabled: true,
  },
  {
    notification_key: 'pin_lockout',
    label: 'Security PIN Lockout Alert',
    description: 'Sent to admins when a role-based PIN lockout threshold is reached.',
    enabled_roles: ['admin'],
    enabled: true,
  },
  {
    notification_key: 'stale_lad_reminder',
    label: 'Stale LAD Reminder',
    description: 'Sent to sales reps when a lead activity has been inactive (LAD) for too long.',
    enabled_roles: ['user', 'sales_manager', 'admin'],
    enabled: true,
  },
];

function RoleChip({ role, active, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-all ${
        active
          ? 'bg-primary text-primary-foreground border-primary'
          : 'bg-background text-muted-foreground border-border hover:border-primary/50'
      }`}
    >
      {role.label}
    </button>
  );
}

export default function NotificationRulesSettings() {
  const queryClient = useQueryClient();
  const [localRules, setLocalRules] = useState([]);
  const [dirty, setDirty] = useState(false);

  const { data: savedRules = [], isLoading } = useQuery({
    queryKey: ['notificationRules'],
    queryFn: () => base44.entities.NotificationRule.list(),
  });

  // Merge saved rules with defaults — saved rules override defaults
  useEffect(() => {
    if (isLoading) return;
    const merged = DEFAULT_RULES.map(def => {
      const saved = savedRules.find(r => r.notification_key === def.notification_key);
      return saved ? { ...def, ...saved } : { ...def };
    });
    setLocalRules(merged);
    setDirty(false);
  }, [savedRules, isLoading]);

  const saveMutation = useMutation({
    mutationFn: async (rules) => {
      for (const rule of rules) {
        const existing = savedRules.find(r => r.notification_key === rule.notification_key);
        const payload = {
          notification_key: rule.notification_key,
          label: rule.label,
          description: rule.description,
          enabled_roles: rule.enabled_roles,
          enabled: rule.enabled,
        };
        if (existing) {
          await base44.entities.NotificationRule.update(existing.id, payload);
        } else {
          await base44.entities.NotificationRule.create(payload);
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notificationRules'] });
      toast.success('Notification rules saved');
      setDirty(false);
    },
    onError: () => toast.error('Failed to save notification rules'),
  });

  const toggleRole = (ruleKey, roleValue) => {
    setLocalRules(prev => prev.map(r => {
      if (r.notification_key !== ruleKey) return r;
      const has = r.enabled_roles.includes(roleValue);
      return {
        ...r,
        enabled_roles: has
          ? r.enabled_roles.filter(x => x !== roleValue)
          : [...r.enabled_roles, roleValue],
      };
    }));
    setDirty(true);
  };

  const toggleEnabled = (ruleKey) => {
    setLocalRules(prev => prev.map(r =>
      r.notification_key === ruleKey ? { ...r, enabled: !r.enabled } : r
    ));
    setDirty(true);
  };

  const resetToDefaults = () => {
    setLocalRules(DEFAULT_RULES.map(d => ({ ...d })));
    setDirty(true);
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Notification Rules</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Control which roles receive each type of notification email.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={resetToDefaults} className="gap-1.5 text-xs">
            <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
          </Button>
          <Button
            size="sm"
            onClick={() => saveMutation.mutate(localRules)}
            disabled={!dirty || saveMutation.isPending}
            className="gap-1.5 text-xs"
          >
            <Save className="w-3.5 h-3.5" />
            {saveMutation.isPending ? 'Saving…' : 'Save Changes'}
          </Button>
        </div>
      </div>

      {localRules.map(rule => (
        <Card key={rule.notification_key} className={`p-4 transition-opacity ${!rule.enabled ? 'opacity-60' : ''}`}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3 flex-1 min-w-0">
              <div className={`p-1.5 rounded-lg mt-0.5 ${rule.enabled ? 'bg-primary/10' : 'bg-muted'}`}>
                <Bell className={`w-3.5 h-3.5 ${rule.enabled ? 'text-primary' : 'text-muted-foreground'}`} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">{rule.label}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{rule.description}</p>
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {ALL_ROLES.map(role => (
                    <RoleChip
                      key={role.value}
                      role={role}
                      active={rule.enabled_roles.includes(role.value)}
                      onClick={() => rule.enabled && toggleRole(rule.notification_key, role.value)}
                    />
                  ))}
                </div>
                {rule.enabled_roles.length === 0 && rule.enabled && (
                  <p className="text-xs text-amber-600 mt-2">⚠ No roles selected — this notification won't be sent to anyone.</p>
                )}
              </div>
            </div>
            <div className="flex flex-col items-end gap-1 shrink-0">
              <Switch
                checked={rule.enabled}
                onCheckedChange={() => toggleEnabled(rule.notification_key)}
              />
              <span className="text-xs text-muted-foreground">{rule.enabled ? 'On' : 'Off'}</span>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}