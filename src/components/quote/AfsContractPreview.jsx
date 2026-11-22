import React, { useMemo } from 'react';
import { buildContractHtmlForQuote } from '@/lib/buildContractHtmlForQuote';

/**
 * Renders the AFS add-on quote preview using the exact same contract HTML the
 * signed contract PDF is built from (buildAddOnContractHTML via
 * buildContractHtmlForQuote), so the on-screen preview matches the customer-
 * facing document. The HTML is shown inside a responsive iframe so its layout
 * is identical to the printed/signed PDF.
 */
export default function AfsContractPreview({ quote, services, materials, sourceQuotes = [] }) {
  const { html } = useMemo(
    () => buildContractHtmlForQuote(quote, services, materials, sourceQuotes.filter(Boolean)),
    [quote, services, materials, sourceQuotes]
  );

  return (
    <div className="bg-white text-[#111] rounded-xl shadow-lg overflow-hidden max-w-4xl mx-auto">
      <iframe
        title={`AFS contract preview — ${quote?.quote_number || ''}`}
        srcDoc={html}
        className="w-full bg-white"
        style={{ minHeight: '70vh', border: 0 }}
      />
    </div>
  );
}