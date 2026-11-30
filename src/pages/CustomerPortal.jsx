import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { formatCurrency } from '@/lib/quoteUtils';
import { FileText, Image as ImageIcon, Download, ChevronDown, ChevronUp, Upload, Loader2, CheckCircle, AlertCircle, Home, FileDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import QuoteComparisonTool from '@/components/customer/QuoteComparisonTool';
import { useCurrentUser } from '@/lib/useCurrentUser';
import { formatPersonName } from '@/lib/displayName';

export default function CustomerPortal() {
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [expandedQuote, setExpandedQuote] = useState(null);

  // Shared auth state — the portal reuses the one app-wide user request instead
  // of asking for the session again on every mount.
  const { user: sessionUser, isLoading: authLoading } = useCurrentUser();
  useEffect(() => {
    if (authLoading) return;
    setUser(sessionUser || null);
    setAuthChecked(true);
  }, [sessionUser, authLoading]);

  const { data: allQuotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['customerQuotes', user?.email],
    queryFn: () => base44.entities.Quote.filter({ customer_email: user.email }),
    enabled: !!user?.email,
  });

  const activeQuotes = allQuotes.filter(q => q.is_active !== false);

  if (!authChecked) {
    return (
      <div className="flex justify-center items-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4 bg-background px-4">
        <div className="flex items-center gap-3 mb-2">
          <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="TriCoast" className="h-12" />
        </div>
        <h1 className="text-2xl font-bold text-foreground">Customer Portal</h1>
        <p className="text-muted-foreground text-center max-w-sm">Please log in to access your renovation quotes and project details.</p>
        <Button onClick={() => base44.auth.redirectToLogin()}>Log In</Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="bg-secondary text-white px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="TriCoast" className="h-10" />
          <div>
            <h1 className="font-bold text-lg">Customer Portal</h1>
            <p className="text-sm text-white/70">Welcome, {formatPersonName(user.full_name)}</p>
          </div>
        </div>
        <Button variant="ghost" className="text-white hover:bg-white/10" onClick={() => base44.auth.logout()}>
          Sign Out
        </Button>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-8 space-y-8">

        {/* Quotes Section */}
        <section>
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary" /> Your Quotes & Contracts
          </h2>

          {loadingQuotes ? (
            <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
          ) : activeQuotes.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground bg-white rounded-xl border">
              No quotes found for your account.
            </div>
          ) : (
            <div className="space-y-4">
              {activeQuotes.map(quote => (
                <QuoteCard
                  key={quote.id}
                  quote={quote}
                  isExpanded={expandedQuote === quote.id}
                  onToggle={() => setExpandedQuote(expandedQuote === quote.id ? null : quote.id)}
                />
              ))}
            </div>
          )}
        </section>

        {/* AI Quote Comparison */}
        <section>
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <CheckCircle className="w-5 h-5 text-primary" /> Compare a Competing Quote
          </h2>
          <QuoteComparisonTool />
        </section>

      </div>
    </div>
  );
}

