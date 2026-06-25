import React from 'react';
import { Check } from 'lucide-react';

const steps = [
  { id: 'details', label: 'Quote Details', description: 'Customer & project info' },
  { id: 'services', label: 'Services', description: 'Labour & service lines' },
  { id: 'materials', label: 'Materials', description: 'Finished & rough materials' },
  { id: 'attachments', label: 'Drawings & Photos', description: 'Upload attachments' },
  { id: 'review', label: 'Review & Summary', description: 'Totals, notes & save' },
];

export default function QuoteStepNav({ activeStep, onStepClick, completedSteps = [] }) {
  return (
    <div className="flex items-center gap-0 overflow-x-auto pb-1">
      {steps.map((step, idx) => {
        const isActive = activeStep === step.id;
        const isCompleted = completedSteps.includes(step.id);
        const isClickable = isCompleted || isActive || idx === 0 || completedSteps.includes(steps[idx - 1]?.id);

        return (
          <React.Fragment key={step.id}>
            <button
              onClick={() => isClickable && onStepClick(step.id)}
              disabled={!isClickable}
              className={`flex items-center gap-2 px-4 py-3 rounded-lg transition-all shrink-0 text-left ${
                isActive
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : isCompleted
                  ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer'
                  : isClickable
                  ? 'text-muted-foreground hover:bg-muted cursor-pointer'
                  : 'text-muted-foreground/40 cursor-not-allowed'
              }`}
            >
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                isActive
                  ? 'bg-primary-foreground/20 text-primary-foreground'
                  : isCompleted
                  ? 'bg-emerald-500 text-white'
                  : 'bg-muted-foreground/20 text-muted-foreground'
              }`}>
                {isCompleted ? <Check className="w-3 h-3" /> : idx + 1}
              </div>
              <div className="hidden sm:block">
                <div className="text-xs font-semibold leading-none">{step.label}</div>
                <div className={`text-xs mt-0.5 ${isActive ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>{step.description}</div>
              </div>
            </button>
            {idx < steps.length - 1 && (
              <div className={`h-px w-4 shrink-0 mx-1 ${isCompleted ? 'bg-emerald-300' : 'bg-border'}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

export { steps };