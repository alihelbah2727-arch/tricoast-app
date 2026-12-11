import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import {
  Bell,
  Save,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  Users,
  Megaphone,
  CalendarClock,
  Package,
  Wallet,
  ShieldCheck,
  ClipboardList,
  BarChart3,
  LifeBuoy,
  Mail,
  BellRing,
  FlaskConical,
  Loader2,
  Search,
  FileDown,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { exportNotificationMatrixPdf } from '@/lib/exportNotificationMatrix';
import { collectAllPages } from '@/lib/kpiPaging';

const ALL_ROLES = [
  { value: 'admin', label: 'Admin' },
  { value: 'finance', label: 'Finance' },
  { value: 'contract_admin', label: 'Contract Admin' },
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

const CHANNELS = [
  { value: 'email', label: 'Email', icon: Mail },
  { value: 'in_app', label: 'In-App Bell', icon: BellRing },
];

const CATEGORY_ORDER = [
  { name: 'Sales & Leads', icon: Megaphone },
  { name: 'Scheduling', icon: CalendarClock },
  { name: 'Purchasing & Materials', icon: Package },
  { name: 'Finance & Payments', icon: Wallet },
  { name: 'Project Management', icon: ClipboardList },
  { name: 'Compliance & HR', icon: ShieldCheck },
  { name: 'Reports & Digests', icon: BarChart3 },
  { name: 'Security & Support', icon: LifeBuoy },
  { name: 'Customer Notifications', icon: Mail },
];

const CATEGORY_BY_KEY = {
  quote_sold: 'Sales & Leads',
  quote_approval_request: 'Sales & Leads',
  custom_line_item_pending: 'Sales & Leads',
  custom_line_item_stale: 'Sales & Leads',
  custom_line_item_updated: 'Sales & Leads',
  new_lead: 'Sales & Leads',
  stale_new_lead: 'Sales & Leads',
  stale_lad_reminder: 'Sales & Leads',
  duplicate_lead: 'Sales & Leads',
  site_visit_scheduled: 'Sales & Leads',
  lead_reassigned: 'Sales & Leads',
  lead_activity_mention: 'Sales & Leads',
  lead_followup_nudge: 'Sales & Leads',
  auto_quote_follow_up: 'Sales & Leads',

  scheduling_if_materials_complete: 'Scheduling',
  trade_scheduled: 'Scheduling',
  job_start_date: 'Scheduling',
  customer_delivery_date: 'Scheduling',
  materials_arrived: 'Scheduling',
  eta_changed: 'Scheduling',
  permit_required: 'Scheduling',
  scope_change_for_scheduling: 'Scheduling',
  unsent_trade_scopes: 'Scheduling',
  contractor_job_assigned: 'Scheduling',
  unaccepted_job: 'Scheduling',

  materials_complete: 'Purchasing & Materials',
  po_orderer_material_change: 'Purchasing & Materials',
  material_eta: 'Purchasing & Materials',
  material_order_reminder: 'Purchasing & Materials',
  high_material_cost: 'Purchasing & Materials',
  daily_material_changes_digest: 'Purchasing & Materials',
  pm_material_request_submitted: 'Purchasing & Materials',
  pm_material_request_status: 'Project Management',


  payment_milestone: 'Finance & Payments',
  payment_verification: 'Finance & Payments',
  consultant_payment_verified: 'Finance & Payments',
  stale_payment_action: 'Finance & Payments',
  signed_contract: 'Finance & Payments',

  pm_assigned: 'Project Management',
  task_assigned: 'Project Management',
  upcoming_task_due: 'Project Management',
  pm_rough_materials_ready: 'Project Management',
  scope_review_approved: 'Project Management',
  voc_review_request: 'Project Management',
  overdue_materials: 'Project Management',

  badge_expiry: 'Compliance & HR',
  credential_expiry: 'Compliance & HR',
  finance_non_compliance: 'Compliance & HR',
  documentation_flagged: 'Compliance & HR',

  daily_summary: 'Reports & Digests',
  finance_weekly_digest: 'Reports & Digests',
  weekly_rep_summary: 'Reports & Digests',
  weekly_delivery_start_reminder: 'Reports & Digests',
  weekly_missing_materials_report: 'Reports & Digests',

  support_request: 'Security & Support',
  pin_lockout: 'Security & Support',

  customer_quote_sent: 'Customer Notifications',
  customer_contract_sent: 'Customer Notifications',
  customer_payment_verification: 'Customer Notifications',
  customer_quote_follow_up: 'Customer Notifications',
  customer_voc_review: 'Customer Notifications',
  customer_site_visit: 'Customer Notifications',
};

const DEFAULT_RULES = [
  {
    notification_key: 'quote_sold',
    label: 'Quote Sold',
    description: 'Sent when a quote status changes to Sold.',
    enabled_roles: ['scheduling', 'finance', 'contract_admin', 'sales_manager'],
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
    notification_key: 'custom_line_item_updated',
    label: 'Custom Line Item Approved / Rejected / Edited',
    description: 'Sent to the rep who submitted a custom line item when an admin approves, rejects, or edits it.',
    enabled_roles: ['user', 'sales_manager', 'admin'],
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
    notification_key: 'pm_material_request_submitted',
    label: 'PM Material Request Submitted',
    description: 'Sent to purchasing (PO Orderers) when a project manager requests a material for a job. Triggers an in-app notification and email with the requested material(s), job, and need-by date.',
    enabled_roles: ['po_orderer', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'pm_material_request_status',
    label: 'PM Material Request Fulfilled / Cancelled',
    description: 'Sent to the requesting project manager when purchasing marks their material request as fulfilled or cancelled.',
    enabled_roles: ['project_manager', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'payment_milestone',
    label: 'Payment Milestone',
    description: 'Sent when a payment milestone is recorded.',
    enabled_roles: ['finance', 'contract_admin', 'admin'],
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
    enabled_roles: ['admin', 'finance', 'contract_admin'],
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
    notification_key: 'consultant_payment_verified',
    label: 'Consultant — Commission Payment Verified',
    description: 'Sent to the consultant when one of their commission payments (P1/P2/P3) is verified by finance.',
    enabled_roles: ['user', 'sales_manager', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'trade_scheduled',
    label: 'Trade Scheduled',
    description: 'Sent when a trade start date is set for a sold job.',
    enabled_roles: ['admin', 'scheduling', 'finance', 'contract_admin'],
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
    notification_key: 'pm_assigned',
    label: 'Project Manager — Job Assigned',
    description: 'Sent to the assigned project manager when they are assigned to a sold renovation job.',
    enabled_roles: ['project_manager', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'task_assigned',
    label: 'Schedule Task Assigned',
    description: 'Sent to the assigned contractor/crew when a schedule task is assigned to them.',
    enabled_roles: ['project_manager', 'scheduling', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'upcoming_task_due',
    label: 'Upcoming Task Due (Daily)',
    description: 'Daily reminder sent to the assignee when a scheduled task is due within the next 2 days.',
    enabled_roles: ['project_manager', 'scheduling', 'admin'],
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
    notification_key: 'scope_change_for_scheduling',
    label: 'Scope Changed (After Sold Notes)',
    description: 'Sent to scheduling when a sold job\'s "After Sold" notes are updated, flagging a scope change for review.',
    enabled_roles: ['scheduling', 'admin'],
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
    enabled_roles: ['po_orderer', 'finance', 'contract_admin'],
    enabled: true,
  },
  {
    notification_key: 'customer_delivery_date',
    label: 'Customer Delivery Date Confirmed',
    description: 'Sent to PO orderers when scheduling confirms a customer-requested delivery date.',
    enabled_roles: ['po_orderer'],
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
    description: 'Reps get a 48-hour reminder, then a 3-day overdue reminder. Sales managers receive a full stale-lead rollup on Mondays & Fridays.',
    enabled_roles: ['user', 'sales_manager', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'site_visit_scheduled',
    label: 'Site Visit Scheduled / Updated',
    description: 'Sent to the assigned consultant when a lead\'s site visit date is set or changed.',
    enabled_roles: ['user', 'sales_manager', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'lead_reassigned',
    label: 'Lead Reassigned (Manual)',
    description: 'Sent to a consultant when a lead is manually reassigned to them.',
    enabled_roles: ['user', 'sales_manager', 'admin', 'data_admin'],
    enabled: true,
  },
  {
    notification_key: 'lead_activity_mention',
    label: 'Lead Activity Reply / @Mention',
    description: 'Sent to the assigned rep and @mentioned teammates when a note or reply is added to a lead activity.',
    enabled_roles: ['user', 'sales_manager', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'lead_followup_nudge',
    label: 'Lead Follow-Up Nudge (24h)',
    description: 'Sent to a consultant whose assigned lead is still in New status 24 hours after assignment.',
    enabled_roles: ['user', 'sales_manager', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'auto_quote_follow_up',
    label: 'Auto Quote Follow-Up (24h Rep Confirm)',
    description: 'Confirms to the sales rep when an automated follow-up email is sent to a customer 24 hours after a quote.',
    enabled_roles: ['user', 'sales_manager', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'daily_material_changes_digest',
    label: 'Daily Material Changes Digest (Sold Quotes)',
    description: 'Daily summary of material-line additions, edits, and removals on sold quotes.',
    enabled_roles: ['po_orderer', 'admin'],
    enabled: true,
  },
  {
    notification_key: 'customer_quote_sent',
    label: 'Quote Sent to Customer',
    description: 'Emailed to the customer when a sales rep sends the quote (View Your Quote link).',
    enabled_roles: [],
    channels: ['email'],
    enabled: true,
    audience: 'customer',
  },
  {
    notification_key: 'customer_contract_sent',
    label: 'Contract Signing Link Sent to Customer',
    description: 'Emailed to the customer with a Sign Your Contract link when the rep sends the contract.',
    enabled_roles: [],
    channels: ['email'],
    enabled: true,
    audience: 'customer',
  },
  {
    notification_key: 'customer_payment_verification',
    label: 'Payment Verification Request to Customer',
    description: 'Emailed to the customer when finance requests payment verification (e.g. deposit confirmation).',
    enabled_roles: [],
    channels: ['email'],
    enabled: true,
    audience: 'customer',
  },
  {
    notification_key: 'customer_quote_follow_up',
    label: 'Quote Follow-Up to Customer (24h)',
    description: 'Automated "did you receive your quote?" follow-up emailed to the customer ~24 hours after the quote is sent, only if they have not replied.',
    enabled_roles: [],
    channels: ['email'],
    enabled: true,
    audience: 'customer',
  },
  {
    notification_key: 'customer_voc_review',
    label: 'VOC Review Request to Customer',
    description: 'Voice of Customer survey emailed to the customer after job completion.',
    enabled_roles: [],
    channels: ['email'],
    enabled: true,
    audience: 'customer',
  },
  {
    notification_key: 'customer_site_visit',
    label: 'Site Visit Scheduled — Customer Confirmation',
    description: 'Emailed to the customer to confirm their scheduled site visit date and time window.',
    enabled_roles: [],
    channels: ['email'],
    enabled: true,
    audience: 'customer',
  },
];

function RoleChip({ role, active, onClick, disabled }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'px-2.5 py-1 rounded-full text-xs font-medium border transition-all',
        active
          ? 'bg-primary text-primary-foreground border-primary'
          : 'bg-background text-muted-foreground border-border hover:border-primary/50',
        disabled && 'opacity-50 cursor-not-allowed'
      )}
    >
      {role.label}
    </button>
  );
}

export default function NotificationRulesSettings() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [localRules, setLocalRules] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [bulkRole, setBulkRole] = useState('finance');
  const [userEmail, setUserEmail] = useState('');
  const [testing, setTesting] = useState(() => new Set());
  const [searchQuery, setSearchQuery] = useState('');

  // Every saved rule is merged into the defaults below, so the read is walked
  // page by page with the cursor.
  const { data: savedRules = [], isLoading } = useQuery({
    queryKey: ['notificationRules'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.NotificationRule.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  useEffect(() => {
    if (isLoading) return;
    const merged = DEFAULT_RULES.map(def => {
      const saved = savedRules.find(r => r.notification_key === def.notification_key);
      return {
        ...def,
        ...(saved || {}),
        channels: saved?.channels?.length ? saved.channels : (def.channels || ['email']),
      };
    });
    setLocalRules(merged);
    setDirty(false);
  }, [savedRules, isLoading]);

  useEffect(() => {
    if (user?.email) setUserEmail(user.email);
  }, [user?.email]);

  const saveMutation = useMutation({
    mutationFn: async (rules) => {
      for (const rule of rules) {
        const existing = savedRules.find(r => r.notification_key === rule.notification_key);
        const payload = {
          notification_key: rule.notification_key,
          label: rule.label,
          description: rule.description,
          enabled_roles: rule.enabled_roles,
          channels: rule.channels && rule.channels.length ? rule.channels : ['email'],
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

  const toggleChannel = (ruleKey, channelValue) => {
    setLocalRules(prev => prev.map(r => {
      if (r.notification_key !== ruleKey) return r;
      const cur = r.channels || ['email'];
      const has = cur.includes(channelValue);
      return { ...r, channels: has ? cur.filter(x => x !== channelValue) : [...cur, channelValue] };
    }));
    setDirty(true);
  };

  const sendTest = async (rule) => {
    if (!userEmail) { toast.error('Could not load your user email for the test send.'); return; }
    const key = rule.notification_key;
    setTesting(prev => new Set(prev).add(key));
    try {
      const channels = rule.channels?.length ? rule.channels : ['email'];
      const tasks = [];
      if (channels.includes('email')) {
        tasks.push(base44.integrations.Core.SendEmail({
          to: userEmail,
          subject: `[Test] ${rule.label}`,
          body: `<p>This is a test notification for <strong>${rule.label}</strong>.</p><p><em>${rule.description}</em></p><p style="color:#888;font-size:12px">Triggered manually from Notification Rules settings by ${userEmail}.</p>`,
        }));
      }
      if (channels.includes('in_app')) {
        tasks.push(base44.entities.Notification.create({
          user_email: userEmail,
          type: 'scheduling',
          message: `Test: ${rule.label} — ${rule.description}`,
        }));
      }
      await Promise.all(tasks);
      toast.success(`Test "${rule.label}" delivered to ${userEmail}`);
    } catch (e) {
      toast.error(`Test failed: ${e.message || 'unknown error'}`);
    } finally {
      setTesting(prev => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  const resetToDefaults = () => {
    setLocalRules(DEFAULT_RULES.map(d => ({ ...d })));
    setDirty(true);
  };

  const applyBulkRole = (enable) => {
    if (!bulkRole) return;
    setLocalRules(prev => prev.map(r => {
      const has = r.enabled_roles.includes(bulkRole);
      let next = [...r.enabled_roles];
      if (enable && !has) next.push(bulkRole);
      if (!enable && has) next = next.filter(x => x !== bulkRole);
      return next.length === r.enabled_roles.length ? r : { ...r, enabled_roles: next };
    }));
    setDirty(true);
    const roleLabel = ALL_ROLES.find(r => r.value === bulkRole)?.label || bulkRole;
    toast.success(`${enable ? 'Enabled' : 'Disabled'} ${roleLabel} across all rules`);
  };

  const bulkRoleCoverage = useMemo(
    () => localRules.filter(r => r.enabled && r.enabled_roles.includes(bulkRole)).length,
    [localRules, bulkRole]
  );

  const toggleCollapse = (cat) => {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const [exporting, setExporting] = useState(false);

  const handleExportMatrix = async () => {
    setExporting(true);
    try {
      const rulesWithCat = localRules.map(r => ({ ...r, _category: CATEGORY_BY_KEY[r.notification_key] }));
      await exportNotificationMatrixPdf(rulesWithCat, ALL_ROLES, CATEGORY_ORDER);
      toast.success('Notification matrix PDF generated');
    } catch (e) {
      toast.error('Failed to generate report');
    } finally {
      setExporting(false);
    }
  };

  const filteredRules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return localRules;
    return localRules.filter(r =>
      r.label?.toLowerCase().includes(q) ||
      r.description?.toLowerCase().includes(q) ||
      r.notification_key?.toLowerCase().includes(q)
    );
  }, [localRules, searchQuery]);

  const grouped = useMemo(() => {
    const map = {};
    for (const cat of CATEGORY_ORDER) map[cat.name] = [];
    for (const rule of filteredRules) {
      const cat = CATEGORY_BY_KEY[rule.notification_key];
      if (cat && map[cat]) map[cat].push(rule);
    }
    return map;
  }, [filteredRules]);

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  const roleObj = ALL_ROLES.find(r => r.value === bulkRole);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Notification Rules</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Control which roles receive each type of notification email.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={resetToDefaults} className="gap-1.5 text-xs">
            <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportMatrix}
            disabled={exporting || localRules.length === 0}
            className="gap-1.5 text-xs"
          >
            {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
            {exporting ? 'Generating…' : 'Report'}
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

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search notifications by name or description..."
          className="pl-9 h-9"
        />
      </div>

      {/* Bulk role edit */}
      <Card className="p-3.5 bg-muted/40 border-dashed">
        <div className="flex items-center gap-2 mb-2.5">
          <Users className="w-3.5 h-3.5 text-primary" />
          <p className="text-xs font-semibold">Bulk role edit</p>
          <Badge variant="secondary" className="text-xs ml-auto">
            {roleObj?.label} → {bulkRoleCoverage}/{localRules.length} rules
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground mb-2.5">Toggle one role across every notification rule at once.</p>
        <div className="flex flex-wrap gap-1.5 mb-3">
          {ALL_ROLES.map(role => (
            <RoleChip
              key={role.value}
              role={role}
              active={bulkRole === role.value}
              onClick={() => setBulkRole(role.value)}
            />
          ))}
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="default" className="text-xs gap-1.5" onClick={() => applyBulkRole(true)}>
            Enable on all
          </Button>
          <Button size="sm" variant="outline" className="text-xs gap-1.5" onClick={() => applyBulkRole(false)}>
            Disable on all
          </Button>
        </div>
      </Card>

      {/* Grouped rules */}
      {CATEGORY_ORDER.map(({ name, icon: Icon }) => {
        const rules = grouped[name] || [];
        if (rules.length === 0) return null;
        const enabledCount = rules.filter(r => r.enabled).length;
        const isCollapsed = collapsed.has(name);
        return (
          <div key={name} className="border rounded-lg overflow-hidden">
            <button
              onClick={() => toggleCollapse(name)}
              className="w-full flex items-center gap-2.5 px-3.5 py-2.5 bg-muted/50 hover:bg-muted transition-colors text-left"
            >
              {isCollapsed ? (
                <ChevronRight className="w-4 h-4 text-muted-foreground" />
              ) : (
                <ChevronDown className="w-4 h-4 text-muted-foreground" />
              )}
              <div className="p-1.5 rounded-lg bg-primary/10">
                <Icon className="w-3.5 h-3.5 text-primary" />
              </div>
              <p className="text-sm font-semibold flex-1">{name}</p>
              <Badge variant="outline" className="text-xs">{enabledCount}/{rules.length} enabled</Badge>
            </button>
            {!isCollapsed && (
              <div className="divide-y">
                {rules.map(rule => (
                  <Card key={rule.notification_key} className={`p-4 rounded-none border-0 shadow-none transition-opacity ${!rule.enabled ? 'opacity-60' : ''}`}>
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        <div className={`p-1.5 rounded-lg mt-0.5 ${rule.enabled ? 'bg-primary/10' : 'bg-muted'}`}>
                          <Bell className={`w-3.5 h-3.5 ${rule.enabled ? 'text-primary' : 'text-muted-foreground'}`} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium">{rule.label}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{rule.description}</p>
                          <div className="flex flex-wrap gap-1.5 mt-3">
                            {rule.audience === 'customer' ? (
                              <Badge variant="secondary" className="text-xs gap-1">
                                <Mail className="w-3 h-3" /> Customer
                              </Badge>
                            ) : (
                              ALL_ROLES.map(role => (
                                <RoleChip
                                  key={role.value}
                                  role={role}
                                  active={rule.enabled_roles.includes(role.value)}
                                  disabled={!rule.enabled}
                                  onClick={() => toggleRole(rule.notification_key, role.value)}
                                />
                              ))
                            )}
                          </div>

                          <div className="flex items-center gap-2 mt-3 flex-wrap">
                            <span className="text-xs text-muted-foreground shrink-0">Deliver via:</span>
                            <div className="flex gap-1.5">
                              {CHANNELS.map(ch => {
                                const active = (rule.channels || ['email']).includes(ch.value);
                                return (
                                  <button
                                    key={ch.value}
                                    onClick={() => toggleChannel(rule.notification_key, ch.value)}
                                    disabled={!rule.enabled}
                                    className={cn(
                                      'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs border transition-all',
                                      active
                                        ? 'bg-secondary text-secondary-foreground border-secondary'
                                        : 'bg-background text-muted-foreground border-border hover:border-secondary/50',
                                      !rule.enabled && 'opacity-50 cursor-not-allowed'
                                    )}
                                  >
                                    <ch.icon className="w-3 h-3" />
                                    {ch.label}
                                  </button>
                                );
                              })}
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-xs h-6 px-2 gap-1.5 ml-auto"
                              disabled={!rule.enabled || testing.has(rule.notification_key) || !userEmail}
                              onClick={() => sendTest(rule)}
                            >
                              {testing.has(rule.notification_key) ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <FlaskConical className="w-3 h-3" />
                              )}
                              Test
                            </Button>
                          </div>
                          {rule.enabled_roles.length === 0 && rule.enabled && rule.audience !== 'customer' && (
                            <p className="text-xs text-amber-600 mt-2">⚠ No roles selected — this notification won't be sent to anyone.</p>
                          )}
                          {(rule.channels || ['email']).length === 0 && rule.enabled && (
                            <p className="text-xs text-amber-600 mt-1">⚠ No delivery channels selected — this notification won't reach anyone.</p>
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
            )}
          </div>
        );
      })}
    </div>
  );
}