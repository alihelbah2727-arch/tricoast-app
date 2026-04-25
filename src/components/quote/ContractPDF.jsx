import React from 'react';
import { Button } from '@/components/ui/button';
import { FileText } from 'lucide-react';
import { formatCurrency, CONSTRUCTION_ORDER } from '@/lib/quoteUtils';
import { format } from 'date-fns';

export default function ContractPDF({ quote, services, materials, report }) {
  const generatePDF = () => {
    const validServices = services
      .filter(s => s.line_item_name)
      .sort((a, b) => {
        const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
        const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
        return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
      });

    const validMaterials = materials.filter(m => m.material);

    const subtotal = quote.subtotal || 0;
    const taxAmount = quote.tax_amount || 0;
    const total = quote.total || 0;
    const taxRate = quote.tax_rate || 13;
    const payment1 = total * 0.40;
    const payment2 = total * 0.40;
    const payment3 = total * 0.20;
    const leadId = (report && report.lead_id) ? report.lead_id : '';
    const quoteDate = quote.quote_date ? format(new Date(quote.quote_date), 'MMMM d, yyyy') : '';
    const address = quote.customer_address || '';

    // Service descriptions for page 1
    const serviceDescHtml = validServices.map(s => {
      const qty = s.quantity > 1 ? ` (×${s.quantity})` : '';
      const desc = s.description ? `<br/><span style="color:#555;font-size:10px">${s.description}</span>` : '';
      return `<li style="padding:4px 0;border-bottom:1px solid #f0f0f0"><strong>${s.line_item_name}${qty}</strong>${desc}</li>`;
    }).join('');

    // Materials table rows for page 2
    const materialRowsHtml = validMaterials.map((m, i) => {
      const matName = m.material || 'Material';
      const desc = m.description || '';
      const sku = m.sku || '';
      const qty = m.quantity || 1;
      const unitPrice = m.unit_price || 0;
      const allowance = m.material_allowance || 0;
      let priceLabel, priceValue;
      if (unitPrice > 0) {
        priceLabel = 'Unit Price';
        priceValue = formatCurrency(unitPrice * qty);
      } else {
        priceLabel = 'Allowance';
        priceValue = formatCurrency(allowance * qty);
      }
      const bg = i % 2 === 0 ? '#ffffff' : '#f8f9fa';
      return `
        <tr style="background:${bg}">
          <td style="text-align:center">${qty}</td>
          <td>${sku}</td>
          <td><strong>${matName}</strong>${desc ? `<br/><span style="color:#666;font-size:10px">${desc}</span>` : ''}</td>
          <td style="text-align:right">${priceValue}<br/><span style="font-size:9px;color:#888">${priceLabel}</span></td>
        </tr>`;
    }).join('');

    const headerHtml = `
      <div class="logo-container">
        <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="TriCoast Renovations Logo" class="logo-img"/>
      </div>
      <div class="doc-header">
        <div class="brand-left">
          <div class="brand-name"><span class="brand-orange">TriCoast</span> Renovations</div>
          <div class="brand-tag">The Home Depot's Trusted National Renovator</div>
          <div class="brand-phone">1-888-510-RENO (7366)</div>
        </div>
        <div class="hd-right">
          <div class="hd-badge">HD</div>
          <div class="hd-label">The Home Depot</div>
        </div>
      </div>`;

    const sigRow = (label1, label2) => `
      <div class="sig-row">
        <div class="sig-block">
          <div class="sig-line"></div>
          <div class="sig-label">${label1}</div>
        </div>
        <div class="sig-block">
          <div class="sig-line"></div>
          <div class="sig-label">${label2}</div>
        </div>
      </div>`;

    const termsText = `
<strong>1. SCOPE OF WORK</strong><br/>
TriCoast Renovations agrees to perform the interior renovation services described in this Proposal and Agreement ("Agreement") at the Installation Address specified herein. The Contractor shall supply all necessary labour and supervision required to complete the described work.<br/><br/>

<strong>2. CUSTOMER RESPONSIBILITIES</strong><br/>
The Customer agrees to provide unobstructed access to the work area during regular business hours (Monday–Friday, 8:00 AM–5:00 PM). The Customer is responsible for removing personal belongings, furniture, and valuables from the work area prior to commencement of work. Failure to do so may result in project delays for which the Contractor assumes no liability.<br/><br/>

<strong>3. CHANGES TO SCOPE OF WORK</strong><br/>
Any changes, additions, or deletions to the scope of work described in this Agreement must be documented in writing and signed by both parties prior to commencement of such changes. Additional costs arising from scope changes will be outlined in a separate written change order.<br/><br/>

<strong>4. PAYMENT TERMS</strong><br/>
Payments are due as outlined in the payment schedule on Page 1. Late payments will bear interest at a rate of 2% per month (26.8% per annum) on overdue balances. The Contractor reserves the right to suspend work if payments are not received on schedule.<br/><br/>

<strong>5. WARRANTY</strong><br/>
TriCoast Renovations warrants all labour and workmanship for a period of one (1) year from the date of project completion. Materials carry the manufacturer's warranty as provided. This warranty does not cover damage caused by misuse, neglect, or unauthorized modifications.<br/><br/>

<strong>6. INSURANCE</strong><br/>
The Contractor maintains general liability insurance in an amount not less than $2,000,000 per occurrence. A Certificate of Insurance will be provided upon request. The Customer is responsible for maintaining homeowner's or tenant's insurance during the project.<br/><br/>

<strong>7. PERMITS AND INSPECTIONS</strong><br/>
Where required by applicable law, the Contractor will obtain all necessary permits and arrange for required inspections. Permit fees are the responsibility of the Customer and may be invoiced separately unless included in the quoted price.<br/><br/>

<strong>8. LIMITATION OF LIABILITY</strong><br/>
In no event shall the Contractor's total liability to the Customer exceed the total contract price paid. The Contractor shall not be liable for indirect, incidental, special, or consequential damages, including but not limited to loss of use or loss of income.<br/><br/>

<strong>9. DISPUTE RESOLUTION</strong><br/>
In the event of a dispute, the parties agree to first attempt resolution through good-faith negotiation. If negotiation fails, disputes shall be submitted to mediation before a mutually agreed mediator prior to initiating litigation. The costs of mediation shall be shared equally between the parties.<br/><br/>

<strong>10. GOVERNING LAW</strong><br/>
This Agreement shall be governed by and construed in accordance with the laws of the Province of ${quote.region || 'Ontario'} and the federal laws of Canada applicable therein.`;

    const cancellationText = `
<strong>RIGHT TO CANCEL</strong><br/>
Under the Consumer Protection Act, 2002 (Ontario) or equivalent provincial legislation, you may cancel this Agreement at any time during the period that ends ten (10) days after the date you receive a written copy of the Agreement. You do not need to give any reason for cancelling. If you cancel, the Contractor must refund all amounts paid under the Agreement within fifteen (15) days of receiving the cancellation notice.<br/><br/>

To cancel this Agreement, you must deliver a written cancellation notice (signed and dated) to:<br/>
<strong>TriCoast Renovations, 1-888-510-7366</strong><br/><br/>

<strong>RETURNS</strong><br/>
Custom-ordered or specially fabricated materials cannot be returned or restocked once ordered. Standard stock materials unused and in original condition may be subject to a restocking fee as permitted by applicable law.<br/><br/>

<strong>MEDIATION</strong><br/>
If the parties cannot resolve a dispute through negotiation, either party may refer the matter to a certified mediator. The costs of mediation shall be borne equally. Mediation is a condition precedent to commencing legal proceedings.<br/><br/>

<strong>ENTIRE AGREEMENT</strong><br/>
This Agreement, including all schedules, constitutes the entire agreement between the parties with respect to the subject matter hereof and supersedes all prior negotiations, representations, or agreements, whether written or oral. No amendment shall be valid unless in writing and signed by both parties.<br/><br/>

<strong>GOVERNING LAW</strong><br/>
This Agreement is governed by the laws of the Province of ${quote.region || 'Ontario'}, Canada. The parties irrevocably submit to the exclusive jurisdiction of the courts of that Province.`;

    const printWindow = window.open('', '_blank');
    printWindow.document.write(`<!DOCTYPE html>
<html>
<head>
  <title>Contract – ${quote.quote_number}</title>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    body { font-family: Arial, Helvetica, sans-serif; font-size:11px; color:#1a1a1a; background:white; }
    .page { padding:36px 44px; page-break-after:always; min-height:100vh; position:relative; }
    .page:last-child { page-break-after:auto; }

    /* Logo */
    .logo-container { text-align:center; margin-bottom:16px; }
    .logo-img { max-width:280px; height:auto; display:inline-block; }

    /* Header */
    .doc-header { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:3px solid #F47920; padding-bottom:12px; margin-bottom:16px; }
    .brand-name { font-size:18px; font-weight:900; color:#1B2A4A; }
    .brand-orange { color:#F47920; }
    .brand-tag { font-size:9px; color:#666; margin-top:3px; }
    .brand-phone { font-size:9px; color:#888; margin-top:2px; }
    .hd-right { text-align:right; }
    .hd-badge { background:#F47920; color:white; font-weight:900; font-size:16px; padding:5px 10px; border-radius:4px; display:inline-block; }
    .hd-label { font-size:8px; color:#999; margin-top:2px; }

    /* Page title */
    .page-title { font-size:14px; font-weight:900; color:#1B2A4A; text-align:center; text-transform:uppercase; letter-spacing:0.5px; margin-bottom:14px; padding-bottom:8px; border-bottom:1px solid #e5e7eb; }

    /* Info grid */
    .info-grid { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:14px; }
    .info-box { border:1px solid #ddd; border-radius:4px; padding:10px 12px; }
    .info-box h4 { font-size:9px; text-transform:uppercase; letter-spacing:0.5px; color:#999; font-weight:700; margin-bottom:6px; }
    .info-box .field-row { display:flex; gap:4px; margin-bottom:4px; }
    .info-box .field-label { font-size:9px; color:#888; min-width:80px; }
    .info-box .field-val { font-size:10px; font-weight:600; color:#1B2A4A; flex:1; border-bottom:1px solid #ccc; padding-bottom:1px; }

    /* Description box */
    .desc-box { border:1px solid #ddd; border-radius:4px; padding:10px 12px; margin-bottom:12px; }
    .desc-box h4 { font-size:9px; text-transform:uppercase; letter-spacing:0.5px; color:#999; font-weight:700; margin-bottom:8px; }
    .desc-box ul { list-style:none; padding:0; }

    /* Totals */
    .totals-section { margin-bottom:12px; }
    .totals-table { width:100%; border-collapse:collapse; }
    .totals-table td { padding:5px 10px; border:1px solid #ddd; font-size:11px; }
    .totals-table .label { background:#f4f4f4; font-weight:600; }
    .totals-table .grand { background:#1B2A4A; color:white; font-weight:800; font-size:13px; }

    /* Payment schedule */
    .payment-table { width:100%; border-collapse:collapse; margin-bottom:12px; }
    .payment-table th { background:#1B2A4A; color:white; padding:6px 10px; font-size:10px; text-align:left; }
    .payment-table td { border:1px solid #ddd; padding:6px 10px; font-size:11px; }
    .payment-table td:last-child { text-align:right; font-weight:600; }

    /* Signature */
    .sig-row { display:grid; grid-template-columns:1fr 1fr; gap:30px; margin-top:16px; }
    .sig-block { }
    .sig-line { border-bottom:1px solid #333; margin-bottom:4px; height:28px; }
    .sig-label { font-size:9px; color:#666; }

    /* Products table */
    .prod-table { width:100%; border-collapse:collapse; margin-bottom:12px; }
    .prod-table th { background:#1B2A4A; color:white; padding:7px 10px; font-size:10px; text-transform:uppercase; text-align:left; }
    .prod-table th:last-child { text-align:right; }
    .prod-table td { border:1px solid #ddd; padding:7px 10px; font-size:11px; vertical-align:top; }

    /* Terms */
    .terms-body { font-size:10px; color:#333; line-height:1.6; }
    .terms-body p { margin-bottom:8px; }

    /* Section label */
    .section-lbl { font-size:11px; font-weight:700; color:#1B2A4A; margin:12px 0 6px; border-left:3px solid #F47920; padding-left:8px; }

    /* Initials row */
    .initials-row { display:flex; gap:20px; margin-top:14px; }
    .initials-block { flex:1; }
    .initials-line { border-bottom:1px solid #333; margin-bottom:4px; height:22px; }
    .initials-label { font-size:9px; color:#666; }

    /* Watermark */
    .watermark { position:fixed; top:50%; left:50%; transform:translate(-50%,-50%) rotate(-35deg); font-size:80px; font-weight:900; color:rgba(244,121,32,0.04); white-space:nowrap; pointer-events:none; z-index:0; }

    @media print {
      body { }
      .page { padding:20px 28px; }
      @page { margin:0.4in; size:letter; }
    }
  </style>
</head>
<body>
<div class="watermark">HOME DEPOT</div>

<!-- ===================== PAGE 1: Proposal and Agreement ===================== -->
<div class="page">
  ${headerHtml}
  <div class="page-title">Proposal and Agreement for Interior Renovations</div>

  <div class="info-grid">
    <div class="info-box">
      <h4>Customer Information</h4>
      <div class="field-row"><span class="field-label">Name:</span><span class="field-val">${quote.customer_name || ''}</span></div>
      <div class="field-row"><span class="field-label">Address:</span><span class="field-val">${address}</span></div>
      <div class="field-row"><span class="field-label">Phone:</span><span class="field-val">${quote.customer_phone || ''}</span></div>
      <div class="field-row"><span class="field-label">Email:</span><span class="field-val">${quote.customer_email || ''}</span></div>
      <div class="field-row"><span class="field-label">HD Lead ID:</span><span class="field-val">${leadId}</span></div>
      <div class="field-row"><span class="field-label">Quote #:</span><span class="field-val">${quote.quote_number || ''}</span></div>
      <div class="field-row"><span class="field-label">Date:</span><span class="field-val">${quoteDate}</span></div>
    </div>
    <div class="info-box">
      <h4>Consultant / Service Provider</h4>
      <div class="field-row"><span class="field-label">Name:</span><span class="field-val">${quote.sales_rep_name || ''}</span></div>
      <div class="field-row"><span class="field-label">Company:</span><span class="field-val">TriCoast Renovations</span></div>
      <div class="field-row"><span class="field-label">Email:</span><span class="field-val">${quote.sales_rep_email || ''}</span></div>
      <div class="field-row"><span class="field-label">Phone:</span><span class="field-val">${quote.sales_rep_phone || '1-888-510-7366'}</span></div>
      <div class="field-row"><span class="field-label">Store:</span><span class="field-val">${quote.store_name || ''}${quote.store_number ? ' #' + quote.store_number : ''}</span></div>
      <div class="field-row"><span class="field-label">Region:</span><span class="field-val">${quote.region || ''}</span></div>
    </div>
  </div>

  <!-- Description of Services & Materials -->
  <div class="desc-box">
    <h4>Description of Services and Materials – ${quote.renovation_type || ''}</h4>
    <ul>${serviceDescHtml || '<li style="padding:4px 0;color:#888">No services listed.</li>'}</ul>
    ${validMaterials.length > 0 ? `
      <div style="margin-top:10px;font-size:10px;font-weight:600;color:#1B2A4A;">Material Allowances</div>
      <ul style="margin-top:4px">
        ${validMaterials.map(m => {
          const qty = m.quantity || 1;
          const unitPrice = m.unit_price || 0;
          const allowance = m.material_allowance || 0;
          const priceStr = unitPrice > 0
            ? `${formatCurrency(unitPrice * qty)} (Unit Price)`
            : `${formatCurrency(allowance * qty)} (Allowance)`;
          return `<li style="padding:3px 0;border-bottom:1px solid #f0f0f0"><strong>${m.material}</strong> – ${priceStr}</li>`;
        }).join('')}
      </ul>` : ''}
  </div>

  <!-- Totals -->
  <div class="totals-section">
    <table class="totals-table">
      <tr><td class="label">Subtotal</td><td style="text-align:right">${formatCurrency(subtotal)}</td></tr>
      <tr><td class="label">HST / GST (${taxRate}%)</td><td style="text-align:right">${formatCurrency(taxAmount)}</td></tr>
      <tr><td class="grand">TOTAL PAYABLE</td><td class="grand" style="text-align:right">${formatCurrency(total)}</td></tr>
    </table>
  </div>

  <!-- Payment Schedule -->
  <div class="section-lbl">Payment Schedule</div>
  <table class="payment-table">
    <thead>
      <tr>
        <th>Payment</th>
        <th>When Due</th>
        <th>Amount</th>
      </tr>
    </thead>
    <tbody>
      <tr><td>1st Payment (40%)</td><td>Upon Signing</td><td>${formatCurrency(payment1)}</td></tr>
      <tr><td>2nd Payment (40%)</td><td>Upon Job Start</td><td>${formatCurrency(payment2)}</td></tr>
      <tr><td>3rd Payment (20%)</td><td>Upon Completion</td><td>${formatCurrency(payment3)}</td></tr>
      <tr style="background:#f4f4f4;font-weight:700"><td colspan="2">Total</td><td>${formatCurrency(total)}</td></tr>
    </tbody>
  </table>

  <p style="font-size:10px;color:#555;margin-bottom:14px">By signing below, the Customer acknowledges having read, understood, and agreed to all terms and conditions set out in this Agreement and its attached schedules.</p>

  ${sigRow('Customer Signature &amp; Date', 'Service Provider Signature &amp; Date')}
</div>

<!-- ===================== PAGE 2: Products and Services ===================== -->
<div class="page">
  ${headerHtml}
  <div class="page-title">Products and Services</div>

  <div class="info-grid" style="margin-bottom:14px">
    <div class="info-box">
      <h4>Customer</h4>
      <div class="field-row"><span class="field-label">Name:</span><span class="field-val">${quote.customer_name || ''}</span></div>
      <div class="field-row"><span class="field-label">Install Address:</span><span class="field-val">${address}</span></div>
    </div>
    <div class="info-box">
      <h4>Quote Details</h4>
      <div class="field-row"><span class="field-label">Quote #:</span><span class="field-val">${quote.quote_number || ''}</span></div>
      <div class="field-row"><span class="field-label">Date:</span><span class="field-val">${quoteDate}</span></div>
      <div class="field-row"><span class="field-label">Renovation:</span><span class="field-val">${quote.renovation_type || ''}</span></div>
    </div>
  </div>

  <table class="prod-table">
    <thead>
      <tr>
        <th style="width:6%">Qty</th>
        <th style="width:14%">SKU / Model #</th>
        <th>Description</th>
        <th style="width:18%;text-align:right">Price / Allowance</th>
      </tr>
    </thead>
    <tbody>
      ${materialRowsHtml || `<tr><td colspan="4" style="text-align:center;color:#888;padding:20px">No materials listed.</td></tr>`}
    </tbody>
  </table>

  <div style="font-size:10px;color:#555;margin-bottom:12px">"Allowance" indicates a budget amount for customer-selected materials. "Unit Price" indicates a fixed contractor-supplied price. Amounts shown are exclusive of tax.</div>

  <div class="initials-row">
    <div class="initials-block">
      <div class="initials-line"></div>
      <div class="initials-label">Customer Initials &amp; Date</div>
    </div>
    <div class="initials-block">
      <div class="initials-line"></div>
      <div class="initials-label">Consultant Initials &amp; Date</div>
    </div>
    <div class="initials-block"></div>
  </div>
</div>

<!-- ===================== PAGE 3: Terms and Conditions ===================== -->
<div class="page">
  ${headerHtml}
  <div class="page-title">Terms and Conditions</div>
  <div class="terms-body">${termsText}</div>
  ${sigRow('Customer Signature &amp; Date', 'Service Provider Signature &amp; Date')}
</div>

<!-- ===================== PAGE 4: Consumer Protection Act ===================== -->
<div class="page">
  ${headerHtml}
  <div class="page-title">Consumer Protection Act – Cancellation Rights</div>
  <div class="terms-body">${cancellationText}</div>
  ${sigRow('Customer Signature &amp; Date', 'Service Provider Signature &amp; Date')}
</div>

</body>
</html>`);

    printWindow.document.close();
    setTimeout(() => printWindow.print(), 300);
  };

  return (
    <Button variant="outline" onClick={generatePDF} className="gap-2">
      <FileText className="w-4 h-4" /> Contract PDF
    </Button>
  );
}