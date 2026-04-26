import React, { useRef, useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';

import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { ArrowLeft, Printer, Send, FileSignature, Loader2, Download, Copy, ChevronDown } from 'lucide-react';
import { formatCurrency, CONSTRUCTION_ORDER, calculateQuoteTotals } from '@/lib/quoteUtils';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { useAuth } from '@/lib/AuthContext';
import ScopePanel from '@/components/quote/ScopePanel';
import ScopeOfWorkPDF from '@/components/quote/ScopeOfWorkPDF';
import ContractPDF from '@/components/quote/ContractPDF';
import SendEmailDialog from '@/components/quote/SendEmailDialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

export default function QuotePreview() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSalesRep = user?.role === 'user';
  const printRef = useRef(null);

  const { data: quotes = [] } = useQuery({
    queryKey: ['quote', id],
    queryFn: () => base44.entities.Quote.filter({ id }),
  });

  const { data: services = [] } = useQuery({
    queryKey: ['serviceLines', id],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: id }),
  });

  const { data: materials = [] } = useQuery({
    queryKey: ['materialLines', id],
    queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: id }),
  });

  const { data: attachments = [] } = useQuery({
    queryKey: ['attachments', id],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: id }),
  });

  const { data: reportData = [] } = useQuery({
    queryKey: ['quoteReport', id],
    queryFn: () => base44.entities.QuoteReport.filter({ quote_id: id }),
  });
  const report = reportData[0] || {};

  const quote = quotes[0];
  const [mgmtFeeEnabled, setMgmtFeeEnabled] = useState(null);
  const [savingFee, setSavingFee] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendingContract, setSendingContract] = useState(false);
  const [showQuoteDialog, setShowQuoteDialog] = useState(false);
  const [showContractDialog, setShowContractDialog] = useState(false);
  const [showQuoteTemplateChoice, setShowQuoteTemplateChoice] = useState(false);
  const [customQuoteBody, setCustomQuoteBody] = useState('');
  const [showContractTemplateChoice, setShowContractTemplateChoice] = useState(false);
  const [customContractBody, setCustomContractBody] = useState('');
  const [previewTemplate, setPreviewTemplate] = useState(null);
  const [generatingPDF, setGeneratingPDF] = useState(false);
  const [showPDFDialog, setShowPDFDialog] = useState(false);
  const [pdfLink, setPdfLink] = useState('');
  const [sendingPDFLink, setSendingPDFLink] = useState(false);
  const [pdfRecipient, setPdfRecipient] = useState('');
  const [openSections, setOpenSections] = useState({
    customer: true,
    scope: true,
    materials: true,
    totals: true,
  });

  useEffect(() => {
    if (quote) setMgmtFeeEnabled(quote.management_fee_enabled ?? false);
  }, [quote?.id]);

  const toggleMgmtFee = async (val) => {
    setMgmtFeeEnabled(val);
    setSavingFee(true);
    // Recalculate totals with new toggle state using already-fetched data
    const sLines = services || [];
    const mLines = materials || [];
    const newTotals = calculateQuoteTotals(sLines, mLines, val, quote.materials_markup_pct, quote.tax_rate);
    await base44.entities.Quote.update(id, {
      management_fee_enabled: val,
      management_fee: newTotals.managementFee,
      subtotal: newTotals.subtotal,
      tax_amount: newTotals.taxAmount,
      total: newTotals.total,
      monthly_loan_estimate: newTotals.monthlyLoan,
    });
    setSavingFee(false);
  };

  const getDefaultQuoteBody = () => {
    // Determine WCB vs WSIB based on region
    const wcbRegions = ['alberta', 'british columbia'];
    const insuranceType = wcbRegions.includes((quote.region || '').toLowerCase()) ? 'WCB' : 'WSIB';

    return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/></head>
<body style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#333;line-height:1.6">

<p>Dear ${quote.customer_name},</p>

<p>Thank you again for taking the time to meet with me regarding your renovation project.</p>

<p>Attached is your detailed quote for review. It outlines the scope of work, estimated materials, timelines, and total project cost.</p>

<p>Please take your time reviewing everything and let me know if you have any questions. I'd be happy to schedule a quick call to walk through the proposal, discuss options, or adjust the scope if needed.</p>

<p><strong>About the Quote</strong><br/>
Where noted, I have included allowances for finishing materials. These are budget estimates built into the project total:</p>

<ul>
<li>If your final selections exceed the allowance, you simply pay the difference.</li>
<li>If selections come in under allowance, you receive a credit.</li>
</ul>

<p>Materials can be sourced through Home Depot or other suppliers depending on your preferences and project requirements.</p>

<p><strong>Why Work With Us?</strong></p>
<ul>
<li>Renovations backed by Home Depot's warranty program</li>
<li>Work completed by licensed and experienced trades</li>
<li>Insurance and covered by ${insuranceType}</li>
</ul>

<p>If helpful, I'd also be glad to assist with material selection and showroom visits to help finalize the design details.</p>

<p><strong>Financing Options Available Through Home Depot</strong></p>
<p><strong>Credit Card</strong> – No interest if paid in full within 12 months<br/>
<a href="https://www.homedepot.ca/en/home/credit-services.html">Home Depot Credit Services</a></p>

<p><strong>Project Loan</strong> – 0% interest for 3 months, up to $50,000 on approved credit<br/>
<a href="https://www.homedepot.ca/en/home/credit-services/project-loan.html">Home Depot Project Loan</a></p>

<p>Once you're ready to move forward, I'll guide you through the next steps to get your project scheduled.</p>

<p>I look forward to hearing your feedback on the proposal.</p>

<br/><br/>

<p style="font-family:Segoe UI;font-size:12px;color:#333">
<strong>TRICOAST RENOVATIONS</strong><br/><br/>
${quote.sales_rep_name || user?.full_name || ''}<br/>
Sales Representative<br/><br/>
<strong>T:</strong> ${quote.sales_rep_phone || '888-510-7366'}<br/>
<strong>E:</strong> ${(quote.sales_rep_email || '').toLowerCase()}<br/><br/>
<a href="https://www.tricoastrenos.com">www.tricoastrenos.com</a><br/><br/>
<strong>THE HOME DEPOT'S TRUSTED NATIONAL RENOVATOR</strong><br/><br/>
<span style="font-size:10px;color:#777">
<strong>PRIVILEGE AND CONFIDENTIALITY NOTICE:</strong> This email and any attached files are intended for the named addressee only. It contains information which may be confidential and legally privileged and protected by copyright. Unless you are authorized by the addressee, you may not copy this email or any attached files, use them or disclose them to anyone else. If you received this in error, please notify the sender by replying to this email immediately and delete this message.
</span>
</p>

</body>
</html>`;
  };

  const sendQuote = async (recipients, bodyOverride = null) => {
    setSending(true);
    setShowQuoteDialog(false);
    setShowQuoteTemplateChoice(false);

    try {
      // Generate PDF link
      const pdfRes = await base44.functions.invoke('generateQuotePDF', { quoteId: id });
      const pdfUrl = pdfRes.data.file_url;

      const body = bodyOverride || getDefaultQuoteBody();
      
      // Add PDF link to email body
      const emailBody = `
        ${body}
        <hr style="margin: 20px 0; border: none; border-top: 1px solid #ddd;">
        <p style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#333;">
          <strong>Download Your Quote:</strong><br/>
          <a href="${pdfUrl}" style="display:inline-block;margin-top:10px;padding:10px 16px;background:#F26522;color:white;text-decoration:none;border-radius:4px;font-weight:600">Download PDF</a>
        </p>
      `;

      for (const recipient of recipients) {
        await base44.integrations.Core.SendEmail({
          to: recipient,
          subject: `Your Quote from Tri Coast Renovations — ${quote.quote_number}`,
          body: emailBody,
        });
      }
      toast.success(`Quote sent to ${recipients.join(', ')}`);
    } catch (error) {
      toast.error('Failed to send quote');
      console.error(error);
    } finally {
      setSending(false);
      setCustomQuoteBody('');
    }
  };

  const getDefaultContractBody = () => {
    const salesRepPhone = quote.sales_rep_phone || '(888) 510-7366';
    const salesRepEmail = quote.sales_rep_email || 'info@tricoastrenovations.com';
    
    return `
<p>Dear ${quote.customer_name},</p>
<p>Great speaking with you about your renovation project.</p>
<p>I've attached your Home Depot contract, which reflects the details from your approved quote.</p>
<p>To move forward and secure your place in our upcoming schedule, please complete the following:</p>
<ol>
<li>Review the contract</li>
<li>Page 1: Sign and date</li>
<li>Page 2: Initial and date</li>
<li>Email the signed copy back to me</li>
</ol>
<p><strong>Payment Schedule</strong></p>
<ul>
<li>40% deposit at contract signing</li>
<li>40% payment at project start</li>
<li>20% final payment upon completion</li>
</ul>
<p>Once I receive the signed contract, I'll reach out to process the deposit and confirm your project start window.</p>
<p>If you'd like to review anything together before signing, feel free to call me anytime.</p>
<p>Looking forward to getting your renovation underway.</p>
<p>Best regards,</p>
<p>${quote.sales_rep_name || user?.full_name}<br/>
<strong>TriCoast Renovations</strong><br/>
📞 ${salesRepPhone}<br/>
📧 ${salesRepEmail.toLowerCase()}</p>`;
  };

  const sendContract = async (recipients, bodyOverride = null) => {
    setSendingContract(true);
    setShowContractDialog(false);
    setShowContractTemplateChoice(false);
    
    try {
      // Generate PDF link
      const pdfRes = await base44.functions.invoke('generateQuotePDF', { quoteId: id });
      const pdfUrl = pdfRes.data.file_url;

      if (bodyOverride) {
        // Send custom body with full HTML wrapper
        const fullBody = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/></head>
<body style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#333;line-height:1.6">
${bodyOverride}
<hr style="margin: 20px 0; border: none; border-top: 1px solid #ddd;">
<p style="margin:0;"><strong>Contract Document:</strong><br/>
<a href="${pdfUrl}" style="display:inline-block;margin-top:10px;padding:10px 16px;background:#F26522;color:white;text-decoration:none;border-radius:4px;font-weight:600">Download Contract PDF</a></p>
</body>
</html>`;
        for (const recipient of recipients) {
          await base44.integrations.Core.SendEmail({
            to: recipient,
            subject: `Contract for Signing – ${quote.renovation_type} Renovation – ${quote.quote_number}`,
            body: fullBody,
          });
        }
        setCustomContractBody('');
        toast.success(`Contract sent to ${recipients.join(', ')} for signing`);
        return;
      }

      const total = quote.total || 0;
      const subtotal = quote.subtotal || 0;
      const taxAmount = quote.tax_amount || 0;
      const taxRate = quote.tax_rate || 13;
      const payment1 = total * 0.40;
      const payment2 = total * 0.40;
      const payment3 = total * 0.20;
      const leadId = report.lead_id || '';

      const validServices = services.filter(s => s.line_item_name);
      const validMaterials = materials.filter(m => m.material);

      const servicesHtml = validServices.map(s => {
        const qty = s.quantity > 1 ? ` (×${s.quantity})` : '';
        const desc = s.description ? `<br/><span style="color:#666;font-size:11px">${s.description}</span>` : '';
        return `<li style="padding:5px 0;border-bottom:1px solid #f0f0f0"><strong>${s.line_item_name}${qty}</strong>${desc}</li>`;
      }).join('');

      const materialsHtml = validMaterials.map((m, i) => {
        const qty = m.quantity || 1;
        const unitPrice = m.unit_price || 0;
        const allowance = m.material_allowance || 0;
        const priceLabel = unitPrice > 0 ? 'Unit Price' : 'Allowance';
        const priceVal = unitPrice > 0 ? formatCurrency(unitPrice * qty) : formatCurrency(allowance * qty);
        return `<tr style="background:${i % 2 === 0 ? '#ffffff' : '#f8f9fa'}">
          <td style="padding:7px 10px;border:1px solid #ddd">${qty}</td>
          <td style="padding:7px 10px;border:1px solid #ddd">${m.sku || '—'}</td>
          <td style="padding:7px 10px;border:1px solid #ddd"><strong>${m.material}</strong>${m.description ? `<br/><span style="color:#666;font-size:11px">${m.description}</span>` : ''}</td>
          <td style="padding:7px 10px;border:1px solid #ddd;text-align:right">${priceVal}<br/><span style="font-size:10px;color:#888">${priceLabel}</span></td>
        </tr>`;
      }).join('');

      const body = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/></head>
