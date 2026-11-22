/**
 * Best-effort mapping of Base44 entity names → React Query key-prefixes that
 * depend on that entity's records.
 *
 * The OS has hundreds of query keys with inconsistent naming, so this map only
 * covers the high-churn entities and their most common key prefixes. When a
 * subscription event arrives for an entity that has no entry here (or whose
 * entry is incomplete), the sync manager falls back to a coalesced, throttled
 * broad invalidation of all ACTIVE (mounted) queries — which is bounded and
 * still keeps every open screen fresh.
 *
 * React Query's `invalidateQueries({ queryKey })` matches any query whose key
 * STARTS WITH the given prefix, so each prefix is an array.
 */

// Each value is a list of query-key prefixes to invalidate on a change to that
// entity. Prefixes are intentionally overlapping — a single record change often
// ripples across modules (e.g. a Quote status change affects scheduling,
// purchasing, finance, materials).
export const ENTITY_KEY_MAP = {
  Quote: [
    ['approvals-home-count'], ['approvals-home-kpi'], ['finance-overdue-payments'], ['quotes-match-count'],
    ['quotes'], ['quote'], ['kpi'], ['allQuotes'], ['allSoldQuotes'], ['allSoldQuotesUnfiltered'],
    ['scheduling-quotes'], ['pm-dashboard-quotes'], ['fin-ops-quotes'], ['fin-ops-reports'],
    ['quotesForApproval'], ['quotes-sold-paid'], ['quotes-for-merge'], ['quotes-for-leads'],
    ['childAddOnQuotes'], ['deleted-quotes'], ['stale-quotes'], ['unsigned-sold-contracts'],
    ['checklist-quotes'], ['purchasing-tree-quotes'], ['purchasing-tree-orders'], ['purchasing-tree-items'],
    ['purchasing-tree-reports'], ['purchasing-action-quotes'],
    ['purchasing-sold-quotes'], ['purchasing-checklist-quotes'], ['purchasing-rough-quotes'],
    ['purchasing-start-dates'], ['purchasing-action-quotes-all'], ['purchasing-new-addon-quotes'],
    ['purchasing-action-orders'], ['purchasing-action-material-logs'],
    ['purchasing-checklist-orders'], ['purchasing-checklist-line-items'],
    ['purchasing-checklist-rough-lists'], ['poByQuote'], ['poMaterials'],
    ['afs-addons-for-material-order'], ['afs-detail-for-material-order'],
    ['quoteReport'], ['quoteComments'], ['quoteVersions'], ['quote-comparison-logs'],
    ['quote-templates'], ['quote-templates-library'], ['quote-engagement'],
    ['materialLines'], ['serviceLines'], ['service-line-items'], ['scope-line-items'],
    ['scopeLineItems'], ['scope-panel-data'], ['attachments'], ['jobAttachments'],
    ['job-attachments'], ['job-checklist'], ['job-schedule-tasks'], ['job-messages'],
    ['work-log'], ['drawer-materials'], ['scheduling-online-material-line-items'],
    ['scheduling-material-line-items'], ['contractorAttachments'], ['visualizer-attachments'],
    ['poHDAttachments'], ['contractorAllQuotes'], ['contractorAssignedLineItems'],
    ['contractorAssignedScheduleTasks'], ['job-contractor-invoices'], ['job-issues-all'],
    ['wbs-tasks'], ['warranty-source-quotes'], ['vendor-pending-quotes'],
    ['source-quotes'], ['sourceQuotes'], ['reports-all'], ['allReports'],
    ['my-commission-reports'], ['finance-consultant-invoices-quotes'],
    ['payment-summary-reports'], ['payment-summary-sold'], ['payment-summary-paid'],
    ['payment-summary-cancelled'], ['payment-summary-credits'], ['fin-ops-alerts'],
    ['quotes-dashboard'], ['high-material-cost'], ['getHighMaterialCostQuotes'],
    ['roughMaterialLists'], ['roughMaterialItems'], ['roughMaterialList'],
    ['purchasing-rough-lists'], ['contractorMaterials'], ['leads'], ['lead-activities-for-flag'],
    ['quoteView'], ['quotes-for-approval'], ['stale-quotes'], ['scheduling-quote-reports'],
    ['sales-mgr'],
  ],
  Lead: [
    ['quote-linked-lead'],
    ['leads'], ['leadActivities'], ['lead-activities-for-flag'], ['lead-type-assignments'],
    ['lead-automation-intake'], ['upcomingActivities'], ['lead-performance'],
    ['quotes-for-leads'], ['warranty-source-leads'], ['customers'], ['hd-intake'],
    // A lead a consultant just created and was assigned must show on their
    // dashboard at once, not after the 2-minute KPI freshness window.
    ['kpi-rep-leads'], ['kpi-active-leads'], ['kpi-lead-status-counts'],
    ['kpi-all-lead-status-counts'],
    ['sales-mgr'],
  ],
  MaterialOrder: [
    ['materialOrders'], ['materialOrdersList'], ['materialOrder'], ['poByQuote'],
    ['poMaterials'], ['purchasing-tree-orders'], ['purchasing-tree-items'],
    ['purchasing-action-orders'], ['purchasing-checklist-orders'], ['po-tracking'],
    ['materialOrders'], ['scheduling-material-line-items'], ['scheduling-online-material-line-items'],
    ['drawer-materials'], ['contractorMaterials'], ['afs-addons-for-material-order'],
    ['afs-detail-for-material-order'], ['standalonePOLineItems'],
    ['sales-mgr'],
  ],
  MaterialLineItem: [
    ['materialLines'], ['materialOrder'], ['materialOrders'], ['poMaterials'],
    ['poByQuote'], ['scheduling-material-line-items'], ['scheduling-online-material-line-items'],
    ['drawer-materials'], ['contractorMaterials'], ['purchasing-checklist-line-items'],
    ['purchasing-action-material-logs'], ['purchasing-tree-items'],
  ],
  ServiceLineItem: [
    ['serviceLines'], ['service-line-items'], ['service-lines-all'], ['quote'], ['quotes'],
    ['scope-line-items'], ['scopeLineItems'], ['scope-panel-data'],
  ],
  ScopeLineItem: [
    ['scopeLineItems'], ['scope-line-items'], ['scope-panel-data'], ['scope-audit'],
    ['quote'], ['quotes'], ['scheduling-quotes'],
  ],
  Notification: [
    ['dashboard-unread-notifications'], ['notifications'], ['messages'],
  ],
  JobMessage: [
    ['job-messages'], ['messages'], ['quoteComments'], ['quoteComments-materialOrders'],
  ],
  QuoteComment: [
    ['quoteComments'], ['quoteComments-materialOrders'], ['job-messages'],
  ],
  ScheduleTask: [
    ['gantt-schedule-tasks'], ['job-schedule-tasks'], ['scheduling-quotes'],
    ['masterCalendarEvents'], ['wbs-tasks'], ['job-schedule-tasks'],
  ],
  RoughMaterialList: [
    ['roughMaterialLists'], ['roughMaterialList'], ['purchasing-rough-lists'],
    ['purchasing-checklist-rough-lists'], ['roughMaterialItems'],
  ],
  RoughMaterialItem: [
    ['roughMaterialItems'], ['roughMaterialList'], ['roughMaterialLists'],
    ['purchasing-checklist-line-items'],
  ],
  MaterialRequest: [
    ['purchasing-material-requests'], ['pm-material-requests'], ['material-requests'],
  ],
  MaterialReturn: [
    ['materialReturns'], ['purchasing-action-material-logs'],
  ],
  MaterialLineItemLog: [
    ['purchasing-action-material-logs'],
  ],
  Receipt: [
    ['receipts'], ['payment-summary-reports'], ['fin-ops-reports'],
  ],
  ActionPin: [
    ['action-pins'], ['rolePins'],
  ],
  PINLockout: [
    ['pinLockouts'],
  ],
  Installer: [
    ['finance-non-compliant'],
    ['installers'], ['all-installers'], ['all-installers-compliance'],
    ['restricted-installers'], ['finance-restricted-installers'], ['installers'],
  ],
  Contractor: [
    ['contractors'], ['contractors-mgmt'], ['contractors-db'],
  ],
  Subcontractor: [
    ['subcontractors'], ['subcontractors-all'], ['subcontractors-scope'],
    ['gantt-subcontractor-options'],
  ],
  Vendor: [
    ['vendors'], ['vendorCredentials'], ['credentials'],
  ],
  VendorCredential: [
    ['finance-non-compliant'],
    ['vendorCredentials'], ['credentials'], ['finance-expired-credentials'],
    ['all-credentials-compliance'],
  ],
  Employee: [
    ['employees'], ['hr-documents'], ['timeOff-all'], ['timeOff'], ['payroll'],
  ],
  TimeOffRecord: [
    ['timeOff-all'], ['timeOff'], ['rep-capacity-configs'], ['workSessions'],
  ],
  Escalation: [
    ['escalations'], ['job-issues-all'],
  ],
  SupportTicket: [
    ['support-tickets'],
  ],
  AppSettings: [
    ['appSettings'], ['readOnlyMode'], ['emergencyKillSwitch'], ['tax-rates'],
  ],
  AICallQueue: [
    ['aiCallingDashboard'], ['ai-calling'],
  ],
  AICallLog: [
    ['aiCallingDashboard'], ['ai-calling'],
  ],
  CommissionDeduction: [
    ['commissionDeductions'], ['my-commission-reports'], ['finance-consultant-invoices-quotes'],
  ],
  CommissionSlab: [
    ['commissionSlabs'],
  ],
  Customer: [
    ['customer-picker'],
    ['customers'],
  ],
  Warranty: [
    ['warranties'],
  ],
  Services: [
    ['servicesEntity'], ['serviceCatalog'], ['serviceDependencies'],
  ],
  ServiceCatalog: [
    ['serviceCatalog'], ['servicesEntity'], ['serviceCatalogSuggestions'],
  ],
  QuoteTemplate: [
    ['quote-templates'], ['quote-templates-library'],
  ],
  EmailLog: [
    ['email-logs'],
  ],
  JobChecklist: [
    ['job-checklist'], ['checklist-quotes'], ['purchasing-checklist-orders'],
  ],
  JobIssue: [
    ['job-issues-all'], ['escalations'],
  ],
  WorkLog: [
    ['work-log'], ['productionLogs'], ['workSessions'],
  ],
  StoreCatalog: [
    ['storeCatalog'], ['stores'], ['store-assignments'],
  ],
  StoreAssignment: [
    ['store-assignments'], ['stores'],
  ],
  LeadTypeAssignment: [
    ['lead-type-assignments'], ['lead-automation-intake'],
  ],
  LeadTypeIntakeControl: [
    ['lead-automation-intake'], ['lead-type-assignments'],
  ],
  SchedulingTemplate: [
    ['scheduling-templates'],
  ],
  SalesTarget: [
    ['sales-targets'],
  ],
  SavedView: [
    ['saved-views'],
  ],
  GeocodeCache: [
    ['geocode'],
  ],
  DocumentTemplate: [
    ['DocumentTemplate'], ['document-templates'],
  ],
  WhatsNewFeature: [
    ['whats-new-features'], ['whats-new-features-admin'],
  ],
  CustomerCardVault: [
    ['card-vault'],
  ],
  CustomerSignatureLog: [
    ['signed-contract-logs'],
  ],
  SignedContractUploadLog: [
    ['signed-contract-logs'], ['unsigned-sold-contracts'],
  ],
  QuoteActivityLog: [
    ['quote-activity'], ['quoteComments'],
  ],
  LeadActivity: [
    ['leadActivities'], ['lead-activities-for-flag'],
  ],
  POAuditLog: [
    ['po-pending-approvals'], ['po-tracking'],
  ],
  MaterialPriceCache: [
    ['materials'], ['allMaterials'],
  ],
  Material: [
    ['materials'], ['allMaterials'], ['products'],
  ],
  ContractorInvoice: [
    ['contractor-invoices'], ['job-contractor-invoices'], ['subcontractor-invoices-finance'],
  ],
  HDLeadIntakeLog: [
    ['hd-intake'],
  ],
  HDIntegrationLog: [
    ['hd-integration'],
  ],
  AICallingSettings: [
    ['aiCallingSettings'], ['aiCallingDashboard'],
  ],
  AIQualificationQuestion: [
    ['aiQuestions'],
  ],
  AICallAssignmentAudit: [
    ['aiCallingDashboard'],
  ],
  CallingAvailabilityBlock: [
    ['availability-blocks'], ['consultant-routes'],
  ],
  AfsConfiguratorDraft: [
    ['afs-configurator-draft'],
  ],
  SecurityAuditLog: [
    ['securityAuditLogs'],
  ],
  SecuritySettings: [
    ['readOnlyMode'], ['emergencyKillSwitch'],
  ],
  RepCapacityConfig: [
    ['rep-capacity-configs'],
  ],
  ScopeReview: [
    ['scope-review'], ['scope-panel-data'],
  ],
  ScopeAuditLog: [
    ['scope-audit'], ['scope-panel-data'],
  ],
  ServiceCatalogAuditLog: [
    ['service-catalog-audit'],
  ],
  ServiceCatalogSuggestion: [
    ['serviceCatalogSuggestions'],
  ],
  ServiceDescriptionPreference: [
    ['service-description-preferences'],
  ],
  QuoteReport: [
    ['quote-reports-scoped'],
    ['quoteReport'], ['scheduling-quote-reports'], ['fin-ops-reports'],
    ['purchasing-tree-reports'], ['purchasing-checklist-reports'], ['purchasing-quote-reports'],
    ['sales-mgr'],
  ],
  QuoteVersion: [
    ['quoteVersions'],
  ],
  QuoteView: [
    ['quoteView'], ['quote-engagement'],
  ],
  QuoteComparisonLog: [
    ['quote-comparison-logs'],
  ],
  QuoteAttachment: [
    ['attachments'], ['jobAttachments'], ['job-attachments'], ['visualizer-attachments'],
  ],
  EmailSignature: [
    ['email-signatures'],
  ],
  UpdateTemplate: [
    ['update-templates'],
  ],
  SystemUpdateLog: [
    ['system-updates'],
  ],
  NotificationRule: [
    ['notificationRules'], ['notificationCC'],
  ],
  HDSurveyQuestion: [
    ['hd-survey-questions'],
  ],
  HDIntegrationConfig: [
    ['hd-integration'],
  ],
  AgentLearningNote: [
    ['agent-learning'],
  ],
};

