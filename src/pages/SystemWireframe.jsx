import React, { useState } from 'react';
import { ArrowRight, ArrowDown, Users, FileText, Wrench, Truck, DollarSign, CheckCircle, AlertTriangle, Mail, Calendar, BarChart2, Building, HardHat, ShieldCheck, ChevronDown, ChevronUp, Download } from 'lucide-react';

const PHASES = [
  {
    id: 'intake',
    color: 'bg-blue-500',
    lightColor: 'bg-blue-50',
    borderColor: 'border-blue-300',
    textColor: 'text-blue-700',
    icon: Mail,
    phase: '01',
    title: 'Lead Intake',
    subtitle: 'Capture & Qualify',
    actors: ['Home Depot', 'Sales Rep', 'Sales Manager'],
    steps: [
      { label: 'Lead Email Received', detail: 'Outlook webhook → parseOutlookLeadEmail', type: 'trigger' },
      { label: 'Lead Created', detail: 'Lead entity, auto lead# generated', type: 'action' },
      { label: 'Auto-Assign Rep', detail: 'By Region → Store → Fewest leads', type: 'logic' },
      { label: 'New Lead Email Sent', detail: 'notifyNewLeadOrSoldQuote → Sales Rep', type: 'notify' },
    ],
    outputs: ['Lead Record', 'Rep Assignment', 'Lead #'],
  },
  {
    id: 'qualification',
    color: 'bg-amber-500',
    lightColor: 'bg-amber-50',
    borderColor: 'border-amber-300',
    textColor: 'text-amber-700',
    icon: Calendar,
    phase: '02',
    title: 'Site Visit & Quoting',
    subtitle: 'Assess & Estimate',
    actors: ['Sales Rep', 'Customer'],
    steps: [
      { label: 'Site Visit Scheduled', detail: 'site_visit_date set on Lead', type: 'action' },
      { label: 'Quote Auto-Created', detail: 'createQuoteFromLead backend function', type: 'trigger' },
      { label: 'Rep Builds Quote', detail: 'QuoteBuilder — Services + Materials', type: 'action' },
      { label: 'Approval Required?', detail: 'Custom line items → notifyQuoteApprovalRequest', type: 'logic' },
      { label: 'Quote Sent to Customer', detail: 'sendQuoteEmail + public quote link', type: 'notify' },
    ],
    outputs: ['Quote Record', 'Service Line Items', 'Material Line Items'],
  },
  {
    id: 'sold',
    color: 'bg-emerald-500',
    lightColor: 'bg-emerald-50',
    borderColor: 'border-emerald-300',
    textColor: 'text-emerald-700',
    icon: FileText,
    phase: '03',
    title: 'Contract & Sale',
    subtitle: 'Close & Sign',
    actors: ['Sales Rep', 'Customer', 'Finance'],
    steps: [
      { label: 'Quote Marked Sold', detail: 'Status → Sold, sold_date recorded', type: 'action' },
      { label: 'Contract Generated', detail: 'sendContractPDF → customer signs online', type: 'action' },
      { label: 'Notifications Fire', detail: 'notifyQuoteSold → Scheduling + Finance + PM', type: 'notify' },
      { label: 'Payments Auto-Populated', detail: 'autoPopulatePayments → QuoteReport', type: 'trigger' },
      { label: 'SharePoint Folder Created', detail: 'createSharePointCustomerFolder', type: 'action' },
    ],
    outputs: ['Signed Contract', 'Payment Schedule', 'QuoteReport Record'],
  },
  {
    id: 'procurement',
    color: 'bg-purple-500',
    lightColor: 'bg-purple-50',
    borderColor: 'border-purple-300',
    textColor: 'text-purple-700',
    icon: Truck,
    phase: '04',
    title: 'Materials & Procurement',
    subtitle: 'Order & Track',
    actors: ['PO Orderer', 'Scheduling', 'Vendors'],
    steps: [
      { label: 'Rough Materials Generated', detail: 'generateRoughMaterialsOnP1 on P1 verified', type: 'trigger' },
      { label: 'PO Created & Sent', detail: 'sendPOEmail → Vendor email with PDF', type: 'action' },
      { label: 'Material ETA Tracked', detail: 'Online/Stock/N-A source tracking', type: 'action' },
      { label: 'ETA Change Alerts', detail: 'notifyETAChange → Scheduling team', type: 'notify' },
      { label: 'Materials Confirmed Arrived', detail: 'notifySchedulingMaterialsArrived', type: 'notify' },
    ],
    outputs: ['Material Orders', 'PO Documents', 'Delivery ETAs'],
  },
  {
    id: 'scheduling',
    color: 'bg-orange-500',
    lightColor: 'bg-orange-50',
    borderColor: 'border-orange-300',
    textColor: 'text-orange-700',
    icon: Building,
    phase: '05',
    title: 'Scheduling & Operations',
    subtitle: 'Assign & Dispatch',
    actors: ['Scheduling', 'Project Manager', 'Subcontractors'],
    steps: [
      { label: 'Scheduling Readiness Check', detail: 'checkSchedulingReadiness → flags missing items', type: 'logic' },
      { label: 'Contractor Assigned', detail: 'Trade → Subcontractor map on Quote', type: 'action' },
      { label: 'Job Assigned Notification', detail: 'notifyContractorJobAssigned → contractor email', type: 'notify' },
      { label: 'Trade Scope Sent', detail: 'sendScopePDF per trade to contractor', type: 'action' },
      { label: 'Job Start Date Confirmed', detail: 'Customer called, tentative/confirmed dates set', type: 'action' },
    ],
    outputs: ['Job Start Dates', 'Contractor Assignments', 'Scope PDFs'],
  },
  {
    id: 'execution',
    color: 'bg-teal-500',
    lightColor: 'bg-teal-50',
    borderColor: 'border-teal-300',
    textColor: 'text-teal-700',
    icon: HardHat,
    phase: '06',
    title: 'Job Execution',
    subtitle: 'Build & Monitor',
    actors: ['Contractors', 'Project Manager', 'Installers'],
    steps: [
      { label: 'Contractor Accepts Job', detail: 'job_accepted_by_contractor = true', type: 'action' },
      { label: 'Daily Work Logs', detail: 'WorkLog entries per trade per day', type: 'action' },
      { label: 'PM Checklist Tracked', detail: 'pm_checklist map per phase', type: 'action' },
      { label: 'Issues Reported', detail: 'JobIssue entity → notifySupportRequest', type: 'notify' },
      { label: 'Final Walkthrough', detail: 'Deficiency list → is_walkthrough_deficiency', type: 'action' },
    ],
    outputs: ['Work Logs', 'Issue Reports', 'PM Checklist'],
  },
  {
    id: 'finance',
    color: 'bg-rose-500',
    lightColor: 'bg-rose-50',
    borderColor: 'border-rose-300',
    textColor: 'text-rose-700',
    icon: DollarSign,
    phase: '07',
    title: 'Finance & Payments',
    subtitle: 'Collect & Verify',
    actors: ['Finance', 'Sales Rep', 'Customer'],
    steps: [
      { label: 'Payment 1 (Deposit)', detail: 'P1 date set → sendPaymentVerificationEmail', type: 'action' },
      { label: 'P1 Verified', detail: 'payment_1_verified → commission calculated', type: 'trigger' },
      { label: 'Payment 2 (Mid-job)', detail: 'P2 date set, milestone email triggered', type: 'action' },
      { label: 'Payment 3 (Final)', detail: 'P3 date set → job closure initiated', type: 'action' },
      { label: 'Declined Payment Flow', detail: 'Status → Declined + re-process date + notes', type: 'logic' },
    ],
    outputs: ['Payment Records', 'Commission Amounts', 'QuoteReport'],
  },
  {
    id: 'completion',
    color: 'bg-indigo-500',
    lightColor: 'bg-indigo-50',
    borderColor: 'border-indigo-300',
    textColor: 'text-indigo-700',
    icon: CheckCircle,
    phase: '08',
    title: 'Completion & VOC',
    subtitle: 'Close & Review',
    actors: ['Project Manager', 'Customer', 'Admin'],
    steps: [
      { label: 'VOC Review Requested', detail: 'requestVocReview → customer email link', type: 'action' },
      { label: 'Customer Responds', detail: 'processVocResponse → voc_review_status updated', type: 'trigger' },
      { label: 'Warranty Created', detail: 'Warranty entity with expiry tracking', type: 'action' },
      { label: 'Status → Sold Paid in Full', detail: 'Quote final status, all payments verified', type: 'action' },
      { label: 'Documents Exported', detail: 'exportSoldQuoteDocuments → SharePoint', type: 'action' },
    ],
    outputs: ['VOC Response', 'Warranty Record', 'Archived Documents'],
  },
];

