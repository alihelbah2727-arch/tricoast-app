import React, { useState } from 'react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import QuoteStatusSelect from '@/components/quote/QuoteStatusSelect';
import RepAssignPicker from '@/components/quote/RepAssignPicker';
import SiteVisitTimeWindowDialog, { formatSiteVisitWindow } from '@/components/quote/SiteVisitTimeWindowDialog';
import { useLanguage } from '@/lib/LanguageContext';

/**
 * Top fields of the Quote Details card: property type, condo toggle, quote # / date / reno type / status / region,
 * and the sales rep + site visit date rows.
 */
export default function QuoteDetailsFields({
  quote, setQuote, report, setReport,
  isSold, isAdmin, isSalesRep, canEditRep,
  effectiveTaxRates, hasPendingCustomItems, hasImages = true,
  handleTopCondoToggle,
  renoTypes, canadianRegions,
  missingFields,
}) {
  const [showSiteVisitTimePrompt, setShowSiteVisitTimePrompt] = useState(false);
  const RING = 'ring-2 ring-destructive border-destructive bg-destructive/5';
  const miss = (key) => (missingFields && missingFields.has(key)) ? RING : '';
  // AFS add-on quotes keep renovation_type 'AFS Add-on' — lock it so it can't be
  // changed (the dropdown has no AFS option) and the type stays consistent.
  const isAfsAddon = !!quote.parent_quote_id && quote.renovation_type === 'AFS Add-on';
  const { t } = useLanguage();
  return (
    <>
      {/* Property Type & Condo Toggle */}
      <div className="mb-3 flex flex-wrap items-center gap-5 border-b border-[#eee8dc] pb-3">
        <div className="flex items-center gap-3">
          <Label className="text-xs text-muted-foreground whitespace-nowrap">{t('builder.field.propertyType')}</Label>
          <Select value={quote.property_type || 'Home'} onValueChange={v => setQuote(p => ({ ...p, property_type: v }))}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="Home">Home</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-3">
          <Label className="text-xs text-muted-foreground whitespace-nowrap">{t('builder.field.condoProperty')}</Label>
          <Switch
            checked={!!quote.condo_charge_enabled}
            onCheckedChange={handleTopCondoToggle}
          />
        </div>
      </div>

      {quote.condo_charge_enabled && (
        <div className="flex flex-wrap items-end gap-4 pb-4 border-b bg-blue-50/40 -mx-1 px-1 py-3 rounded-md">
          <div className="flex flex-col gap-1 w-28">
            <Label className="text-xs text-muted-foreground whitespace-nowrap">{t('builder.field.buzzCode')} <span className="text-destructive">*</span></Label>
            <Input
              value={quote.buzz_code || ''}
              onChange={e => setQuote(p => ({ ...p, buzz_code: e.target.value }))}
              placeholder="e.g. 1234"
              className={`h-8 text-xs ${miss('buzz_code')}`}
            />
          </div>
          <div className="flex items-center gap-2 h-8">
            <Switch
              checked={!!quote.has_concierge}
              onCheckedChange={v => setQuote(p => ({ ...p, has_concierge: v }))}
            />
            <Label className="text-xs text-muted-foreground whitespace-nowrap">{t('builder.field.concierge')}</Label>
          </div>
          {quote.has_concierge && (
            <div className="flex flex-col gap-1 flex-1 min-w-[180px]">
              <Label className="text-xs text-muted-foreground whitespace-nowrap">{t('builder.field.conciergeInfo')} <span className="text-destructive">*</span></Label>
              <Input
                value={quote.concierge_info || ''}
                onChange={e => setQuote(p => ({ ...p, concierge_info: e.target.value }))}
                placeholder="Name, phone, hours..."
                className={`h-8 text-xs ${miss('concierge_info')}`}
              />
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-x-3 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <Label className="text-[11px] font-semibold text-[#6b7788] mb-1 block">{t('builder.field.quoteNumber')}</Label>
          <Input value={quote.quote_number} readOnly className="bg-muted/50 font-mono" />
        </div>
        <div>
          <Label className="text-[11px] font-semibold text-[#6b7788] mb-1 block">{t('builder.field.quoteDate')}</Label>
          <Input type="date" value={quote.quote_date} onChange={e => setQuote(p => ({ ...p, quote_date: e.target.value }))} readOnly={isSold && !isAdmin} disabled={isSold && !isAdmin} className={miss('quote_date') || undefined} />
        </div>
        <div>
          <Label className="text-[11px] font-semibold text-[#6b7788] mb-1 block">{t('builder.field.renovationType')}</Label>
          {isAfsAddon || (isSold && !isAdmin) ? (
            <Input value={quote.renovation_type} readOnly className="bg-muted/50" />
          ) : (
            <Select value={quote.renovation_type} onValueChange={v => setQuote(p => ({ ...p, renovation_type: v }))}>
              <SelectTrigger className={miss('renovation_type') || undefined}><SelectValue placeholder="Select type" /></SelectTrigger>
              <SelectContent>
                {renoTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </div>
        <div>
          <Label className="text-[11px] font-semibold text-[#6b7788] mb-1 block">{t('builder.field.status')}</Label>
          <QuoteStatusSelect
            quote={quote}
            hasPendingCustomItems={hasPendingCustomItems}
            isAdmin={isAdmin}
            hasImages={hasImages}
            readOnly={isSold && !isAdmin}
            onChange={v => setQuote(p => ({ ...p, status: v }))}
          />
        </div>
        <div>
          <Label className="text-[11px] font-semibold text-[#6b7788] mb-1 block">{t('builder.field.region')}</Label>
          {isSalesRep || (isSold && !isAdmin) ? (
            <Input value={quote.region || '—'} readOnly className="bg-muted/50" />
          ) : (
            <Select value={quote.region} onValueChange={v => setQuote(p => ({ ...p, region: v, tax_rate: effectiveTaxRates[v] ?? p.tax_rate }))}>
              <SelectTrigger className={miss('region') || undefined}><SelectValue placeholder="Select region" /></SelectTrigger>
              <SelectContent>
                {canadianRegions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-x-3 gap-y-2.5 sm:grid-cols-3">
        <div>
          <Label className="text-[11px] font-semibold text-[#6b7788] mb-1 block">{t('builder.field.salesRepName')}</Label>
          {canEditRep ? (
            <RepAssignPicker
              className={miss('sales_rep_name') || undefined}
              repName={quote.sales_rep_name}
              repEmail={quote.sales_rep_email}
              onSelect={(name, email, phone) => setQuote(p => ({ ...p, sales_rep_name: name, sales_rep_email: email, ...(phone ? { sales_rep_phone: phone } : {}) }))}
            />
          ) : (
            <Input value={quote.sales_rep_name} readOnly disabled className={`bg-muted/50 ${miss('sales_rep_name')}`} />
          )}
        </div>
        <div>
          <Label className="text-[11px] font-semibold text-[#6b7788] mb-1 block">{t('builder.field.salesRepEmail')}</Label>
          <Input value={quote.sales_rep_email} readOnly={!canEditRep} disabled={!canEditRep} className={!canEditRep ? 'bg-muted/50' : ''} />
        </div>
        <div>
          <Label className="text-[11px] font-semibold text-[#6b7788] mb-1 block">{t('builder.field.siteVisitDate')} <span className="text-destructive">*</span></Label>
          <Input
            type="date"
            value={report.site_visit_date || ''}
            onChange={e => {
              const d = e.target.value;
              setReport(p => ({ ...p, site_visit_date: d, ...(d ? {} : { site_visit_time_window: '', site_visit_start_time: '', site_visit_end_time: '' }) }));
              if (d) setShowSiteVisitTimePrompt(true);
            }}
            className={miss('site_visit_date') || undefined}
          />
          {report.site_visit_time_window && (
            <p className="text-[11px] text-muted-foreground mt-1">
              Time: {formatSiteVisitWindow(report.site_visit_time_window, report.site_visit_start_time, report.site_visit_end_time)}{' '}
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
      </div>
    </>
  );
}