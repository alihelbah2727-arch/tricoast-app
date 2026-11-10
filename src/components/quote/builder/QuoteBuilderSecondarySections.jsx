import React from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ClipboardList, History, GitBranch, PenLine } from 'lucide-react';
import ReportingPanel from '@/components/quote/ReportingPanel';
import AttachmentsPanel from '@/components/quote/AttachmentsPanel';
import RenovationVisualizer from '@/components/quote/RenovationVisualizer';
import ApprovalsPanel from '@/components/quote/ApprovalsPanel';
import QuoteEmailChain from '@/components/quote/QuoteEmailChain';
import QuoteVersionHistory from '@/components/quote/QuoteVersionHistory';
import QuoteActivityPanel from '@/components/quote/QuoteActivityPanel';
import QuoteActivityLog from '@/components/quote/QuoteActivityLog';
import CommissionPanel from '@/components/quote/CommissionPanel';
import ContractValueLockPanel from '@/components/quote/ContractValueLockPanel';
import CollapsibleCard from '@/components/quote/builder/CollapsibleCard';
import { useLanguage } from '@/lib/LanguageContext';

const SHELL = 'scroll-mt-24 overflow-hidden rounded-[10px] border border-[#e3ddd1] bg-white shadow-[0_1px_3px_rgba(38,54,74,0.06)]';
const HEAD = 'border-b border-[#eee8dc] px-4 py-2.5 text-[12px] font-bold uppercase tracking-[0.12em] text-[#26364a]';

/**
 * The Quote Builder's secondary sections — everything below the two-column
 * workspace, grouped into compact collapsible cards.
 */
