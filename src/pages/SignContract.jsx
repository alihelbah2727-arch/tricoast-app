import React, { useRef, useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { formatCurrency, CONSTRUCTION_ORDER } from '@/lib/quoteUtils';
import { buildContractHTML, buildAddOnContractHTML, buildPrivateContractHTML, buildAlbertaContractHTML, buildBCContractHTML, isBC } from '@/lib/contractUtils';
const isAlbertaRegion = (region) => region === 'Calgary' || region === 'Edmonton';
import { isQuebec, buildQuebecContractHTML } from '@/lib/quebecContract';
import { buildTileInstallContractHTML, isTileInstall } from '@/lib/tileInstallContract';
import { format } from 'date-fns';
import { fr as frLocale } from 'date-fns/locale';
import { isFrenchQuote } from '@/lib/catalogFrench';
import { labelFr } from '@/lib/i18n/labelTable';
import { Loader2, CheckCircle2 } from 'lucide-react';
import ContractCodeGate from '@/components/contract/ContractCodeGate';
import { readStoredGrant, storeGrant, clearStoredGrant } from '@/lib/contractGrant';

const HD_LOGO = (
  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
    <div style={{ background: '#F47920', color: 'white', fontWeight: 900, fontSize: '28px', padding: '6px 12px', borderRadius: '6px', lineHeight: 1, letterSpacing: '-1px' }}>HD</div>
    <div>
      <div style={{ fontWeight: 800, fontSize: '16px', color: '#1a1a1a', lineHeight: 1 }}>The Home Depot</div>
      <div style={{ fontSize: '10px', color: '#888', marginTop: '2px' }}>Home Services</div>
    </div>
  </div>
);

// The signature is stored inside the quote's text field, which only holds a small
// amount of text. A raw phone photo of a signature is several megabytes, so the
// save was rejected and the customer's signing failed. Every signature is
// re-rendered onto a small white canvas and stepped down in size until the encoded
// image comfortably fits that field. A picture the browser cannot read (a phone HEIC
// photo, for example) is reported to the customer instead of being sent full size.
const MAX_SIGNATURE_CHARS = 60000; // ~45 KB, comfortably inside the quote's text field
const shrinkSignature = (source) => new Promise((resolve) => {
  const img = new Image();
  img.onload = () => {
    const steps = [[640, 0.8], [560, 0.7], [480, 0.6], [420, 0.5], [360, 0.4], [300, 0.35]];
    for (const [maxWidth, quality] of steps) {
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const encoded = canvas.toDataURL('image/jpeg', quality);
      if (encoded.length <= MAX_SIGNATURE_CHARS) { resolve(encoded); return; }
    }
    resolve(null);
  };
  img.onerror = () => resolve(null);
  img.src = source;
});

export default function SignContract() {
  // The token in the link is the customer's credential: the server validates it
  // before showing the contract and again before accepting the signature.
  const { id, token } = useParams();
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const [drawing, setDrawing] = useState(false);
  const [hasSig, setHasSig] = useState(false);
  const [sigMode, setSigMode] = useState('draw'); // 'draw' | 'type' | 'upload'
  const [uploadedDataUrl, setUploadedDataUrl] = useState(null);
  const [quote, setQuote] = useState(null);
  const [services, setServices] = useState([]);
  const [servicesFr, setServicesFr] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [sigDate, setSigDate] = useState(new Date().toISOString().slice(0, 10));
  const [printedName, setPrintedName] = useState('');
  const [hasReadContract, setHasReadContract] = useState(false);
  const iframeRef = useRef(null);
  // The contract is unlocked by the code texted to the customer's phone.
  const [accessState, setAccessState] = useState(null);
  // A grant this device already earned for this link lets the customer straight
  // back in while its code is still valid.
  const [grant, setGrant] = useState(() => readStoredGrant(id, token));
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState('');
  const [codeNotice, setCodeNotice] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [requestingCode, setRequestingCode] = useState(false);
  const [clock, setClock] = useState(Date.now());

  const handleIframeScroll = () => {
    try {
      const iframeDoc = iframeRef.current?.contentDocument || iframeRef.current?.contentWindow?.document;
      if (!iframeDoc) return;
      const el = iframeDoc.scrollingElement || iframeDoc.documentElement;
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 40;
      if (atBottom) setHasReadContract(true);
    } catch {
      // cross-origin fallback: just mark as read after a delay
    }
  };

  const setupIframeScrollListener = () => {
    try {
      const iframeWin = iframeRef.current?.contentWindow;
      if (!iframeWin) return;
      iframeWin.addEventListener('scroll', handleIframeScroll, { passive: true });
    } catch {
      // if cross-origin, fall back to just enabling after load
      setHasReadContract(true);
    }
  };

  useEffect(() => {
    const load = async () => {
      if (!token) {
        setQuote(null);
        setLoading(false);
        return;
      }
      try {
        const res = await base44.functions.invoke('getPublicQuoteData', { quote_id: id, token, access_grant: grant });
        const data = res?.data || {};
        // Locked behind the SMS code: only the prompt's own details come back.
        if (data.code_required) {
          // The code behind any grant we held has expired or been replaced.
          clearStoredGrant(id, token);
          setGrant('');
          setAccessState(data);
          setQuote(null);
          return;
        }
        setAccessState(null);
        const loadedQuote = data.quote || null;
        setQuote(loadedQuote);
        setServices(data.services || []);
        setServicesFr(data.services_fr || []);
        setMaterials(data.materials || []);
        // A quote that already carries the customer's signature is signed: show the
        // confirmation instead of asking the customer to sign the same contract again.
        if (loadedQuote?.customer_signature) setSubmitted(true);
      } catch {
        setQuote(null);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id, token, grant]);

  // Counts down the 15 minutes a code stays usable.
  useEffect(() => {
    if (!accessState?.expires_at) return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [accessState?.expires_at]);

  const handleVerifyCode = async () => {
    const code = codeInput.replace(/\D/g, '');
    if (code.length !== 6) {
      setCodeError('Enter the 6-digit code from your text message.');
      return;
    }
    setVerifyingCode(true);
    setCodeError('');
    setCodeNotice('');
    try {
      const res = await base44.functions.invoke('contractAccessCode', { action: 'verify', quote_id: id, token, code });
      const data = res?.data || {};
      if (!data.verified || !data.grant_token) throw new Error(data.error || 'That code could not be verified.');
      storeGrant(id, token, data.grant_token, data.expires_at);
      setLoading(true);
      setGrant(data.grant_token);
    } catch (err) {
      setCodeError(err?.response?.data?.error || err?.message || 'That code could not be verified.');
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleRequestCode = async () => {
    setRequestingCode(true);
    setCodeError('');
    setCodeNotice('');
    try {
      const res = await base44.functions.invoke('contractAccessCode', { action: 'request', quote_id: id, token });
      const data = res?.data || {};
      if (data.error) throw new Error(data.error);
      setAccessState((prev) => ({
        ...prev,
        expires_at: data.expires_at,
        expired: false,
        phone_masked: data.phone_masked || prev?.phone_masked || '',
      }));
      setCodeInput('');
      setClock(Date.now());
      setCodeNotice(
        data.sent
          ? `A new code was texted to ${data.phone_masked || 'your phone'}.`
          : 'We could not text a new code. Please call your consultant for help.'
      );
    } catch (err) {
      setCodeError(err?.response?.data?.error || err?.message || 'Could not send a new code.');
    } finally {
      setRequestingCode(false);
    }
  };

  // Record contract-signing page views as quote engagement (view_type = 'contract')
  useEffect(() => {
    if (!id || !quote) return;
    const session_id = `contract_${id}_${Date.now()}`;
    const view_start = new Date().toISOString();
    base44.functions.invoke('recordQuoteView', {
      quote_id: id,
      quote_number: quote.quote_number || '',
      view_type: 'contract',
      action: 'start',
      session_id,
      view_start,
    }).catch(() => {});

    const heartbeat = setInterval(() => {
      base44.functions.invoke('recordQuoteView', {
        quote_id: id,
        view_type: 'contract',
        action: 'heartbeat',
        session_id,
        view_end: new Date().toISOString(),
      }).catch(() => {});
    }, 30000);

    const sendEnd = () => {
      clearInterval(heartbeat);
      base44.functions.invoke('recordQuoteView', {
        quote_id: id,
        view_type: 'contract',
        action: 'end',
        session_id,
        view_end: new Date().toISOString(),
      }).catch(() => {});
    };

    window.addEventListener('beforeunload', sendEnd);
    const onVisibilityHidden = () => { if (document.visibilityState === 'hidden') sendEnd(); };
    document.addEventListener('visibilitychange', onVisibilityHidden);

    return () => {
      clearInterval(heartbeat);
      window.removeEventListener('beforeunload', sendEnd);
      document.removeEventListener('visibilitychange', onVisibilityHidden);
    };
  }, [id, quote?.id]);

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
    setUploadedDataUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setUploadedDataUrl(ev.target.result);
      setHasSig(true);
      setPrintedName('');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async () => {
    if (!hasSig && !printedName.trim()) { setError('Please provide a signature before submitting.'); return; }
    setError('');
    setSubmitting(true);

    try {
      let rawSignature = null;
      if (sigMode === 'upload' && uploadedDataUrl) {
        rawSignature = uploadedDataUrl;
      } else if (hasSig) {
        rawSignature = canvasRef.current.toDataURL('image/png');
      } else if (printedName.trim()) {
        const offscreen = document.createElement('canvas');
        offscreen.width = 700; offscreen.height = 160;
        const ctx = offscreen.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 700, 160);
        ctx.font = 'italic 52px Georgia, serif';
        ctx.fillStyle = '#1a1a1a';
        ctx.textBaseline = 'middle';
        ctx.fillText(printedName.trim(), 24, 80);
        rawSignature = offscreen.toDataURL('image/png');
      }

      // Shrink before sending so the signature always fits the quote's text field.
      // If the picture cannot be read at all, the customer is asked to draw or type
      // instead — the original full-size image must never be sent.
      const signatureData = rawSignature ? await shrinkSignature(rawSignature) : null;
      if (rawSignature && !signatureData) {
        setError('We could not read that signature image. Please draw your signature or type your name instead.');
        return;
      }

      const result = await base44.functions.invoke('submitCustomerSignature', {
        quote_id: id,
        token,
        customer_signature: signatureData,
        customer_signature_date: sigDate,
        customer_printed_name: printedName.trim(),
      });

      // Verify the backend actually saved the signature — invoke does not throw on non-200
      const resultData = result?.data ?? result;
      if (!resultData?.success || resultData?.error) {
        const e = new Error(resultData?.error || 'The server did not confirm the signature was saved.');
        e.userFacing = resultData?.code === 'MISSING_IMAGES';
        throw e;
      }

      // The rep's "please countersign" notice is sent by the signing function
      // itself, because this page runs without a signed-in session.
      setSubmitted(true);
    } catch (err) {
      console.error('Submission failed:', err);
      const body = err?.response?.data;
      if (body?.code === 'MISSING_IMAGES') setError(body.error);
      else setError(err?.userFacing ? err.message : 'Something went wrong while submitting. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const buildContractIframeHtml = (q, svcs, mats) => {
    const fmtCurrency = (n) => {
      const num = parseFloat(n) || 0;
      return new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(num);
    };
    const tot = q.total || 0;
    const sub = q.subtotal || 0;
    const tax = q.tax_amount || 0;
    // Tile-install jobs use a single full payment due upon signing (not the
    // standard 40/40/20 split) and the Cera Stone logo instead of Tri Coast.
    const isTile = q.renovation_type === 'Tile Install';
    const p1 = isTile ? tot : tot * 0.40;
    const p2 = isTile ? 0 : tot * 0.40;
    const p3 = isTile ? 0 : tot * 0.20;
    const logoUrl = isTile
      ? 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/a5642727c_image.png'
      : 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/3e0fbc937_image.png';
    const getDesc = (s) => s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name || '';
    const validSvcs = svcs.filter(s => s.line_item_name && !s.is_optional).sort((a, b) => {
      const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
      const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
      return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
    });
    const validMats = mats.filter(m => m.material);
    // Group by trade in construction order
    const svcGrouped = {};
    validSvcs.forEach(s => {
      const key = s.service_type || s.category || 'Services';
      if (!svcGrouped[key]) svcGrouped[key] = [];
      svcGrouped[key].push(s);
    });
    const serviceHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(svcGrouped)])]
      .filter(key => svcGrouped[key])
      .map(scope => `<div style="font-weight:700; font-size:11px; text-transform:uppercase; margin:10px 0 3px 0; color:#1B2A4A;">${scope}</div><ul style="margin:0 0 6px 16px; padding:0;">${svcGrouped[scope].map(s => { const d = getDesc(s); return `<li style="margin-bottom:3px;">${d || s.line_item_name}</li>`; }).join('')}</ul>`)
      .join('');
    const matRows = validMats.map(m => `<tr><td>${m.quantity || 1}</td><td>${m.sku || ''}</td><td>${m.material}</td><td>${fmtCurrency((m.material_allowance || 0) * (m.quantity || 1))}</td></tr>`).join('');

    return `<!DOCTYPE html><html><head><meta charset="utf-8">
<style>
  body { font-family: Arial, sans-serif; font-size: 16px; padding: 24px 32px; color: #111; line-height: 1.5; }
  h2 { text-align: center; font-size: 15px; margin: 0 0 4px 0; }
  h2 small { display: block; font-weight: normal; font-size: 10px; color: #555; }
  .logo { height: 48px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #F26522; padding-bottom: 12px; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  td, th { border: 1px solid #ccc; padding: 5px 8px; vertical-align: top; }
  th { background: #f5f5f5; text-align: left; font-size: 11px; }
  .label-cell { background: #f5f5f5; font-weight: bold; width: 22%; }
  .section { font-weight: bold; font-size: 11px; text-transform: uppercase; margin: 14px 0 4px 0; color: #1B2A4A; border-left: 3px solid #F26522; padding-left: 8px; }
  .totals-box { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; padding: 12px 16px; margin: 12px 0; max-width: 320px; margin-left: auto; }
  .total-row { display: flex; justify-content: space-between; padding: 3px 0; font-size: 12px; }
  .total-final { font-weight: bold; font-size: 14px; color: #F26522; border-top: 1px solid #ccc; padding-top: 6px; margin-top: 4px; }
  .payment-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin: 12px 0; }
  .payment-cell { border: 1px solid #ddd; border-radius: 6px; padding: 8px; text-align: center; background: #f9fafb; }
  .payment-cell .label { font-size: 10px; color: #888; margin-bottom: 2px; }
  .payment-cell .amount { font-weight: bold; font-size: 13px; }
  .page-break { border-top: 3px dashed #ccc; margin: 28px 0 20px 0; }
  .terms-block { font-size: 10px; line-height: 1.5; background: #fff8d0; border-radius: 6px; padding: 12px 16px; }
  .terms-block h4 { margin: 10px 0 3px 0; font-size: 11px; text-transform: uppercase; }
  .terms-block p { margin: 3px 0; }
  .rights-block { font-size: 10px; line-height: 1.5; border: 1px solid #ddd; border-radius: 6px; padding: 12px 16px; margin-top: 12px; }
  ul { margin: 4px 0 8px 16px; padding: 0; }
  li { margin-bottom: 3px; }
</style>
</head>
<body>

<div class="header">
  <img class="logo" src="${logoUrl}" alt="Logo" />
  <div style="text-align:right;">
    <h2>${isTile ? 'PROPOSAL AND AGREEMENT FOR TILE INSTALLATION' : 'PROPOSAL AND AGREEMENT FOR INTERIOR RENOVATIONS'}<small>Sold, furnished and installed by an authorized contractor of Home Depot of Canada Inc.</small></h2>
    <div style="font-size:11px; color:#555;">Quote: <strong>${q.quote_number || ''}</strong></div>
  </div>
</div>

<div class="section">Customer Information</div>
<table>
  <tr><td class="label-cell">Customer Name</td><td colspan="3">${q.customer_name || ''}</td></tr>
  <tr><td class="label-cell">Installation Address</td><td colspan="3">${q.customer_address || ''}</td></tr>
  <tr><td class="label-cell">Phone</td><td>${q.customer_phone || ''}</td><td class="label-cell">Email</td><td>${q.customer_email || ''}</td></tr>
  <tr><td class="label-cell">Consultant</td><td>${q.sales_rep_name || ''}</td><td class="label-cell">Store</td><td>${q.store_name || ''}${q.store_number ? ' #' + q.store_number : ''}</td></tr>
</table>

<div class="section">Scope of Work — ${q.renovation_type || ''}</div>
<ul>${serviceHtml || '<li>No services listed.</li>'}</ul>
${q.notes ? `<div style="margin-top:10px; padding:10px 12px; border:1px solid #e5e7eb; border-radius:6px; background:#fffbf0; font-size:11px; color:#333;"><strong>Notes:</strong><br/>${q.notes.replace(/\n/g, '<br/>')}</div>` : ''}

${validMats.length > 0 ? `<div class="section">Material Allowances</div>
<table>
  <tr><th style="width:50px">Qty</th><th style="width:120px">SKU</th><th>Material</th><th style="width:120px">Allowance</th></tr>
  ${matRows}
</table>` : ''}

<div class="section">Payment Summary</div>
<div class="totals-box">
  <div class="total-row"><span>Subtotal</span><span>${fmtCurrency(sub)}</span></div>
  <div class="total-row"><span>HST (${q.tax_rate || 13}%)</span><span>${fmtCurrency(tax)}</span></div>
  <div class="total-row total-final"><span>TOTAL</span><span>${fmtCurrency(tot)}</span></div>
</div>
<div class="payment-grid" style="${isTile ? 'grid-template-columns: 1fr;' : ''}">
  ${isTile
    ? `<div class="payment-cell"><div class="label">Due Upon Signing (100%)</div><div class="amount">${fmtCurrency(p1)}</div></div>`
    : `<div class="payment-cell"><div class="label">On Signing (40%)</div><div class="amount">${fmtCurrency(p1)}</div></div>
  <div class="payment-cell"><div class="label">Job Start (40%)</div><div class="amount">${fmtCurrency(p2)}</div></div>
  <div class="payment-cell"><div class="label">Completion (20%)</div><div class="amount">${fmtCurrency(p3)}</div></div>`}
</div>

<div class="page-break"></div>

<div class="section">Terms and Conditions</div>
<div class="terms-block">
  <h4>Authorization</h4>
  <p>You authorize Home Depot or its agents to arrange for an independent contractor (the "Service Provider") to provide the installation of goods and services specified in this Agreement. You authorize Home Depot to inspect the Installation and to pay the balance due to the Service Provider when the Installation is complete.</p>
  <h4>Installation Information</h4>
  <p>You acknowledge that Home Depot will not install the goods listed in this Agreement, but will arrange for the Installation to be performed by the Service Provider. The Installation is limited to the description of work in this Agreement. It does not include any changes to Your electrical, gas, or plumbing systems unless specifically noted. Home Depot does not provide, or arrange for, any architectural or engineering services, nor provide or arrange for structural changes to any dwelling.</p>
  <h4>Responsibilities of Service Provider</h4>
  <p>The Service Provider will complete the Installation in a workmanlike manner and in accordance with all applicable laws, codes and ordinances. However, the Service Provider is under no obligation to begin or complete the Installation if it cannot be performed in accordance with applicable laws, codes or ordinances.</p>
  <h4>Your Responsibilities</h4>
  <p>You agree to pay Home Depot for the Installation according to the terms of the order. You agree to give the Service Provider access to work areas during working hours and to make drinking water and sanitary facilities available. Pets must be kept under control and away from work areas. Permits posted by the Service Provider must be displayed at all times. You agree not to ask Home Depot or the Service Provider to perform work without a permit, if one is required.</p>
  <h4>Construction or Mechanic's Liens</h4>
  <p>If You make all payments as required under this Agreement, no lien or other security interest will be placed against Your property by Home Depot.</p>
  <h4>Changes</h4>
  <p>Any changes to the Installation's original scope will require You, Home Depot and the Service Provider to first sign a Change Order that will become part of this Agreement.</p>
  <h4>Warranty and Handling</h4>
  <p>Home Depot warrants the workmanship of the Installation for one year from its completion date. Home Depot will repair, at no charge to You, any defects due to faulty workmanship appearing during the one year period. Products and materials are covered exclusively by the manufacturer's warranty, if any.</p>
  <h4>Payment</h4>
  <p>You are responsible for compliance with all of Home Depot's payment procedures. The Service Provider is not obligated to commence the Installation until this Agreement has been signed by both parties.</p>
  <h4>Costs and Expenses</h4>
  <p>If Home Depot incurs any costs or expenses to enforce any of its rights under this Agreement or to collect any amounts due, You agree to reimburse Home Depot for all such costs and expenses, including legal fees on a substantial indemnity basis.</p>
  <h4>Taxes</h4>
  <p>The Harmonized Sales / Goods and Services tax rate charged herein is based on information You provided to Home Depot. Should such information change, You shall reimburse Home Depot for any additional taxes due.</p>
</div>

<div class="page-break"></div>

<div class="section">Your Rights Under the Consumer Protection Act, 2002</div>
<div class="rights-block">
  <p>You may cancel this agreement at any time during the period that ends <strong>ten (10) days</strong> after the day You receive a written copy of the agreement. You do not need to give the supplier a reason for canceling during this 10-day period.</p>
  <p>If the supplier does not make delivery within 30 days after the delivery date specified in this agreement, You may cancel this agreement at any time before delivery or commencement of performance.</p>
  <p>In addition, there are other grounds that allow You to cancel this agreement. For more information, You may contact the Ministry of Consumer and Business Services.</p>
  <p>To cancel this agreement, You must give notice of cancellation to the supplier, at the address set out in the agreement, by means that allows You to prove the date on which You gave notice.</p>
  <h4>Returns</h4>
  <p>Special order returns are subject to a 25% restocking charge. Custom made products such as cabinetry, countertops, flooring, roofing, windows, doors and window treatments are non-returnable and their purchase price cannot be refunded.</p>
  <h4>Mediation</h4>
  <p>If Your transaction is valued over $10,000.00, You agree before taking legal action to participate in non-binding mediation using a professional mediation service acceptable to You and Home Depot. Mediation should take about half a day. Home Depot will pay for the service.</p>
  <h4>Entire Agreement and Governing Law</h4>
  <p>This Agreement constitutes the entire Agreement for the purchase of the goods and services listed and supersedes all prior negotiations or representations. This Agreement shall be governed by the law of the province where the Installation is to take place.</p>
</div>

<div style="margin-top: 40px; padding: 16px; background: #fff3cd; border: 1px solid #ffc107; border-radius: 6px; font-size: 11px; text-align: center; color: #856404;">
  ↓ You have reached the end of the contract. Please return to the signing page to complete your signature.
</div>

</body></html>`;
  };

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
    </div>
  );

  if (accessState?.code_required) return (
    <ContractCodeGate
      accessState={accessState}
      fr={accessState?.language === 'fr'}
      clock={clock}
      codeInput={codeInput}
      onCodeChange={setCodeInput}
      codeError={codeError}
      codeNotice={codeNotice}
      verifying={verifyingCode}
      requesting={requestingCode}
      onVerify={handleVerifyCode}
      onRequest={handleRequestCode}
    />
  );

  if (!quote) return (
    <div className="min-h-screen flex items-center justify-center">
      <p className="text-gray-500">Contract not found.</p>
    </div>
  );

  // A Quebec / French customer reads this page in French. The contract document
  // inside the frame already prints the French Quebec wording.
  const fr = isFrenchQuote(quote);
  const t = (s) => (fr && s ? labelFr(s) : s);

  if (submitted) return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-gray-50 px-4">
      <CheckCircle2 className="w-16 h-16 text-green-500" />
      <h1 className="text-2xl font-bold text-gray-800">{t('Contract Signed!')}</h1>
      <p className="text-gray-500 text-center max-w-md">
        {fr ? 'Merci, ' : 'Thank you, '}<strong>{quote.customer_name}</strong>.{' '}
        {fr
          ? 'Votre contrat a été soumis. Vous recevrez sous peu une copie par courriel.'
          : 'Your contract has been submitted. You will receive a copy by email shortly.'}
      </p>
    </div>
  );

  const total = quote.total || 0;
  const subtotal = quote.subtotal || 0;
  const taxAmount = quote.tax_amount || 0;
  const taxRate = quote.tax_rate || 13;
  // Tile-install jobs are paid in full upon signing — a single payment, not 40/40/20.
  const isTileQuote = isTileInstall(quote);
  const payment1 = isTileQuote ? total : total * 0.40;
  const payment2 = isTileQuote ? 0 : total * 0.40;
  const payment3 = isTileQuote ? 0 : total * 0.20;
  const quoteDate = quote.quote_date
    ? format(new Date(quote.quote_date), fr ? 'd MMMM yyyy' : 'MMMM d, yyyy', fr ? { locale: frLocale } : undefined)
    : '';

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
            <div className="text-lg font-bold text-gray-800">{t('CONTRACT FOR SIGNING')}</div>
            <div className="text-sm text-gray-500">{quote.quote_number}</div>
            <div className="text-sm text-gray-500">{quoteDate}</div>
          </div>
        </div>

        {/* Customer & Rep Info */}
        <div className="bg-white rounded-xl shadow p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="text-xs uppercase text-gray-400 font-semibold mb-1">{t('Customer')}</div>
            <div className="font-semibold text-gray-800">{quote.customer_name}</div>
            {quote.customer_address && <div className="text-sm text-gray-500">{quote.customer_address}</div>}
            {quote.customer_email && <div className="text-sm text-gray-500">{quote.customer_email}</div>}
            {quote.customer_phone && <div className="text-sm text-gray-500">{quote.customer_phone}</div>}
          </div>
          <div>
            <div className="text-xs uppercase text-gray-400 font-semibold mb-1">{t('Service Provider')}</div>
            <div className="font-semibold text-gray-800">{quote.sales_rep_name}</div>
            <div className="text-sm text-gray-500">Tricoast Renovations Ltd.</div>
            {quote.sales_rep_phone && <div className="text-sm text-gray-500">{quote.sales_rep_phone}</div>}
          </div>
        </div>

        {/* Full Contract Document */}
        <div className="bg-white rounded-xl shadow overflow-hidden">
          <div className="px-6 py-4 border-b flex items-center justify-between">
            <div className="text-sm font-bold text-gray-700 uppercase tracking-wide">{t('Full Contract — Please Read Before Signing')}</div>
            {hasReadContract
              ? <span className="text-xs text-green-600 font-medium">{t('✓ Contract read')}</span>
              : <span className="text-xs text-amber-600">{t('↓ Scroll to the bottom to unlock signing')}</span>
            }
          </div>
          <iframe
            ref={iframeRef}
            srcDoc={isTileInstall(quote)
              // Tile-install jobs get the dedicated Cera Stone contract with one
              // full payment due upon signing, matching the contract PDF.
              ? buildTileInstallContractHTML(quote, services, materials)
              : quote.is_private
              ? buildPrivateContractHTML(quote, services, materials)
              : quote.parent_quote_id
                // AFS add-on / change order: sign the same change-order layout the
                // rep previews and the customer receives as the contract PDF.
                ? buildAddOnContractHTML(quote, services, materials)
              : isQuebec(quote.region)
                // The Quebec contract prints in French, so it takes the French copy
                // of the line items when the backend supplied one.
                ? buildQuebecContractHTML(quote, servicesFr.length ? servicesFr : services, materials)
              : isBC(quote.region)
                ? buildBCContractHTML(quote, services, materials)
                : isAlbertaRegion(quote.region)
                  ? buildAlbertaContractHTML(quote, services, materials)
                  : buildContractHTML(quote, services, materials)
            }
            onLoad={setupIframeScrollListener}
            className="w-full border-0"
            style={{ height: '600px' }}
            title="Contract Document"
          />
        </div>

        {/* Totals */}
        <div className="bg-white rounded-xl shadow p-6">
          <div className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-4 border-b pb-2">{t('Payment Summary')}</div>
          <div className="max-w-xs ml-auto space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-gray-500">{t('Subtotal')}</span><span className="font-medium">{formatCurrency(subtotal)}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">{fr ? `TPS+TVQ (${taxRate} %)` : `HST (${taxRate}%)`}</span><span className="font-medium">{formatCurrency(taxAmount)}</span></div>
            <div className="flex justify-between text-base font-bold mt-2 pt-2 border-t">
              <span>TOTAL</span><span className="text-orange-500">{formatCurrency(total)}</span>
            </div>
          </div>
          {isTileQuote ? (
            <div className="mt-4 grid grid-cols-1 gap-2 text-center text-sm">
              <div className="bg-gray-50 rounded-lg p-3">
                <div className="text-xs text-gray-400 mb-1">{t('Due upon Signing (100%)')}</div>
                <div className="font-bold">{formatCurrency(total)}</div>
              </div>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
              <div className="bg-gray-50 rounded-lg p-3">
                <div className="text-xs text-gray-400 mb-1">{t('On Signing (40%)')}</div>
                <div className="font-bold">{formatCurrency(payment1)}</div>
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <div className="text-xs text-gray-400 mb-1">{t('Job Start (40%)')}</div>
                <div className="font-bold">{formatCurrency(payment2)}</div>
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <div className="text-xs text-gray-400 mb-1">{t('Completion (20%)')}</div>
                <div className="font-bold">{formatCurrency(payment3)}</div>
              </div>
            </div>
          )}
        </div>

        {/* Service Provider Signature (already signed) */}
        {quote.rep_signature && (
          <div className="bg-white rounded-xl shadow p-6">
            <div className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-4 border-b pb-2">{t('Service Provider Signature')}</div>
            <div className="flex items-center gap-6">
              <div>
                <div className="text-xs text-gray-400 mb-1">{fr ? 'Signé par' : 'Signed by'}: {quote.sales_rep_name}</div>
                <div className="border border-green-300 rounded-lg p-2 bg-green-50 inline-block">
                  <img src={quote.rep_signature} alt="Rep Signature" className="max-h-16 bg-white" />
                </div>
                {quote.rep_signature_date && <div className="text-xs text-gray-400 mt-1">{fr ? 'Date' : 'Date'}: {quote.rep_signature_date}</div>}
              </div>
            </div>
          </div>
        )}

        {/* Terms Notice + Checkbox Confirmation */}
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-800 leading-relaxed space-y-3">
          <p>
            {fr
              ? <>En signant ci-dessous, vous confirmez avoir lu et compris l’ensemble des conditions de cette Proposition et entente pour rénovations intérieures, y compris l’échéancier de paiement et la portée des travaux décrite ci-dessus, et vous y consentez. Vous pouvez résoudre la présente entente dans les <strong>10 jours</strong> suivant la réception d’une copie écrite.</>
              : <>By signing below, you confirm that you have read, understood, and agree to all terms and conditions of this Proposal and Agreement for Interior Renovations, including the payment schedule and scope of work described above. You may cancel this agreement within <strong>10 days</strong> of receiving a written copy.</>}
          </p>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={hasReadContract}
              onChange={e => setHasReadContract(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-orange-500 shrink-0"
            />
            <span className="text-xs text-amber-900 font-medium">
              {fr
                ? 'Je confirme avoir lu et compris le contrat complet ci-dessus, y compris toutes les conditions, la portée des travaux et l’échéancier de paiement.'
                : 'I confirm that I have read and understood the full contract above, including all terms and conditions, the scope of work, and the payment schedule.'}
            </span>
          </label>
        </div>

        {/* Customer Signature Canvas */}
        <div className={`bg-white rounded-xl shadow p-6 transition-opacity ${!hasReadContract ? 'opacity-40 pointer-events-none select-none' : ''}`}>
          {!hasReadContract && (
            <p className="text-center text-sm text-amber-700 font-medium mb-3">{t('Please confirm you have read the contract above before signing.')}</p>
          )}
          <div className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-4 border-b pb-2">{t('Your Signature')}</div>
          <div className="mb-4">
            <label className="text-xs text-gray-500 block mb-1">{t('Date Signed')}</label>
            <input
              type="date"
              value={sigDate}
              onChange={e => setSigDate(e.target.value)}
              className="border border-gray-300 rounded px-3 py-1.5 text-sm"
            />
          </div>
          {/* Signature mode tabs */}
          <div className="flex gap-2 mb-4">
            {(fr
              ? [{ key: 'draw', label: '✏️ Dessiner' }, { key: 'type', label: '⌨️ Taper' }, { key: 'upload', label: '📎 Téléverser' }]
              : [{ key: 'draw', label: '✏️ Draw' }, { key: 'type', label: '⌨️ Type' }, { key: 'upload', label: '📎 Upload' }]
            ).map(({ key, label }) => (
              <button key={key} onClick={() => { setSigMode(key); clearSig(); setPrintedName(''); }}
                className={`px-3 py-1.5 text-xs rounded-md font-medium border transition-colors ${sigMode === key ? 'bg-orange-500 text-white border-orange-500' : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'}`}>
                {label}
              </button>
            ))}
          </div>

          {sigMode === 'type' && (
            <div className="mb-4">
              <label className="text-xs text-gray-500 block mb-1">{t('Full Name (typed signature)')}</label>
              <input
                type="text"
                value={printedName}
                onChange={e => setPrintedName(e.target.value)}
                placeholder={t('Type your full name here...')}
                className="border border-gray-300 rounded px-3 py-1.5 text-sm w-full max-w-xs"
              />
            </div>
          )}

          {sigMode === 'draw' && (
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
                  {t('Sign here with your mouse or finger')}
                </div>
              )}
            </div>
          )}

          {sigMode === 'upload' && (
            <div className="mb-4 space-y-3">
              <label className="text-xs text-gray-500 block">{t('Upload a photo or scan of your signature (PNG, JPG)')}</label>
              <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileUpload} className="text-sm" />
              {uploadedDataUrl && (
                <div className="border border-gray-200 rounded-lg p-3 bg-gray-50 inline-block">
                  <img src={uploadedDataUrl} alt="Uploaded signature" className="max-h-20" />
                </div>
              )}
            </div>
          )}
          {error && <p className="text-red-500 text-sm mb-3">{error}</p>}
          <div className="flex gap-3">
            <button onClick={clearSig} className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">{t('Clear')}</button>
            <button
              onClick={handleSubmit}
              disabled={submitting || (sigMode === 'draw' && !hasSig) || (sigMode === 'type' && !printedName.trim()) || (sigMode === 'upload' && !uploadedDataUrl)}
              className="px-6 py-2 text-sm bg-orange-500 text-white rounded-lg font-semibold hover:bg-orange-600 disabled:opacity-50 flex items-center gap-2"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? t('Submitting...') : t('Submit Signed Contract')}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}