function QuoteCard({ quote, isExpanded, onToggle }) {
  const [quotePdfUrl, setQuotePdfUrl] = useState(null);
  const [contractPdfUrl, setContractPdfUrl] = useState(null);
  const [loadingQuotePdf, setLoadingQuotePdf] = useState(false);
  const [loadingContractPdf, setLoadingContractPdf] = useState(false);
  const sessionIdRef = useRef(null);
  const viewStartRef = useRef(null);

  useEffect(() => {
    if (isExpanded && !sessionIdRef.current) {
      // Generate a simple unique session ID
      const sid = `${quote.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const startTime = new Date().toISOString();
      sessionIdRef.current = sid;
      viewStartRef.current = startTime;
      base44.functions.invoke('recordQuoteView', {
        quote_id: quote.id,
        quote_number: quote.quote_number,
        action: 'start',
        session_id: sid,
        view_start: startTime,
      }).catch(() => {});
    }

    if (!isExpanded && sessionIdRef.current) {
      const sid = sessionIdRef.current;
      sessionIdRef.current = null;
      base44.functions.invoke('recordQuoteView', {
        quote_id: quote.id,
        quote_number: quote.quote_number,
        action: 'end',
        session_id: sid,
        view_end: new Date().toISOString(),
      }).catch(() => {});
    }

    // End session on unmount
    return () => {
      if (sessionIdRef.current) {
        const sid = sessionIdRef.current;
        sessionIdRef.current = null;
        base44.functions.invoke('recordQuoteView', {
          quote_id: quote.id,
          quote_number: quote.quote_number,
          action: 'end',
          session_id: sid,
          view_end: new Date().toISOString(),
        }).catch(() => {});
      }
    };
  }, [isExpanded, quote.id, quote.quote_number]);

  const handleDownloadQuotePdf = async () => {
    if (quotePdfUrl) { window.open(quotePdfUrl, '_blank'); return; }
    setLoadingQuotePdf(true);
    try {
      const res = await base44.functions.invoke('getQuotePdfUrl', { quote_id: quote.id });
      const url = res.data?.file_url;
      if (!url) throw new Error('No file URL returned');
      setQuotePdfUrl(url);
      window.open(url, '_blank');
    } catch (err) {
      alert('Could not generate Quote PDF. Please try again or contact your consultant.');
    } finally {
      setLoadingQuotePdf(false);
    }
  };

  const handleDownloadContractPdf = async () => {
    if (contractPdfUrl) { window.open(contractPdfUrl, '_blank'); return; }
    setLoadingContractPdf(true);
    try {
      const res = await base44.functions.invoke('getContractPdfUrl', { quote_id: quote.id });
      const url = res.data?.file_url;
      if (!url) throw new Error('No file URL returned');
      setContractPdfUrl(url);
      window.open(url, '_blank');
    } catch (err) {
      alert('Could not generate Contract PDF. Please try again or contact your consultant.');
    } finally {
      setLoadingContractPdf(false);
    }
  };

  const { data: attachments = [] } = useQuery({
    queryKey: ['portalAttachments', quote.id],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: quote.id }),
    enabled: isExpanded,
  });

  const { data: report = null } = useQuery({
    queryKey: ['portalReport', quote.id],
    queryFn: async () => {
      const res = await base44.entities.QuoteReport.filter({ quote_id: quote.id });
      return res[0] || null;
    },
    enabled: isExpanded,
  });

  const { data: services = [] } = useQuery({
    queryKey: ['portalServices', quote.id],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: quote.id }),
    enabled: isExpanded,
  });

  const { data: materials = [] } = useQuery({
    queryKey: ['portalMaterials', quote.id],
    queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: quote.id }),
    enabled: isExpanded,
  });

  const statusColors = {
    New: 'bg-slate-100 text-slate-700',
    Pending: 'bg-amber-100 text-amber-700',
    Sent: 'bg-blue-100 text-blue-700',
    Sold: 'bg-emerald-100 text-emerald-700',
    'Sold Paid in Full': 'bg-emerald-100 text-emerald-700',
    'Ready for Scheduling': 'bg-purple-100 text-purple-700',
  };

  const payments = report ? [
    { label: 'Deposit', amount: report.payment_1_amount, date: report.payment_1_date, verified: report.payment_1_verified },
    { label: 'Progress Payment', amount: report.payment_2_amount, date: report.payment_2_date, verified: report.payment_2_verified },
    { label: 'Final Payment', amount: report.payment_3_amount, date: report.payment_3_date, verified: report.payment_3_verified },
  ].filter(p => p.amount > 0) : [];

  return (
    <div className="bg-white rounded-xl border shadow-sm overflow-hidden">
      <button
        className="w-full flex items-center justify-between p-5 hover:bg-muted/20 transition-colors text-left"
        onClick={onToggle}
      >
        <div className="flex items-center gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-secondary font-mono text-sm">{quote.quote_number}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColors[quote.status] || 'bg-slate-100 text-slate-700'}`}>
                {quote.status}
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">{quote.renovation_type}</p>
            {quote.quote_date && <p className="text-xs text-muted-foreground">{format(new Date(quote.quote_date), 'MMMM d, yyyy')}</p>}
          </div>
        </div>
        <div className="flex items-center gap-4">
          {quote.total > 0 && <span className="font-bold text-foreground">{formatCurrency(quote.total)}</span>}
          {isExpanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {isExpanded && (
        <div className="border-t px-5 pb-5 pt-4 space-y-5">
          {/* Project Address */}
          {quote.customer_address && (
            <div>
              <p className="text-xs uppercase text-muted-foreground font-semibold mb-1 flex items-center gap-1"><Home className="w-3 h-3" /> Project Address</p>
              <p className="text-sm text-foreground">{quote.customer_address}</p>
            </div>
          )}

          {/* Payment Terms */}
          {payments.length > 0 && (
            <div>
              <p className="text-xs uppercase text-muted-foreground font-semibold mb-2">Payment Schedule</p>
              <div className="space-y-2">
                {payments.map((p, i) => (
                  <div key={i} className="flex items-center justify-between bg-muted/30 rounded-lg px-4 py-2">
                    <div>
                      <span className="text-sm font-medium">{p.label}</span>
                      {p.date && <span className="text-xs text-muted-foreground ml-2">Due: {format(new Date(p.date), 'MMM d, yyyy')}</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{formatCurrency(p.amount)}</span>
                      {p.verified
                        ? <CheckCircle className="w-4 h-4 text-emerald-500" />
                        : <AlertCircle className="w-4 h-4 text-amber-400" />}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Permit Info */}
          {quote.notes && (
            <div>
              <p className="text-xs uppercase text-muted-foreground font-semibold mb-1">Project Notes</p>
              <p className="text-sm text-foreground whitespace-pre-wrap bg-muted/30 rounded-lg px-4 py-2">{quote.notes}</p>
            </div>
          )}

          {/* Signatures Status */}
          <div>
            <p className="text-xs uppercase text-muted-foreground font-semibold mb-2">Contract Status</p>
            <div className="flex gap-3">
              <div className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full ${quote.customer_signature ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                {quote.customer_signature ? <CheckCircle className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                {quote.customer_signature ? 'Signed by you' : 'Awaiting your signature'}
              </div>
              <div className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full ${quote.rep_signature ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                {quote.rep_signature ? <CheckCircle className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                {quote.rep_signature ? 'Signed by consultant' : 'Awaiting consultant signature'}
              </div>
            </div>
          </div>

          {/* Services */}
          {services.filter(s => !s.is_optional).length > 0 && (
            <div>
              <p className="text-xs uppercase text-muted-foreground font-semibold mb-2">Services Included</p>
              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40">
                    <tr>
                      <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground">Service</th>
                      <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground w-12">Qty</th>
                      <th className="text-right px-3 py-2 text-xs font-semibold text-muted-foreground w-24">Price</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {services.filter(s => !s.is_optional).map((s, i) => (
                      <tr key={s.id || i} className="hover:bg-muted/10">
                        <td className="px-3 py-2">
                          <p className="font-medium text-foreground text-sm">{s.line_item_name}</p>
                          {s.description && <p className="text-xs text-muted-foreground mt-0.5">{s.description}</p>}
                        </td>
                        <td className="px-3 py-2 text-center text-sm text-muted-foreground">{s.quantity || 1}</td>
                        <td className="px-3 py-2 text-right text-sm font-medium text-foreground">
                          {s.total_price > 0 ? formatCurrency(s.total_price) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Materials */}
          {materials.length > 0 && (
            <div>
              <p className="text-xs uppercase text-muted-foreground font-semibold mb-2">Materials</p>
              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40">
                    <tr>
                      <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground">Material</th>
                      <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground w-12">Qty</th>
                      <th className="text-right px-3 py-2 text-xs font-semibold text-muted-foreground w-28">Allowance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {materials.map((m, i) => (
                      <tr key={m.id || i} className="hover:bg-muted/10">
                        <td className="px-3 py-2">
                          <p className="font-medium text-foreground text-sm">{m.material}</p>
                          {m.description && <p className="text-xs text-muted-foreground mt-0.5">{m.description}</p>}
                          {m.sku && <p className="text-xs text-muted-foreground">SKU: {m.sku}</p>}
                        </td>
                        <td className="px-3 py-2 text-center text-sm text-muted-foreground">{m.quantity || 1}</td>
                        <td className="px-3 py-2 text-right text-sm font-medium text-foreground">
                          {m.total_allowance > 0 ? formatCurrency(m.total_allowance) : m.material_allowance > 0 ? formatCurrency(m.material_allowance) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PDF Downloads */}
          <div>
            <p className="text-xs uppercase text-muted-foreground font-semibold mb-2">Download Documents</p>
            <div className="flex gap-2 flex-wrap">
              <Button variant="outline" size="sm" onClick={handleDownloadQuotePdf} disabled={loadingQuotePdf} className="gap-2">
                {loadingQuotePdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
                {loadingQuotePdf ? 'Generating…' : 'Quote PDF'}
              </Button>
              <Button variant="outline" size="sm" onClick={handleDownloadContractPdf} disabled={loadingContractPdf} className="gap-2">
                {loadingContractPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
                {loadingContractPdf ? 'Generating…' : 'Contract PDF'}
              </Button>
            </div>
          </div>

          {/* Attachments */}
          {attachments.length > 0 && (
            <div>
              <p className="text-xs uppercase text-muted-foreground font-semibold mb-2">Documents & Photos</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {attachments.map(file => {
                  const isImg = file.file_type?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp)$/i.test(file.file_name);
                  return (
                    <a
                      key={file.id}
                      href={file.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 border rounded-lg p-2 hover:bg-muted/30 transition-colors text-xs"
                    >
                      {isImg ? <ImageIcon className="w-4 h-4 text-muted-foreground shrink-0" /> : <FileText className="w-4 h-4 text-muted-foreground shrink-0" />}
                      <span className="truncate text-foreground">{file.file_name}</span>
                      <Download className="w-3 h-3 text-muted-foreground ml-auto shrink-0" />
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}