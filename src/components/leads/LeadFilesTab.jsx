// Files tab in Lead Details — photos, files received with the lead email, and
// lead documents side by side as labeled sections, sharing one transfer-to-quote
// selection so attachments and photos can be pushed onto the newest quote.
import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import LeadPhotosSection from '@/components/leads/files/LeadPhotosSection';
import LeadEmailAttachmentsSection from '@/components/leads/files/LeadEmailAttachmentsSection';
import LeadDocumentsSection from '@/components/leads/files/LeadDocumentsSection';

export default function LeadFilesTab({ lead, customerQuotes = [], onLeadUpdate }) {
  const [selected, setSelected] = useState([]);
  const [transferring, setTransferring] = useState(false);
  const canTransferToQuote = customerQuotes.length > 0;
  const targetQuote = customerQuotes[0] || null;

  const isSelected = (url) => selected.some(a => a.url === url);

  const toggleSelect = (item) => {
    setSelected(prev =>
      prev.some(a => a.url === item.url)
        ? prev.filter(a => a.url !== item.url)
        : [...prev, item]
    );
  };

  const handleTransfer = async () => {
    if (!selected.length || !targetQuote) return;
    setTransferring(true);
    for (const att of selected) {
      await base44.entities.QuoteAttachment.create({
        quote_id: targetQuote.id,
        file_name: att.name,
        file_url: att.url,
        file_type: att.content_type || (att.url?.match(/\.(png|jpg|jpeg|gif|webp)/i) ? 'image/' + att.url.split('.').pop() : 'application/octet-stream'),
        attachment_type: att.content_type?.startsWith('image') ? 'Photo' : 'Other',
      });
    }
    const count = selected.length;
    setSelected([]);
    setTransferring(false);
    toast.success(`${count} attachment(s) transferred to quote ${targetQuote.quote_number}`);
  };

  return (
    <div className="space-y-4">
      <LeadPhotosSection
        lead={lead}
        onLeadUpdate={onLeadUpdate}
        canTransferToQuote={canTransferToQuote}
        quoteNumber={targetQuote?.quote_number}
        onToggleSelect={toggleSelect}
        isSelected={isSelected}
        onTransfer={handleTransfer}
        transferring={transferring}
      />
      <LeadEmailAttachmentsSection
        lead={lead}
        canTransferToQuote={canTransferToQuote}
        quoteNumber={targetQuote?.quote_number}
        selectedCount={selected.length}
        onToggleSelect={toggleSelect}
        isSelected={isSelected}
        onTransfer={handleTransfer}
        transferring={transferring}
      />
      <LeadDocumentsSection lead={lead} onLeadUpdate={onLeadUpdate} />
    </div>
  );
}