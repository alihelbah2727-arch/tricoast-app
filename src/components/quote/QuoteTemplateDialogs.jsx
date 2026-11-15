import React from 'react';
import SaveTemplateDialog from '@/components/quote/SaveTemplateDialog';
import LoadTemplateDialog from '@/components/quote/LoadTemplateDialog';

/**
 * The two template dialogs the Quote Builder opens: saving the active
 * renovation section's lines as a reusable template, and loading a template
 * into that section (filtered to its renovation type).
 */
export default function QuoteTemplateDialogs({
  saveOpen,
  onSaveClose,
  loadOpen,
  onLoadClose,
  quote,
  serviceLines,
  materialLines,
  renovationType,
  onLoad,
}) {
  return (
    <>
      <SaveTemplateDialog
        isOpen={saveOpen}
        onClose={onSaveClose}
        quote={quote}
        serviceLines={serviceLines}
        materialLines={materialLines}
      />
      <LoadTemplateDialog
        isOpen={loadOpen}
        onClose={onLoadClose}
        renovationType={renovationType}
        onLoad={onLoad}
      />
    </>
  );
}