const ROLES = [
  { name: 'Admin', color: 'bg-slate-700', pages: ['Dashboard', 'All Leads', 'All Quotes', 'Users', 'Settings', 'Reporting', 'Finance Hub', 'Scheduling', 'All modules'] },
  { name: 'Sales Rep', color: 'bg-blue-600', pages: ['My Leads', 'Quote Builder', 'Quote Preview', 'Sales Dashboard', 'Profile'] },
  { name: 'Sales Manager', color: 'bg-amber-600', pages: ['All Leads', 'All Quotes', 'Sales Manager Dashboard', 'Approvals', 'Reporting'] },
  { name: 'Scheduling', color: 'bg-orange-600', pages: ['Scheduling Dashboard', 'Scopes', 'Materials Status', 'Subcontractors'] },
  { name: 'Project Manager', color: 'bg-teal-600', pages: ['Operations Dashboard', 'Job Checklists', 'Work Logs', 'Issues', 'Materials'] },
  { name: 'Finance', color: 'bg-rose-600', pages: ['Finance Hub', 'Payments', 'Commissions', 'Overdue', 'Invoice Reconciliation'] },
  { name: 'PO Orderer', color: 'bg-purple-600', pages: ['Purchasing Dashboard', 'Material Orders', 'PO Tracking', 'Vendors'] },
  { name: 'Subcontractor', color: 'bg-green-600', pages: ['Contractor Dashboard', 'My Jobs', 'Work Log', 'Invoices'] },
  { name: 'Data Admin', color: 'bg-indigo-600', pages: ['All Leads', 'All Quotes', 'Reporting', 'HR Portal'] },
  { name: 'HR', color: 'bg-pink-600', pages: ['HR Portal', 'Staff Directory', 'Compliance', 'Documents'] },
];

