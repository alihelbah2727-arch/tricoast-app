import React from 'react';
import { FileText, Loader2, Package } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { sectionGroups } from '@/lib/quoteSectionsDisplay';
import { renovationTotals } from '@/lib/quoteSectionTotals';
import { useLanguage } from '@/lib/LanguageContext';

/**
 * The Services and Materials blocks of the Sales quote detail modal.
 *
 * On a quote that holds more than one renovation section, each table is split
 * under its renovation's name and the renovation's total is shown beside it, so
 * the scope and cost of each renovation read separately. A single-renovation
 * quote renders exactly the flat lists it always has.
 */

function SectionHeader({ label, total, colSpan }) {
  return (
    <tr className="bg-[#fcfaf7]">
      <td colSpan={colSpan} className="px-3 py-1.5 border-l-2 border-primary">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-foreground">{label}</span>
          {total != null && (
            <span className="text-[11px] font-semibold text-muted-foreground whitespace-nowrap">
              {formatCurrency(total)}
            </span>
          )}
        </div>
      </td>
    </tr>
  );
}

function renderServiceRow(s, label) {
  return (
    <tr key={s.id} className={s.is_optional ? 'bg-muted/20' : ''}>
      <td className="px-3 py-2">
        <div className="font-medium text-foreground">{s.line_item_name || '—'}</div>
        {s.description && <div className="text-xs text-muted-foreground line-clamp-2">{s.description}</div>}
        {s.is_optional && <span className="text-[10px] text-amber-700 font-semibold">{label('Optional')}</span>}
      </td>
      <td className="px-3 py-2 text-right text-muted-foreground whitespace-nowrap">{s.quantity || 1} × {formatCurrency(s.unit_price || 0)}</td>
      <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">{formatCurrency(s.total_price || 0)}</td>
    </tr>
  );
}

function renderMaterialRow(m) {
  // Mirror the Quote Builder: the customer-facing material price is
  // unit_price when set, otherwise the material allowance.
  const unit = (m.unit_price || 0) > 0 ? m.unit_price : (m.material_allowance || 0);
  const qty = m.quantity || 1;
  return (
    <tr key={m.id}>
      <td className="px-3 py-2">
        <div className="font-medium text-foreground">{m.material || '—'}</div>
        {m.description && <div className="text-xs text-muted-foreground line-clamp-2">{m.description}</div>}
      </td>
      <td className="px-3 py-2 text-right text-muted-foreground whitespace-nowrap">{qty} × {formatCurrency(unit)}</td>
      <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">{formatCurrency(unit * qty)}</td>
    </tr>
  );
}

function BlockHeading({ icon: Icon, children }) {
  return (
    <div className="flex items-center gap-2 mb-2">
      <Icon className="w-4 h-4 text-primary" />
      <h4 className="text-sm font-bold text-foreground">{children}</h4>
    </div>
  );
}

export default function QuoteLineItemsSectioned({ quote, services = [], materials = [], loading = false, error = false, onRetry }) {
  const { label } = useLanguage();
  const totals = renovationTotals({ services, materials, quote });
  const totalByKey = Object.fromEntries(totals.map((t) => [t.key, t.total]));
  const serviceGroups = sectionGroups(services);
  const materialGroups = sectionGroups(materials);
  const sectionsWithServices = new Set((serviceGroups || []).map((g) => g.key));

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" /> {label('Loading line items…')}
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
        <span>{label("This quote's line items could not be loaded.")}</span>
        {onRetry && (
          <button type="button" onClick={onRetry} className="font-semibold underline underline-offset-2">
            {label('Try again')}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {services.length > 0 && (
        <div>
          <BlockHeading icon={FileText}>{label('Services')}</BlockHeading>
          <div className="border border-[#ddd4c7] rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <tbody className="divide-y">
                {serviceGroups.length > 0 ? serviceGroups.map((g) => (
                  <React.Fragment key={g.key}>
                    <SectionHeader label={label(g.label)} total={totalByKey[g.key]} colSpan={3} />
                    {g.items.map((s) => renderServiceRow(s, label))}
                  </React.Fragment>
                )) : services.map((s) => renderServiceRow(s, label))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {materials.length > 0 && (
        <div>
          <BlockHeading icon={Package}>{label('Materials')}</BlockHeading>
          <div className="border border-[#ddd4c7] rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <tbody className="divide-y">
                {materialGroups.length > 0 ? materialGroups.map((g) => (
                  <React.Fragment key={g.key}>
                    <SectionHeader
                      label={label(g.label)}
                      total={sectionsWithServices.has(g.key) ? null : totalByKey[g.key]}
                      colSpan={3}
                    />
                    {g.items.map(renderMaterialRow)}
                  </React.Fragment>
                )) : materials.map(renderMaterialRow)}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {services.length === 0 && materials.length === 0 && (
        <p className="text-sm text-muted-foreground">{label('No line items on this quote yet.')}</p>
      )}
    </div>
  );
}