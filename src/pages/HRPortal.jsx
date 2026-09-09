import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Users, HardHat, Shield, FileText, Scale, ArrowRight, BarChart2, ClipboardList, FolderOpen, PenLine, Briefcase, Store, UserPlus, Building2 } from 'lucide-react';
import HRStatsPanel from '@/components/hr/HRStatsPanel';
import OnboardingStatusWidget from '@/components/hr/OnboardingStatusWidget';
import WhoIsOutWidget from '@/components/hr/WhoIsOutWidget';
import SignatureEditor from '@/components/settings/SignatureEditor';

const HR_CARDS = [
  {
    title: 'Internal Staff Directory',
    description: 'View and manage employee records, documents, and team assignments.',
    icon: Users,
    path: '/hr/staff',
    color: 'bg-blue-100 text-blue-700',
  },
  {
    title: 'External Installers',
    description: 'Browse contractor and installer profiles across all regions.',
    icon: HardHat,
    path: '/hr/installers',
    color: 'bg-indigo-100 text-indigo-700',
  },
  {
    title: 'Subcontractors',
    description: 'Manage subcontractor profiles, trades, compliance, and contacts.',
    icon: Building2,
    path: '/subcontractors',
    color: 'bg-cyan-100 text-cyan-700',
  },
  {
    title: 'Compliance Center',
    description: 'Track contractor credentials, certifications, and compliance status.',
    icon: Shield,
    path: '/hr/compliance',
    color: 'bg-emerald-100 text-emerald-700',
  },
  {
    title: 'Legal',
    description: 'Employment contracts, NDAs, policies, and legal documentation.',
    icon: Scale,
    path: '/hr/legal',
    color: 'bg-purple-100 text-purple-700',
  },
  {
    title: 'Docs',
    description: 'Upload and organize signed contracts, onboarding docs, and HR records.',
    icon: FolderOpen,
    path: '/hr/documents',
    color: 'bg-rose-100 text-rose-700',
  },
];

const ONBOARDING_ACTIONS = [
  {
    title: 'Onboard Office Staff',
    description: 'Start the Office Staff & Management onboarding checklist for a new hire.',
    icon: Briefcase,
    path: '/hr/staff',
    state: { startOnboarding: 'office' },
    color: 'bg-blue-100 text-blue-700',
  },
  {
    title: 'Onboard Sales Consultant',
    description: 'Start the Sales Consultant onboarding checklist for a new field hire.',
    icon: Store,
    path: '/hr/staff',
    state: { startOnboarding: 'sales' },
    color: 'bg-amber-100 text-amber-700',
  },
  {
    title: 'Onboard Subcontractor',
    description: 'Start the subcontractor onboarding checklist for a new trade partner.',
    icon: HardHat,
    path: '/subcontractors',
    state: { startOnboarding: 'subcontractor' },
    color: 'bg-emerald-100 text-emerald-700',
  },
];

function NavCard({ title, description, icon: Icon, path, color, state }) {
  const navigate = useNavigate();
  return (
    <Card
      className="p-6 flex flex-col gap-4 cursor-pointer hover:shadow-md transition-shadow group"
      onClick={() => navigate(path, state ? { state } : undefined)}
    >
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${color}`}>
        <Icon className="w-6 h-6" />
      </div>
      <div className="flex-1">
        <h3 className="font-semibold text-base">{title}</h3>
        <p className="text-sm text-muted-foreground mt-1">{description}</p>
      </div>
      <div className="flex items-center text-xs font-medium text-primary gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        Open <ArrowRight className="w-3.5 h-3.5" />
      </div>
    </Card>
  );
}

export default function HRPortal() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">HR Portal</h1>
        <p className="text-sm text-muted-foreground mt-1">Manage employee records, contractor assignments, and compliance across all regions.</p>
      </div>

      <HRStatsPanel />

      <WhoIsOutWidget />

      <OnboardingStatusWidget />

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <BarChart2 className="w-5 h-5 text-blue-600" />
          <h2 className="text-lg font-semibold">HR Modules</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {HR_CARDS.map(card => <NavCard key={card.path} {...card} />)}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <UserPlus className="w-5 h-5 text-primary" />
          <h2 className="text-lg font-semibold">Start Onboarding</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {ONBOARDING_ACTIONS.map(card => <NavCard key={card.title} {...card} />)}
        </div>
      </section>

      <SignatureSection />
    </div>
  );
}

function SignatureSection() {
  const [open, setOpen] = useState(false);
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <PenLine className="w-5 h-5 text-primary" />
        <h2 className="text-lg font-semibold">Email Signature</h2>
      </div>
      <Card className="p-6">
        {!open ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-medium">Brand Email Signature Builder</h3>
              <p className="text-sm text-muted-foreground mt-1">
                Generate your TriCoast-branded email signature, save it, and it will be automatically embedded in your outgoing quote, contract, material list, PO and scope emails.
              </p>
            </div>
            <button
              onClick={() => setOpen(true)}
              className="shrink-0 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              Open Builder <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <SignatureEditor />
        )}
      </Card>
    </section>
  );
}