import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import {
  Upload, Loader2, CheckCircle, AlertCircle, TrendingUp, TrendingDown, Minus,
  ShieldAlert, AlertTriangle, Info, FileText, X, DollarSign, Search, Eye
} from 'lucide-react';

const RENO_TYPE_FOCUS = {
  '3PC Bathroom':           ['Total Cost', 'Permit Handling', 'Licensed Trades', 'Warranty', 'Payment Terms'],
  '4 Piece Bathroom':       ['Total Cost', 'Permit Handling', 'Licensed Trades', 'Warranty', 'Payment Terms'],
  'Powder Room':            ['Total Cost', 'Permit Handling', 'Timeline', 'Warranty'],
  'Basement Bath New Build':['Total Cost', 'Permit Handling', 'Licensed Trades', 'Timeline', 'Warranty'],
  'Full Kitchen Renovation':['Total Cost', 'Permit Handling', 'Licensed Trades', 'Timeline', 'Warranty', 'Payment Terms'],
  'Tub to Shower Conversion':['Total Cost', 'Permit Handling', 'Licensed Trades', 'Warranty'],
  'Tile Install':           ['Total Cost', 'Timeline', 'Warranty', 'Licensed Trades'],
};

const GUIDED_CHECKLIST = [
  'Quote includes the total price or cost estimate',
  'Payment terms or schedule are visible',
  'File is a clear photo or PDF (no glare/blur)',
];

