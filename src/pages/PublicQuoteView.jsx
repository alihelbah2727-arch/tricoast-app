import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { formatCurrency, CONSTRUCTION_ORDER } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { Loader2, Send, MessageSquare, GitCompare } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import QuoteComparisonTool from '@/components/customer/QuoteComparisonTool';
import ReactMarkdown from 'react-markdown';

const getDesc = (s) => s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name || '';

export default function PublicQuoteView() {
  const { id } = useParams();
  const [quote, setQuote] = useState(null);
  const [services, setServices] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [comments, setComments] = useState([]);
  const [commentName, setCommentName] = useState('');
  const [commentEmail, setCommentEmail] = useState('');
  const [commentMessage, setCommentMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [showCompare, setShowCompare] = useState(false);

  const callFn = async (name, body) => {
    const res = await base44.functions.invoke(name, body);
    return res.data;
  };

  useEffect(() => {
    if (!id) return;
    const session_id = `pub_${id}_${Date.now()}`;
    const view_start = new Date().toISOString();
    callFn('recordQuoteView', { quote_id: id, action: 'start', session_id, view_start }).catch(() => {});

    // Heartbeat every 30s so we capture duration even if beforeunload doesn't fire
    const heartbeat = setInterval(() => {
      callFn('recordQuoteView', { quote_id: id, action: 'heartbeat', session_id, view_end: new Date().toISOString() }).catch(() => {});
    }, 30000);

    const sendEnd = () => {
      clearInterval(heartbeat);
      callFn('recordQuoteView', { quote_id: id, action: 'end', session_id, view_end: new Date().toISOString() }).catch(() => {});
    };

    window.addEventListener('beforeunload', sendEnd);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') sendEnd();
    });

    return () => {
      clearInterval(heartbeat);
      window.removeEventListener('beforeunload', sendEnd);
    };
  }, [id]);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await callFn('getPublicQuoteData', { quote_id: id });
        if (data.error) {
          setError('Quote not found. Please check your link or contact your consultant.');
        } else {
          setQuote(data.quote || null);
          setServices(data.services || []);
          setMaterials(data.materials || []);
          if (!data.quote) setError('Quote not found. Please check your link or contact your consultant.');
        }
        try {
          const commentsData = await callFn('getPublicQuoteComments', { quote_id: id });
          setComments(commentsData.comments || []);
        } catch (_) { /* comments are non-critical */ }
      } catch (err) {
        setError('Unable to load quote. Please check your link or contact your consultant.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id]);

  const handleSubmitComment = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    const data = await callFn('submitPublicQuoteComment', {
      quote_id: id,
      author_name: commentName,
      author_email: commentEmail,
      message: commentMessage,
    });
    if (data.success) {
      setComments(prev => [...prev, data.comment]);
      setCommentMessage('');
      setSubmitted(true);
      setTimeout(() => setSubmitted(false), 4000);
    }
    setSubmitting(false);
  };

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
    </div>
  );

  if (error || !quote) return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="bg-white rounded-xl shadow p-8 max-w-md text-center">
        <div style={{ fontSize: '40px', marginBottom: '16px' }}>📋</div>
        <h2 style={{ fontSize: '18px', fontWeight: '700', color: '#1B2A4A', marginBottom: '8px' }}>Quote Not Found</h2>
        <p style={{ fontSize: '14px', color: '#666', lineHeight: '1.6' }}>
          {error || 'This quote link may be invalid or expired. Please contact your consultant for a new link.'}
        </p>
        <div style={{ marginTop: '20px', fontSize: '12px', color: '#F26522', fontWeight: '600' }}>
          Tri Coast Renovations · 1-888-510-RENO (7366)
        </div>
      </div>
    </div>
  );

  const validServices = services.filter(s => s.line_item_name && !s.is_optional);
  const optionalServices = services.filter(s => s.line_item_name && s.is_optional);
  const validMaterials = materials.filter(m => m.material);
  const grouped = {};
  validServices.forEach(s => {
    const key = s.service_type || s.category;
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(s);
  });

  const freshSubtotal = quote.subtotal || 0;
  const freshTotal = quote.total || 0;
  const freshMonthly = quote.monthly_loan_estimate || 0;
  const quoteDate = quote.quote_date ? format(new Date(quote.quote_date), 'MMMM d, yyyy') : '';

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4">
      <div className="max-w-3xl mx-auto bg-white rounded-xl shadow-lg overflow-hidden">
        {/* Header */}
        <div style={{ borderBottom: '3px solid #F26522', padding: '24px 32px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <img
              src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png"
              alt="Tri Coast Renovations"
              style={{ height: '50px' }}
            />
            <div style={{ fontSize: '11px', color: '#F26522', fontWeight: '700', marginTop: '4px' }}>The Home Depot's Trusted National Renovator</div>
            <div style={{ fontSize: '11px', color: '#555' }}>1-888-510-RENO (7366)</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '18px', fontWeight: '800', color: '#1B2A4A' }}>QUOTATION</div>
            <div style={{ fontSize: '13px', color: '#555' }}>{quote.quote_number}</div>
            <div style={{ fontSize: '12px', color: '#888' }}>{quoteDate}</div>
          </div>
        </div>

        <div style={{ padding: '24px 32px' }}>
          {/* Customer & Consultant */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '24px' }}>
            <div style={{ background: '#f8f9fa', borderRadius: '8px', padding: '14px' }}>
              <div style={{ fontSize: '10px', textTransform: 'uppercase', color: '#999', fontWeight: '700', marginBottom: '6px' }}>Customer</div>
              <div style={{ fontWeight: '700', fontSize: '13px' }}>{quote.customer_name}</div>
              {quote.customer_address && <div style={{ fontSize: '12px', color: '#555', marginTop: '2px' }}>{quote.customer_address}</div>}
              {quote.customer_email && <div style={{ fontSize: '12px', color: '#555' }}>{quote.customer_email}</div>}
              {quote.customer_phone && <div style={{ fontSize: '12px', color: '#555' }}>{quote.customer_phone}</div>}
            </div>
            <div style={{ background: '#f8f9fa', borderRadius: '8px', padding: '14px' }}>
              <div style={{ fontSize: '10px', textTransform: 'uppercase', color: '#999', fontWeight: '700', marginBottom: '6px' }}>Consultant</div>
              <div style={{ fontWeight: '700', fontSize: '13px' }}>{quote.sales_rep_name}</div>
              {quote.sales_rep_email && <div style={{ fontSize: '12px', color: '#555', marginTop: '2px' }}>{quote.sales_rep_email}</div>}
              {quote.sales_rep_phone && <div style={{ fontSize: '12px', color: '#555' }}>{quote.sales_rep_phone}</div>}
              {quote.store_name && <div style={{ fontSize: '12px', color: '#555' }}>Store: {quote.store_name}</div>}
            </div>
          </div>

          {/* Scope Title */}
          <div style={{ textAlign: 'center', fontWeight: '700', fontSize: '13px', margin: '16px 0', padding: '8px 0', borderTop: '1px solid #d9d9d9', borderBottom: '1px solid #d9d9d9', color: '#1B2A4A' }}>
            SCOPE OF WORK – {quote.renovation_type || ''} – {quoteDate}
          </div>

          {/* Scope of Work */}
          {validServices.length > 0 && (
            <div style={{ marginBottom: '24px' }}>
              {[...new Set([...CONSTRUCTION_ORDER, ...Object.keys(grouped)])].filter(k => grouped[k]).map(scope => (
                <div key={scope} style={{ marginBottom: '16px' }}>
                  <div style={{ background: '#1B2A4A', color: 'white', padding: '6px 12px', borderRadius: '4px 4px 0 0', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase' }}>
                    {scope}
                  </div>
                  <div style={{ border: '1px solid #e5e7eb', borderTop: 'none', borderRadius: '0 0 4px 4px', overflow: 'hidden' }}>
                    {grouped[scope].map((s, i) => (
                      <div key={i} style={{ padding: '8px 12px', borderBottom: i < grouped[scope].length - 1 ? '1px solid #f0f0f0' : 'none', background: i % 2 === 0 ? 'white' : '#f8f9fa', fontSize: '12px', color: '#555', lineHeight: '1.5' }}>
                        <ReactMarkdown className="prose prose-sm">
                          {getDesc(s)}
                        </ReactMarkdown>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Optional Items */}
          {optionalServices.length > 0 && (
            <div style={{ marginBottom: '24px' }}>
              <div style={{ fontWeight: '700', fontSize: '13px', color: '#F26522', marginBottom: '8px' }}>Optional Items (Not Included in Total)</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {optionalServices.map((s, i) => {
                  const total = (s.unit_price || 0) * (s.quantity || 1);
                  const monthly = total * 0.00899;
                  return (
                    <div key={i} style={{ background: '#fff8f0', border: '1px solid #ffd89b', borderRadius: '8px', padding: '12px 14px' }}>
                      <div style={{ fontWeight: '600', fontSize: '13px', color: '#1B2A4A', marginBottom: '4px' }}>{s.line_item_name}</div>
                      {s.description && <div style={{ fontSize: '12px', color: '#666', marginBottom: '6px' }}>{s.description}</div>}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '12px', color: '#F26522', fontWeight: '600' }}>
                          Total: {formatCurrency(total)}
                        </span>
                        <span style={{ fontSize: '11px', color: '#F26522', fontWeight: '500' }}>
                          (~{formatCurrency(monthly)}/mo)
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Material Allowances */}
          {validMaterials.length > 0 && (
            <div style={{ marginBottom: '24px' }}>
              <div style={{ fontWeight: '700', fontSize: '13px', color: '#1B2A4A', marginBottom: '8px' }}>Material Allowances</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr>
                    {['Material', 'Description', 'Qty', 'Price / Allowance', 'Total'].map(h => (
                      <th key={h} style={{ background: '#1B2A4A', color: 'white', padding: '7px 10px', textAlign: h === 'Qty' || h === 'Price / Allowance' || h === 'Total' ? 'right' : 'left' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {validMaterials.map((m, i) => {
                    const unitPrice = (m.unit_price || 0) > 0 ? m.unit_price : (m.material_allowance || 0);
                    const total = unitPrice * (m.quantity || 1);
                    return (
                      <tr key={i} style={{ background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee' }}>{m.material}</td>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', color: '#666' }}>{m.description}</td>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', textAlign: 'right' }}>{m.quantity}</td>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', textAlign: 'right' }}>{unitPrice > 0 ? formatCurrency(unitPrice) : '—'}</td>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', textAlign: 'right', fontWeight: '600' }}>{formatCurrency(total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Totals */}
          <div style={{ maxWidth: '300px', marginLeft: 'auto', marginTop: '16px' }}>
            <div style={{ background: '#F26522', color: 'white', padding: '12px 16px', borderRadius: '8px', marginTop: '8px', display: 'flex', justifyContent: 'space-between', fontSize: '16px', fontWeight: '700' }}>
              <span>TOTAL</span>
              <span>{formatCurrency(freshSubtotal)} <span style={{ fontSize: '13px', fontWeight: '400', opacity: 0.9 }}>(+ HST)</span></span>
            </div>
          </div>

          {freshMonthly > 0 && (
            <div style={{ marginTop: '12px', padding: '10px 14px', background: '#f0f7ff', border: '1px solid #b3d4f5', borderRadius: '6px', fontSize: '12px', color: '#1B2A4A', textAlign: 'center' }}>
              💳 Home Depot Project Loan: <strong>${freshMonthly.toFixed(2)}/mo for 60 months at 8.99% APR</strong> — <a href="https://www.financeit.ca/s/2XdDYg" target="_blank" rel="noopener noreferrer" style={{ color: '#F26522' }}>Apply here</a>
            </div>
          )}

          {/* Notes */}
          {quote.notes && (
            <div style={{ background: '#fffbf0', border: '1px solid #ffd89b', borderRadius: '8px', padding: '14px', marginTop: '20px' }}>
              <div style={{ fontSize: '12px', fontWeight: '600', marginBottom: '6px', color: '#1B2A4A' }}>Notes</div>
              <div style={{ fontSize: '12px', color: '#555', whiteSpace: 'pre-wrap' }}>{quote.notes}</div>
            </div>
          )}

          {/* Compare Competing Quote — hidden for now */}
          {/* <div style={{ marginTop: '28px', paddingTop: '20px', borderTop: '2px solid #eee' }}>
            <button
              onClick={() => setShowCompare(v => !v)}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', background: showCompare ? '#1B2A4A' : 'white', color: showCompare ? 'white' : '#1B2A4A', border: '2px solid #1B2A4A', borderRadius: '8px', padding: '10px 18px', fontSize: '13px', fontWeight: '700', cursor: 'pointer', transition: 'all 0.2s' }}
            >
              <GitCompare size={16} />
              {showCompare ? 'Hide Comparison Tool' : 'Got Another Quote? Compare It Here'}
            </button>
            {showCompare && (
              <div style={{ marginTop: '16px' }}>
                <QuoteComparisonTool
                  renovationType={quote.renovation_type}
                  ourQuote={{ total: quote.total, subtotal: quote.subtotal, material_total: quote.material_total }}
                  quoteId={id}
                  quoteNumber={quote.quote_number}
                  customerName={quote.customer_name}
                />
              </div>
            )}
          </div> */}

          {/* Comment Section */}
          <div style={{ marginTop: '36px', paddingTop: '24px', borderTop: '2px solid #eee' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <MessageSquare size={18} color="#F26522" />
              <span style={{ fontSize: '14px', fontWeight: '700', color: '#1B2A4A' }}>Questions or Change Requests</span>
            </div>

            {/* Existing comments */}
            {comments.length > 0 && (
              <div style={{ marginBottom: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {comments.map((c, i) => (
                  <div key={c.id || i} style={{ background: c.author_role === 'customer' ? '#f8f9fa' : '#fff8f0', border: `1px solid ${c.author_role === 'customer' ? '#e5e7eb' : '#ffd89b'}`, borderRadius: '8px', padding: '12px 14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                      <span style={{ fontSize: '12px', fontWeight: '700', color: c.author_role === 'customer' ? '#1B2A4A' : '#F26522' }}>
                        {c.author_name} {c.author_role !== 'customer' && '(Consultant)'}
                      </span>
                      <span style={{ fontSize: '11px', color: '#999' }}>
                        {c.created_date ? format(new Date(c.created_date), 'MMM d, h:mm a') : ''}
                      </span>
                    </div>
                    <div style={{ fontSize: '13px', color: '#444', whiteSpace: 'pre-wrap', lineHeight: '1.5' }}>{c.message}</div>
                  </div>
                ))}
              </div>
            )}

            {/* Submission form */}
            <form onSubmit={handleSubmitComment} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <input
                  required
                  placeholder="Your name"
                  value={commentName}
                  onChange={e => setCommentName(e.target.value)}
                  style={{ padding: '9px 12px', border: '1px solid #d1d5db', borderRadius: '6px', fontSize: '13px', outline: 'none' }}
                />
                <input
                  required
                  type="email"
                  placeholder="Your email"
                  value={commentEmail}
                  onChange={e => setCommentEmail(e.target.value)}
                  style={{ padding: '9px 12px', border: '1px solid #d1d5db', borderRadius: '6px', fontSize: '13px', outline: 'none' }}
                />
              </div>
              <textarea
                required
                placeholder="Ask a question or request a change…"
                value={commentMessage}
                onChange={e => setCommentMessage(e.target.value)}
                rows={3}
                style={{ padding: '9px 12px', border: '1px solid #d1d5db', borderRadius: '6px', fontSize: '13px', resize: 'vertical', outline: 'none', fontFamily: 'inherit' }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#F26522', color: 'white', border: 'none', borderRadius: '6px', padding: '9px 18px', fontSize: '13px', fontWeight: '600', cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.7 : 1 }}
                >
                  {submitting ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={14} />}
                  {submitting ? 'Sending…' : 'Send Message'}
                </button>
                {submitted && <span style={{ fontSize: '12px', color: '#16a34a', fontWeight: '600' }}>✓ Message sent! Your consultant will be notified.</span>}
              </div>
            </form>
          </div>

          {/* Footer */}
          <div style={{ marginTop: '32px', paddingTop: '16px', borderTop: '2px solid #eee', textAlign: 'center', fontSize: '11px', color: '#999' }}>
            Prices valid for 30 days from the quote date · Tri Coast Renovations · Home Depot Authorized Contractor
          </div>
        </div>
      </div>
    </div>
  );
}