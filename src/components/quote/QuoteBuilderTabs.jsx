import React from 'react';
import { FileText, Wrench, Hammer, Paperclip, ClipboardList, MessageSquare, CheckCircle2, Mail, GitBranch } from 'lucide-react';

/**
 * Compact sticky section bar for the Quote Builder. Purely navigational —
 * scrolling/active-section state stays in the page.
 */
export default function QuoteBuilderTabs({ t, isEstimator, isSalesRep, isPOOrderer, isAdmin, activeSection, onSelect, newReplyCount }) {
  const tabs = [
    { id: 'details', label: t('builder.tab.details'), icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'services', label: t('builder.tab.services'), icon: <Wrench className="w-3.5 h-3.5" /> },
    { id: 'materials', label: t('builder.tab.materials'), icon: <Hammer className="w-3.5 h-3.5" /> },
    { id: 'attachments', label: t('builder.tab.drawings'), icon: <Paperclip className="w-3.5 h-3.5" /> },
    ...(!isEstimator && !isSalesRep && !isPOOrderer ? [{ id: 'reporting', label: t('builder.tab.reporting'), icon: <ClipboardList className="w-3.5 h-3.5" /> }] : []),
    { id: 'notes', label: t('builder.tab.notes'), icon: <MessageSquare className="w-3.5 h-3.5" /> },
    { id: 'approvals', label: t('builder.tab.approvals'), icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
    { id: 'communication', label: t('builder.tab.communication'), icon: <Mail className="w-3.5 h-3.5" /> },
    ...(isAdmin || isSalesRep ? [{ id: 'version-history', label: t('builder.tab.versions'), icon: <GitBranch className="w-3.5 h-3.5" /> }] : []),
  ];

  return (
    <div className="sticky top-0 z-20 isolate bg-background/95 backdrop-blur border-b -mx-6 px-3 flex gap-0.5 overflow-x-auto">
      {tabs.map(tab => (
        <button
          key={tab.id}
          onClick={() => onSelect(tab.id)}
          className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
            activeSection === tab.id
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          {tab.icon}
          {tab.label}
          {tab.id === 'communication' && newReplyCount > 0 && (
            <span className="ml-1 inline-flex items-center justify-center min-w-[16px] h-[16px] px-1 text-[10px] font-bold rounded-full bg-primary text-primary-foreground">
              {newReplyCount}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}