<body style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#1a1a1a;max-width:700px;margin:0 auto;padding:20px">

  <!-- Header -->
  <div style="border-bottom:3px solid #F47920;padding-bottom:14px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:flex-start">
    <div>
      <div style="font-size:20px;font-weight:900;color:#1B2A4A"><span style="color:#F47920">TriCoast</span> Renovations</div>
      <div style="font-size:10px;color:#666;margin-top:3px">The Home Depot's Trusted National Renovator • 1-888-510-7366</div>
    </div>
    <div style="background:#F47920;color:white;font-weight:900;font-size:16px;padding:6px 12px;border-radius:4px">HD</div>
  </div>

  <!-- Intro -->
  <p style="margin-bottom:16px">Dear <strong>${quote.customer_name}</strong>,</p>
  <p style="margin-bottom:16px">Please review and sign your renovation contract below. To sign, reply to this email with <strong>"I agree to the terms and conditions of Quote ${quote.quote_number}"</strong> along with your full name and date, or contact your consultant to arrange an in-person signature.</p>
  
  <!-- Download Contract Link -->
  <div style="background:#fff8e1;border:1px solid #F47920;border-radius:6px;padding:14px;margin-bottom:20px">
    <p style="margin:0;margin-bottom:10px;color:#1B2A4A;font-weight:700">📄 Download Your Contract</p>
    <a href="${pdfUrl}" style="display:inline-block;padding:10px 16px;background:#F47920;color:white;text-decoration:none;border-radius:4px;font-weight:600">Download Contract PDF</a>
  </div>

  <!-- Page 1: Proposal -->
  <div style="border:2px solid #1B2A4A;border-radius:6px;padding:16px;margin-bottom:20px">
    <div style="font-size:14px;font-weight:900;color:#1B2A4A;text-align:center;text-transform:uppercase;border-bottom:1px solid #e5e7eb;padding-bottom:10px;margin-bottom:14px">Proposal and Agreement for Interior Renovations</div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px">
      <div style="border:1px solid #ddd;border-radius:4px;padding:10px">
        <div style="font-size:9px;text-transform:uppercase;color:#999;font-weight:700;margin-bottom:6px">Customer</div>
        <div><strong>${quote.customer_name || ''}</strong></div>
        ${quote.customer_address ? `<div style="color:#555;font-size:11px">${quote.customer_address}</div>` : ''}
        ${quote.customer_phone ? `<div style="color:#555;font-size:11px">${quote.customer_phone}</div>` : ''}
        ${quote.customer_email ? `<div style="color:#555;font-size:11px">${quote.customer_email}</div>` : ''}
        ${leadId ? `<div style="color:#555;font-size:11px">HD Lead ID: ${leadId}</div>` : ''}
        <div style="color:#555;font-size:11px">Quote #: ${quote.quote_number || ''}</div>
      </div>
      <div style="border:1px solid #ddd;border-radius:4px;padding:10px">
        <div style="font-size:9px;text-transform:uppercase;color:#999;font-weight:700;margin-bottom:6px">Consultant</div>
        <div><strong>${quote.sales_rep_name || ''}</strong></div>
        <div style="color:#555;font-size:11px">TriCoast Renovations</div>
        ${quote.sales_rep_email ? `<div style="color:#555;font-size:11px">${quote.sales_rep_email}</div>` : ''}
        ${quote.store_name ? `<div style="color:#555;font-size:11px">Store: ${quote.store_name}${quote.store_number ? ' #' + quote.store_number : ''}</div>` : ''}
      </div>
    </div>

    ${validServices.length > 0 ? `
    <div style="margin-bottom:14px">
      <div style="font-size:11px;font-weight:700;color:#1B2A4A;border-left:3px solid #F47920;padding-left:8px;margin-bottom:8px">Services – ${quote.renovation_type || ''}</div>
      <ul style="list-style:none;padding:0;border:1px solid #ddd;border-radius:4px">${servicesHtml}</ul>
    </div>` : ''}

    ${validMaterials.length > 0 ? `
    <div style="margin-bottom:14px">
      <div style="font-size:11px;font-weight:700;color:#1B2A4A;border-left:3px solid #F47920;padding-left:8px;margin-bottom:8px">Materials</div>
      <table style="width:100%;border-collapse:collapse">
        <thead>
          <tr>
            <th style="background:#1B2A4A;color:white;padding:6px 10px;font-size:10px;text-align:left">Qty</th>
            <th style="background:#1B2A4A;color:white;padding:6px 10px;font-size:10px;text-align:left">SKU</th>
            <th style="background:#1B2A4A;color:white;padding:6px 10px;font-size:10px;text-align:left">Description</th>
            <th style="background:#1B2A4A;color:white;padding:6px 10px;font-size:10px;text-align:right">Price</th>
          </tr>
        </thead>
        <tbody>${materialsHtml}</tbody>
      </table>
    </div>` : ''}

    <!-- Totals -->
    <table style="width:240px;margin-left:auto;border-collapse:collapse">
      <tr><td style="padding:5px 10px;border:1px solid #ddd;background:#f4f4f4;font-weight:600">Subtotal</td><td style="padding:5px 10px;border:1px solid #ddd;text-align:right">${formatCurrency(subtotal)}</td></tr>
      <tr><td style="padding:5px 10px;border:1px solid #ddd;background:#f4f4f4;font-weight:600">HST/GST (${taxRate}%)</td><td style="padding:5px 10px;border:1px solid #ddd;text-align:right">${formatCurrency(taxAmount)}</td></tr>
      <tr><td style="padding:5px 10px;border:1px solid #ddd;background:#1B2A4A;color:white;font-weight:800">TOTAL PAYABLE</td><td style="padding:5px 10px;border:1px solid #ddd;background:#1B2A4A;color:white;font-weight:800;text-align:right">${formatCurrency(total)}</td></tr>
    </table>

    <!-- Payment Schedule -->
    <div style="margin-top:14px">
      <div style="font-size:11px;font-weight:700;color:#1B2A4A;border-left:3px solid #F47920;padding-left:8px;margin-bottom:8px">Payment Schedule</div>
      <table style="width:100%;border-collapse:collapse">
        <thead><tr>
          <th style="background:#1B2A4A;color:white;padding:6px 10px;font-size:10px;text-align:left">Payment</th>
          <th style="background:#1B2A4A;color:white;padding:6px 10px;font-size:10px;text-align:left">When Due</th>
          <th style="background:#1B2A4A;color:white;padding:6px 10px;font-size:10px;text-align:right">Amount</th>
        </tr></thead>
        <tbody>
          <tr><td style="padding:6px 10px;border:1px solid #ddd">1st Payment (40%)</td><td style="padding:6px 10px;border:1px solid #ddd">Upon Signing</td><td style="padding:6px 10px;border:1px solid #ddd;text-align:right;font-weight:600">${formatCurrency(payment1)}</td></tr>
          <tr style="background:#f8f9fa"><td style="padding:6px 10px;border:1px solid #ddd">2nd Payment (40%)</td><td style="padding:6px 10px;border:1px solid #ddd">Upon Job Start</td><td style="padding:6px 10px;border:1px solid #ddd;text-align:right;font-weight:600">${formatCurrency(payment2)}</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #ddd">3rd Payment (20%)</td><td style="padding:6px 10px;border:1px solid #ddd">Upon Completion</td><td style="padding:6px 10px;border:1px solid #ddd;text-align:right;font-weight:600">${formatCurrency(payment3)}</td></tr>
        </tbody>
      </table>
    </div>

    <!-- Signature area -->
    <div style="margin-top:16px;display:grid;grid-template-columns:1fr 1fr;gap:30px">
      <div>
        <div style="border-bottom:1px solid #333;height:36px;margin-bottom:4px"></div>
        <div style="font-size:10px;color:#666">Customer Signature &amp; Date</div>
      </div>
      <div>
        <div style="border-bottom:1px solid #333;height:36px;margin-bottom:4px"></div>
        <div style="font-size:10px;color:#666">Service Provider Signature &amp; Date</div>
      </div>
    </div>
  </div>

  <!-- Signing instructions callout -->
  <div style="background:#fff8e1;border:1px solid #F47920;border-radius:6px;padding:14px;margin-bottom:20px">
    <div style="font-weight:700;color:#1B2A4A;margin-bottom:6px">📝 How to Sign</div>
    <p style="margin:0;color:#555;font-size:11px">To accept this contract, reply to this email with the following statement:<br/><br/>
    <em style="background:#fff;display:inline-block;padding:6px 10px;border:1px dashed #ccc;border-radius:4px">
    "I, [Your Full Name], agree to the terms and conditions of Proposal ${quote.quote_number} dated ${quote.quote_date || ''} with TriCoast Renovations."
    </em><br/><br/>
    Alternatively, contact your consultant <strong>${quote.sales_rep_name}</strong> at <a href="mailto:${quote.sales_rep_email}">${quote.sales_rep_email}</a> to arrange an in-person signature.</p>
  </div>

  <!-- Key terms summary -->
  <div style="border:1px solid #ddd;border-radius:6px;padding:14px;margin-bottom:20px">
    <div style="font-size:12px;font-weight:700;color:#1B2A4A;margin-bottom:10px">Key Terms Summary</div>
    <ul style="margin:0;padding-left:18px;color:#444;font-size:11px;line-height:1.8">
      <li>All workmanship is warranted for <strong>1 year</strong> from project completion.</li>
      <li>You have the right to cancel within <strong>10 days</strong> of signing (Consumer Protection Act).</li>
      <li>Any changes to scope must be agreed in writing via a change order.</li>
      <li>Disputes are subject to mediation before litigation.</li>
      <li>This Agreement is governed by the laws of <strong>${quote.region || 'Ontario'}</strong>, Canada.</li>
    </ul>
  </div>

  <p style="color:#555;font-size:11px">If you have any questions, please don't hesitate to contact your consultant or call us at 1-888-510-7366.</p>
  <p style="color:#555;font-size:11px;margin-top:10px">Best regards,<br/><strong>${quote.sales_rep_name}</strong><br/>TriCoast Renovations<br/>${quote.sales_rep_email || ''}</p>

  <div style="margin-top:24px;padding-top:12px;border-top:1px solid #eee;text-align:center;font-size:10px;color:#aaa">
    TriCoast Renovations • Home Depot Authorized Contractor • 1-888-510-7366<br/>
    This email contains a legally binding contract proposal. Please review all terms carefully before signing.
  </div>
