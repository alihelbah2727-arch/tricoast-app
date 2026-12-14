import React, { useState } from 'react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import QuoteStatusSelect from '@/components/quote/QuoteStatusSelect';
import RepAssignPicker from '@/components/quote/RepAssignPicker';
import SiteVisitTimeWindowDialog, { formatSiteVisitWindow } from '@/components/quote/SiteVisitTimeWindowDialog';
import { useLanguage } from '@/lib/LanguageContext';
import { isBobMoultonJob, bobMoultonSendDate } from '@/lib/bobMoultonContractDates';

/**
 * Quote Details fields. New UI: two groups, "Confirm after the site visit" (what the
 * consultant sets) and "About this quote" (facts shown as text unless the viewer may
 * change them). Field behaviour is unchanged; only the layout is.
 */
// New UI: fields only a sales manager or admin may change show this note for everyone else.
const MANAGER_ONLY = 'Only a sales manager or admin can change this';
function ManagerOnly({ show }) {
  return show ? <p className="mt-0.5 text-[10px] leading-tight text-muted-foreground" data-testid="manager-only">Manager or admin only</p> : null;
}

export default function QuoteDetailsFields({
  quote, setQuote, report, setReport,
  isSold, isAdmin, isSalesRep, canEditRep,
  effectiveTaxRates, hasPendingCustomItems, hasImages = true,
  handleTopCondoToggle,
  renoTypes, canadianRegions,
  missingFields,
}) {
  // New UI locks (open questions O4/O5) are for consultants only. Every other office role
  // (admin, sales manager, finance, contract admin, scheduling...) keeps the old editing rights.
  const isManager = !!canEditRep || !isSalesRep;
  const wasSent = quote.status === 'Sent' || !!quote.last_sent_at;
  const lockDate = (isSold && !isAdmin) || (!isManager && !!quote.quote_date);
  const lockStatus = (isSold && !isAdmin) || !isManager;
  const lockTypeAfterSend = wasSent && !isManager;

  const [showSiteVisitTimePrompt, setShowSiteVisitTimePrompt] = useState(false);
  const RING = 'ring-2 ring-destructive border-destructive bg-destructive/5';
  const miss = (key) => (missingFields && missingFields.has(key)) ? RING : '';
  // AFS add-on quotes keep renovation_type 'AFS Add-on' — lock it so it can't be
  // changed (the dropdown has no AFS option) and the type stays consistent.
  const isAfsAddon = !!quote.parent_quote_id && quote.renovation_type === 'AFS Add-on';
  const { t } = useLanguage();
  const labelCls = 'text-[11px] text-muted-foreground mb-1 block leading-none';
  const fieldCls = 'h-8 text-xs';

  // New UI: the section is laid out in two groups.
  //  1. What the consultant confirms after the site visit (the fields they can change).
  //  2. Facts about the quote that are set for them (shown as text; a manager or admin
  //     still gets the controls).
  const groupCls = 'text-[11px] font-semibold uppercase tracking-wide text-muted-foreground';
  const Shown = ({ label, value, note, mono }) => (
    <div>
      <p className={labelCls}>{label}</p>
      <p className={`flex h-8 items-center text-sm text-foreground ${mono ? 'font-mono' : ''}`}>{value || '—'}</p>
      {note && <p className="text-[10px] leading-tight text-muted-foreground" data-testid="manager-only">Manager or admin only</p>}
    </div>
  );
  const niceDate = (v) => { const d = new Date(`${String(v || '').slice(0, 10)}T12:00:00`); return Number.isNaN(d.getTime()) ? (v || '') : d.toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' }); };

  return (
    <>
      {/* 1. Confirm after the site visit */}
      <div className="rounded-lg border border-primary/30 bg-primary/5 p-3" data-testid="quote-confirm-group">
        <p className={`${groupCls} mb-2`}>Confirm after the site visit</p>
        <div className="grid grid-cols-1 items-start gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label className={labelCls}>{t('builder.field.renovationType')}</Label>
            {isAfsAddon || (isSold && !isAdmin) || lockTypeAfterSend ? (
              <>
                <Input value={quote.renovation_type} readOnly title={lockTypeAfterSend ? 'This quote has been sent to the customer. ' + MANAGER_ONLY : undefined} className={`${fieldCls} bg-muted/50`} />
                <ManagerOnly show={lockTypeAfterSend && !isSold && !isAfsAddon} />
              </>
            ) : (
              <Select value={quote.renovation_type} onValueChange={v => setQuote(p => ({ ...p, renovation_type: v }))}>
                <SelectTrigger className={`${fieldCls} ${miss('renovation_type')}`}><SelectValue placeholder="Select type" /></SelectTrigger>
                <SelectContent>
                  {renoTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </div>
          <div>
            <Label className={labelCls}>{t('builder.field.siteVisitDate')} <span className="text-destructive">*</span></Label>
            <Input
              type="date"
              value={report.site_visit_date || ''}
              onChange={e => {
                const d = e.target.value;
                setReport(p => ({ ...p, site_visit_date: d, ...(d ? {} : { site_visit_time_window: '', site_visit_start_time: '', site_visit_end_time: '' }) }));
                if (d) setShowSiteVisitTimePrompt(true);
              }}
              className={`${fieldCls} ${miss('site_visit_date')}`}
            />
            {report.site_visit_time_window && (
              <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                {formatSiteVisitWindow(report.site_visit_time_window, report.site_visit_start_time, report.site_visit_end_time)}{' '}
                <button type="button" onClick={() => setShowSiteVisitTimePrompt(true)} className="text-primary hover:underline">edit</button>
              </p>
            )}
            <SiteVisitTimeWindowDialog
              open={showSiteVisitTimePrompt}
              date={report.site_visit_date}
              initialWindow={report.site_visit_time_window}
              initialStart={report.site_visit_start_time}
              initialEnd={report.site_visit_end_time}
              onClose={() => setShowSiteVisitTimePrompt(false)}
              onConfirm={({ site_visit_time_window, site_visit_start_time, site_visit_end_time }) => {
                setReport(p => ({ ...p, site_visit_time_window, site_visit_start_time, site_visit_end_time }));
                setShowSiteVisitTimePrompt(false);
              }}
            />
          </div>
          <div>
            <Label className={labelCls}>{t('builder.field.propertyType')}</Label>
            <Select value={quote.property_type || 'Home'} onValueChange={v => setQuote(p => ({ ...p, property_type: v }))}>
              <SelectTrigger className={fieldCls}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Home">Home</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <p className={labelCls}>{t('builder.field.condoProperty')}</p>
            <label className="flex h-8 cursor-pointer items-center gap-2 text-sm text-foreground">
              <Switch checked={!!quote.condo_charge_enabled} onCheckedChange={handleTopCondoToggle} />
              {quote.condo_charge_enabled ? 'Yes: the condo charge applies' : 'No'}
            </label>
          </div>
        </div>
      </div>

      {/* 2. About this quote */}
      <div className="mt-3" data-testid="quote-about-group">
        <p className={`${groupCls} mb-2`}>About this quote</p>
        <div className="grid grid-cols-2 items-start gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
          <Shown label={t('builder.field.quoteNumber')} value={quote.quote_number} mono />
          {lockDate ? (
            <Shown label={t('builder.field.quoteDate')} value={niceDate(quote.quote_date)} note={!isManager && !isSold} />
          ) : (
            <div>
              <Label className={labelCls}>{t('builder.field.quoteDate')}</Label>
              <Input type="date" value={quote.quote_date} onChange={e => setQuote(p => ({ ...p, quote_date: e.target.value }))} className={`${fieldCls} ${miss('quote_date')}`} />
            </div>
          )}
          {isBobMoultonJob(quote) && <Shown label="Contract Sent" value={bobMoultonSendDate(quote) || 'Not sent yet'} />}
          {lockStatus ? (
            <Shown label={t('builder.field.status')} value={quote.status === 'Pending' || quote.status === 'New' ? `${quote.status} (draft, not sent)` : quote.status} note={!isManager && !isSold} />
          ) : (
            <div>
              <Label className={labelCls}>{t('builder.field.status')}</Label>
              <QuoteStatusSelect
                quote={quote}
                hasPendingCustomItems={hasPendingCustomItems}
                isAdmin={isAdmin}
                hasImages={hasImages}
                readOnly={false}
                onChange={v => setQuote(p => ({ ...p, status: v }))}
              />
            </div>
          )}
          {isSalesRep || (isSold && !isAdmin) ? (
            <Shown label={t('builder.field.region')} value={quote.region} />
          ) : (
            <div>
              <Label className={labelCls}>{t('builder.field.region')}</Label>
              <Select value={quote.region} onValueChange={v => setQuote(p => ({ ...p, region: v, tax_rate: effectiveTaxRates[v] ?? p.tax_rate }))}>
                <SelectTrigger className={`${fieldCls} ${miss('region')}`}><SelectValue placeholder="Select region" /></SelectTrigger>
                <SelectContent>
                  {canadianRegions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          {canEditRep ? (
            <>
              <div>
                <Label className={labelCls}>{t('builder.field.salesRepName')}</Label>
                <RepAssignPicker
                  className={`${fieldCls} ${miss('sales_rep_name')}`}
                  repName={quote.sales_rep_name}
                  repEmail={quote.sales_rep_email}
                  onSelect={(name, email, phone) => setQuote(p => ({ ...p, sales_rep_name: name, sales_rep_email: email, ...(phone ? { sales_rep_phone: phone } : {}) }))}
                />
              </div>
              <div>
                <Label className={labelCls}>{t('builder.field.salesRepEmail')}</Label>
                <Input value={quote.sales_rep_email} className={fieldCls} readOnly />
              </div>
            </>
          ) : (
            <div className="col-span-2">
              <p className={labelCls}>Consultant</p>
              <p className={`flex h-8 items-center gap-2 text-sm text-foreground ${miss('sales_rep_name')}`}>
                <span>{quote.sales_rep_name || '—'}</span>
                {quote.sales_rep_email && <span className="truncate text-xs text-muted-foreground">{quote.sales_rep_email}</span>}
              </p>
            </div>
          )}
        </div>
      </div>

      {quote.condo_charge_enabled && (
        <div className="mt-3 flex flex-wrap items-end gap-3 rounded-md border bg-blue-50/40 px-3 py-2 dark:bg-blue-500/10">
          <div className="flex flex-col gap-1 w-28">
            <Label className={labelCls}>{t('builder.field.buzzCode')} <span className="text-destructive">*</span></Label>
            <Input
              value={quote.buzz_code || ''}
              onChange={e => setQuote(p => ({ ...p, buzz_code: e.target.value }))}
              placeholder="e.g. 1234"
              className={`h-7 text-xs ${miss('buzz_code')}`}
            />
          </div>
          <div className="flex items-center gap-2 h-7">
            <Switch
              checked={!!quote.has_concierge}
              onCheckedChange={v => setQuote(p => ({ ...p, has_concierge: v }))}
            />
            <Label className="text-[11px] text-muted-foreground whitespace-nowrap">{t('builder.field.concierge')}</Label>
          </div>
          {quote.has_concierge && (
            <div className="flex flex-col gap-1 flex-1 min-w-[180px]">
              <Label className={labelCls}>{t('builder.field.conciergeInfo')} <span className="text-destructive">*</span></Label>
              <Input
                value={quote.concierge_info || ''}
                onChange={e => setQuote(p => ({ ...p, concierge_info: e.target.value }))}
                placeholder="Name, phone, hours..."
                className={`h-7 text-xs ${miss('concierge_info')}`}
              />
            </div>
          )}
        </div>
      )}
    </>
  );
}