/**
 * Entities the sync manager will subscribe to for live change events.
 * Kept to the high-churn, cross-module entities so we don't open dozens of
 * sockets. Entities not listed here are still kept fresh by the visibility
 * sweep + gentle polling fallback.
 */
export const SUBSCRIBED_ENTITIES = [
  'Quote',
  'Lead',
  'MaterialOrder',
  'MaterialLineItem',
  'ServiceLineItem',
  'ScopeLineItem',
  'Notification',
  'JobMessage',
  'QuoteComment',
  'ScheduleTask',
  'RoughMaterialList',
  'RoughMaterialItem',
  'MaterialRequest',
  'MaterialReturn',
  'Receipt',
  'ActionPin',
  'Installer',
  'Subcontractor',
  'Vendor',
  'VendorCredential',
  'Employee',
  'TimeOffRecord',
  'Escalation',
  'SupportTicket',
  'AppSettings',
  'AICallQueue',
  'AICallLog',
  'CommissionDeduction',
  'Customer',
  'Warranty',
  'Services',
  'QuoteTemplate',
  'JobIssue',
  'WorkLog',
  'QuoteActivityLog',
  'QuoteReport',
  'MaterialLineItemLog',
  'LeadActivity',
  'POAuditLog',
  'ContractorInvoice',
  'HDLeadIntakeLog',
  'AfsConfiguratorDraft',
];

export function getKeysForEntity(entityName) {
  return ENTITY_KEY_MAP[entityName] || null;
}