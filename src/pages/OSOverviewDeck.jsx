import React, { useState } from "react";
import pptxgen from "pptxgenjs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Download, FileText, Loader2 } from "lucide-react";

// Tri Coast OS brand palette
const BRAND = "F26522"; // TriCoast orange
const NAVY = "1F2A44";
const SLATE = "5B6B7F";
const LIGHT = "F4F6F9";

// High-level deck outline. Each section slide = title + subtitle + bullets.
const SECTIONS = [
  {
    title: "Lead Management & Intake",
    subtitle: "Capturing, routing, and nurturing every opportunity",
    bullets: [
      "Home Depot lead-email intake with Outlook polling and booking-ID de-duplication",
      "Auto lead numbering, store/district/region routing, and rep assignment rules",
      "Lead pipeline (New → In Progress → Sold/Lost) with status, closing reasons, and notes",
      "Project photos, documents, conversations, and site-visit scheduling on each lead",
      "Duplicate detection and lead-to-customer linking across addresses",
    ],
  },
  {
    title: "AI Lead Calling & Qualification",
    subtitle: "Automated voice qualification and appointment booking",
    bullets: [
      "Vapi-powered outbound calls with configurable qualification questions per lead type",
      "Route-aware, calendar-conflict-free site-visit scheduling via geocoded addresses",
      "Auto consultant allocation balancing store, lead type, capacity, and region",
      "Call recordings, transcripts, scoring, and live monitoring for managers",
      "Consent, opt-out, retry spacing, and calling-hours controls with audit trail",
    ],
  },
  {
    title: "Quote Builder & Sales",
    subtitle: "Building accurate, professional quotes fast",
    bullets: [
      "Service catalog with trade cost splits (labour, plumbing, electrical, HVAC)",
      "Quote templates, merge quotes for multi-scope jobs, and version history",
      "Per-trade scope of work, dependencies, permit/condo/management fees, and contingencies",
      "Quote preview, PDF generation, customer e-signature, and contract templates",
      "Approval workflows for custom line items and out-of-policy pricing",
    ],
  },
  {
    title: "Scheduling & Project Management",
    subtitle: "From sold quote to a run-ready job",
    bullets: [
      "Scheduling dashboard with readiness checks, action items, and trade timelines",
      "Contractor assignment per trade, job acceptance, and installer assignment",
      "Scope-of-work PDFs sent per trade with version tracking and audit logs",
      "Job start dates, customer delivery dates, and material-readiness gates",
      "PM dashboard with KPIs, checklists, briefings, and scope-change flagging",
    ],
  },
  {
    title: "Materials & Purchasing",
    subtitle: "Ordering, tracking, and receiving the right materials",
    bullets: [
      "Material orders with line items, vendor POs, and arrival/ETA tracking",
      "Rough materials generation (LLM) tied to scope changes and P1 verification",
      "PM material requests routed to purchasing with fulfillment status",
      "PO generation, duplicate alerts, audit logs, and SharePoint export",
      "Material returns, vendor directory, and high-material-cost alerts",
    ],
  },
  {
    title: "Finance Hub",
    subtitle: "Payments, commissions, and financial reporting",
    bullets: [
      "Three-payment milestone tracking with verification and decline/reprocess flows",
      "Consultant commission slabs, overrides, deductions, and billing windows",
      "Stripe card vault, addon contracts, and invoice reconciliation",
      "Subcontractor invoices, payments, and payout summaries",
      "Finance reporting: revenue, profit margins, disposal fees, and credits applied",
    ],
  },
  {
    title: "Subcontractor & Contractor Portal",
    subtitle: "A focused workspace for field partners",
    bullets: [
      "Role-based contractor dashboard: assigned jobs, acceptance, and scope documents",
      "Installer assignment, daily work logs, job completion checklists, and issue reporting",
      "Compliance tracking: credentials, badges, insurance, and expiry alerts",
      "Contractor invoice submission with payout summaries",
      "Job rough materials, documents, and notes threads",
    ],
  },
  {
    title: "HR & Compliance",
    subtitle: "People, onboarding, and documentation",
    bullets: [
      "Employee directory with roles, store assignments, and onboarding status",
      "Time-off records with leave coverage and automatic lead reassignment",
      "Document repository, compliance tracking, and legal pages",
      "Badge and credential expiry monitoring with daily alerts",
      "Installer directory and compliance reporting",
    ],
  },
  {
    title: "Communications & Notifications",
    subtitle: "Keeping the right people informed",
    bullets: [
      "Outbound quote, contract, scope, and PO emails with branded signatures",
      "Inbound email capture (Resend Inbound) with reply-to routing and body retrieval",
      "Role-based notification rules with CC configuration and escalation contacts",
      "Mentions, comments, customer replies, and approval-request notifications",
      "Job messaging threads and a unified Messages inbox",
    ],
  },
  {
    title: "Analytics & Reporting",
    subtitle: "Visibility across sales, operations, and finance",
    bullets: [
      "Manager overview with consultant performance ranked by sales",
      "Lead performance, win/loss, conversion, and revenue trend analytics",
      "Operations dashboard: pipeline KPIs, project calendar, payment milestones",
      "Excel exports for lead data and PDF exports for visual analytics",
      "Purchasing and finance dashboards with action items and briefings",
    ],
  },
  {
    title: "Security, Roles & Integrations",
    subtitle: "Enterprise-grade control and connectivity",
    bullets: [
      "Role-based access (admin, sales_manager, finance, scheduling, PM, contractor, …) with RLS",
      "Role PINs, passcode gate, action pins, and security audit logs",
      "Read-only mode and emergency kill switch for incident response",
      "Integrations: Outlook, SharePoint, Google Sheets, Vapi, Resend, Stripe, Home Depot",
      "Built on Base44: auth, database, workflows, backend functions, and mobile publishing",
    ],
  },
];