const STEP_COLORS = {
  trigger: 'bg-blue-100 border-blue-300 text-blue-800',
  action: 'bg-slate-100 border-slate-300 text-slate-700',
  logic: 'bg-amber-100 border-amber-300 text-amber-800',
  notify: 'bg-emerald-100 border-emerald-300 text-emerald-800',
};

const STEP_LABELS = {
  trigger: 'Auto',
  action: 'Manual',
  logic: 'Logic',
  notify: 'Email',
};

function PhaseCard({ phase, index, total }) {
  const [expanded, setExpanded] = useState(false);
  const Icon = phase.icon;

  return (
    <div className={`relative rounded-2xl border-2 ${phase.borderColor} ${phase.lightColor} overflow-hidden`}>
      {/* Phase header */}
      <div
        className={`${phase.color} text-white p-4 cursor-pointer`}
        onClick={() => setExpanded(e => !e)}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-bold opacity-70 uppercase tracking-widest">Phase {phase.phase}</div>
              <div className="text-base font-bold leading-tight">{phase.title}</div>
              <div className="text-[11px] opacity-80">{phase.subtitle}</div>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <div className="flex flex-wrap gap-1 justify-end">
              {phase.actors.map(a => (
                <span key={a} className="text-[9px] bg-white/20 rounded-full px-2 py-0.5 font-semibold">{a}</span>
              ))}
            </div>
            {expanded ? <ChevronUp className="w-4 h-4 opacity-70 mt-1" /> : <ChevronDown className="w-4 h-4 opacity-70 mt-1" />}
          </div>
        </div>
      </div>

      {/* Steps (collapsed shows mini dots) */}
      {!expanded ? (
        <div className="px-4 py-3 flex flex-wrap gap-1.5">
          {phase.steps.map((step, i) => (
            <span key={i} className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${STEP_COLORS[step.type]}`}>
              {step.label}
            </span>
          ))}
        </div>
      ) : (
        <div className="p-4 space-y-2">
          {phase.steps.map((step, i) => (
            <div key={i} className="flex items-start gap-2">
              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${STEP_COLORS[step.type]} shrink-0 mt-0.5`}>
                {STEP_LABELS[step.type]}
              </span>
              <div>
                <div className="text-[12px] font-semibold text-slate-800">{step.label}</div>
                <div className="text-[10px] text-slate-500">{step.detail}</div>
              </div>
            </div>
          ))}
          <div className={`mt-3 pt-3 border-t ${phase.borderColor}`}>
            <div className={`text-[10px] font-bold ${phase.textColor} uppercase tracking-wide mb-1.5`}>Outputs</div>
            <div className="flex flex-wrap gap-1.5">
              {phase.outputs.map(o => (
                <span key={o} className={`text-[10px] font-medium border ${phase.borderColor} ${phase.textColor} bg-white/70 rounded-md px-2 py-0.5`}>
                  {o}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Arrow connector */}
      {index < total - 1 && (
        <div className="absolute -right-3.5 top-1/2 -translate-y-1/2 z-10 w-7 h-7 rounded-full bg-white border-2 border-slate-300 flex items-center justify-center shadow">
          <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
        </div>
      )}
    </div>
  );
}

async function handleDownload() {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const pageW = 210;
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 0;

  const ORANGE = [234, 88, 12];
  const NAVY = [30, 41, 80];
  const SLATE = [71, 85, 105];
  const LIGHT = [248, 250, 252];
  const WHITE = [255, 255, 255];
  const BORDER = [203, 213, 225];

  function checkPage(needed = 10) {
    if (y + needed > 280) { doc.addPage(); y = 14; }
  }

  function sectionHeader(title) {
    checkPage(14);
    doc.setFillColor(...NAVY);
    doc.rect(margin, y, contentW, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...WHITE);
    doc.text(title, margin + 3, y + 5.5);
    y += 11;
    doc.setTextColor(0, 0, 0);
  }

  function subHeader(title, color = ORANGE) {
    checkPage(8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...color);
    doc.text(title, margin, y + 4);
    y += 7;
    doc.setTextColor(0, 0, 0);
  }

  function bodyText(text, indent = 0, color = SLATE) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(text, contentW - indent);
    checkPage(lines.length * 4.5);
    doc.text(lines, margin + indent, y);
    y += lines.length * 4.5;
    doc.setTextColor(0, 0, 0);
  }

  function pill(label, x, pillY, bgColor, textColor) {
    const w = doc.getStringUnitWidth(label) * 7 / doc.internal.scaleFactor + 4;
    doc.setFillColor(...bgColor);
    doc.roundedRect(x, pillY - 3, w, 4.5, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...textColor);
    doc.text(label, x + 2, pillY);
    doc.setTextColor(0, 0, 0);
    return w + 2;
  }

  function divider() {
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.line(margin, y, margin + contentW, y);
    y += 3;
  }

  // ── Title Page ──────────────────────────────────────────────
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, 210, 50, 'F');
  doc.setFillColor(...ORANGE);
  doc.rect(0, 50, 210, 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...WHITE);
  doc.text('TRI COAST OS', margin, 22);
  doc.setFontSize(13);
  doc.setTextColor(253, 186, 116);
  doc.text('System Wireframe & Process Overview', margin, 32);
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(`Generated ${new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })}`, margin, 42);

  y = 62;

  // Table of contents
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Contents', margin, y); y += 6;
  [['1.', 'Process Flow — 8 Phases'], ['2.', 'Roles & Access'], ['3.', 'Integrations']].forEach(([num, title]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE);
    doc.text(num, margin + 3, y);
    doc.text(title, margin + 10, y);
    y += 5.5;
  });

  // ── SECTION 1: Process Flow ──────────────────────────────────
  doc.addPage(); y = 14;
  sectionHeader('SECTION 1 — PROCESS FLOW');
  y += 2;

  const TYPE_COLORS = {
    trigger: { bg: [219, 234, 254], text: [30, 64, 175], label: 'AUTO' },
    action:  { bg: [241, 245, 249], text: [51, 65, 85],  label: 'MANUAL' },
    logic:   { bg: [254, 243, 199], text: [146, 64, 14], label: 'LOGIC' },
    notify:  { bg: [209, 250, 229], text: [6, 95, 70],   label: 'EMAIL' },
  };

  PHASES.forEach((phase, pi) => {
    checkPage(48);

    // Phase header bar
    const phaseColors = {
      intake: [59,130,246], qualification: [245,158,11], sold: [16,185,129],
      procurement: [168,85,247], scheduling: [249,115,22], execution: [20,184,166],
      finance: [244,63,94], completion: [99,102,241],
    };
    const phaseColor = phaseColors[phase.id] || NAVY;
    doc.setFillColor(...phaseColor);
    doc.rect(margin, y, contentW, 9, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...WHITE);
    doc.text(`Phase ${phase.phase}  ·  ${phase.title}`, margin + 3, y + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255, 0.8);
    doc.text(`${phase.subtitle}  |  Actors: ${phase.actors.join(', ')}`, margin + 3 + doc.getStringUnitWidth(`Phase ${phase.phase}  ·  ${phase.title}`) * 9.5 / doc.internal.scaleFactor + 4, y + 6);
    y += 12;

    // Steps
    phase.steps.forEach((step, si) => {
      checkPage(9);
      const tc = TYPE_COLORS[step.type] || TYPE_COLORS.action;
      // Step number circle
      doc.setFillColor(...phaseColor, 0.15);
      doc.setFillColor(240, 240, 250);
      doc.circle(margin + 3, y + 1.5, 2.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(...phaseColor);
      doc.text(`${si + 1}`, margin + 3, y + 2.2, { align: 'center' });

      // Type pill
      const pw = pill(tc.label, margin + 8, y + 2, tc.bg, tc.text);

      // Step label + detail
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      doc.text(step.label, margin + 8 + pw + 1, y + 2);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(...SLATE);
      const detailLines = doc.splitTextToSize(step.detail, contentW - 30);
      doc.text(detailLines, margin + 8 + pw + 1, y + 5.5);
      y += 4.5 + detailLines.length * 3.5;
    });

    // Outputs row
    checkPage(8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...phaseColor);
    doc.text('Outputs:', margin + 3, y + 3);
    let ox = margin + 22;
    phase.outputs.forEach(o => {
      const ow = doc.getStringUnitWidth(o) * 7 / doc.internal.scaleFactor + 5;
      if (ox + ow > margin + contentW) { ox = margin + 22; y += 5; }
      doc.setFillColor(...phaseColor);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(...WHITE);
      doc.roundedRect(ox, y, ow, 4.5, 1, 1, 'F');
      doc.text(o, ox + 2.5, y + 3.2);
      ox += ow + 2;
    });
    y += 8;
    if (pi < PHASES.length - 1) { divider(); y += 2; }
  });

  // ── SECTION 2: Roles ─────────────────────────────────────────
  doc.addPage(); y = 14;
  sectionHeader('SECTION 2 — ROLES & ACCESS');
  y += 2;

  const roleColors = {
    'Admin': [51,65,85], 'Sales Rep': [37,99,235], 'Sales Manager': [217,119,6],
    'Scheduling': [234,88,12], 'Project Manager': [13,148,136], 'Finance': [225,29,72],
    'PO Orderer': [147,51,234], 'Subcontractor': [22,163,74], 'Data Admin': [79,70,229], 'HR': [219,39,119],
  };

  const colW = (contentW - 4) / 2;
  let col = 0;
  let rowStartY = y;

  ROLES.forEach((role, ri) => {
    const rc = roleColors[role.name] || NAVY;
    const cardX = margin + col * (colW + 4);
    const cardY = rowStartY;

    checkPage(28);

    // Role card header
    doc.setFillColor(...rc);
    doc.rect(cardX, cardY, colW, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...WHITE);
    doc.text(role.name, cardX + 3, cardY + 5);

    // Pages
    doc.setFillColor(...LIGHT);
    const pagesH = Math.ceil(role.pages.length / 2) * 5 + 5;
    doc.rect(cardX, cardY + 7, colW, pagesH, 'F');
    doc.setDrawColor(...BORDER);
    doc.rect(cardX, cardY, colW, 7 + pagesH, 'S');

    let px = cardX + 2;
    let py = cardY + 11;
    role.pages.forEach(page => {
      const pw = doc.getStringUnitWidth(page) * 6.5 / doc.internal.scaleFactor + 4;
      if (px + pw > cardX + colW - 2) { px = cardX + 2; py += 4.5; }
      doc.setFillColor(226, 232, 240);
      doc.roundedRect(px, py - 2.5, pw, 4, 0.8, 0.8, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(51, 65, 85);
      doc.text(page, px + 2, py);
      px += pw + 1.5;
    });

    const cardH = 7 + pagesH;

    if (col === 0) {
      col = 1;
    } else {
      col = 0;
      rowStartY += cardH + 4;
      y = rowStartY;
    }
  });
  if (col === 1) { y = rowStartY + 28; } // flush last odd card

  // ── SECTION 3: Integrations ──────────────────────────────────
  doc.addPage(); y = 14;
  sectionHeader('SECTION 3 — INTEGRATIONS');
  y += 2;

  const INTEGRATIONS = [
    { name: 'Microsoft Outlook', type: 'Email / Webhook', color: [37,99,235], flows: ['HD Lead → parseOutlookLeadEmail', 'Rep calendar → SchedulingDashboard', 'Quote sent → sendEmail'] },
    { name: 'SharePoint', type: 'File Storage', color: [13,148,136], flows: ['Sold → createSharePointCustomerFolder', 'Docs → exportSoldQuoteDocuments', 'Services → importSharePointQuotations'] },
    { name: 'Resend API', type: 'Transactional Email', color: [22,163,74], flows: ['Quote → sendQuoteEmail', 'Contract → sendContractPDF', 'PO → sendPOEmail', 'Digest → dailySummaryEmail'] },
    { name: 'Stripe', type: 'Payments', color: [124,58,237], flows: ['Card → saveCardToVault', 'Charge → createCheckout', 'Setup → createSetupIntent'] },
    { name: 'Home Depot API', type: 'Lead Source / Status', color: [234,88,12], flows: ['Leads → hdLeadCreate / hdLeadIntake', 'Orders → hdSfiOrderOutbound', 'Status → hdLeadStatus'] },
    { name: 'Google Sheets', type: 'Material Templates', color: [22,101,52], flows: ['Template → updateRoughMaterialSheet', 'Read → saveRoughMaterials'] },
    { name: 'DocRaptor', type: 'PDF Generation', color: [190,18,60], flows: ['Contract → sendContractPDF', 'Quote → generateQuotePDF', 'Scope → sendScopePDF'] },
    { name: 'Base44 AI (LLM)', type: 'AI / Agents', color: [79,70,229], flows: ['Support → tricoast_assistant', 'Materials → rough_materials_advisor', 'Ops → operations_assistant'] },
  ];

  INTEGRATIONS.forEach(integ => {
    checkPage(22);
    doc.setFillColor(...integ.color);
    doc.rect(margin, y, 4, 14 + integ.flows.length * 4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...integ.color);
    doc.text(integ.name, margin + 7, y + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE);
    doc.text(integ.type, margin + 7, y + 9.5);
    let fy = y + 14;
    integ.flows.forEach(f => {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin + 7, fy - 3, contentW - 7, 4.5, 'F');
      doc.setFont('courier', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(51, 65, 85);
      doc.text(f, margin + 9, fy);
      fy += 4.5;
    });
    y = fy + 4;
    divider();
  });

  doc.save('TriCoastOS_System_Wireframe.pdf');
}

export default function SystemWireframe() {
  const [activeTab, setActiveTab] = useState('process');

  return (
    <div id="wireframe-pdf-content" className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-6">
      {/* Header */}
      <div className="mb-6 flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center">
            <BarChart2 className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Tri Coast OS — System Wireframe</h1>
            <p className="text-sm text-muted-foreground">End-to-end renovation sales process overview</p>
          </div>
        </div>
        <button
          onClick={handleDownload}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-white border shadow-sm hover:bg-slate-50 transition-all"
        >
          <Download className="w-4 h-4 text-primary" />
          Download
        </button>
      </div>

      <div className="mb-6">
        {/* Legend */}
        <div className="flex flex-wrap gap-3 mt-4">
          {Object.entries(STEP_COLORS).map(([type, cls]) => (
            <div key={type} className={`flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${cls}`}>
              <span className="w-1.5 h-1.5 rounded-full bg-current" />
              {STEP_LABELS[type]} — {type === 'trigger' ? 'Auto-triggered' : type === 'action' ? 'Manual step' : type === 'logic' ? 'Decision/Rule' : 'Email notification'}
            </div>
          ))}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6">
        {[
          { id: 'process', label: 'Process Flow', icon: ArrowRight },
          { id: 'roles', label: 'Roles & Access', icon: Users },
          { id: 'integrations', label: 'Integrations', icon: ShieldCheck },
        ].map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === tab.id ? 'bg-primary text-white shadow' : 'bg-white text-muted-foreground hover:text-foreground border'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Process Flow Tab */}
      {activeTab === 'process' && (
        <div className="space-y-6">
          <p className="text-sm text-muted-foreground">Click any phase card to expand and see detailed steps. Phases flow left-to-right, top-to-bottom.</p>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 relative">
            {PHASES.map((phase, i) => (
              <PhaseCard key={phase.id} phase={phase} index={i} total={PHASES.length} />
            ))}
          </div>

          {/* Flow summary bar */}
          <div className="bg-white rounded-2xl border p-5 shadow-sm">
            <h3 className="text-sm font-bold text-foreground mb-4">Linear Flow Summary</h3>
            <div className="flex items-center flex-wrap gap-2">
              {PHASES.map((phase, i) => {
                const Icon = phase.icon;
                return (
                  <React.Fragment key={phase.id}>
                    <div className={`flex items-center gap-2 ${phase.lightColor} border ${phase.borderColor} rounded-xl px-3 py-2`}>
                      <div className={`w-6 h-6 rounded-lg ${phase.color} flex items-center justify-center`}>
                        <Icon className="w-3 h-3 text-white" />
                      </div>
                      <div>
                        <div className="text-[9px] text-muted-foreground font-semibold uppercase tracking-wide">{phase.phase}</div>
                        <div className={`text-[11px] font-bold ${phase.textColor}`}>{phase.title}</div>
                      </div>
                    </div>
                    {i < PHASES.length - 1 && <ArrowRight className="w-4 h-4 text-slate-300 shrink-0" />}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Roles & Access Tab */}
      {activeTab === 'roles' && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Each role has a restricted view of the system. Admins have access to everything.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {ROLES.map(role => (
              <div key={role.name} className="bg-white rounded-2xl border shadow-sm overflow-hidden">
                <div className={`${role.color} text-white px-4 py-3 flex items-center gap-2`}>
                  <Users className="w-4 h-4" />
                  <span className="font-bold text-sm">{role.name}</span>
                </div>
                <div className="p-4">
                  <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-2">Pages & Modules</div>
                  <div className="flex flex-wrap gap-1.5">
                    {role.pages.map(page => (
                      <span key={page} className="text-[10px] font-medium bg-slate-100 text-slate-700 rounded-md px-2 py-0.5 border border-slate-200">
                        {page}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Integrations Tab */}
      {activeTab === 'integrations' && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">External services and how they connect into the system.</p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { name: 'Microsoft Outlook', color: 'bg-blue-600', type: 'Email / Webhook', desc: 'Lead intake from HD emails. Sales rep calendar sync. Outbound quote/contract emails.', flows: ['HD Lead → parseOutlookLeadEmail', 'Rep calendar → SchedulingDashboard', 'Quote sent → sendEmail'] },
              { name: 'SharePoint', color: 'bg-teal-600', type: 'File Storage', desc: 'Customer folder creation on sale. Quote PDFs, contracts, scope docs archived automatically.', flows: ['Sold → createSharePointCustomerFolder', 'Docs → exportSoldQuoteDocuments', 'Services → importSharePointQuotations'] },
              { name: 'Resend API', color: 'bg-emerald-600', type: 'Transactional Email', desc: 'All system-generated emails: quotes, contracts, POs, notifications, weekly digests.', flows: ['Quote → sendQuoteEmail', 'Contract → sendContractPDF', 'PO → sendPOEmail', 'Digest → dailySummaryEmail'] },
              { name: 'Stripe', color: 'bg-violet-600', type: 'Payments', desc: 'Customer card vault, setup intent for on-file charges, checkout sessions.', flows: ['Card → saveCardToVault', 'Charge → createCheckout', 'Setup → createSetupIntent'] },
              { name: 'Home Depot API', color: 'bg-orange-600', type: 'Lead Source / Status', desc: 'Inbound lead creation, SFI order outbound, status sync, survey questionnaires.', flows: ['Leads → hdLeadCreate / hdLeadIntake', 'Orders → hdSfiOrderOutbound', 'Status → hdLeadStatus'] },
              { name: 'Google Sheets', color: 'bg-green-600', type: 'Material Templates', desc: 'Rough material list template sheet read and updated for each project.', flows: ['Template → updateRoughMaterialSheet', 'Read → saveRoughMaterials'] },
              { name: 'DocRaptor', color: 'bg-rose-600', type: 'PDF Generation', desc: 'High-fidelity PDF generation for contracts, quotes, scope of work documents.', flows: ['Contract → sendContractPDF', 'Quote → generateQuotePDF', 'Scope → sendScopePDF'] },
              { name: 'Base44 AI (LLM)', color: 'bg-indigo-600', type: 'AI / Agents', desc: 'Smart assistant, rough materials advisor, operations assistant, quote comparison agent.', flows: ['Support → tricoast_assistant agent', 'Materials → rough_materials_advisor', 'Ops → operations_assistant'] },
            ].map(integ => (
              <div key={integ.name} className="bg-white rounded-2xl border shadow-sm overflow-hidden">
                <div className={`${integ.color} text-white px-4 py-3`}>
                  <div className="font-bold text-sm">{integ.name}</div>
                  <div className="text-[10px] opacity-80 font-medium uppercase tracking-wider mt-0.5">{integ.type}</div>
                </div>
                <div className="p-4 space-y-3">
                  <p className="text-xs text-muted-foreground">{integ.desc}</p>
                  <div>
                    <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-1.5">Key Flows</div>
                    <div className="space-y-1">
                      {integ.flows.map(f => (
                        <div key={f} className="text-[10px] font-mono bg-slate-50 border border-slate-200 rounded px-2 py-1 text-slate-600">{f}</div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}