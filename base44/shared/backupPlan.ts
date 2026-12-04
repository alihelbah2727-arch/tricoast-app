// What the TriCoast OS database backup covers, and the S3 layout it writes to.
//
// Discovery note: the Base44 SDK entity client is a lazy proxy whose keys cannot be
// enumerated (Object.keys(base44.entities) comes back empty and asServiceRole behaves
// the same way), so there is no runtime entity registry to query. This list is the
// app's complete entity schema set - one entry per file in base44/entities, minus the
// backup pipeline's own records - and every name on it is resolved against the live API
// during a run. Any name that cannot be read is recorded as a failed entity in the run
// record and in the manifest, so a backup can never silently skip data.
//
// A newly added entity is detected by tests/backupPlan.test.js, which fails as soon as a
// schema file exists that this plan does not cover, and every run records the plan it
// was measured against plus a plan_changed audit entry when the plan grows.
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
  'AppSessionVersion',
  'AppSettings',
  'BackupAuditLog',
  'CalendarMeeting',
  'CallingAvailabilityBlock',
  'CatalogItemUsage',
  'CommissionDeduction',
  'CommissionSlab',
  'ConsultantDocument',
  'ContractAccessCode',
  'ContractValueLock',
  'Contractor',
  'ContractorInvoice',
  'Customer',
  'CustomerCardVault',
  'CustomerSignatureLog',
  'DataIntegrityInvestigation',
  'DataIntegrityRemediation',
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
  'HistoricalLead',
  'HistoricalLeadImport',
  'Installer',
  'InstallerPayAllocation',
  'InstallerScopeLink',
  'InstallerScopePriceOverride',
  'JobChecklist',
  'JobIssue',
  'JobMessage',
  'JobSchedulerAssignment',
  'Lead',
  'LeadActivity',
  'LeadAssignmentLog',
  'LeadTypeAssignment',
  'LeadTypeIntakeControl',
  'Material',
  'MaterialLineItem',
  'MaterialLineItemLog',
  'MaterialLineItemRefInvestigation',
  'MaterialOrder',
  'MaterialPriceCache',
  'MaterialRequest',
  'MaterialReturn',
  'MeetingRsvp',
  'Notification',
  'NotificationRule',
  'PINLockout',
  'POAuditLog',
  'PersonalMaterial',
  'QABug',
  'QARegressionResult',
  'QARelease',
  'QASettings',
  'QATestCase',
  'QATestRun',
  'QATestSignoff',
  'Quote',
  'QuoteAccessLink',
  'QuoteActivityLog',
  'QuoteAttachment',
  'QuoteComment',
  'QuoteComparisonLog',
  'QuoteReactivationRequest',
  'QuoteReport',
  'QuoteSection',
  'QuoteSendSnapshot',
  'QuoteTemplate',
  'QuoteVersion',
  'QuoteView',
  'Receipt',
  'RecoveryTest',
  'RepCapacityConfig',
  'RestoreDrill',
  'RolePIN',
  'RoughMaterialAgentChat',
  'RoughMaterialInstruction',
  'RoughMaterialItem',
  'RoughMaterialList',
  'RoughMaterialReference',
  'RoughMaterialRun',
  'SalesTarget',
  'SavedView',
  'ScheduleRescheduleAlert',
  'ScheduleTask',
  'ScheduledEmail',
  'SchedulingTemplate',
  'ScopeAuditLog',
  'ScopeLineItem',
  'ScopeReview',
  'ScopeReviewAck',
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
  'SubcontractorPayout',
  'SubcontractorScopePrice',
  'SupportTicket',
  'SupportTicketMessage',
  'SystemUpdateLog',
  'TimeOffRecord',
  'TradeInstallerPricing',
  'UpdateTemplate',
  'User',
  'Vendor',
  'VendorCredential',
  'Warranty',
  'WhatsNewFeature',
  'WorkLog',
];

// The backup pipeline's own records are deliberately excluded: exporting a run while it is
// still being written would capture a half-finished record, and the policy and monthly
// snapshot records are the automation's working state - not business data - that a later
// restore would overwrite with stale values. Only that working state is excluded: the QA
// module's records, the data-integrity investigation/remediation trails and the
// restore-verification results (RecoveryTest, RestoreDrill) are app data the UI shows and
// are backed up like any other data set, exactly as the backup audit trail (BackupAuditLog)
// already was.
export const OPERATIONAL_ENTITY_NAMES = ['BackupRun', 'BackupPolicy', 'MonthlyBackup'];

/** Records read per entity request. The API caps a page at 500. */
export const PAGE_SIZE = 500;

/** Work done per invocation, kept well inside the platform's request cap. */
export const SLICE_BUDGET_MS = 95000;

/**
 * Attachment copying budget for one pass. Copying reads no entity data (it signs a link,
 * downloads the file and puts it in S3), so a pass may spend most of the request's five
 * minutes on it instead of the small slice an entity read allows.
 */
export const ARCHIVE_SLICE_BUDGET_MS = 220000;

/** Ceiling for all work in one pass: the entity slice plus the attachment copying after it. */
export const PASS_BUDGET_MS = 245000;

/** The User entity supports neither cursor paging nor counts, so it is read once, capped. */
export const USER_ENTITY_READ_LIMIT = 500;

/** The nightly schedule and the background driver that advances it. */
export const SCHEDULE_CRON = '0 2 * * *';
export const SCHEDULE_TIMEZONE = 'America/Toronto';
export const SCHEDULE_LABEL = 'Every day at 2:00 AM America/Toronto';
export const DRIVER_CRON = '*/5 * * * *';
export const DRIVER_INTERVAL_MINUTES = 5;

/** Retention: 30 daily recovery points, 12 monthly ones. */
export const RETENTION_DAILY_DAYS = 30;
export const RETENTION_MONTHLY_DAYS = 365;

/** How long a run may sit without progress before the nightly job replaces it. */
export const STALE_RUN_MS = 2 * 60 * 60 * 1000;

/** The backup day folder, in the company's own timezone. */
export function localDateIso(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: SCHEDULE_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch (e) {
    return date.toISOString().slice(0, 10);
  }
}

/** The month folder key (YYYY-MM) a monthly recovery point belongs to. */
export function monthKeyFor(date = new Date()) {
  return localDateIso(date).slice(0, 7);
}

export function runPrefixFor(dateIso: string, stamp: string) {
  return 'backups/daily/' + dateIso + '/run-' + stamp + '/';
}

export function monthlyPrefixFor(monthKey: string, stamp: string) {
  return 'backups/monthly/' + monthKey + '/run-' + stamp + '/';
}

export function entityPartKey(prefix: string, entityName: string, partNumber: number) {
  return prefix + 'entities/' + entityName + '/part-' + String(partNumber).padStart(4, '0') + '.json';
}

export function manifestKeyFor(prefix: string) {
  return prefix + 'manifest.json';
}