export default function QuoteBuilderSecondarySections({
  isNew, isAdmin, isSalesRep, isPOOrderer, isEstimator, isConsultant, isSold,
  id, tempKey, quote, setQuote, report, setReport,
  serviceItems, materialItems, totals, lead, quoteRecord,
  existingAttachments, childAddOnQuotes, contractLock, userRole,
  reportingOpen, setReportingOpen, activeSection, scrollToSection,
  setDrawingPadOpen, setShowVersionLabelDialog, savingVersion, handleRestore,
  onContractLockChanged,
}) {
  const { t, label } = useLanguage();
  const drawing = existingAttachments.find(a => a.attachment_type === 'Drawing');

  return (
    <div className="mt-4 flex flex-col gap-2">
      {/* Reporting */}
      {!isSalesRep && !isPOOrderer && (
        <CollapsibleCard
          title={t('builder.section.reporting')}
          hint={t('builder.section.reportingSub')}
          anchorId="section-reporting"
          open={reportingOpen}
          onOpenChange={setReportingOpen}
        >
          <ReportingPanel report={report} setReport={setReport} readOnly={isSold && !isAdmin} bookingId={lead?.booking_id || ''} />
        </CollapsibleCard>
      )}

      {/* Attachments */}
      <CollapsibleCard title={t('builder.section.attachments')} anchorId="section-attachments" openSignal={activeSection === 'attachments'}>
        <AttachmentsPanel quoteId={id} tempKey={tempKey} />
      </CollapsibleCard>

      {/* Renovation visualizer — admin only */}
      {!isNew && isAdmin && (
        <CollapsibleCard title={t('builder.section.visualizer')} hint={t('builder.section.visualizerSub')}>
          <RenovationVisualizer quoteId={id} customerEmail={quote.customer_email} customerName={quote.customer_name} salesRepName={quote.sales_rep_name} />
        </CollapsibleCard>
      )}

      {/* Design sketch */}
      {!isNew && (isAdmin || isConsultant) && (
        <CollapsibleCard
          title={t('builder.section.designSketch')}
          hint={drawing ? t('builder.section.sketchSaved') : t('builder.section.sketchNew')}
        >
          <Button variant="outline" size="sm" onClick={() => setDrawingPadOpen(true)} className="h-8 gap-1.5 border-[#d9d2c4] text-xs text-[#26364a] hover:border-[#dc673d]">
            <PenLine className="w-3.5 h-3.5" />
            {drawing ? t('builder.section.sketchViewEdit') : t('builder.section.sketchOpen')}
          </Button>
          {drawing && (
            <img
              src={drawing.file_url}
              alt="Saved sketch"
              className="mt-2 max-h-40 cursor-pointer rounded-md border border-[#e3ddd1] object-contain transition-opacity hover:opacity-90"
              onClick={() => setDrawingPadOpen(true)}
            />
          )}
        </CollapsibleCard>
      )}

      {/* Notes */}
      <CollapsibleCard title={t('builder.section.notes')} anchorId="section-notes" openSignal={activeSection === 'notes'}>
        <Textarea
          value={quote.notes || ''}
          onChange={e => setQuote(p => ({ ...p, notes: e.target.value }))}
          placeholder="Additional notes..."
          rows={4}
          className="whitespace-pre-wrap resize-y text-[13px]"
          readOnly={isSold && !isAdmin}
          disabled={isSold && !isAdmin}
        />
      </CollapsibleCard>

      {/* Approvals */}
      {!isNew && (
        <CollapsibleCard
          title={t('builder.section.approvals')}
          hint={t('builder.section.approvalsSub')}
          anchorId="section-approvals"
          openSignal={activeSection === 'approvals'}
        >
          <ApprovalsPanel
            quote={quote}
            serviceItems={serviceItems}
            existingAttachments={existingAttachments}
            isAdmin={isAdmin}
          />
        </CollapsibleCard>
      )}

      {/* Communication */}
      {!isNew && (
        <section id="section-communication" className={SHELL}>
          <h2 className={HEAD}>{t('builder.tab.communication')}</h2>
          <div className="px-4 py-3">
            {activeSection === 'communication'
              ? <QuoteEmailChain quoteId={id} quoteNumber={quote.quote_number} quoteRecord={quoteRecord} />
              : <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => scrollToSection('communication')}>{t('builder.openCommunication')}</Button>}
          </div>
        </section>
      )}

      {/* After-sold notes */}
      {isSold && (
        <section className={`${SHELL} border-[#e8d5a8] bg-[#fdf8ec]`}>
          <div className="px-4 py-2.5">
            <h2 className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#26364a]">{t('builder.section.afterSold')}</h2>
            <p className="mt-0.5 text-[11px] text-[#6b7788]">{t('builder.section.afterSoldSub')}</p>
          </div>
          <div className="px-4 pb-3">
            <Textarea
              value={quote.after_sold_notes || ''}
              onChange={e => setQuote(p => ({ ...p, after_sold_notes: e.target.value }))}
              placeholder={t('builder.section.afterSoldPlaceholder')}
              rows={3}
              className="whitespace-pre-wrap resize-y text-[13px]"
            />
          </div>
        </section>
      )}

      {/* Version history */}
      {(isAdmin || isSalesRep) && !isNew && (
        <section id="section-version-history" className={SHELL}>
          <div className="flex items-center justify-between gap-3 border-b border-[#eee8dc] px-4 py-2">
            <h2 className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#26364a]">{t('builder.section.versions')}</h2>
            <Button size="sm" variant="outline" className="h-7 gap-1.5 border-[#d9d2c4] text-[11px] text-[#26364a] hover:border-[#dc673d]" onClick={() => setShowVersionLabelDialog(true)} disabled={savingVersion}>
              <GitBranch className="w-3.5 h-3.5" /> {label('Save Version')}
            </Button>
          </div>
          <div className="px-4 py-3">
            {activeSection === 'version-history'
              ? <QuoteVersionHistory quoteId={id} quote={quote} onRestore={handleRestore} />
              : <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => scrollToSection('version-history')}>{t('builder.openVersions')}</Button>}
          </div>
        </section>
      )}

      {/* Activity & custom history */}
      {!isNew && (
        <CollapsibleCard title={t('builder.section.customHistory')}>
          <Tabs defaultValue="closed">
            <TabsList className="mb-2 h-8 p-0.5">
              <TabsTrigger value="custom-history" className="gap-1.5 px-2.5 text-xs">
                <ClipboardList className="w-3.5 h-3.5" /> {t('builder.section.customHistory')}
              </TabsTrigger>
              {isAdmin && (
                <TabsTrigger value="activity-log" className="gap-1.5 px-2.5 text-xs">
                  <History className="w-3.5 h-3.5" /> {t('builder.section.activityLog')}
                </TabsTrigger>
              )}
            </TabsList>
            <TabsContent value="custom-history" className="mt-0">
              <QuoteActivityPanel quoteId={id} />
            </TabsContent>
            {isAdmin && (
              <TabsContent value="activity-log" className="mt-0">
                <QuoteActivityLog quoteId={id} />
              </TabsContent>
            )}
          </Tabs>
        </CollapsibleCard>
      )}

      {/* Contract value lock */}
      {!isNew && (
        <ContractValueLockPanel
          quote={quote}
          lock={contractLock}
          childAddOnQuotes={childAddOnQuotes}
          canManage={isAdmin}
          isAdmin={userRole === 'admin'}
          onChanged={onContractLockChanged}
        />
      )}

      {/* Commission */}
      {!isSalesRep && !isPOOrderer && !isEstimator && (
        <CollapsibleCard title={t('builder.section.commission')}>
          <CommissionPanel quote={{ ...quote, subtotal: totals.subtotal, total: totals.total }} serviceItems={serviceItems} materialItems={materialItems} />
        </CollapsibleCard>
      )}
    </div>
  );
}