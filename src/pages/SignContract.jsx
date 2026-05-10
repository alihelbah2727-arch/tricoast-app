import React, { useRef, useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { formatCurrency, CONSTRUCTION_ORDER } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { Loader2, CheckCircle2 } from 'lucide-react';

const HD_LOGO = (
  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
    <div style={{ background: '#F47920', color: 'white', fontWeight: 900, fontSize: '28px', padding: '6px 12px', borderRadius: '6px', lineHeight: 1, letterSpacing: '-1px' }}>HD</div>
    <div>
      <div style={{ fontWeight: 800, fontSize: '16px', color: '#1a1a1a', lineHeight: 1 }}>The Home Depot</div>
      <div style={{ fontSize: '10px', color: '#888', marginTop: '2px' }}>Home Services</div>
    </div>
  </div>
);

export default function SignContract() {
  const { id } = useParams();
  const canvasRef = useRef(null);
  const [drawing, setDrawing] = useState(false);
  const [hasSig, setHasSig] = useState(false);
  const [quote, setQuote] = useState(null);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [sigDate, setSigDate] = useState(new Date().toISOString().slice(0, 10));
  const [printedName, setPrintedName] = useState('');
  const [hasReadContract, setHasReadContract] = useState(false);
  const contractRef = useRef(null);

  const handleContractScroll = () => {
    const el = contractRef.current;
    if (!el) return;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 20;
    if (atBottom) setHasReadContract(true);
  };

  useEffect(() => {
    const load = async () => {
      const res = await base44.functions.invoke('getPublicQuoteData', { quote_id: id });
      setQuote(res.data.quote || null);
      setServices(res.data.services || []);
      setLoading(false);
    };
    load();
  }, [id]);

  const getPos = (e, canvas) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    if (e.touches) {
      return { x: (e.touches[0].clientX - rect.left) * scaleX, y: (e.touches[0].clientY - rect.top) * scaleY };
    }
    return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
  };

  const startDraw = (e) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const pos = getPos(e, canvas);
    ctx.beginPath(); ctx.moveTo(pos.x, pos.y);
    setDrawing(true);
  };

  const draw = (e) => {
    if (!drawing) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const pos = getPos(e, canvas);
    ctx.lineTo(pos.x, pos.y); ctx.stroke();
    setHasSig(true);
  };

  const stopDraw = () => setDrawing(false);

  const clearSig = () => {
    const canvas = canvasRef.current;
    if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    setHasSig(false);
  };

  const handleSubmit = async () => {
    if (!hasSig && !printedName.trim()) { setError('Please draw your signature or type your full name before submitting.'); return; }
    setError('');
    setSubmitting(true);

    let signatureData = null;
    if (hasSig) {
      signatureData = canvasRef.current.toDataURL('image/png');
    } else if (printedName.trim()) {
      const offscreen = document.createElement('canvas');
      offscreen.width = 700; offscreen.height = 160;
      const ctx = offscreen.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 700, 160);
      ctx.font = 'italic 52px Georgia, serif';
      ctx.fillStyle = '#1a1a1a';
      ctx.textBaseline = 'middle';
      ctx.fillText(printedName.trim(), 24, 80);
      signatureData = offscreen.toDataURL('image/png');
    }

    await base44.functions.invoke('submitCustomerSignature', {
      quote_id: id,
      customer_signature: signatureData,
      customer_signature_date: sigDate,
      customer_printed_name: printedName.trim(),
    });
    const quotePreviewUrl = `${window.location.origin}/quote-preview/${id}`;
    await base44.functions.invoke('sendEmail', {
      to: [quote.sales_rep_email].filter(Boolean),
      subject: `ACTION REQUIRED: Please Sign the Contract – ${quote.customer_name} – ${quote.quote_number}`,
      body: `
        <p>Great news! <strong>${quote.customer_name}</strong> has just completed their digital signature on the contract for <strong>${quote.renovation_type}</strong> (Quote #${quote.quote_number}).</p>
        <p><strong>Your signature is now required to finalize the contract.</strong> Please sign it as soon as possible.</p>
        <br/>
        <a href="${quotePreviewUrl}" style="display:inline-block;padding:12px 24px;background:#F26522;color:white;text-decoration:none;border-radius:6px;font-weight:700;font-size:15px;">Sign the Contract Now</a>
        <br/><br/>
        <p style="font-size:12px;color:#888;">If the button doesn't work, copy this link: ${quotePreviewUrl}</p>
      `,
    });
    setSubmitting(false);
    setSubmitted(true);
  };

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
    </div>
  );

  if (!quote) return (
    <div className="min-h-screen flex items-center justify-center">
      <p className="text-gray-500">Contract not found.</p>
    </div>
  );

  if (submitted) return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-gray-50 px-4">
      <CheckCircle2 className="w-16 h-16 text-green-500" />
      <h1 className="text-2xl font-bold text-gray-800">Contract Signed!</h1>
      <p className="text-gray-500 text-center max-w-md">Thank you, <strong>{quote.customer_name}</strong>. Your contract has been submitted. You will receive a copy by email shortly.</p>
    </div>
  );

  const total = quote.total || 0;
  const subtotal = quote.subtotal || 0;
  const taxAmount = quote.tax_amount || 0;
  const taxRate = quote.tax_rate || 13;
  const payment1 = total * 0.40;
  const payment2 = total * 0.40;
  const payment3 = total * 0.20;
  const quoteDate = quote.quote_date ? format(new Date(quote.quote_date), 'MMMM d, yyyy') : '';

  const validServices = services.filter(s => s.line_item_name);
  const grouped = {};
  validServices.forEach(s => {
    const key = s.service_type || s.category;
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(s);
  });

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Header */}
        <div className="bg-white rounded-xl shadow p-6 flex items-center justify-between">
          {HD_LOGO}
          <div className="text-right">
            <div className="text-lg font-bold text-gray-800">CONTRACT FOR SIGNING</div>
            <div className="text-sm text-gray-500">{quote.quote_number}</div>
            <div className="text-sm text-gray-500">{quoteDate}</div>
          </div>
        </div>

        {/* Customer & Rep Info */}
        <div className="bg-white rounded-xl shadow p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="text-xs uppercase text-gray-400 font-semibold mb-1">Customer</div>
            <div className="font-semibold text-gray-800">{quote.customer_name}</div>
            {quote.customer_address && <div className="text-sm text-gray-500">{quote.customer_address}</div>}
            {quote.customer_email && <div className="text-sm text-gray-500">{quote.customer_email}</div>}
            {quote.customer_phone && <div className="text-sm text-gray-500">{quote.customer_phone}</div>}
          </div>
          <div>
            <div className="text-xs uppercase text-gray-400 font-semibold mb-1">Service Provider</div>
            <div className="font-semibold text-gray-800">{quote.sales_rep_name}</div>
            <div className="text-sm text-gray-500">Tricoast Renovations Ltd.</div>
            {quote.sales_rep_phone && <div className="text-sm text-gray-500">{quote.sales_rep_phone}</div>}
          </div>
        </div>

        {/* Scope of Work */}
        <div className="bg-white rounded-xl shadow p-6">
          <div className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-4 border-b pb-2">
            Scope of Work — {quote.renovation_type}
          </div>
          <div
            ref={contractRef}
            onScroll={handleContractScroll}
            className="overflow-y-auto max-h-72 pr-1"
          >
            {CONSTRUCTION_ORDER.filter(k => grouped[k]).map(k => (
              <div key={k} className="mb-4">
                <div className="text-xs font-bold uppercase text-white bg-gray-800 inline-block px-3 py-1 rounded-full mb-2">{k}</div>
                <ul className="space-y-1">
                  {grouped[k].map((s, i) => (
                    <li key={i} className="text-sm text-gray-600 pl-3 border-l-2 border-orange-400">{s.line_item_name}{s.description ? ` – ${s.description}` : ''}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          {!hasReadContract && (
            <p className="text-xs text-amber-600 mt-3 text-center">↓ Scroll to the bottom to read the full contract before signing</p>
          )}
          {hasReadContract && (
            <p className="text-xs text-green-600 mt-3 text-center font-medium">✓ Contract read</p>
          )}
        </div>

        {/* Totals */}
        <div className="bg-white rounded-xl shadow p-6">
          <div className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-4 border-b pb-2">Payment Summary</div>
          <div className="max-w-xs ml-auto space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-gray-500">Subtotal</span><span className="font-medium">{formatCurrency(subtotal)}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">HST ({taxRate}%)</span><span className="font-medium">{formatCurrency(taxAmount)}</span></div>
            <div className="flex justify-between text-base font-bold mt-2 pt-2 border-t">
              <span>TOTAL</span><span className="text-orange-500">{formatCurrency(total)}</span>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
            <div className="bg-gray-50 rounded-lg p-3">
              <div className="text-xs text-gray-400 mb-1">On Signing (40%)</div>
              <div className="font-bold">{formatCurrency(payment1)}</div>
            </div>
            <div className="bg-gray-50 rounded-lg p-3">
              <div className="text-xs text-gray-400 mb-1">Job Start (40%)</div>
              <div className="font-bold">{formatCurrency(payment2)}</div>
            </div>
            <div className="bg-gray-50 rounded-lg p-3">
              <div className="text-xs text-gray-400 mb-1">Completion (20%)</div>
              <div className="font-bold">{formatCurrency(payment3)}</div>
            </div>
          </div>
        </div>

        {/* Service Provider Signature (already signed) */}
        {quote.rep_signature && (
          <div className="bg-white rounded-xl shadow p-6">
            <div className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-4 border-b pb-2">Service Provider Signature</div>
            <div className="flex items-center gap-6">
              <div>
                <div className="text-xs text-gray-400 mb-1">Signed by: {quote.sales_rep_name}</div>
                <div className="border border-green-300 rounded-lg p-2 bg-green-50 inline-block">
                  <img src={quote.rep_signature} alt="Rep Signature" className="max-h-16 bg-white" />
                </div>
                {quote.rep_signature_date && <div className="text-xs text-gray-400 mt-1">Date: {quote.rep_signature_date}</div>}
              </div>
            </div>
          </div>
        )}

        {/* Terms Notice */}
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-800 leading-relaxed">
          By signing below, you confirm that you have read, understood, and agree to all terms and conditions of this Proposal and Agreement for Interior Renovations, including the payment schedule and scope of work described above. You may cancel this agreement within <strong>10 days</strong> of receiving a written copy.
        </div>

        {/* Customer Signature Canvas */}
        <div className={`bg-white rounded-xl shadow p-6 transition-opacity ${!hasReadContract ? 'opacity-40 pointer-events-none select-none' : ''}`}>
          {!hasReadContract && (
            <p className="text-center text-sm text-amber-700 font-medium mb-3">Please scroll through and read the contract above before signing.</p>
          )}
          <div className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-4 border-b pb-2">Your Signature</div>
          <div className="mb-3">
            <label className="text-xs text-gray-500 block mb-1">Date Signed</label>
            <input
              type="date"
              value={sigDate}
              onChange={e => setSigDate(e.target.value)}
              className="border border-gray-300 rounded px-3 py-1.5 text-sm"
            />
          </div>
          <div className="mb-4">
            <label className="text-xs text-gray-500 block mb-1">Full Name (typed signature)</label>
            <input
              type="text"
              value={printedName}
              onChange={e => { setPrintedName(e.target.value); if (hasSig) clearSig(); }}
              placeholder="Type your full name here..."
              className="border border-gray-300 rounded px-3 py-1.5 text-sm w-full max-w-xs"
            />
          </div>
          <div className="text-xs text-gray-400 mb-2 text-center">— or draw your signature below —</div>
          <div className="border-2 border-dashed border-gray-300 rounded-lg bg-gray-50 relative mb-3">
            <canvas
              ref={canvasRef}
              width={700}
              height={160}
              className="w-full cursor-crosshair rounded-lg touch-none"
              onMouseDown={startDraw}
              onMouseMove={draw}
              onMouseUp={stopDraw}
              onMouseLeave={stopDraw}
              onTouchStart={startDraw}
              onTouchMove={draw}
              onTouchEnd={stopDraw}
            />
            {!hasSig && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-gray-400 text-sm">
                Sign here with your mouse or finger
              </div>
            )}
          </div>
          {error && <p className="text-red-500 text-sm mb-3">{error}</p>}
          <div className="flex gap-3">
            <button onClick={clearSig} className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Clear</button>
            <button
              onClick={handleSubmit}
              disabled={submitting || (!hasSig && !printedName.trim())}
              className="px-6 py-2 text-sm bg-orange-500 text-white rounded-lg font-semibold hover:bg-orange-600 disabled:opacity-50 flex items-center gap-2"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? 'Submitting...' : 'Submit Signed Contract'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}