</body>
</html>`;

      for (const recipient of recipients) {
        await base44.integrations.Core.SendEmail({
          to: recipient,
          subject: `Contract for Signing – ${quote.renovation_type} Renovation – ${quote.quote_number}`,
          body,
        });
      }
      toast.success(`Contract sent to ${recipients.join(', ')} for signing`);
    } catch (error) {
      toast.error('Failed to send contract');
      console.error(error);
    } finally {
      setSendingContract(false);
    }
  };

  if (!quote) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  // Filter blank and sort by construction order
  const validServices = services
    .filter(s => s.category && s.line_item_name)
    .sort((a, b) => {
      const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
      const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
      return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
    });

  // Group by service_type for display
  const groupedServices = {};
  validServices.forEach(s => {
    const key = s.service_type || s.category;
    if (!groupedServices[key]) groupedServices[key] = [];
    groupedServices[key].push(s);
  });

  const validMaterials = materials.filter(m => m.material);

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
      <html>
        <head>
          <title>Quote ${quote.quote_number}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: 'Inter', -apple-system, sans-serif; color: #1a1a2e; padding: 40px; font-size: 12px; }
            .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 30px; border-bottom: 3px solid #F26522; padding-bottom: 20px; }
            .logo-area h1 { font-size: 22px; font-weight: 800; color: #1B2A4A; }
            .logo-area h1 span { color: #F26522; }
            .logo-area p { font-size: 11px; color: #666; margin-top: 4px; }
            .quote-info { text-align: right; }
            .quote-info h2 { font-size: 18px; color: #1B2A4A; font-weight: 700; }
            .quote-info p { font-size: 11px; color: #666; margin-top: 2px; }
            .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 24px; }
            .box { background: #f8f9fa; border-radius: 8px; padding: 16px; }
            .box h3 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; color: #888; margin-bottom: 8px; font-weight: 600; }
            .box p { font-size: 12px; margin-bottom: 3px; }
            .box .bold { font-weight: 600; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
            th { background: #1B2A4A; color: white; text-align: left; padding: 8px 12px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.3px; }
            td { padding: 8px 12px; border-bottom: 1px solid #eee; font-size: 12px; }
            tr:nth-child(even) { background: #f8f9fa; }
            .cat-header { background: #f0f0f0; font-weight: 700; font-size: 12px; }
            .cat-header td { padding: 6px 12px; color: #1B2A4A; }
            .total-row { background: #1B2A4A; color: white; font-weight: 700; }
            .total-row td { padding: 10px 12px; font-size: 13px; }
            .summary { margin-top: 20px; }
            .summary-row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #f0f0f0; }
            .summary-total { background: #F26522; color: white; padding: 12px 16px; border-radius: 8px; margin-top: 8px; display: flex; justify-content: space-between; font-size: 16px; font-weight: 700; }
            .notes { background: #fffbf0; border: 1px solid #ffd89b; border-radius: 8px; padding: 16px; margin-top: 24px; }
            .notes h3 { font-size: 12px; font-weight: 600; margin-bottom: 6px; color: #1B2A4A; }
            .notes p { font-size: 11px; color: #555; white-space: pre-wrap; }
            .footer { margin-top: 40px; padding-top: 16px; border-top: 2px solid #eee; text-align: center; font-size: 10px; color: #999; }
            .watermark { position: fixed; bottom: 20px; right: 20px; font-size: 10px; color: #ddd; }
            @media print { body { padding: 20px; } @page { margin: 0.5in; } }
          </style>
        </head>
        <body>
           <div style="text-align: center; margin-bottom: 24px;">
             <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="TriCoast Renovations Logo" style="max-width: 280px; height: auto;"/>
           </div>
           ${content.innerHTML}
           <div class="watermark">Home Depot Authorized Contractor</div>
         </body>
      </html>
    `);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 250);
  };

  const handleGeneratePDFLink = async () => {
    setGeneratingPDF(true);
    try {
      const res = await base44.functions.invoke('generateQuotePDF', { quoteId: id });
      setPdfLink(res.data.file_url);
      setShowPDFDialog(true);
    } catch (error) {
      toast.error('Failed to generate PDF');
    } finally {
      setGeneratingPDF(false);
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(pdfLink);
    toast.success('Link copied to clipboard');
  };

  const handleSendPDFLink = async () => {
    if (!pdfRecipient) {
      toast.error('Please enter an email address');
      return;
    }
    setSendingPDFLink(true);
    try {
      await base44.integrations.Core.SendEmail({
        to: pdfRecipient,
        subject: `Your Quote PDF – ${quote.quote_number}`,
        body: `
          <p>Dear ${quote.customer_name},</p>
          <p>Please find your quote PDF attached below. You can download it using the link:</p>
          <p><a href="${pdfLink}" style="display:inline-block;padding:10px 16px;background:#F26522;color:white;text-decoration:none;border-radius:4px;font-weight:600">Download Quote PDF</a></p>
          <p>If you have any questions, please don't hesitate to reach out.</p>
          <p>Best regards,<br/>${quote.sales_rep_name}<br/>Tri Coast Renovations</p>
        `,
      });
      toast.success(`Quote link sent to ${pdfRecipient}`);
      setPdfRecipient('');
      setShowPDFDialog(false);
    } catch (error) {
      toast.error('Failed to send email');
    } finally {
      setSendingPDFLink(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <Button variant="ghost" onClick={() => navigate(`/quote/${id}`)} className="gap-2">
          <ArrowLeft className="w-4 h-4" /> Back to Quote
        </Button>
        <div className="flex gap-2 flex-wrap items-center">
          <ContractPDF quote={quote} services={services} materials={materials} report={report} />
          <ScopeOfWorkPDF quote={quote} services={services} materials={materials} />
          <Button variant="outline" onClick={handleGeneratePDFLink} disabled={generatingPDF} className="gap-2">
            {generatingPDF ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {generatingPDF ? 'Generating...' : 'PDF Link'}
          </Button>
          <Button variant="outline" onClick={() => setShowContractTemplateChoice(true)} disabled={sendingContract} className="gap-2">
            {sendingContract ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSignature className="w-4 h-4" />}
            {sendingContract ? 'Sending...' : 'Send Contract'}
          </Button>
          <Button variant="outline" onClick={() => setShowQuoteTemplateChoice(true)} disabled={sending} className="gap-2">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? 'Sending...' : 'Send Quote'}
          </Button>
          <Button onClick={handlePrint} className="gap-2">
            <Printer className="w-4 h-4" /> Print / PDF
          </Button>
        </div>
      </div>

      <div ref={printRef} className="bg-white rounded-xl shadow-lg p-8 max-w-4xl mx-auto">
        {/* Header */}
        <div className="header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', borderBottom: '3px solid #F26522', paddingBottom: '16px' }}>
          <div className="logo-area" style={{ textAlign: 'center' }}>
            <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="TriCoast Renovations Logo" style={{ maxWidth: '200px', height: 'auto' }}/>
          </div>
          <div style={{ textAlign: 'right' }}>
            <h2 style={{ fontSize: '16px', fontWeight: '700', color: '#1B2A4A' }}>QUOTATION</h2>
            <p style={{ fontSize: '12px', color: '#666' }}>{quote.quote_number}</p>
            <p style={{ fontSize: '11px', color: '#888' }}>
              {quote.quote_date ? format(new Date(quote.quote_date), 'MMMM d, yyyy') : ''}
            </p>
          </div>
        </div>

        {/* Customer & Consultant Info */}
        <Collapsible open={openSections.customer} onOpenChange={(val) => setOpenSections(p => ({ ...p, customer: val }))}>
          <CollapsibleTrigger asChild>
            <button className="w-full flex items-center justify-between py-3 px-4 bg-muted/50 rounded-lg hover:bg-muted transition-colors mb-4">
              <span style={{ fontSize: '14px', fontWeight: '700', color: '#1B2A4A' }}>Customer & Consultant Info</span>
              <ChevronDown className="w-4 h-4 transition-transform" style={{ transform: openSections.customer ? 'rotate(0deg)' : 'rotate(-90deg)' }} />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '24px' }}>
              <div style={{ background: '#f8f9fa', borderRadius: '8px', padding: '16px' }}>
                <h3 style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#888', marginBottom: '8px', fontWeight: '600' }}>Customer</h3>
                <p style={{ fontWeight: '600', fontSize: '13px', marginBottom: '4px' }}>{quote.customer_name}</p>
                {quote.customer_email && <p style={{ fontSize: '11px', color: '#555' }}>{quote.customer_email}</p>}
                {quote.customer_phone && <p style={{ fontSize: '11px', color: '#555' }}>{quote.customer_phone}</p>}
                {quote.customer_address && <p style={{ fontSize: '11px', color: '#555', marginTop: '4px' }}>{quote.customer_address}</p>}
              </div>
              <div style={{ background: '#f8f9fa', borderRadius: '8px', padding: '16px' }}>
                <h3 style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#888', marginBottom: '8px', fontWeight: '600' }}>Consultant</h3>
                <p style={{ fontWeight: '600', fontSize: '13px', marginBottom: '4px' }}>{quote.sales_rep_name}</p>
                {quote.sales_rep_email && <p style={{ fontSize: '11px', color: '#555' }}>{quote.sales_rep_email}</p>}
                {quote.sales_rep_phone && <p style={{ fontSize: '11px', color: '#555' }}>{quote.sales_rep_phone}</p>}
                <p style={{ fontSize: '11px', color: '#555', marginTop: '4px' }}>
                  Store: {quote.store_name} ({quote.store_number})
                </p>
                <p style={{ fontSize: '11px', color: '#555' }}>District: {quote.district}</p>
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>

        {/* Scope */}
        <Collapsible open={openSections.scope} onOpenChange={(val) => setOpenSections(p => ({ ...p, scope: val }))}>
          <CollapsibleTrigger asChild>
            <button className="w-full flex items-center justify-between py-3 px-4 bg-muted/50 rounded-lg hover:bg-muted transition-colors mb-4">
              <span style={{ fontSize: '14px', fontWeight: '700', color: '#1B2A4A' }}>Scope of Work: {quote.renovation_type} Renovation</span>
              <ChevronDown className="w-4 h-4 transition-transform" style={{ transform: openSections.scope ? 'rotate(0deg)' : 'rotate(-90deg)' }} />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            {Object.keys(groupedServices).length > 0 && (
              <div style={{ marginBottom: '24px' }}>
                {CONSTRUCTION_ORDER.filter(key => groupedServices[key]).map(key => (
                  { scope: key, items: groupedServices[key] }
                )).map(({ scope, items }) => (
                  <div key={scope} style={{ marginBottom: '16px' }}>
                    <div style={{ background: '#1B2A4A', color: 'white', padding: '6px 12px', borderRadius: '4px 4px 0 0', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                      {scope}
                    </div>
                    <div style={{ border: '1px solid #e5e7eb', borderTop: 'none', borderRadius: '0 0 4px 4px', overflow: 'hidden' }}>
                      {items.map((s, i) => (
                        <div key={i} style={{ padding: '8px 12px', borderBottom: i < items.length - 1 ? '1px solid #f0f0f0' : 'none', background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                          {s.description && (
                            <div style={{ fontSize: '11px', color: '#555', lineHeight: '1.5' }}>{s.description}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CollapsibleContent>
        </Collapsible>

        {/* Allowances / Materials */}
        {validMaterials.length > 0 && (
          <Collapsible open={openSections.materials} onOpenChange={(val) => setOpenSections(p => ({ ...p, materials: val }))}>
            <CollapsibleTrigger asChild>
              <button className="w-full flex items-center justify-between py-3 px-4 bg-muted/50 rounded-lg hover:bg-muted transition-colors mb-4">
                <span style={{ fontSize: '14px', fontWeight: '700', color: '#1B2A4A' }}>Material Allowances</span>
                <ChevronDown className="w-4 h-4 transition-transform" style={{ transform: openSections.materials ? 'rotate(0deg)' : 'rotate(-90deg)' }} />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div style={{ marginBottom: '24px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Material</th>
                      <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Description</th>
                      <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'center', padding: '8px 12px', fontSize: '11px' }}>Qty</th>
                      <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>Allowance</th>
                      <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {validMaterials.map((m, i) => (
                      <tr key={i} style={{ background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                        <td style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #eee' }}>{m.material}</td>
                        <td style={{ padding: '8px 12px', fontSize: '11px', color: '#666', borderBottom: '1px solid #eee' }}>{m.description}</td>
                        <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'center', borderBottom: '1px solid #eee' }}>{m.quantity}</td>
                        <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee' }}>{formatCurrency(m.material_allowance)}</td>
                        <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', fontWeight: '600', borderBottom: '1px solid #eee' }}>{formatCurrency(m.total_allowance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CollapsibleContent>
          </Collapsible>
        )}

        {/* Totals Section */}
        <Collapsible open={openSections.totals} onOpenChange={(val) => setOpenSections(p => ({ ...p, totals: val }))}>
          <CollapsibleTrigger asChild>
            <button className="w-full flex items-center justify-between py-3 px-4 bg-muted/50 rounded-lg hover:bg-muted transition-colors mb-4">
              <span style={{ fontSize: '14px', fontWeight: '700', color: '#1B2A4A' }}>Quote Totals</span>
              <ChevronDown className="w-4 h-4 transition-transform" style={{ transform: openSections.totals ? 'rotate(0deg)' : 'rotate(-90deg)' }} />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            {/* Management Fee Toggle */}
            <div style={{ maxWidth: '360px', marginLeft: 'auto', marginBottom: '8px' }} className="flex items-center justify-between py-2 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <Switch
                  checked={mgmtFeeEnabled ?? false}
                  onCheckedChange={toggleMgmtFee}
                  disabled={savingFee}
                />
                <Label className="text-sm cursor-pointer">25% Management Fee</Label>
              </div>
              {savingFee && <span className="text-xs text-muted-foreground">Saving...</span>}
            </div>

            {/* Totals */}
            <div style={{ maxWidth: '360px', marginLeft: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: '12px' }}>
            <span>Services Subtotal</span>
            <span style={{ fontWeight: '600' }}>{formatCurrency(quote.service_total)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: '12px' }}>
            <span>Materials Subtotal</span>
            <span style={{ fontWeight: '600' }}>{formatCurrency(quote.material_total)}</span>
          </div>
          {quote.management_fee > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: '12px' }}>
              <span>Management Fee (25%)</span>
              <span style={{ fontWeight: '600' }}>{formatCurrency(quote.management_fee)}</span>
            </div>
          )}
          {quote.materials_markup > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: '12px' }}>
              <span>Materials Markup</span>
              <span style={{ fontWeight: '600' }}>{formatCurrency(quote.materials_markup)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: '12px' }}>
            <span>Subtotal</span>
            <span style={{ fontWeight: '600' }}>{formatCurrency(quote.subtotal)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: '12px' }}>
            <span>HST ({quote.tax_rate || 13}%)</span>
            <span style={{ fontWeight: '600' }}>{formatCurrency(quote.tax_amount)}</span>
          </div>
            <div style={{ background: '#F26522', color: 'white', padding: '12px 16px', borderRadius: '8px', marginTop: '8px', display: 'flex', justifyContent: 'space-between', fontSize: '16px', fontWeight: '700' }}>
              <span>TOTAL</span>
              <span>{formatCurrency(quote.total)}</span>
            </div>
            </div>
          </CollapsibleContent>
        </Collapsible>

        {/* Notes */}
        {quote.notes && (
          <div style={{ background: '#fffbf0', border: '1px solid #ffd89b', borderRadius: '8px', padding: '16px', marginTop: '24px' }}>
            <h3 style={{ fontSize: '12px', fontWeight: '600', marginBottom: '6px', color: '#1B2A4A' }}>Notes</h3>
            <p style={{ fontSize: '11px', color: '#555', whiteSpace: 'pre-wrap' }}>{quote.notes}</p>
          </div>
        )}

        {quote.optional_line_items && (
          <div style={{ background: '#f0f8ff', border: '1px solid #b3d9ff', borderRadius: '8px', padding: '16px', marginTop: '16px' }}>
            <h3 style={{ fontSize: '12px', fontWeight: '600', marginBottom: '6px', color: '#1B2A4A' }}>Optional Line Items</h3>
            <p style={{ fontSize: '11px', color: '#555', whiteSpace: 'pre-wrap' }}>{quote.optional_line_items}</p>
          </div>
        )}

        {/* Footer */}
        <div style={{ marginTop: '40px', paddingTop: '16px', borderTop: '2px solid #eee', textAlign: 'center' }}>
          <p style={{ fontSize: '10px', color: '#999' }}>
            Prices are valid for 30 days from the quote date. Taxes may apply based on your jurisdiction.
          </p>
          <p style={{ fontSize: '10px', color: '#ccc', marginTop: '4px' }}>
            Tri Coast Renovations • Home Depot Authorized Contractor
          </p>
        </div>
      </div>

      {/* Scope Documents Panel — hidden from sales reps */}
      {!isSalesRep && <div className="max-w-4xl mx-auto">
        <ScopePanel
          quote={quote}
          services={services}
          onQuoteUpdate={async (updates) => {
            await base44.entities.Quote.update(id, updates);
            // Recalculate totals if management fee toggled
            if ('management_fee_enabled' in updates) {
              const newTotals = calculateQuoteTotals(services, materials, updates.management_fee_enabled, quote.materials_markup_pct, quote.tax_rate);
              await base44.entities.Quote.update(id, {
                management_fee: newTotals.managementFee,
                subtotal: newTotals.subtotal,
                tax_amount: newTotals.taxAmount,
                total: newTotals.total,
                monthly_loan_estimate: newTotals.monthlyLoan,
              });
            }
          }}
        />
      </div>}

      <Dialog open={previewTemplate !== null} onOpenChange={(open) => !open && setPreviewTemplate(null)}>
        <DialogContent className="max-w-2xl max-h-96 overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{previewTemplate === 'quote' ? 'Quote Email Preview' : 'Contract Email Preview'}</DialogTitle>
          </DialogHeader>
          {previewTemplate && (
            <div className="text-sm border rounded-lg p-4 bg-muted/30 max-h-64 overflow-y-auto">
              <div dangerouslySetInnerHTML={{ 
                __html: previewTemplate === 'quote' 
                  ? getDefaultQuoteBody() 
                  : getDefaultContractBody()
              }} />
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setPreviewTemplate(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showQuoteTemplateChoice} onOpenChange={setShowQuoteTemplateChoice}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Choose Quote Email Template</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="border rounded-lg p-4 hover:bg-muted/50 transition-colors">
              <div className="flex items-start justify-between mb-2">
                <div className="font-semibold text-sm">📋 Use Generic Template</div>
                <Button variant="ghost" size="sm" onClick={() => setPreviewTemplate('quote')} className="text-xs">Preview</Button>
              </div>
              <p className="text-xs text-muted-foreground">Send the professional TriCoast Renovations template with standard messaging about the quote, allowances, financing options, and warranty information.</p>
              <Button className="mt-3 w-full" onClick={() => {
                setCustomQuoteBody('');
                setShowQuoteTemplateChoice(false);
                setShowQuoteDialog(true);
              }}>Use Generic Template</Button>
            </div>
            <div className="border rounded-lg p-4 cursor-pointer hover:bg-muted/50 transition-colors" onClick={() => {
              setShowQuoteTemplateChoice(false);
            }}>
              <div className="font-semibold text-sm mb-2">✏️ Custom Verbiage</div>
              <p className="text-xs text-muted-foreground mb-3">Write your own message to send with the quote.</p>
              <textarea
                className="w-full h-48 px-3 py-2 rounded-md border border-input bg-transparent text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 resize-none"
                placeholder="Enter your custom email message here..."
                value={customQuoteBody}
                onChange={(e) => setCustomQuoteBody(e.target.value)}
                onClick={(e) => e.stopPropagation()}
              />
              <div className="flex gap-2 mt-3 justify-end">
                <Button variant="outline" onClick={() => setShowQuoteTemplateChoice(true)}>Cancel</Button>
                <Button 
                  onClick={() => {
                    if (customQuoteBody.trim()) {
                      setShowQuoteTemplateChoice(false);
                      setShowQuoteDialog(true);
                    } else {
                      toast.error('Please enter a message');
                    }
                  }}
                  disabled={!customQuoteBody.trim()}
                >
                  Continue
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <SendEmailDialog
        open={showQuoteDialog}
        onClose={() => setShowQuoteDialog(false)}
        onSend={(recipients) => sendQuote(recipients, customQuoteBody || null)}
        sending={sending}
        title="Send Quote to Recipients"
        primaryEmail={quote.customer_email}
      />
      <Dialog open={showContractTemplateChoice} onOpenChange={setShowContractTemplateChoice}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Choose Contract Email Template</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="border rounded-lg p-4 hover:bg-muted/50 transition-colors">
              <div className="flex items-start justify-between mb-2">
                <div className="font-semibold text-sm">📋 Use Generic Template</div>
                <Button variant="ghost" size="sm" onClick={() => setPreviewTemplate('contract')} className="text-xs">Preview</Button>
              </div>
              <p className="text-xs text-muted-foreground">Send the professional TriCoast Renovations contract template with detailed project information, payment schedule, and signature instructions.</p>
              <Button className="mt-3 w-full" onClick={() => {
                setCustomContractBody('');
                setShowContractTemplateChoice(false);
                setShowContractDialog(true);
              }}>Use Generic Template</Button>
            </div>
            <div className="border rounded-lg p-4 cursor-pointer hover:bg-muted/50 transition-colors" onClick={() => {
              setShowContractTemplateChoice(false);
            }}>
              <div className="font-semibold text-sm mb-2">✏️ Custom Verbiage</div>
              <p className="text-xs text-muted-foreground mb-3">Write your own message to send with the contract.</p>
              <textarea
                className="w-full h-48 px-3 py-2 rounded-md border border-input bg-transparent text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 resize-none"
                placeholder="Enter your custom email message here..."
                value={customContractBody}
                onChange={(e) => setCustomContractBody(e.target.value)}
                onClick={(e) => e.stopPropagation()}
              />
              <div className="flex gap-2 mt-3 justify-end">
                <Button variant="outline" onClick={() => setShowContractTemplateChoice(true)}>Cancel</Button>
                <Button 
                  onClick={() => {
                    if (customContractBody.trim()) {
                      setShowContractTemplateChoice(false);
                      setShowContractDialog(true);
                    } else {
                      toast.error('Please enter a message');
                    }
                  }}
                  disabled={!customContractBody.trim()}
                >
                  Continue
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <SendEmailDialog
        open={showContractDialog}
        onClose={() => setShowContractDialog(false)}
        onSend={(recipients) => sendContract(recipients, customContractBody || null)}
        sending={sendingContract}
        title="Send Contract for Signing"
        primaryEmail={quote.customer_email}
      />

      <Dialog open={showPDFDialog} onOpenChange={setShowPDFDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Share PDF Link</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Share this link with your client:
            </p>
            <div className="flex gap-2">
              <Input
                value={pdfLink}
                readOnly
                className="text-xs"
              />
              <Button
                variant="outline"
                size="sm"
                onClick={handleCopyLink}
                className="gap-1"
              >
                <Copy className="w-3 h-3" /> Copy
              </Button>
            </div>
            <a href={pdfLink} target="_blank" rel="noopener noreferrer">
              <Button variant="outline" className="w-full gap-2">
                <Download className="w-4 h-4" /> Download PDF
              </Button>
            </a>

            <div className="border-t pt-3">
              <p className="text-sm text-muted-foreground mb-2">Or send it directly:</p>
              <Input
                placeholder="Client email address"
                value={pdfRecipient}
                onChange={(e) => setPdfRecipient(e.target.value)}
                type="email"
                className="text-sm"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPDFDialog(false)}>
              Close
            </Button>
            <Button onClick={handleSendPDFLink} disabled={sendingPDFLink || !pdfRecipient} className="gap-2">
              {sendingPDFLink ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {sendingPDFLink ? 'Sending...' : 'Send'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}