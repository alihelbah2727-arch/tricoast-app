// What the TriCoast OS database backup covers, and the S3 layout it writes to.
//
// Discovery note: the Base44 SDK entity client is a lazy proxy whose keys cannot be
// enumerated (Object.keys(base44.entities) comes back empty and asServiceRole behaves
// the same way), so there is no runtime entity registry to query. This list is the
// app's complete entity schema set - one entry per file in base44/entities - and every
// name on it is resolved against the live API during a run. Any name that cannot be
// read is recorded as a failed entity in the run record and in the manifest, so a
// backup can never silently skip data.
//
// BackupRun is deliberately excluded: it is this pipeline's own operational record, not
// business data, and exporting a run while it is still being written would capture a
// half-finished record.
export const BACKUP_ENTITY_NAMES = [
  'AICallAssignmentAudit',
  'AICallLog',
  'AICallQueue',
  'AICallingSettings',
  'AIQualificationQuestion',
  'ActionPin',
  'AfsConfiguratorDraft',
  'AgentLearningNote',
  'AppPasscode',
  'AppSettings',
  'CallingAvailabilityBlock',
  'CommissionDeduction',
  'CommissionSlab',
  'ContractValueLock',
  'Contractor',
  'ContractorInvoice',
  'Customer',
  'CustomerCardVault',
  'CustomerSignatureLog',
  'DocumentTemplate',
  'EmailLog',
  'EmailSignature',
  'Employee',
  'Escalation',
  'GeocodeCache',
  'HDIntegrationConfig',
  'HDIntegrationLog',
  'HDLeadIntakeLog',
  'HDSurveyQuestion',
  'HRDocument',
  'Installer',
  'JobChecklist',
  'JobIssue',
  'JobMessage',
  'Lead',
  'LeadActivity',
  'LeadTypeAssignment',
  'LeadTypeIntakeControl',
  'Material',
  'MaterialLineItem',
  'MaterialLineItemLog',
  'MaterialOrder',
  'MaterialPriceCache',
  'MaterialRequest',
  'MaterialReturn',
  'Notification',
  'NotificationRule',
  'PINLockout',
  'POAuditLog',
  'PersonalMaterial',
  'Quote',
  'QuoteActivityLog',
  'QuoteAttachment',
  'QuoteComment',
  'QuoteComparisonLog',
  'QuoteReport',
  'QuoteTemplate',
  'QuoteVersion',
  'QuoteView',
  'Receipt',
  'RepCapacityConfig',
  'RolePIN',
  'RoughMaterialItem',
  'RoughMaterialList',
  'RoughMaterialRun',
  'SalesTarget',
  'SavedView',
  'ScheduleTask',
  'ScheduledEmail',
  'SchedulingTemplate',
  'ScopeAuditLog',
  'ScopeLineItem',
  'ScopeReview',
  'SecurityAuditLog',
  'SecuritySettings',
  'ServiceCatalog',
  'ServiceCatalogAuditLog',
  'ServiceCatalogSuggestion',
  'ServiceDependency',
  'ServiceDescriptionPreference',
  'ServiceLineItem',
  'Services',
  'SignedContractUploadLog',
  'StoreAssignment',
  'StoreCatalog',
  'Subcontractor',
  'SupportTicket',
  'SystemUpdateLog',
  'TimeOffRecord',
  'UpdateTemplate',
  'User',
  'Vendor',
  'VendorCredential',
  'Warranty',
  'WhatsNewFeature',
  'WorkLog',
];

/** Records read per entity request. The API caps a page at 500. */
export const PAGE_SIZE = 500;

/** Work done per invocation, kept well inside the platform's 5-minute request cap. */
export const SLICE_BUDGET_MS = 90000;

/** The User entity supports neither cursor paging nor counts, so it is read once, capped. */
export const USER_ENTITY_READ_LIMIT = 500;

/** The backup day folder, in the company's own timezone. */
export function localDateIso(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch (e) {
    return date.toISOString().slice(0, 10);
  }
}

export function runPrefixFor(dateIso: string, stamp: string) {
  return 'backups/daily/' + dateIso + '/run-' + stamp + '/';
}

export function entityPartKey(prefix: string, entityName: string, partNumber: number) {
  return prefix + 'entities/' + entityName + '/part-' + String(partNumber).padStart(4, '0') + '.json';
}

export function manifestKeyFor(prefix: string) {
  return prefix + 'manifest.json';
}