const fmt = (n) => n != null ? `$${Number(n).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—';

export default function QuoteComparisonTool({ renovationType, ourQuote }) {
  const [file, setFile] = useState(null);
  const [pass, setPass] = useState(null); // null | 1 | 2 | 'done'
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  const priorityCategories = renovationType ? (RENO_TYPE_FOCUS[renovationType] || []) : [];

  const handleFileChange = (e) => {
    setFile(e.target.files?.[0] || null);
    setResult(null);
    setError(null);
    setPass(null);
  };

  const handleClearFile = () => {
    setFile(null);
    setResult(null);
    setError(null);
    setPass(null);
  };

  const handleAnalyze = async () => {
    if (!file) return;
    setPass(1);
    setError(null);
    setResult(null);
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      // Short delay so user sees "Pass 1" label before the request fires
      await new Promise(r => setTimeout(r, 300));

      const res = await base44.functions.invoke('analyzeCompetingQuote', {
        file_base64: base64,
        file_name: file.name,
        renovation_type: renovationType || null,
        priority_categories: priorityCategories,
        our_quote: ourQuote || null,
      });

      // The backend does both passes server-side; we show pass 2 state after response starts
      setPass(2);
      await new Promise(r => setTimeout(r, 200));

      setResult(res.data);
      setPass('done');
    } catch (err) {
      setError(err.message || 'Analysis failed. Please try again.');
      setPass(null);
    }
  };

  const loading = pass === 1 || pass === 2;

  // ── Sub-components ─────────────────────────────────────────────────────────

  const GapCard = ({ title, risk, severity }) => {
    const cfg = {
      high:   { icon: ShieldAlert,   bg: 'bg-red-50',   border: 'border-red-200',   iconColor: 'text-red-500',   titleColor: 'text-red-700',   label: 'High Risk' },
      medium: { icon: AlertTriangle, bg: 'bg-amber-50', border: 'border-amber-200', iconColor: 'text-amber-500', titleColor: 'text-amber-700', label: 'Medium Risk' },
      low:    { icon: Info,          bg: 'bg-blue-50',  border: 'border-blue-200',  iconColor: 'text-blue-500',  titleColor: 'text-blue-700',  label: 'Low Risk' },
    }[severity] || { icon: Info, bg: 'bg-muted/30', border: 'border-border', iconColor: 'text-muted-foreground', titleColor: 'text-foreground', label: '' };
    const Icon = cfg.icon;
    return (
      <div className={`flex gap-3 rounded-lg border p-3.5 ${cfg.bg} ${cfg.border}`}>
        <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${cfg.iconColor}`} />
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className={`text-sm font-semibold ${cfg.titleColor}`}>{title}</span>
            <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium border ${cfg.bg} ${cfg.titleColor} ${cfg.border}`}>{cfg.label}</span>
          </div>
          <p className="text-sm text-foreground/80 leading-relaxed">{risk}</p>
        </div>
      </div>
    );
  };

  const verdictCfg = {
    better:  { icon: TrendingUp,   rowBg: 'bg-emerald-50/60', badgeBg: 'bg-emerald-100 text-emerald-700 border-emerald-200', iconColor: 'text-emerald-500', label: 'We offer better' },
    worse:   { icon: TrendingDown, rowBg: 'bg-red-50/60',     badgeBg: 'bg-red-100 text-red-700 border-red-200',             iconColor: 'text-red-500',     label: 'Competitor better' },
    neutral: { icon: Minus,        rowBg: '',                  badgeBg: 'bg-muted/40 text-muted-foreground border-border',     iconColor: 'text-muted-foreground', label: 'Similar' },
  };

  const ComparisonRow = ({ label, competitor, us, verdict }) => {
    const cfg = verdictCfg[verdict] || verdictCfg.neutral;
    const Icon = cfg.icon;
    return (
      <tr className={`border-b last:border-0 transition-colors ${cfg.rowBg}`}>
        <td className="py-3 px-4">
          <div className="flex items-center gap-2">
            <Icon className={`w-4 h-4 shrink-0 ${cfg.iconColor}`} />
            <span className="text-sm font-semibold text-foreground">{label}</span>
          </div>
        </td>
        <td className="py-3 px-4 text-sm text-muted-foreground">{competitor || '—'}</td>
        <td className="py-3 px-4 text-sm text-foreground font-medium">{us || '—'}</td>
        <td className="py-3 px-4">
          <span className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full font-medium border ${cfg.badgeBg}`}>
            <Icon className="w-3 h-3" />{cfg.label}
          </span>
        </td>
      </tr>
    );
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="bg-white rounded-xl border shadow-sm p-6">
      <p className="text-sm text-muted-foreground mb-4">
        Upload a competing quote (PDF or image) and our AI will run a two-pass analysis to extract their real numbers and identify hidden costs
        {renovationType ? <span> — tailored for a <strong className="text-foreground">{renovationType}</strong></span> : null}.
      </p>

      {/* Guided checklist */}
      {!result && !loading && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 mb-4">
          <p className="text-xs font-semibold text-blue-700 mb-2 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5" /> For best results, make sure the quote includes:
          </p>
          <ul className="space-y-1">
            {GUIDED_CHECKLIST.map((item, i) => (
              <li key={i} className="flex items-center gap-2 text-xs text-blue-800">
                <CheckCircle className="w-3.5 h-3.5 text-blue-400 shrink-0" /> {item}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Upload row */}
      <div className="flex items-center gap-3 mb-4">
        {!file ? (
          <label className="flex-1 flex flex-col items-center gap-2 border-2 border-dashed border-border hover:border-primary/50 rounded-lg px-4 py-5 cursor-pointer transition-colors text-center">
            <Upload className="w-5 h-5 text-muted-foreground" />
            <span className="text-sm text-foreground font-medium">Click to upload competing quote</span>
            <span className="text-xs text-muted-foreground">PDF, PNG, or JPG accepted</span>
            <input type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg" onChange={handleFileChange} />
          </label>
        ) : (
          <div className="flex-1 flex items-center gap-3 border rounded-lg px-4 py-3 bg-primary/5 border-primary/30">
            <FileText className="w-5 h-5 text-primary shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground truncate">{file.name}</p>
              <p className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(0)} KB</p>
            </div>
            {!loading && (
              <button onClick={handleClearFile} className="text-muted-foreground hover:text-foreground transition-colors">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
        <Button onClick={handleAnalyze} disabled={!file || loading} className="gap-2 shrink-0">
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          {loading ? 'Analyzing…' : 'Analyze Quote'}
        </Button>
      </div>

      {/* Two-pass progress indicator */}
      {loading && (
        <div className="border rounded-lg p-4 bg-muted/20 mb-4 space-y-3">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Analysis in progress</p>
          {[
            { step: 1, icon: DollarSign, label: 'Pass 1 — Extracting raw numbers', sub: 'Total cost, material allowances, payment percentages' },
            { step: 2, icon: Search,     label: 'Pass 2 — Semantic analysis',      sub: 'Identifying hidden costs and comparing against your quote' },
          ].map(({ step, icon: Icon, label, sub }) => {
            const active = pass === step;
            const done   = (pass === 2 && step === 1) || pass === 'done';
            return (
              <div key={step} className={`flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors ${active ? 'bg-primary/10 border border-primary/30' : done ? 'bg-emerald-50 border border-emerald-200' : 'opacity-40'}`}>
                <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${active ? 'bg-primary text-white' : done ? 'bg-emerald-500 text-white' : 'bg-muted text-muted-foreground'}`}>
                  {active ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : done ? <CheckCircle className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
                </div>
                <div>
                  <p className={`text-sm font-semibold ${active ? 'text-primary' : done ? 'text-emerald-700' : 'text-muted-foreground'}`}>{label}</p>
                  <p className="text-xs text-muted-foreground">{sub}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {result && (
        <div className="space-y-5 mt-2">

          {/* View Full Report CTA */}
          <button
            onClick={() => navigate('/gap-analysis-report', { state: { result, ourQuote, renovationType } })}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border-2 border-primary text-primary font-semibold text-sm hover:bg-primary/5 transition-colors"
          >
            View Full Gap Analysis Report →
          </button>

          {/* Raw numbers card from Pass 1 */}
          {result.raw_numbers && (
            <details className="group border rounded-lg overflow-hidden">
              <summary className="flex items-center justify-between px-4 py-3 bg-muted/30 cursor-pointer select-none text-sm font-semibold text-foreground">
                <span className="flex items-center gap-2"><Eye className="w-4 h-4 text-muted-foreground" /> Extracted Numbers (Pass 1)</span>
                <span className="text-xs text-muted-foreground font-normal group-open:hidden">Click to expand</span>
              </summary>
              <div className="px-4 py-3 space-y-3 text-sm">
                {/* Total */}
                <div className="flex items-center gap-4 flex-wrap">
                  <div>
                    <span className="text-xs text-muted-foreground uppercase font-semibold">Stated Total</span>
                    <p className="font-bold text-foreground text-base">{fmt(result.raw_numbers.total_cost)}</p>
                    {result.raw_numbers.total_cost != null && (
                      <p className="text-xs text-muted-foreground">{result.raw_numbers.total_cost_includes_tax === true ? 'Includes tax' : result.raw_numbers.total_cost_includes_tax === false ? 'Excludes tax' : 'Tax status unknown'}</p>
                    )}
                  </div>
                  {result.normalized_competitor_total && result.normalized_competitor_total !== result.raw_numbers.total_cost && (
                    <div className="border-l pl-4">
                      <span className="text-xs text-muted-foreground uppercase font-semibold">Normalized (with HST)</span>
                      <p className="font-bold text-amber-700 text-base">{fmt(result.normalized_competitor_total)}</p>
                      {result.competitor_total_note && <p className="text-xs text-muted-foreground">{result.competitor_total_note}</p>}
                    </div>
                  )}
                </div>

                {/* Material allowances */}
                {result.raw_numbers.material_allowances?.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase mb-1">Material Allowances</p>
                    <div className="divide-y divide-border rounded border overflow-hidden">
                      {result.raw_numbers.material_allowances.map((m, i) => (
                        <div key={i} className="flex justify-between px-3 py-2 bg-white text-xs">
                          <span>{m.item}</span>
                          <span className="font-medium">{fmt(m.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Payment schedule */}
                {result.raw_numbers.payment_schedule?.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase mb-1">Payment Schedule</p>
                    <div className="divide-y divide-border rounded border overflow-hidden">
                      {result.raw_numbers.payment_schedule.map((p, i) => (
                        <div key={i} className="flex justify-between px-3 py-2 bg-white text-xs">
                          <span>{p.label}</span>
                          <span className="font-medium">{p.percentage != null ? `${p.percentage}%` : fmt(p.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Permits */}
                {result.raw_numbers.permits_included != null && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-muted-foreground">Permits:</span>
                    <span className={`font-semibold ${result.raw_numbers.permits_included ? 'text-emerald-700' : 'text-red-600'}`}>
                      {result.raw_numbers.permits_included ? 'Included' : 'NOT included'}
                    </span>
                    {result.raw_numbers.permit_cost != null && <span className="text-muted-foreground">({fmt(result.raw_numbers.permit_cost)})</span>}
                  </div>
                )}

                {/* Exclusions */}
                {result.raw_numbers.extras_or_exclusions?.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase mb-1">Exclusions / Extras</p>
                    <ul className="space-y-0.5">
                      {result.raw_numbers.extras_or_exclusions.map((ex, i) => (
                        <li key={i} className="text-xs text-red-700 flex items-start gap-1.5"><span className="mt-0.5 shrink-0">✕</span>{ex}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </details>
          )}

          {/* Normalized total note banner */}
          {result.competitor_total_note && (
            <div className="flex items-start gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
              <span><strong>Cost adjustment: </strong>{result.competitor_total_note}</span>
            </div>
          )}

          {/* Gap Analysis */}
          {result.gap_analysis?.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-foreground mb-2 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-red-500" /> Critical Gaps in the Competitor Quote
              </p>
              <div className="space-y-2">
                {result.gap_analysis.map((gap, i) => <GapCard key={i} {...gap} />)}
              </div>
            </div>
          )}

          {/* Hidden costs */}
          {result.hidden_costs?.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-foreground mb-2 flex items-center gap-1.5">
                <DollarSign className="w-4 h-4 text-amber-500" /> Potential Hidden or Missing Costs
              </p>
              <div className="divide-y divide-border rounded-lg border overflow-hidden">
                {result.hidden_costs.map((hc, i) => (
                  <div key={i} className="flex items-start justify-between gap-4 px-4 py-3 bg-white">
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-foreground">{hc.item}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{hc.explanation}</p>
                    </div>
                    {hc.estimated_range && (
                      <span className="shrink-0 text-sm font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-1">{hc.estimated_range}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Summary */}
          {result.summary && (
            <div className="bg-primary/5 border border-primary/20 rounded-lg px-4 py-3 text-sm text-foreground">
              <p className="font-semibold text-primary mb-1">AI Summary</p>
              <p>{result.summary}</p>
            </div>
          )}

          {/* Comparison Table */}
          {result.comparison?.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-foreground mb-2">Side-by-Side Comparison</p>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/50">
                      {['Category', 'Their Quote', 'Tri Coast', 'Verdict'].map(h => (
                        <th key={h} className="py-2 px-4 text-left text-xs font-semibold text-muted-foreground uppercase">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.comparison.map((row, i) => <ComparisonRow key={i} {...row} />)}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Key Advantages */}
          {result.our_advantages?.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-foreground mb-2 flex items-center gap-1.5">
                <CheckCircle className="w-4 h-4 text-emerald-500" /> Why Choose Tri Coast Renovations
              </p>
              <ul className="space-y-1.5">
                {result.our_advantages.map((adv, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-foreground">
                    <CheckCircle className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />{adv}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}