import React, { useRef, useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';

import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { ArrowLeft, Printer, Send, FileSignature, Loader2, Download, Copy, ChevronDown } from 'lucide-react';
import { jsPDF } from 'jspdf';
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

  // Generates the same HTML as Print/PDF and uploads it, returns the file_url
  const generateAndUploadScopeHTML = async () => {
    const sortedServices = services
      .filter(s => s.category && s.line_item_name)
      .sort((a, b) => {
        const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
        const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
        return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
      });

    const grouped = {};
    sortedServices.forEach(s => {
      const key = s.service_type || s.category;
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(s);
    });

    const validMats = materials.filter(m => m.material);

    const serviceGroupsHtml = CONSTRUCTION_ORDER
      .filter(key => grouped[key])
      .map(key => {
        const items = grouped[key];
        const itemsHtml = items.map(s => {
          const desc = s.description || s.line_item_name;
          return `<li>${desc}</li>`;
        }).join('');
        return `<div style="font-weight:700; margin:12px 0 6px 0;">${key}</div><ul style="margin:0 0 10px 18px; padding:0;">${itemsHtml}</ul>`;
      }).join('');

    const allowancesHtml = validMats.length > 0 ? `
      <div style="font-weight:700; margin:12px 0 6px 0;">Allowances</div>
      <ul style="margin:0 0 10px 18px; padding:0;">
        ${validMats.map(m => {
          const unitPrice = m.unit_price || 0;
          const allowance = m.material_allowance || 0;
          const label = unitPrice > 0
            ? `(unit price $${(unitPrice * (m.quantity || 1)).toFixed(2)})`
            : `(allowance $${(allowance * (m.quantity || 1)).toFixed(2)})`;
          return `<li>${m.material}${m.description ? ' – ' + m.description : ''} ${label}</li>`;
        }).join('')}
      </ul>` : '';

    const notesHtml = quote.notes ? `<div style="margin:20px 0; padding:12px; border:1px solid #ddd; background:#f9f9f9; font-size:14px;"><strong>Notes:</strong><br>${quote.notes.replace(/\n/g, '<br>')}</div>` : '';
    const optionalHtml = quote.optional_line_items ? `<div style="margin:20px 0; padding:12px; border:1px solid #ddd; background:#f9f9f9; font-size:14px;"><strong>Optional Line Items:</strong><br>${quote.optional_line_items.replace(/\n/g, '<br>')}</div>` : '';

    const taxRate = quote.tax_rate || 13;
    const subtotal = quote.subtotal || 0;
    const taxAmount = quote.tax_amount || 0;
    const total = quote.total || 0;
    const monthly = quote.monthly_loan_estimate || 0;
    const quoteDate = quote.quote_date ? format(new Date(quote.quote_date), 'MMMM d, yyyy') : '';

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Quote ${quote.quote_number}</title>
</head>
<body style="font-family: Arial, sans-serif; margin: 20px 42px; color:#111; font-size:12px; line-height:1.35;">
  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
    <div style="width:250px;">
      <div style="font-size:13px; font-weight:700; color:#f96302;">The Home Depot's<br>Trusted National Renovator</div>
      <div style="font-size:12px; margin-top:4px;">1-888-510-RENO (7366)</div>
    </div>
    <div style="flex:1; text-align:center;">
      <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="TriCoast Logo" style="height:160px; max-width:200px;" />
    </div>
    <div style="width:250px; text-align:right;">
      <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/5/5f/TheHomeDepot.svg/320px-TheHomeDepot.svg.png" alt="Home Depot Logo" style="height:55px; max-width:100px;" />
    </div>
  </div>
  <div style="display:flex; justify-content:space-between; gap:18px; margin-bottom:14px;">
    <table style="width:50%;"><tr><td style="color:#666; width:110px;">Customer:</td><td>${quote.customer_name || ''}</td></tr><tr><td style="color:#666;">Address:</td><td>${quote.customer_address || ''}</td></tr><tr><td style="color:#666;">Email:</td><td>${quote.customer_email || ''}</td></tr></table>
    <table style="width:50%;"><tr><td style="color:#666; width:110px;">Consultant:</td><td>${quote.sales_rep_name || ''}</td></tr><tr><td style="color:#666;">Phone:</td><td>${quote.sales_rep_phone || ''}</td></tr><tr><td style="color:#666;">Email:</td><td>${quote.sales_rep_email || ''}</td></tr></table>
  </div>
  <div style="text-align:center; font-weight:700; margin:10px 0 14px 0; padding:8px 0; border-top:1px solid #d9d9d9; border-bottom:1px solid #d9d9d9;">SCOPE OF WORK – ${quote.renovation_type || ''} – ${quoteDate}</div>
  ${serviceGroupsHtml}
  ${allowancesHtml}
  <div style="margin-top:10px; border-top:1px solid #d9d9d9; padding-top:10px;">
    <table style="width:100%;">
      <tr><td style="color:#666;">SUBTOTAL:</td><td style="text-align:right; font-weight:700;">$${subtotal.toFixed(2)}</td></tr>
      <tr><td style="color:#666;">HST (${taxRate}%):</td><td style="text-align:right; font-weight:700;">$${taxAmount.toFixed(2)}</td></tr>
      <tr><td style="color:#666;">TOTAL:</td><td style="text-align:right; font-weight:700;">$${total.toFixed(2)}</td></tr>
    </table>
  </div>
  <div style="color:#666; font-size:11px; margin-top:6px;">Low monthly cost on The Home Depot Project Loan: $${monthly.toFixed(2)} /month</div>
  ${notesHtml}
  ${optionalHtml}
  <div style="margin-top:18px; padding-top:10px; border-top:1px solid #d9d9d9; font-size:10.5px; color:#666; text-align:center;">Prices valid for 30 days • Home Services</div>
</body>
</html>`;

    const htmlFile = new File([new Blob([html], { type: 'text/html' })], `quote-${quote.quote_number}.html`, { type: 'text/html' });
    const { file_url } = await base44.integrations.Core.UploadFile({ file: htmlFile });
    return file_url;
  };

  const sendQuote = async (recipients, verbiage) => {
    setSending(true);
    setShowQuoteDialog(false);
    const attachmentLinks = attachments.length > 0
      ? `<br/><br/><strong>Attachments:</strong><ul>${attachments.map(a => `<li><a href="${a.file_url}">${a.file_name}</a></li>`).join('')}</ul>`
      : '';

    const body = `
      ${verbiage.replace(/\n/g, '<br/>')}
      ${attachmentLinks}
    `;

    try {
      const scopeUrl = await generateAndUploadScopeHTML();
      await base44.functions.invoke('sendEmail', {
        to: recipients,
        subject: `Your Quote from Tri Coast Renovations — ${quote.quote_number}`,
        body,
        attachment_url: scopeUrl,
        attachment_name: `scope-of-work-${quote.quote_number}.html`,
      });
      toast.success(`Quote sent to ${recipients.join(', ')}`);
    } catch (error) {
      toast.error('Failed to send quote');
    } finally {
      setSending(false);
    }
  };

  const sendContract = async (recipients, verbiage) => {
    setSendingContract(true);
    setShowContractDialog(false);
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

    const contractPreamble = verbiage;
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
  <div style="margin-bottom:16px">${contractPreamble.replace(/\n/g, '<br/>')}</div>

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

    try {
      const scopeUrl = await generateAndUploadScopeHTML();
      await base44.functions.invoke('sendEmail', {
        to: recipients,
        subject: `Contract for Signing – ${quote.renovation_type} Renovation – ${quote.quote_number}`,
        body,
        attachment_url: scopeUrl,
        attachment_name: `scope-of-work-${quote.quote_number}.html`,
      });
      toast.success(`Contract sent to ${recipients.join(', ')} for signing`);
    } catch (error) {
      toast.error('Failed to send contract');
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
    const sortedServices = services
      .filter(s => s.category && s.line_item_name)
      .sort((a, b) => {
        const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
        const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
        return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
      });

    // Group by service_type
    const grouped = {};
    sortedServices.forEach(s => {
      const key = s.service_type || s.category;
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(s);
    });

    const validMats = materials.filter(m => m.material);

    const serviceGroupsHtml = CONSTRUCTION_ORDER
      .filter(key => grouped[key])
      .map(key => {
        const items = grouped[key];
        const itemsHtml = items.map(s => {
          const desc = s.description || s.line_item_name;
          return `<li>${desc}</li>`;
        }).join('');
        return `
          <div style="font-weight:700; margin:12px 0 6px 0;">${key}</div>
          <ul style="margin:0 0 10px 18px; padding:0;">${itemsHtml}</ul>
        `;
      }).join('');

    const allowancesHtml = validMats.length > 0 ? `
      <div style="font-weight:700; margin:12px 0 6px 0;">Allowances</div>
      <ul style="margin:0 0 10px 18px; padding:0;">
        ${validMats.map(m => {
          const unitPrice = m.unit_price || 0;
          const allowance = m.material_allowance || 0;
          const label = unitPrice > 0
            ? `(unit price $${(unitPrice * (m.quantity || 1)).toFixed(2)})`
            : `(allowance $${(allowance * (m.quantity || 1)).toFixed(2)})`;
          return `<li>${m.material}${m.description ? ' – ' + m.description : ''} ${label}</li>`;
        }).join('')}
      </ul>
    ` : '';

    const notesHtml = quote.notes ? `
      <div style="margin:20px 0; padding:12px; border:1px solid #ddd; background:#f9f9f9; font-size:14px;">
        <strong>Notes:</strong><br>${quote.notes.replace(/\n/g, '<br>')}
      </div>
    ` : '';

    const optionalHtml = quote.optional_line_items ? `
      <div style="margin:20px 0; padding:12px; border:1px solid #ddd; background:#f9f9f9; font-size:14px;">
        <strong>Optional Line Items:</strong><br>${quote.optional_line_items.replace(/\n/g, '<br>')}
      </div>
    ` : '';

    const taxRate = quote.tax_rate || 13;
    const subtotal = quote.subtotal || 0;
    const taxAmount = quote.tax_amount || 0;
    const total = quote.total || 0;
    const monthly = quote.monthly_loan_estimate || 0;
    const quoteDate = quote.quote_date ? format(new Date(quote.quote_date), 'MMMM d, yyyy') : '';

    const printWindow = window.open('', '_blank');
    printWindow.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Quote ${quote.quote_number}</title>
  <style>
    @media print { @page { margin: 0.5in; } }
  </style>
</head>
<body style="font-family: Arial, sans-serif; margin: 20px 42px; color:#111; font-size:12px; line-height:1.35;">

  <!-- HEADER -->
  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
    <div style="width:250px;">
      <div style="font-size:13px; font-weight:700; color:#f96302;">
        The Home Depot's<br>Trusted National Renovator
      </div>
      <div style="font-size:12px; margin-top:4px;">1-888-510-RENO (7366)</div>
    </div>
    <div style="flex:1; text-align:center;">
      <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="TriCoast Logo" style="height:160px; max-width:200px;" />
    </div>
    <div style="width:250px; text-align:right;">
      <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/5/5f/TheHomeDepot.svg/320px-TheHomeDepot.svg.png" alt="Home Depot Logo" style="height:55px; max-width:100px;" />
    </div>
  </div>

  <!-- CUSTOMER / CONSULTANT INFO -->
  <div style="display:flex; justify-content:space-between; gap:18px; margin-bottom:14px;">
    <table style="width:50%;">
      <tr><td style="color:#666; width:110px;">Customer:</td><td>${quote.customer_name || ''}</td></tr>
      <tr><td style="color:#666;">Address:</td><td>${quote.customer_address || ''}</td></tr>
      <tr><td style="color:#666;">Email:</td><td>${quote.customer_email || ''}</td></tr>
    </table>
    <table style="width:50%;">
      <tr><td style="color:#666; width:110px;">Consultant:</td><td>${quote.sales_rep_name || ''}</td></tr>
      <tr><td style="color:#666;">Phone:</td><td>${quote.sales_rep_phone || ''}</td></tr>
      <tr><td style="color:#666;">Email:</td><td>${quote.sales_rep_email || ''}</td></tr>
    </table>
  </div>

  <!-- TITLE -->
  <div style="text-align:center; font-weight:700; margin:10px 0 14px 0; padding:8px 0; border-top:1px solid #d9d9d9; border-bottom:1px solid #d9d9d9;">
    SCOPE OF WORK – ${quote.renovation_type || ''} – ${quoteDate}
  </div>

  <!-- SERVICE GROUPS -->
  ${serviceGroupsHtml}

  <!-- ALLOWANCES -->
  ${allowancesHtml}

  <!-- TOTALS -->
  <div style="margin-top:10px; border-top:1px solid #d9d9d9; padding-top:10px;">
    <table style="width:100%;">
      <tr>
        <td style="color:#666;">SUBTOTAL:</td>
        <td style="text-align:right; font-weight:700;">$${subtotal.toFixed(2)}</td>
      </tr>
      <tr>
        <td style="color:#666;">HST (${taxRate}%):</td>
        <td style="text-align:right; font-weight:700;">$${taxAmount.toFixed(2)}</td>
      </tr>
      <tr>
        <td style="color:#666;">TOTAL:</td>
        <td style="text-align:right; font-weight:700;">$${total.toFixed(2)}</td>
      </tr>
    </table>
  </div>

  <div style="color:#666; font-size:11px; margin-top:6px;">
    Low monthly cost on The Home Depot Project Loan: $${monthly.toFixed(2)} /month
  </div>

  <!-- NOTES -->
  ${notesHtml}

  <!-- OPTIONAL LINE ITEMS -->
  ${optionalHtml}

  <div style="margin-top:18px; padding-top:10px; border-top:1px solid #d9d9d9; font-size:10.5px; color:#666; text-align:center;">
    Prices valid for 30 days • Home Services
  </div>

</body>
</html>`);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 250);
  };

  const handleGeneratePDFLink = async () => {
    setGeneratingPDF(true);
    try {
      // Generate PDF client-side using jsPDF
      const doc = new jsPDF();
      let yPosition = 20;

      doc.setFontSize(20);
      doc.setTextColor(31, 102, 168);
      doc.text('Tri Coast Renovations', 20, yPosition);
      doc.setFontSize(10);
      doc.setTextColor(100, 100, 100);
      doc.text('Quote', 20, yPosition + 8);
      yPosition += 20;

      doc.setFontSize(10);
      doc.setTextColor(50, 50, 50);
      doc.text(`Quote #: ${quote.quote_number}`, 20, yPosition);
      doc.text(`Date: ${quote.quote_date || ''}`, 20, yPosition + 6);
      yPosition += 14;

      doc.setFontSize(11);
      doc.setFont(undefined, 'bold');
      doc.text('Customer Information', 20, yPosition);
      doc.setFont(undefined, 'normal');
      doc.setFontSize(10);
      yPosition += 6;
      doc.text(`Name: ${quote.customer_name}`, 20, yPosition);
      doc.text(`Email: ${quote.customer_email || ''}`, 20, yPosition + 5);
      doc.text(`Phone: ${quote.customer_phone || ''}`, 20, yPosition + 10);
      yPosition += 18;

      if (services.length > 0) {
        doc.setFontSize(11);
        doc.setFont(undefined, 'bold');
        doc.text('Services', 20, yPosition);
        doc.setFont(undefined, 'normal');
        doc.setFontSize(9);
        yPosition += 6;
        services.filter(s => s.line_item_name).forEach((service) => {
          if (yPosition > 250) { doc.addPage(); yPosition = 20; }
          doc.text(`• ${service.line_item_name}`, 20, yPosition);
          doc.text(`  Qty: ${service.quantity || 1}  Price: $${(service.total_price || 0).toFixed(2)}`, 20, yPosition + 4);
          yPosition += 9;
        });
        yPosition += 4;
      }

      if (materials.length > 0) {
        doc.setFontSize(11);
        doc.setFont(undefined, 'bold');
        doc.text('Materials', 20, yPosition);
        doc.setFont(undefined, 'normal');
        doc.setFontSize(9);
        yPosition += 6;
        materials.filter(m => m.material).forEach((material) => {
          if (yPosition > 250) { doc.addPage(); yPosition = 20; }
          doc.text(`• ${material.material}`, 20, yPosition);
          doc.text(`  Qty: ${material.quantity || 1}  Allowance: $${(material.total_allowance || 0).toFixed(2)}`, 20, yPosition + 4);
          yPosition += 9;
        });
      }

      if (yPosition > 230) { doc.addPage(); yPosition = 20; } else { yPosition += 10; }

      doc.setFont(undefined, 'bold');
      doc.setFontSize(10);
      doc.text('Summary', 20, yPosition);
      yPosition += 6;
      doc.setFont(undefined, 'normal');
      doc.setFontSize(9);
      doc.text(`Subtotal: $${(quote.subtotal || 0).toFixed(2)}`, 20, yPosition);
      doc.text(`Tax (${quote.tax_rate || 0}%): $${(quote.tax_amount || 0).toFixed(2)}`, 20, yPosition + 5);
      yPosition += 12;
      doc.setFont(undefined, 'bold');
      doc.setFontSize(11);
      doc.text(`Total: $${(quote.total || 0).toFixed(2)}`, 20, yPosition);

      // Convert to blob and upload via frontend SDK
      const pdfBlob = doc.output('blob');
      const pdfFile = new File([pdfBlob], `quote-${quote.quote_number}.pdf`, { type: 'application/pdf' });
      const { file_url } = await base44.integrations.Core.UploadFile({ file: pdfFile });

      setPdfLink(file_url);
      setShowPDFDialog(true);
    } catch (error) {
      toast.error('Failed to generate PDF: ' + error.message);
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
      await base44.functions.invoke('sendEmail', {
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
          <Button variant="outline" onClick={() => setShowContractDialog(true)} disabled={sendingContract} className="gap-2">
            {sendingContract ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSignature className="w-4 h-4" />}
            {sendingContract ? 'Sending...' : 'Send Contract'}
          </Button>
          <Button variant="outline" onClick={() => setShowQuoteDialog(true)} disabled={sending} className="gap-2">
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

      <SendEmailDialog
        open={showQuoteDialog}
        onClose={() => setShowQuoteDialog(false)}
        onSend={sendQuote}
        sending={sending}
        title="Send Quote to Recipients"
        primaryEmail={quote.customer_email}
        type="quote"
        quoteData={quote}
      />
      <SendEmailDialog
        open={showContractDialog}
        onClose={() => setShowContractDialog(false)}
        onSend={sendContract}
        sending={sendingContract}
        title="Send Contract for Signing"
        primaryEmail={quote.customer_email}
        type="contract"
        quoteData={quote}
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