const PILLARS = [
  "Lead Management & Intake",
  "AI Lead Calling & Qualification",
  "Quote Builder & Sales",
  "Scheduling & Project Management",
  "Materials & Purchasing",
  "Finance Hub",
  "Subcontractor & Contractor Portal",
  "HR & Compliance",
  "Communications & Notifications",
  "Analytics & Reporting",
  "Security & Roles",
];

function addTitleSlide(pptx) {
  const slide = pptx.addSlide();
  slide.background = { color: NAVY };
  slide.addShape("rect", { x: 0, y: 0, w: 13.33, h: 0.18, fill: { color: BRAND } });
  slide.addText("Tri Coast OS", {
    x: 0.8, y: 2.4, w: 11.7, h: 1.2,
    fontSize: 54, bold: true, color: "FFFFFF", fontFace: "Arial",
  });
  slide.addText("End-to-End Renovation Sales & Operations Platform", {
    x: 0.8, y: 3.6, w: 11.7, h: 0.7,
    fontSize: 24, color: BRAND, fontFace: "Arial",
  });
  slide.addText("High-Level System Overview", {
    x: 0.8, y: 4.4, w: 11.7, h: 0.5,
    fontSize: 16, color: "C9D3E0", fontFace: "Arial",
  });
  slide.addText(new Date().toLocaleDateString("en-CA", { year: "numeric", month: "long" }), {
    x: 0.8, y: 6.6, w: 11.7, h: 0.4,
    fontSize: 12, color: "8A99AE", fontFace: "Arial", align: "left",
  });
}

