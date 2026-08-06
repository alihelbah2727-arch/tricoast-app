import React from 'react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import QuoteStatusSelect from '@/components/quote/QuoteStatusSelect';
import RepAssignPicker from '@/components/quote/RepAssignPicker';
import ContractTypeField from '@/components/quote/ContractTypeField';

/**
 * Top fields of the Quote Details card: property type, condo toggle, quote # / date / reno type / status / region,
 * and the sales rep + site visit date rows.
 */
export default function QuoteDetailsFields({
  quote, setQuote, report, setReport,
  isSold, isAdmin, isSalesRep,
  effectiveTaxRates, hasPendingCustomItems,
  handleTopCondoToggle,
  renoTypes, canadianRegions,
}) {
  return (
    <>
      {/* Property Type & Condo Toggle */}
      <div className="flex flex-wrap items-center gap-6 pb-4 border-b">
        <div className="flex items-center gap-3">
          <Label className="text-xs text-muted-foreground whitespace-nowrap">Property Type</Label>
          <Select value={quote.property_type || 'Home'} onValueChange={v => setQuote(p => ({ ...p, property_type: v }))}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="Home">Home</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-3">
          <Label className="text-xs text-muted-foreground whitespace-nowrap">Condo Property</Label>
          <Switch
            checked={!!quote.condo_charge_enabled}
            onCheckedChange={handleTopCondoToggle}
          />
        </div>
      </div>

      {(quote.parent_quote_id || (quote.contract_type && quote.contract_type !== 'Standard')) && (
        <ContractTypeField quote={quote} setQuote={setQuote} readOnly={isSold && !isAdmin} />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Quote Number</Label>
          <Input value={quote.quote_number} readOnly className="bg-muted/50 font-mono" />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Quote Date</Label>
          <Input type="date" value={quote.quote_date} onChange={e => setQuote(p => ({ ...p, quote_date: e.target.value }))} readOnly={isSold && !isAdmin} disabled={isSold && !isAdmin} />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Renovation Type</Label>
          {isSold && !isAdmin ? (
            <Input value={quote.renovation_type} readOnly className="bg-muted/50" />
          ) : (
            <Select value={quote.renovation_type} onValueChange={v => setQuote(p => ({ ...p, renovation_type: v }))}>
              <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
              <SelectContent>
                {renoTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </div>
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Status</Label>
          <QuoteStatusSelect
            quote={quote}
            hasPendingCustomItems={hasPendingCustomItems}
            onChange={v => setQuote(p => ({ ...p, status: v }))}
          />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Region</Label>
          {isSalesRep || (isSold && !isAdmin) ? (
            <Input value={quote.region || '—'} readOnly className="bg-muted/50" />
          ) : (
            <Select value={quote.region} onValueChange={v => setQuote(p => ({ ...p, region: v, tax_rate: effectiveTaxRates[v] ?? p.tax_rate }))}>
              <SelectTrigger><SelectValue placeholder="Select region" /></SelectTrigger>
              <SelectContent>
                {canadianRegions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Sales Rep Name</Label>
          {isAdmin ? (
            <RepAssignPicker
              repName={quote.sales_rep_name}
              repEmail={quote.sales_rep_email}
              onSelect={(name, email, phone) => setQuote(p => ({ ...p, sales_rep_name: name, sales_rep_email: email, ...(phone ? { sales_rep_phone: phone } : {}) }))}
            />
          ) : (
            <Input value={quote.sales_rep_name} onChange={e => setQuote(p => ({ ...p, sales_rep_name: e.target.value }))} readOnly={isSold && !isAdmin} disabled={isSold && !isAdmin} className={isSold && !isAdmin ? 'bg-muted/50' : ''} />
          )}
        </div>
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Sales Rep Email</Label>
          <Input value={quote.sales_rep_email} onChange={e => setQuote(p => ({ ...p, sales_rep_email: e.target.value }))} readOnly={!isAdmin || (isSold && !isAdmin)} disabled={!isAdmin || (isSold && !isAdmin)} className={(!isAdmin || (isSold && !isAdmin)) ? 'bg-muted/50' : ''} />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Site Visit Date <span className="text-destructive">*</span></Label>
          <Input type="date" value={report.site_visit_date || ''} onChange={e => setReport(p => ({ ...p, site_visit_date: e.target.value }))} />
        </div>
      </div>
    </>
  );
}