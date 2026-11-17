import React, { useEffect } from 'react';
import { X, HelpCircle, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AFS_GUIDE_FR, useAfsLabels } from '@/lib/i18n/afsFr';
import { useLanguage } from '@/lib/LanguageContext';

const C = {
  slate: '#0f172a',
  white: '#ffffff',
  subtle: '#f8fafc',
  border: '#e2e8f0',
  emerald: '#10b981',
  amber: '#f59e0b',
  amberBadgeBg: '#fef3c7',
  amberBadgeText: '#92400e',
  textPrimary: '#0f172a',
  textSecondary: '#64748b',
};

const SECTIONS = [
  {
    title: '1. What this screen is for',
    items: [
      'An AFS add-on is a change order on a contract that is already sold. It records what changed after the sale and what the customer is charged or credited for it.',
      'It never rewrites the original contract. The original line is credited in full and the new value charged in full, so the contract reads as one clear credit and one clear charge.',
      'The add-on is internal until you send its contract from the AFS preview. Nothing reaches the customer from this screen.',
    ],
  },
  {
    title: '2. Opening the configurator',
    items: [
      'From a sold quote in the Quote Builder, click "Material AFS/Add-on/Credits". The configurator opens with that contract\'s material and service lines loaded.',
      'Update mode edits the add-on that already exists and keeps its saved adjustments.',
      'When an add-on is sold, "Create New AFS Add-on" starts a fresh change order instead of editing the locked one.',
    ],
  },
  {
    title: '3. Materials',
    items: [
      'Expand the Material section. Every material line from the sold contract is listed with its quantity and unit price.',
      '"Change" opens the editor for a line: Material Title, SKU, Description, Quantity, and AFS Sold Unit Price. Save keeps your edits, Cancel restores the line.',
      'The Material Title field is a searchable picker. Picking a catalog material auto-fills its SKU, description, and unit price.',
      'Materials you saved yourself appear at the top of the list tagged "Mine" (see section 4).',
      'Editing a sold line opens a blank replacement form on purpose: enter the replacement material and its price, the original is credited back automatically.',
      '"Add Add-on Item" adds a brand-new material, charged in full.',
      '"Remove" on a sold line credits it back to the customer in full. Removed lines are listed below with a "Restore" action.',
    ],
  },
  {
    title: '4. Saving your own materials',
    items: [
      'Open the Material Title picker, type the material name, then choose "Add … to my materials" at the bottom of the list.',
      'Add an optional SKU and unit price, then click "Save to my materials". It is saved to your own private list and applied to the line you are editing.',
      'Your materials are private to your account, appear tagged "Mine" in the picker, and never change the shared material catalog.',
      'Saving the same name again updates that entry instead of creating a duplicate.',
    ],
  },
  {
    title: '5. Services',
    items: [
      '"Add Service" adds scope and charges it in full; only the line name, price, and quantity matter for the change order.',
      '"Remove" on a sold service credits it back; Restore puts it back.',
      'A custom line item needs a name and a positive unit price, and it goes to admin approval before it is final.',
    ],
  },
  {
    title: '6. Reading the numbers',
    items: [
      'The banner compares the Original Total with the Cost Difference: the pre-tax total of everything you changed, added, or credited.',
      'Each edited material line shows an "AFS $/unit" badge with that line\'s cost difference.',
      'The "Contract notes preview · what changed" block lists every adjustment line by line. This is exactly what prints on the add-on contract, so read it before you save.',
      '"Service pricing shown / hidden" controls whether service pricing prints on the customer\'s contract. Material pricing always shows.',
      'Contingency is internal only. It is never added to the add-on total and never appears on the customer\'s contract.',
    ],
  },
  {
    title: '7. Drafts and saving',
    items: [
      'Your work is auto-saved as a private draft while you edit, so a refresh or a device switch does not lose it. "Unsaved changes" means the draft has not been committed to the add-on yet.',
      'Ctrl/Cmd + S (or the green button) creates or updates the add-on, clears the draft, and opens the add-on preview.',
      'Clear All wipes every adjustment, including the ones already saved on the add-on, and resets the screen to the original contract. It cannot be undone.',
    ],
  },
];

const CAUTIONS = [
  'A sold or paid-in-full AFS add-on is locked: consultants cannot edit it, only admins can override.',
  'Do not remove a line and re-add it just to change its price. Edit the line instead so the contract shows one credit and one charge, not two changes.',
  'Clear All is permanent for saved add-ons. Check the contract notes preview before you use it.',
];

export default function AfsConsultantGuide({ open, onClose }) {
  const tx = useAfsLabels();
  const { isFrench } = useLanguage();
  const sections = isFrench ? AFS_GUIDE_FR.sections : SECTIONS;
  const cautions = isFrench ? AFS_GUIDE_FR.cautions : CAUTIONS;
  useEffect(() => {
    if (!open) return;
    const handler = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-3"
      style={{ background: 'rgba(15,23,42,0.55)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-lg border shadow-2xl"
        style={{ background: C.white, borderColor: C.border }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b" style={{ background: C.slate, borderColor: C.slate }}>
          <div className="flex items-center gap-2.5 min-w-0">
            <HelpCircle className="w-5 h-5 shrink-0" style={{ color: C.emerald }} />
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-[0.05em] font-semibold" style={{ color: '#94a3b8' }}>{tx('Consultant guide')}</div>
              <div className="text-base font-semibold truncate" style={{ color: C.white, fontFamily: 'Plus Jakarta Sans, Inter, sans-serif' }}>
                {tx('Using the AFS Configurator')}
              </div>
            </div>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-md shrink-0" style={{ color: '#cbd5e1' }} title={tx('Close')}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4" style={{ background: C.subtle }}>
          <p className="text-xs leading-relaxed" style={{ color: C.textSecondary }}>
            {tx('This is the full walkthrough for consultants: how a change order is built, how materials and services are adjusted, and how to read the numbers before you save.')}
          </p>

          {sections.map((section) => (
            <div key={section.title} className="rounded-md border px-3.5 py-3" style={{ background: C.white, borderColor: C.border }}>
              <div className="text-xs font-semibold mb-2" style={{ color: C.textPrimary }}>{section.title}</div>
              <ul className="space-y-1.5">
                {section.items.map((item, i) => (
                  <li key={i} className="flex gap-2 text-[11.5px] leading-relaxed" style={{ color: C.textPrimary }}>
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: C.emerald }} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div className="rounded-md border px-3.5 py-3" style={{ background: '#fffbeb', borderColor: '#fde68a' }}>
            <div className="flex items-center gap-2 mb-2">
              <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: C.amberBadgeText }} />
              <div className="text-xs font-semibold" style={{ color: C.amberBadgeText }}>{tx('Watch out for')}</div>
            </div>
            <ul className="space-y-1.5">
              {cautions.map((item, i) => (
                <li key={i} className="text-[11.5px] leading-relaxed" style={{ color: C.amberBadgeText }}>• {item}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="px-5 py-3 border-t flex items-center justify-between gap-3" style={{ background: C.white, borderColor: C.border }}>
          <span className="text-[11px]" style={{ color: C.textSecondary }}>{tx('Press Esc to close this guide.')}</span>
          <Button onClick={onClose} className="h-9 px-5 text-xs font-semibold gap-1.5" style={{ background: C.emerald, color: C.white, borderRadius: 6 }}>
            <CheckCircle2 className="w-3.5 h-3.5" /> {tx('Got it')}
          </Button>
        </div>
      </div>
    </div>
  );
}