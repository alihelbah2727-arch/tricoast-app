import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Upload, Loader2, CheckCircle, AlertCircle, TrendingUp, TrendingDown, Minus, ShieldAlert, AlertTriangle, Info, FileText, X } from 'lucide-react';

// Per renovation type, which comparison categories matter most
const RENO_TYPE_FOCUS = {
  '3PC Bathroom':          ['Total Cost', 'Permit Handling', 'Licensed Trades', 'Warranty', 'Payment Terms'],
  '4 Piece Bathroom':      ['Total Cost', 'Permit Handling', 'Licensed Trades', 'Warranty', 'Payment Terms'],
  'Powder Room':           ['Total Cost', 'Permit Handling', 'Timeline', 'Warranty'],
  'Basement Bath New Build':['Total Cost', 'Permit Handling', 'Licensed Trades', 'Timeline', 'Warranty'],
  'Full Kitchen Renovation':['Total Cost', 'Permit Handling', 'Licensed Trades', 'Timeline', 'Warranty', 'Payment Terms'],
  'Tub to Shower Conversion':['Total Cost', 'Permit Handling', 'Licensed Trades', 'Warranty'],
  'Tile Install':          ['Total Cost', 'Timeline', 'Warranty', 'Licensed Trades'],
};

const GUIDED_CHECKLIST = [
  'Quote includes the total price or cost estimate',
  'Payment terms or schedule are visible',
  'File is a clear photo or PDF (no glare/blur)',
];

export default function QuoteComparisonTool({ renovationType }) {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const priorityCategories = renovationType ? (RENO_TYPE_FOCUS[renovationType] || []) : [];

  const handleFileChange = (e) => {
    setFile(e.target.files?.[0] || null);
    setResult(null);
    setError(null);
  };

  const handleClearFile = () => {
    setFile(null);
    setResult(null);
    setError(null);
  };

  const handleAnalyze = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const res = await base44.functions.invoke('analyzeCompetingQuote', {
        file_base64: base64,
        file_name: file.name,
        renovation_type: renovationType || null,
        priority_categories: priorityCategories,
      });
      setResult(res.data);
    } catch (err) {
      setError(err.message || 'Analysis failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const GapCard = ({ title, risk, severity }) => {
    const config = {
      high: { icon: ShieldAlert, bg: 'bg-red-50', border: 'border-red-200', iconColor: 'text-red-500', titleColor: 'text-red-700', label: 'High Risk' },
      medium: { icon: AlertTriangle, bg: 'bg-amber-50', border: 'border-amber-200', iconColor: 'text-amber-500', titleColor: 'text-amber-700', label: 'Medium Risk' },
      low: { icon: Info, bg: 'bg-blue-50', border: 'border-blue-200', iconColor: 'text-blue-500', titleColor: 'text-blue-700', label: 'Low Risk' },
    }[severity] || { icon: Info, bg: 'bg-muted/30', border: 'border-border', iconColor: 'text-muted-foreground', titleColor: 'text-foreground', label: '' };
    const Icon = config.icon;
    return (
      <div className={`flex gap-3 rounded-lg border p-3.5 ${config.bg} ${config.border}`}>
        <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${config.iconColor}`} />
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className={`text-sm font-semibold ${config.titleColor}`}>{title}</span>
            <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${config.bg} ${config.titleColor} border ${config.border}`}>{config.label}</span>
          </div>
          <p className="text-sm text-foreground/80 leading-relaxed">{risk}</p>
        </div>
      </div>
    );
  };

  const verdictConfig = {
    better: { icon: TrendingUp, rowBg: 'bg-emerald-50/60', labelColor: 'text-emerald-700', badgeBg: 'bg-emerald-100 text-emerald-700 border-emerald-200', iconColor: 'text-emerald-500', label: 'We offer better' },
    worse:  { icon: TrendingDown, rowBg: 'bg-red-50/60', labelColor: 'text-red-700', badgeBg: 'bg-red-100 text-red-700 border-red-200', iconColor: 'text-red-500', label: 'Competitor better' },
    neutral:{ icon: Minus, rowBg: '', labelColor: 'text-muted-foreground', badgeBg: 'bg-muted/40 text-muted-foreground border-border', iconColor: 'text-muted-foreground', label: 'Similar' },
  };

  const ComparisonRow = ({ label, competitor, us, verdict }) => {
    const cfg = verdictConfig[verdict] || verdictConfig.neutral;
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
          {verdict && (
            <span className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full font-medium border ${cfg.badgeBg}`}>
              <Icon className="w-3 h-3" />
              {cfg.label}
            </span>
          )}
        </td>
      </tr>
    );
  };

  return (
    <div className="bg-white rounded-xl border shadow-sm p-6">
      <p className="text-sm text-muted-foreground mb-4">
        Upload a competing quote (PDF or image) and our AI will analyze it against what Tri Coast Renovations offers
        {renovationType ? <span> — tailored for a <strong className="text-foreground">{renovationType}</strong></span> : null}.
      </p>

      {/* Guided checklist */}
      {!result && (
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
            <button onClick={handleClearFile} className="text-muted-foreground hover:text-foreground transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <Button onClick={handleAnalyze} disabled={!file || loading} className="gap-2 shrink-0">
          {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Analyzing...</> : 'Analyze Quote'}
        </Button>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {result && (
        <div className="space-y-5 mt-4">
          {/* Gap Analysis */}
          {result.gap_analysis && result.gap_analysis.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-foreground mb-2 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-red-500" /> Critical Gaps in the Competitor Quote
              </p>
              <div className="space-y-2">
                {result.gap_analysis.map((gap, i) => (
                  <GapCard key={i} {...gap} />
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
          {result.comparison && result.comparison.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-foreground mb-2">Side-by-Side Comparison</p>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/50">
                      <th className="py-2 px-4 text-left text-xs font-semibold text-muted-foreground uppercase">Category</th>
                      <th className="py-2 px-4 text-left text-xs font-semibold text-muted-foreground uppercase">Their Quote</th>
                      <th className="py-2 px-4 text-left text-xs font-semibold text-muted-foreground uppercase">Tri Coast</th>
                      <th className="py-2 px-4 text-left text-xs font-semibold text-muted-foreground uppercase">Verdict</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.comparison.map((row, i) => (
                      <ComparisonRow key={i} {...row} />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Key Advantages */}
          {result.our_advantages && result.our_advantages.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-foreground mb-2 flex items-center gap-1.5">
                <CheckCircle className="w-4 h-4 text-emerald-500" /> Why Choose Tri Coast Renovations
              </p>
              <ul className="space-y-1.5">
                {result.our_advantages.map((adv, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-foreground">
                    <CheckCircle className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                    {adv}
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