function addWhatItIsSlide(pptx) {
  const slide = pptx.addSlide();
  slide.addText("What is Tri Coast OS?", {
    x: 0.8, y: 0.5, w: 11.7, h: 0.8, fontSize: 32, bold: true, color: NAVY, fontFace: "Arial",
  });
  slide.addShape("rect", { x: 0.8, y: 1.35, w: 2.2, h: 0.06, fill: { color: BRAND } });
  slide.addText(
    "Tri Coast OS is the single platform that runs Tri Coast Renovations — from the moment a Home Depot lead arrives, through AI qualification, quoting, scheduling, materials, finance, and field execution, to reporting and compliance.",
    { x: 0.8, y: 1.8, w: 11.7, h: 1.6, fontSize: 20, color: SLATE, fontFace: "Arial", lineSpacing: 30 }
  );
  slide.addText("One system of record for sales, operations, and finance.", {
    x: 0.8, y: 3.7, w: 11.7, h: 0.6, fontSize: 18, bold: true, color: BRAND, fontFace: "Arial",
  });
  const boxes = [
    { t: "Capture", d: "Leads in, auto-routed" },
    { t: "Qualify", d: "AI calling & scoring" },
    { t: "Quote", d: "Catalog-driven quotes" },
    { t: "Schedule", d: "Trade & contractor ready" },
    { t: "Deliver", d: "Materials & field work" },
    { t: "Get Paid", d: "Payments & commissions" },
  ];
  const bw = 1.9, gap = 0.15, startX = 0.8, y = 4.8;
  boxes.forEach((b, i) => {
    const x = startX + i * (bw + gap);
    slide.addShape("roundRect", { x, y, w: bw, h: 1.5, rectRadius: 0.08, fill: { color: LIGHT }, line: { color: "DDE3EC", width: 1 } });
    slide.addText(b.t, { x, y: y + 0.18, w: bw, h: 0.5, fontSize: 16, bold: true, color: NAVY, fontFace: "Arial", align: "center" });
    slide.addText(b.d, { x, y: y + 0.7, w: bw, h: 0.6, fontSize: 11, color: SLATE, fontFace: "Arial", align: "center" });
  });
}

function addPillarsSlide(pptx) {
  const slide = pptx.addSlide();
  slide.addText("Platform at a Glance", {
    x: 0.8, y: 0.5, w: 11.7, h: 0.8, fontSize: 32, bold: true, color: NAVY, fontFace: "Arial",
  });
  slide.addShape("rect", { x: 0.8, y: 1.35, w: 2.2, h: 0.06, fill: { color: BRAND } });
  const cols = 3, cw = 3.9, ch = 1.25, gx = 0.25, gy = 0.25, sx = 0.8, sy = 1.7;
  PILLARS.forEach((p, i) => {
    const r = Math.floor(i / cols), c = i % cols;
    const x = sx + c * (cw + gx), y = sy + r * (ch + gy);
    slide.addShape("roundRect", { x, y, w: cw, h: ch, rectRadius: 0.06, fill: { color: LIGHT }, line: { color: "DDE3EC", width: 1 } });
    slide.addShape("rect", { x, y, w: 0.1, h: ch, fill: { color: BRAND } });
    slide.addText(String(i + 1).padStart(2, "0"), {
      x: x + 0.22, y: y + 0.14, w: 0.7, h: 0.4, fontSize: 12, bold: true, color: BRAND, fontFace: "Arial",
    });
    slide.addText(p, {
      x: x + 0.22, y: y + 0.4, w: cw - 0.4, h: 0.7, fontSize: 14, bold: true, color: NAVY, fontFace: "Arial", valign: "top",
    });
  });
}

function addSectionSlide(pptx, s) {
  const slide = pptx.addSlide();
  slide.addShape("rect", { x: 0, y: 0, w: 13.33, h: 1.25, fill: { color: NAVY } });
  slide.addShape("rect", { x: 0, y: 1.25, w: 13.33, h: 0.06, fill: { color: BRAND } });
  slide.addText(s.title, {
    x: 0.8, y: 0.22, w: 11.7, h: 0.7, fontSize: 26, bold: true, color: "FFFFFF", fontFace: "Arial",
  });
  slide.addText(s.subtitle, {
    x: 0.8, y: 0.85, w: 11.7, h: 0.35, fontSize: 13, color: "C9D3E0", fontFace: "Arial",
  });
  slide.addText(
    s.bullets.map((b) => ({ text: b, options: { bullet: { code: "2022" }, indentLevel: 0 } })),
    {
      x: 0.8, y: 1.7, w: 11.7, h: 5.2, fontSize: 17, color: "2B3A55", fontFace: "Arial",
      lineSpacing: 30, paraSpaceAfter: 12, valign: "top",
    }
  );
}

