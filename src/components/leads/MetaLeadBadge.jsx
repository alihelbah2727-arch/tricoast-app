import React from 'react';
import { parseMetaLead } from '@/lib/metaLead';

/**
 * Compact badge marking a lead that arrived through a Meta (Facebook /
 * Instagram) lead form. Renders nothing for every other lead source, so it can
 * be dropped into a row without any other condition.
 */
export default function MetaLeadBadge({ lead }) {
  if (!lead || !parseMetaLead(lead)) return null;
  return (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700"
      title="Arrived through a Meta lead form"
    >
      <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" /> Meta
    </span>
  );
}