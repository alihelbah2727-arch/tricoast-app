import React from 'react';
import { Section, SubSection, Table, Alert } from '@/components/systemdocs/DocPrimitives';
import { DOCUMENT_GROUPS, DOCUMENT_INVENTORY_NOTE } from '@/lib/documentInventory';

// Section 18 of the System Documentation manual: every document and file the
// system can produce, grouped by the area that generates it.
export default function DocumentsInventorySection() {
  return (
    <Section title="18. Documents & PDF Inventory" id="documents-inventory">
      <p className="text-sm text-slate-600 mb-4">
        Every document and file the system can produce, grouped by the area that generates it.
      </p>
      {DOCUMENT_GROUPS.map(group => (
        <SubSection key={group.title} title={group.title}>
          <Table
            headers={['Document', 'What It Contains', 'Generated From / Delivered As']}
            rows={group.rows}
          />
        </SubSection>
      ))}
      <Alert type="info">{DOCUMENT_INVENTORY_NOTE}</Alert>
    </Section>
  );
}