function addOutcomesSlide(pptx) {
  const slide = pptx.addSlide();
  slide.background = { color: NAVY };
  slide.addShape("rect", { x: 0, y: 0, w: 13.33, h: 0.18, fill: { color: BRAND } });
  slide.addText("Why Tri Coast OS", {
    x: 0.8, y: 0.7, w: 11.7, h: 0.9, fontSize: 40, bold: true, color: "FFFFFF", fontFace: "Arial",
  });
  slide.addText("One connected platform replaces a stack of disconnected tools.", {
    x: 0.8, y: 1.7, w: 11.7, h: 0.6, fontSize: 18, color: BRAND, fontFace: "Arial",
  });
  const items = [
    { t: "Faster lead response", d: "AI qualification and auto-routing shrink time-to-first-touch." },
    { t: "Accurate quotes", d: "Catalog-driven pricing with trade splits and approval guardrails." },
    { t: "Run-ready jobs", d: "Scheduling readiness, contractor acceptance, and material gating." },
    { t: "Cleaner finances", d: "Payment milestones, commission accuracy, and audit trails." },
    { t: "Field visibility", d: "Contractor portal, PM briefings, and live dashboards." },
    { t: "Control & compliance", d: "Roles, RLS, PINs, audit logs, and integrations with the tools you use." },
  ];
  const cols = 2, cw = 5.85, ch = 1.35, gx = 0.3, gy = 0.2, sx = 0.8, sy = 2.6;
  items.forEach((it, i) => {
    const r = Math.floor(i / cols), c = i % cols;
    const x = sx + c * (cw + gx), y = sy + r * (ch + gy);
    slide.addShape("roundRect", { x, y, w: cw, h: ch, rectRadius: 0.06, fill: { color: "2A3A57" }, line: { color: "3A4D6E", width: 1 } });
    slide.addText(it.t, { x: x + 0.2, y: y + 0.15, w: cw - 0.4, h: 0.4, fontSize: 15, bold: true, color: BRAND, fontFace: "Arial" });
    slide.addText(it.d, { x: x + 0.2, y: y + 0.55, w: cw - 0.4, h: 0.7, fontSize: 12, color: "C9D3E0", fontFace: "Arial", valign: "top", lineSpacing: 16 });
  });
}

async function buildDeck() {
  const pptx = new pptxgen();
  pptx.layout = "LAYOUT_WIDE"; // 13.33 x 7.5
  pptx.author = "Tri Coast Renovations";
  pptx.title = "Tri Coast OS — High-Level Overview";

  addTitleSlide(pptx);
  addWhatItIsSlide(pptx);
  addPillarsSlide(pptx);
  SECTIONS.forEach((s) => addSectionSlide(pptx, s));
  addOutcomesSlide(pptx);

  await pptx.writeFile({ fileName: "TriCoast-OS-Overview.pptx" });
}

export default function OSOverviewDeck() {
  const [building, setBuilding] = useState(false);

  const handleBuild = async () => {
    setBuilding(true);
    try {
      await buildDeck();
    } finally {
      setBuilding(false);
    }
  };

  return (
    <div className="min-h-screen bg-background p-4 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-foreground">Tri Coast OS — Overview Deck</h1>
            <p className="text-muted-foreground mt-1">A high-level PowerPoint of the platform, its modules, and the value it delivers.</p>
          </div>
          <Button size="lg" onClick={handleBuild} disabled={building} className="shrink-0">
            {building ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {building ? "Building…" : "Download PowerPoint"}
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><FileText className="w-4 h-4 text-primary" />Deck outline</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-2 text-sm">
              <li className="font-medium">1. Tri Coast OS — title</li>
              <li className="font-medium">2. What is Tri Coast OS?</li>
              <li className="font-medium">3. Platform at a glance (pillars)</li>
              {SECTIONS.map((s, i) => (
                <li key={s.title} className="pl-4 text-muted-foreground">
                  <span className="font-medium text-foreground">{i + 4}.</span> {s.title}
                </li>
              ))}
              <li className="font-medium">{SECTIONS.length + 4}. Why Tri Coast OS (outcomes)</li>
            </ol>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {SECTIONS.map((s) => (
            <Card key={s.title}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{s.title}</CardTitle>
                <p className="text-xs text-muted-foreground">{s.subtitle}</p>
              </CardHeader>
              <CardContent>
                <ul className="text-xs text-muted-foreground space-y-1 list-disc pl-4">
                  {s.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}