import React from 'react';
import {
  ShieldAlert, AlertTriangle, Info, TrendingUp, TrendingDown, Minus,
  DollarSign, CheckCircle, AlertCircle, Eye
} from 'lucide-react';

const fmt = (n) => n != null ? `$${Number(n).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—';

const severityConfig = {
  high:   { icon: ShieldAlert,   bg: 'bg-red-50',    border: 'border-red-300',   iconColor: 'text-red-500',   titleColor: 'text-red-700',   badge: 'bg-red-100 text-red-700 border-red-200',   label: 'High Risk' },
  medium: { icon: AlertTriangle, bg: 'bg-amber-50',  border: 'border-amber-300', iconColor: 'text-amber-500', titleColor: 'text-amber-700', badge: 'bg-amber-100 text-amber-700 border-amber-200', label: 'Medium Risk' },
  low:    { icon: Info,          bg: 'bg-blue-50',   border: 'border-blue-300',  iconColor: 'text-blue-500',  titleColor: 'text-blue-700',  badge: 'bg-blue-100 text-blue-700 border-blue-200',  label: 'Low Risk' },
};

const verdictConfig = {
  better:  { icon: TrendingUp,   rowBg: 'bg-emerald-50/70', badge: 'bg-emerald-100 text-emerald-700 border-emerald-200', iconColor: 'text-emerald-500', label: 'We offer better' },
  worse:   { icon: TrendingDown, rowBg: 'bg-red-50/70',     badge: 'bg-red-100 text-red-700 border-red-200',             iconColor: 'text-red-500',     label: 'Competitor better' },
  neutral: { icon: Minus,        rowBg: '',                  badge: 'bg-muted/50 text-muted-foreground border-border',    iconColor: 'text-muted-foreground', label: 'Similar' },
};

export default function GapAnalysisSummary({ result, ourQuote, renovationType }) {
  if (!result) return null;

  const { raw_numbers, normalized_competitor_total, competitor_total_note, summary, comparison = [], gap_analysis = [], hidden_costs = [], our_advantages = [] } = result;

  const competitorTotal = normalized_competitor_total || raw_numbers?.total_cost;
  const ourTotal = ourQuote?.total;
  const diff = ourTotal && competitorTotal ? ourTotal - competitorTotal : null;

  const highGaps   = gap_analysis.filter(g => g.severity === 'high');
  const mediumGaps = gap_analysis.filter(g => g.severity === 'medium');
  const lowGaps    = gap_analysis.filter(g => g.severity === 'low');

  return (
    <div className="space-y-6 print:space-y-4">

      {/* Cost Comparison Hero */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Our Quote */}
        <div className="rounded-xl border-2 border-primary/30 bg-primary/5 p-5 text-center">
          <p className="text-xs font-semibold text-primary uppercase tracking-wide mb-1">Tri Coast Quote</p>
          <p className="text-3xl font-bold text-foreground">{fmt(ourTotal)}</p>
          <p className="text-xs text-muted-foreground mt-1">Includes HST + permits</p>
        </div>

        {/* Difference */}
        <div className={`rounded-xl border-2 p-5 text-center ${diff == null ? 'border-border bg-muted/20' : diff > 0 ? 'border-red-200 bg-red-50' : diff < 0 ? 'border-emerald-200 bg-emerald-50' : 'border-border bg-muted/20'}`}>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Difference</p>
          {diff != null ? (
            <>
              <p className={`text-3xl font-bold ${diff > 0 ? 'text-red-600' : diff < 0 ? 'text-emerald-600' : 'text-foreground'}`}>
                {diff > 0 ? '+' : ''}{fmt(diff)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {diff > 0 ? 'We are more expensive — see gap analysis' : diff < 0 ? 'Competitor is more expensive after adjustments' : 'Similar pricing'}
              </p>
            </>
          ) : (
            <p className="text-2xl font-bold text-muted-foreground">—</p>
          )}
        </div>

        {/* Competitor */}
        <div className="rounded-xl border-2 border-border bg-muted/20 p-5 text-center">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Competitor Quote</p>
          <p className="text-3xl font-bold text-foreground">{fmt(competitorTotal)}</p>
          {competitor_total_note
            ? <p className="text-xs text-amber-700 mt-1">{competitor_total_note}</p>
            : raw_numbers?.total_cost_includes_tax === false
              ? <p className="text-xs text-red-600 mt-1">⚠ Pre-tax figure</p>
              : <p className="text-xs text-muted-foreground mt-1">{raw_numbers?.total_cost_includes_tax ? 'Includes tax' : 'Tax status unknown'}</p>
          }
        </div>
      </div>

      {/* Risk score bar */}
      {gap_analysis.length > 0 && (
        <div className="rounded-xl border bg-white p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-foreground">Risk Score</p>
            <span className="text-xs text-muted-foreground">{gap_analysis.length} gap{gap_analysis.length !== 1 ? 's' : ''} identified</span>
          </div>
          <div className="flex gap-2">
            {highGaps.length > 0 && (
              <div className="flex-none flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <ShieldAlert className="w-4 h-4 text-red-500" />
                <span className="text-sm font-bold text-red-700">{highGaps.length}</span>
                <span className="text-xs text-red-600">High</span>
              </div>
            )}
            {mediumGaps.length > 0 && (
              <div className="flex-none flex items-center gap-1.5 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                <span className="text-sm font-bold text-amber-700">{mediumGaps.length}</span>
                <span className="text-xs text-amber-600">Medium</span>
              </div>
            )}
            {lowGaps.length > 0 && (
              <div className="flex-none flex items-center gap-1.5 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                <Info className="w-4 h-4 text-blue-500" />
                <span className="text-sm font-bold text-blue-700">{lowGaps.length}</span>
                <span className="text-xs text-blue-600">Low</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* AI Summary */}
      {summary && (
        <div className="rounded-xl border bg-primary/5 border-primary/20 p-4">
          <p className="text-xs font-semibold text-primary uppercase tracking-wide mb-2">AI Analysis Summary</p>
          <p className="text-sm text-foreground leading-relaxed">{summary}</p>
        </div>
      )}

      {/* Gap Analysis Cards — ordered by severity */}
      {gap_analysis.length > 0 && (
        <div>
          <p className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-red-500" /> Critical Gaps in Competitor Quote
          </p>
          <div className="space-y-3">
            {[...highGaps, ...mediumGaps, ...lowGaps].map((gap, i) => {
              const cfg = severityConfig[gap.severity] || severityConfig.low;
              const Icon = cfg.icon;
              return (
                <div key={i} className={`flex gap-3 rounded-xl border p-4 ${cfg.bg} ${cfg.border}`}>
                  <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${cfg.iconColor}`} />
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className={`text-sm font-semibold ${cfg.titleColor}`}>{gap.title}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium border ${cfg.badge}`}>{cfg.label}</span>
                    </div>
                    <p className="text-sm text-foreground/80 leading-relaxed">{gap.risk}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Hidden / Missing Costs */}
      {hidden_costs.length > 0 && (
        <div>
          <p className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-amber-500" /> Potential Hidden or Missing Costs
          </p>
          <div className="rounded-xl border overflow-hidden divide-y divide-border">
            {hidden_costs.map((hc, i) => (
              <div key={i} className="flex items-start justify-between gap-4 px-5 py-4 bg-white hover:bg-muted/20 transition-colors">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-0.5">
                    <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                    <p className="text-sm font-semibold text-foreground">{hc.item}</p>
                  </div>
                  <p className="text-xs text-muted-foreground ml-6">{hc.explanation}</p>
                </div>
                {hc.estimated_range && (
                  <span className="shrink-0 text-sm font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">{hc.estimated_range}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Extracted Raw Numbers */}
      {raw_numbers && (
        <div>
          <p className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
            <Eye className="w-4 h-4 text-muted-foreground" /> Extracted Numbers from Competitor Quote
          </p>
          <div className="rounded-xl border overflow-hidden bg-white">
            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-border">
              {/* Material Allowances */}
              <div className="p-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase mb-2">Material Allowances</p>
                {raw_numbers.material_allowances?.length > 0 ? (
                  <div className="space-y-1">
                    {raw_numbers.material_allowances.map((m, i) => (
                      <div key={i} className="flex justify-between text-sm">
                        <span className="text-foreground">{m.item}</span>
                        <span className={`font-semibold ${m.amount ? 'text-foreground' : 'text-red-500'}`}>{fmt(m.amount)}</span>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-sm text-muted-foreground italic">Not specified</p>}
              </div>

              {/* Payment Schedule */}
              <div className="p-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase mb-2">Payment Schedule</p>
                {raw_numbers.payment_schedule?.length > 0 ? (
                  <div className="space-y-1">
                    {raw_numbers.payment_schedule.map((p, i) => (
                      <div key={i} className="flex justify-between text-sm">
                        <span className="text-foreground">{p.label}</span>
                        <span className="font-semibold text-foreground">{p.percentage != null ? `${p.percentage}%` : fmt(p.amount)}</span>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-sm text-muted-foreground italic">Not specified</p>}
              </div>
            </div>

            {/* Permits + Exclusions */}
            <div className="border-t divide-y divide-border">
              <div className="px-4 py-3 flex items-center gap-3">
                <span className="text-xs font-semibold text-muted-foreground uppercase w-24 shrink-0">Permits</span>
                {raw_numbers.permits_included === true
                  ? <span className="text-sm font-medium text-emerald-700 flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" /> Included</span>
                  : raw_numbers.permits_included === false
                    ? <span className="text-sm font-medium text-red-600 flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" /> NOT included{raw_numbers.permit_cost ? ` — estimated ${fmt(raw_numbers.permit_cost)}` : ''}</span>
                    : <span className="text-sm text-muted-foreground italic">Not mentioned</span>
                }
              </div>
              {raw_numbers.warranty_stated && (
                <div className="px-4 py-3 flex items-start gap-3">
                  <span className="text-xs font-semibold text-muted-foreground uppercase w-24 shrink-0">Warranty</span>
                  <span className="text-sm text-foreground">{raw_numbers.warranty_stated}</span>
                </div>
              )}
              {raw_numbers.extras_or_exclusions?.length > 0 && (
                <div className="px-4 py-3 flex items-start gap-3">
                  <span className="text-xs font-semibold text-muted-foreground uppercase w-24 shrink-0 pt-0.5">Exclusions</span>
                  <ul className="space-y-1">
                    {raw_numbers.extras_or_exclusions.map((ex, i) => (
                      <li key={i} className="text-sm text-red-700 flex items-start gap-1.5"><span className="shrink-0 mt-0.5">✕</span>{ex}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Side-by-Side Comparison Table */}
      {comparison.length > 0 && (
        <div>
          <p className="text-sm font-semibold text-foreground mb-3">Side-by-Side Comparison</p>
          <div className="rounded-xl border overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="bg-muted/50 border-b">
                  <th className="text-left text-xs font-semibold text-muted-foreground uppercase px-4 py-3 w-36">Category</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground uppercase px-4 py-3">Competitor</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground uppercase px-4 py-3">Tri Coast</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground uppercase px-4 py-3 w-36">Verdict</th>
                </tr>
              </thead>
              <tbody>
                {comparison.map((row, i) => {
                  const cfg = verdictConfig[row.verdict] || verdictConfig.neutral;
                  const Icon = cfg.icon;
                  return (
                    <tr key={i} className={`border-b last:border-0 ${cfg.rowBg}`}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Icon className={`w-4 h-4 shrink-0 ${cfg.iconColor}`} />
                          <span className="text-sm font-semibold text-foreground">{row.label}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{row.competitor || '—'}</td>
                      <td className="px-4 py-3 text-sm text-foreground font-medium">{row.us || '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full font-medium border ${cfg.badge}`}>
                          <Icon className="w-3 h-3" />{cfg.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Our Advantages */}
      {our_advantages.length > 0 && (
        <div className="rounded-xl border bg-emerald-50 border-emerald-200 p-5">
          <p className="text-sm font-semibold text-emerald-800 mb-3 flex items-center gap-2">
            <CheckCircle className="w-4 h-4" /> Why Choose Tri Coast Renovations
          </p>
          <ul className="space-y-2">
            {our_advantages.map((adv, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-emerald-900">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />{adv}
              </li>
            ))}
          </ul>
        </div>
      )}

    </div>
  );
}