import React from 'react';
import { ArrowRight, Circle } from 'lucide-react';

export default function SOPWorkflowDiagram({ steps, title }) {
  return (
    <div className="mb-6">
      <h4 className="text-base font-semibold text-slate-800 mb-4">{title}</h4>
      <div className="relative">
        {steps.map((step, index) => (
          <div key={index} className="flex items-start gap-4 mb-4">
            <div className="flex flex-col items-center">
              <div className="w-8 h-8 rounded-full bg-orange-500 text-white flex items-center justify-center font-bold text-sm shrink-0">
                {index + 1}
              </div>
              {index < steps.length - 1 && (
                <div className="w-0.5 h-12 bg-slate-300 mt-2" />
              )}
            </div>
            <div className="flex-1 pb-4">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1">
                    <h5 className="font-semibold text-slate-800 mb-1">{step.title}</h5>
                    {step.description && (
                      <p className="text-sm text-slate-600 mb-2">{step.description}</p>
                    )}
                    {step.details && (
                      <ul className="text-sm text-slate-600 space-y-1 list-disc list-inside">
                        {step.details.map((detail, i) => (
                          <li key={i}>{detail}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {step.trigger && (
                    <div className="shrink-0">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-orange-600 bg-orange-50 px-2 py-1 rounded">
                        <ArrowRight className="w-3 h-3" />
                        {step.trigger}
                      </span>
                    </div>
                  )}
                </div>
                {step.outcome && (
                  <div className="mt-3 pt-3 border-t border-slate-200">
                    <p className="text-xs text-slate-500">
                      <strong>Outcome:</strong> {step.outcome}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}