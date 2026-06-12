import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Upload, Loader2, CheckCircle, AlertCircle, TrendingUp, TrendingDown, Minus, HelpCircle, ShieldAlert } from 'lucide-react';

export default function QuoteComparisonTool() {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const handleFileChange = (e) => {
    setFile(e.target.files?.[0] || null);
    setResult(null);
    setError(null);
  };

  const handleAnalyze = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      // Convert file to base64 to send without requiring auth
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const res = await base44.functions.invoke('analyzeCompetingQuote', { file_base64: base64, file_name: file.name });
      setResult(res.data);
    } catch (err) {
      setError(err.message || 'Analysis failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const ComparisonRow = ({ label, competitor, us, verdict }) => {
    const icons = {
      better: <TrendingUp className="w-4 h-4 text-emerald-500" />,
      worse: <TrendingDown className="w-4 h-4 text-red-500" />,
      neutral: <Minus className="w-4 h-4 text-muted-foreground" />,
    };
    const colors = {
      better: 'text-emerald-700 bg-emerald-50',
      worse: 'text-red-700 bg-red-50',
      neutral: 'text-muted-foreground bg-muted/30',
    };
    return (
      <tr className="border-b last:border-0">
        <td className="py-3 px-4 text-sm font-medium text-foreground">{label}</td>
        <td className="py-3 px-4 text-sm text-muted-foreground">{competitor || '—'}</td>
        <td className="py-3 px-4 text-sm text-foreground font-medium">{us || '—'}</td>
        <td className="py-3 px-4">
          {verdict && (
            <span className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full font-medium ${colors[verdict]}`}>
              {icons[verdict]}
              {verdict === 'better' ? 'We offer better' : verdict === 'worse' ? 'Competitor better' : 'Similar'}
            </span>
          )}
        </td>
      </tr>
    );
  };

  return (
    <div className="bg-white rounded-xl border shadow-sm p-6">
      <p className="text-sm text-muted-foreground mb-4">
        Upload a competing quote (PDF or image) and our AI will analyze it and compare it against what Tri Coast Renovations offers — covering payment terms, permits, timeline, and cost breakdown.
      </p>

      <div className="flex items-center gap-3 mb-4">
        <label className={`flex items-center gap-2 border-2 border-dashed rounded-lg px-4 py-3 cursor-pointer transition-colors ${file ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'}`}>
          <Upload className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm text-foreground">{file ? file.name : 'Upload competing quote (PDF or image)'}</span>
          <input type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg" onChange={handleFileChange} />
        </label>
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
          {/* Key Risk Banner */}
          {result.key_risk && (
            <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
              <ShieldAlert className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-red-700 mb-0.5">⚠ Key Risk Identified</p>
                <p className="text-sm text-red-700">{result.key_risk}</p>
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

          {/* Customer Questions */}
          {result.customer_questions && result.customer_questions.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-4">
              <p className="text-sm font-bold text-amber-800 mb-2 flex items-center gap-1.5">
                <HelpCircle className="w-4 h-4" /> Questions to Ask the Other Contractor
              </p>
              <p className="text-xs text-amber-700 mb-3">Before you decide, make sure you get clear answers to these:</p>
              <ul className="space-y-2">
                {result.customer_questions.map((q, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-amber-900">
                    <span className="font-bold shrink-0">{i + 1}.</span>
                    {q.replace(/^Ask them:\s*/i, '')}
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