import React from 'react';
import { Bot, Hand } from 'lucide-react';

/**
 * Compact badge showing whether a lead was created automatically (by the
 * Outlook / HD parser running as the app service identity) or manually (by a
 * real user — a rep typing it in or an admin pulling it through the HD intake
 * dashboard).
 *
 * Classification mirrors leadIntakeScope: a created_by that starts with
 * 'service+' means the automation wrote it; anything else is a person.
 */
export default function LeadOriginBadge({ lead }) {
  if (!lead) return null;
  const isAutomated = String(lead.created_by || '').startsWith('service+');
  return isAutomated ? (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700"
      title="Created automatically by the lead parser"
    >
      <Bot className="w-2.5 h-2.5" /> Automated
    </span>
  ) : (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700"
      title="Created manually by a user"
    >
      <Hand className="w-2.5 h-2.5" /> Manual
    </span>
  );
}