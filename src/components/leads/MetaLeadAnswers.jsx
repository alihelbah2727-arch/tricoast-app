// Shows the form answers a customer submitted on a Facebook / Instagram lead form.
import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Facebook } from 'lucide-react';
import { parseMetaLead } from '@/lib/metaLead';
import { cn } from '@/lib/utils';

export default function MetaLeadAnswers({ lead, className = '' }) {
  const data = parseMetaLead(lead);
  if (!data) return null;
  if (!data.answers.length && !data.details.length) return null;

  return (
    <Card className={cn('border-blue-200/70 bg-blue-50/40', className)}>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Facebook className="w-4 h-4 text-blue-600" />
            Facebook form answers
          </CardTitle>
          {data.campaign && (
            <span className="text-[11px] text-muted-foreground truncate max-w-[50%]">{data.campaign}</span>
          )}
        </div>
      </CardHeader>
      <CardContent className="pt-0 space-y-3">
        {data.answers.length > 0 && (
          <div className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
            {data.answers.map((answer, i) => (
              <div key={`${answer.label}-${i}`} className="min-w-0">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{answer.label}</p>
                <p className="text-sm font-medium break-words">{answer.value}</p>
              </div>
            ))}
          </div>
        )}

        {data.details.length > 0 && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-blue-200/60 pt-2">
            {data.details.map((detail) => (
              <span key={detail.label} className="text-[11px] text-muted-foreground">
                {detail.label}: <span className="text-foreground/80">{detail.value}</span>
              </span>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}