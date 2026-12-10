// Inventory of every document and file the system can produce.
// Rendered on the System Documentation page (admin only).

export const DOCUMENT_GROUPS = [
  {
    title: 'Customer-Facing Sales Documents',
    rows: [
      ['Quote PDF', 'Priced proposal: service lines grouped by trade, materials, management fee / condo / permit / contingency, materials markup, subtotal, tax and total.', 'DocRaptor (getQuotePdfUrl, trackAndRedirectPdf, generateQuotePDF). Opened from Quote Preview, Customer Portal, Email Logs, and attached to quote emails.'],
      ['Quote Preview document', 'The same quote rendered on screen for internal review and print before sending.', 'Quote Builder → Quote Preview.'],
      ['Scope of Work document', 'Trade-by-trade scope wording plus material allowances, printable. Rendered in French when the customer\'s quote is French.', 'Quote Preview → Scope of Work (ScopeOfWorkPDF).'],
      ['Contract PDF — Home Depot Proposal & Agreement', 'Standard customer contract: scope, pricing, terms and signature blocks.', 'buildContractHtmlForQuote → getContractPdfUrl / sendContractPDF.'],
      ['Contract PDF — TriCoast Private', 'Private-job contract template, used when the quote or its source lead is marked private.', 'buildContractHtmlForQuote (is_private flag).'],
      ['Contract PDF — Alberta / BC / Quebec / Tile Install', 'Region-specific legal wording and tax label (GST or HST); the Quebec version is French. Tile Install has its own contract.', 'contractUtils, quebecContract, tileInstallContract.'],
      ['AFS add-on contract', 'Contract for an AFS change order, with the option to hide all pricing columns.', 'AfsContractPreview / buildContractHtmlForQuote.'],
      ['Signed contract PDF', 'The customer-signed contract, stored and emailed as signed-contract-<quote>.pdf.', 'Signing page → submitCustomerSignature, sendSignedContractNotification.'],
      ['AFS change-order tables', 'Original vs new price adjustment rows shown inside AFS contracts and AFS purchase orders.', 'afsChangeRows, used by the contract and PO builders.'],
      ['Customer Portal documents', 'Quote and contract PDFs the customer downloads from their portal.', 'Customer Portal (token-gated).'],
    ],
  },
  {
    title: 'Trade & Subcontractor Documents',
    rows: [
      ['Trade Scope of Work PDF', 'One trade\'s scope (Labour, Plumbing, Electrical, HVAC): scope items, contractor block, permit notice, installer pricing and totals.', 'buildTradeScopeHtml → sendScopePDF (emailed), getTradeScopePdfUrl (Scope Panel), or print.'],
      ['Installer scope document', 'Only the lines assigned to that installer, showing that installer\'s pay — never the trade-wide total.', 'No-sign-in link page (/installer-scope/:token), saved as PDF from the page.'],
      ['Installer scope email', 'The installer scope PDF attached to an email, using the pricing treatment chosen for that trade.', 'Send scope to installer → sendScopePDF.'],
      ['General Labour scope preview', 'The job\'s labour scope on its own, for handing out separately.', 'Subcontractor Hub → General Labour preview.'],
      ['Scope documents by trade (read-only)', 'The saved scope wording per trade, as used by reporting.', 'Reporting → Trade Scope Documents dialog.'],
      ['Subcontractor payment statement PDF', 'Statement of the payments made to one subcontractor.', 'Send payment email dialog (captured from screen, downloaded or emailed).'],
    ],
  },
  {
    title: 'Purchasing Documents',
    rows: [
      ['Purchase Order PDF', 'Finished PO: materials, quantities, store or vendor, delivery details and PO number.', 'generateFinishedPOHtml → generatePOPdf (DocRaptor), from the Purchasing Action Menu and the Material Order page.'],
      ['PO email', 'The PO PDF attached and sent to the vendor or store.', 'sendPOEmail.'],
      ['Combined PO view', 'One printable PO covering the whole order.', 'Material Orders → Combined PO view.'],
      ['Per-vendor PO view', 'The same order split per vendor for sending.', 'Material Orders → Vendor PO view.'],
      ['Material list PDF', 'List of a job\'s materials, emailed to the recipient.', 'sendMaterialListEmail.'],
      ['Rough materials list', 'Rough materials generated from the rough materials module and emailed; the same data can be written back to the Google Sheet template.', 'sendRoughMaterialsEmail, updateRoughMaterialSheet.'],
    ],
  },
  {
    title: 'Finance & Reporting Documents',
    rows: [
      ['Payment Price Mismatch report PDF', 'Branded report with a summary strip and one block per mismatched payment including the AI-written reason.', 'Payment Mismatch Report → exportPaymentMismatchPdf.'],
      ['Billable Commissions report PDF', 'Consultant commission statement with a line-item table and total.', 'Commission Tracker → exportBillableReportPdf.'],
      ['Payments / overdue payments export', 'Excel workbook of payment records and aging.', 'Payments export button, Overdue Payments page.'],
      ['Reporting Hub exports', 'Excel workbook per panel: leads, commissions, finance, ERP/PO analytics, competing quotes, disposal fees, scheduling and purchasing performance, role accountability.', 'Reporting page panels → exportToExcel.'],
      ['SharePoint exports', 'Financial reports, quotes and material orders filed to SharePoint; each sold quote\'s full document set filed into its customer folder.', 'exportFinancialReportsToSharePoint, exportQuotesToSharePoint, exportMaterialOrdersToSharePoint, exportSoldQuoteDocuments.'],
    ],
  },
  {
    title: 'Operations, Admin & System Documents',
    rows: [
      ['Escalation Summary Report PDF', 'Branded escalation report over a chosen period (default 30 days).', 'Escalations → generateEscalationReport.'],
      ['Notification matrix PDF', 'Which role receives which notification.', 'Settings → Notification Rules → exportNotificationMatrixPdf.'],
      ['Subcontractor / installer directory Excel', 'One row per installer with compliance and badge expiry dates.', 'Subcontractors page export.'],
      ['Bulk upload templates (Excel)', 'Blank workbooks for subcontractors, installers and vendors.', 'Bulk upload dialogs.'],
      ['Scheduling Hub export (Excel)', 'Every filtered job with scheduling, contact, scope, trade, material and payment columns.', 'Scheduling Hub → Export.'],
      ['Lead exports', 'Excel lead list, PDF snapshot of the lead analytics charts, and a printable single-lead report.', 'Leads page, Leads Analytics, Lead Print Report.'],
      ['Revenue report / Employee audit report PDFs', 'Period revenue report and employee activity report.', 'Reports → Revenue Report, Employee Audit Report.'],
      ['System Overview / System Wireframe PDFs', 'Module-by-module system documentation captured from screen.', 'System Overview and System Wireframe pages.'],
      ['System Documentation print', 'This manual, printed with each section starting on its own page.', 'This page → Print.'],
      ['OS Overview deck (PPTX)', 'Branded presentation deck describing the OS.', 'OS Overview page.'],
      ['Database backup archive', 'Every entity exported as JSON plus all attachments, archived to S3. An archive, not a formatted document.', 'backupDatabaseToS3, runScheduledBackup.'],
      ['HEIC → PDF conversion', 'Converts iPhone HEIC photos to PDF so they can be uploaded and attached.', 'HEIC conversion utility.'],
      ['Quote template files (JSON)', 'Quote templates exported and re-imported as files.', 'Template Library.'],
    ],
  },
];

export const DOCUMENT_INVENTORY_NOTE =
  'Quote, contract, purchase order, trade scope and escalation PDFs are rendered by DocRaptor and need DOCRAPTOR_API_KEY set. Reports captured from the screen (finance, analytics, system overview) are generated in the browser and do not depend on it.';