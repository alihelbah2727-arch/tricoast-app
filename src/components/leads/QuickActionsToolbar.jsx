import { Mail, FilePlus2, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import QuickLogCallPopover from '@/components/leads/QuickLogCallPopover';

export default function QuickActionsToolbar({ lead, onEmail, onLogCall, onCreateQuote, onMoveToSold, className = '' }) {
  const isSold = lead.status === 'Sold';
  const items = [
    { key: 'email', label: lead.email ? 'Email Customer' : 'No email on file', icon: Mail, disabled: !lead.email, onClick: onEmail },
    { key: 'quote', label: 'Create Quote', icon: FilePlus2, disabled: false, onClick: onCreateQuote },
    { key: 'sold', label: isSold ? 'Already Sold' : 'Move to Sold', icon: CheckCircle2, disabled: isSold, hidden: isSold, onClick: onMoveToSold, soldAction: true },
  ];

  return (
    <TooltipProvider delayDuration={150}>
      <div className={`flex items-center gap-0.5 ${className}`} onClick={e => e.stopPropagation()}>
        <QuickLogCallPopover lead={lead} onAfterLog={onLogCall} />
        {items.filter(it => !it.hidden).map(it => {
          const Icon = it.icon;
          return (
            <Tooltip key={it.key}>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Button
                    variant="ghost"
                    size="icon"
                    className={`h-6 w-6 ${it.soldAction ? 'text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50' : ''}`}
                    disabled={it.disabled}
                    onClick={(e) => { e.stopPropagation(); if (!it.disabled) it.onClick(lead); }}
                    aria-label={it.label}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="top">{it.label}</TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    </TooltipProvider>
  );
}