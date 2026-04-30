import React, { useRef, useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';

import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { ArrowLeft, Printer, Send, FileSignature, Loader2, Download, ChevronDown } from 'lucide-react';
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
  const [showPDFDialog, setShowPDFDialog] = useState(false);
  const [sendingPDFLink, setSendingPDFLink] = useState(false);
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

  // Builds the scope-of-work HTML string (shared by Print/PDF, Send, and PDF Link)
  const buildScopeHTML = () => {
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

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Quote ${quote.quote_number}</title>
  <style>@media print { @page { margin: 0.5in; } }</style>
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
  };

  // Uploads the scope HTML and returns the file_url (used by Send Quote / Send Contract)
  const generateAndUploadScopeHTML = async () => {
    const html = buildScopeHTML();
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
      await base44.entities.Quote.update(id, { status: 'Sent' });
      toast.success(`Quote sent to ${recipients.join(', ')}`);
    } catch (error) {
      toast.error('Failed to send quote');
    } finally {
      setSending(false);
    }
  };

  const buildContractHTML = () => {
    const validMaterials = materials.filter(m => m.material);
    const validServices = services.filter(s => s.line_item_name);
    const total = quote.total || 0;
    const subtotal = quote.subtotal || 0;
    const taxAmount = quote.tax_amount || 0;
    const taxRate = quote.tax_rate || 13;
    const payment1 = total * 0.40;
    const payment2 = total * 0.40;
    const payment3 = total * 0.20;
    const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png';
    const address = quote.customer_address || '';

    const serviceDescHtml = validServices
      .map(s => `${s.line_item_name}${s.description ? ' – ' + s.description : ''}<br>`)
      .join('');

    const materialRowsHtml = validMaterials.map((m) => {
      const qty = m.quantity || 1;
      const unitPrice = m.unit_price || 0;
      const allowance = m.material_allowance || 0;
      const priceValue = unitPrice > 0 ? formatCurrency(unitPrice * qty) + ' (Unit Price)' : formatCurrency(allowance * qty) + ' (Allowance)';
      return `<tr><td>${qty}</td><td>${m.sku || ''}</td><td><strong>${m.material}</strong></td><td>${priceValue}</td></tr>`;
    }).join('');

    return `<!DOCTYPE html>
<html>
<head>
<meta charset='utf-8'>
<title>Home Services Proposal and Agreement</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; margin: 0; }
  .page { width: 850px; margin: 0px; background: #ffffff; border: 1px solid #000; padding: 8px 14px; box-sizing: border-box; }
  .page1 { min-height: 1050px; height: auto; overflow: visible; position: relative; padding-bottom: 12px; }
  .page2 { min-height: auto; height: auto; page-break-after: always; page-break-before: always; }
  .page3 { min-height: 1050px; height: auto; page-break-before: always; position: relative; }
  .logo { height: 40px; max-width: 85px; object-fit: contain; }
  .header-row { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px; }
  .logo-box { border: 1px solid #000; padding: 4px 5px; font-weight: bold; font-size: 13px; text-align: center; }
  .title-block { text-align: center; flex: 1; font-weight: bold; font-size: 14px; }
  .title-block small { display: block; font-weight: normal; font-size: 10px; margin-top: 4px; }
  .top-right-box { border: 1px solid #000; padding: 2px 4px; font-size: 8px; min-width: 190px; }
  .top-right-box div { margin-bottom: 2px; }
  table.form-grid { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
  table.form-grid td { border: 1px solid #000; padding: 3px 4px; vertical-align: top; }
  table.form-grid td.label { width: 22%; background: #f5f5f5; font-weight: bold; }
  .section-title { font-weight: bold; margin: 10px 0 4px 0; font-size: 11px; }
  .description-box { border: 1px solid #000; min-height: 60px; height: auto; padding: 4px; white-space: normal; word-wrap: break-word; overflow-wrap: break-word; overflow: visible; }
  .payment-row { display: flex; margin-top: 6px; }
  .payment-block { flex: 1; border: 1px solid #000; padding: 4px; font-size: 10px; }
  .payment-block + .payment-block { border-left: none; }
  .payment-label { font-weight: bold; display: block; margin-bottom: 3px; }
  .totals-table { width: 100%; border-collapse: collapse; margin-top: 4px; margin-bottom: 4px; }
  .totals-table th, .totals-table td { border: 1px solid #000; padding: 3px 4px; font-size: 10px; }
  .totals-table th { background: #f5f5f5; text-align: left; }
  .right { text-align: right; }
  .note { font-size: 9px; }
  .signature-area { margin-top: 8px; font-size: 10px; }
  .sig-row { display: flex; justify-content: space-between; margin-top: 4px; }
  .sig-block { width: 48%; }
  .line { border-bottom: 1px solid #000; height: 6px; margin-top: 1px; margin-bottom: 2px; }
  .footer { font-size: 8px; margin-top: 16px; text-align: center; }
  .products-table { width: 100%; border-collapse: collapse; margin-top: 12px; margin-bottom: 12px; }
  .products-table th, .products-table td { border: 1px solid #000; padding: 3px 4px; font-size: 10px; }
  .products-table th { background: #f5f5f5; }
  .initials-row { display: flex; justify-content: flex-end; margin-top: 18px; font-size: 10px; }
  .initials-cell { text-align: center; width: 130px; }
  .page3-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px; position: relative; }
  .page3-title { text-align: center; flex: 1; font-weight: bold; font-size: 14px; }
  .page3-title small { display: block; font-weight: normal; font-size: 10px; }
  .page3-sig { position: absolute; right: 0; top: 0; font-size: 10px; min-width: 180px; }
  .terms-box { background: #fff8d0; padding: 10px 12px; font-size: 9px; line-height: 1.3; }
  .terms-box h4 { margin: 6px 0 3px 0; font-size: 10px; text-transform: uppercase; }
  .terms-box p { margin: 3px 0; }
  @media print { @page { margin: 0.4in; size: letter; } }
</style>
</head>
<body>
<div class='page page1'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 1 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'><img class='logo' src='${logoUrl}' alt='Logo' /></div>
    <div class='title-block'>PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS<small>SOLD, FURNISHED AND INSTALLED BY AN AUTHORIZED CONTRACTOR OF<br>HOME DEPOT OF CANADA INC. ('HOME DEPOT').</small></div>
    <div class='top-right-box'><div><strong>HD STORE No.</strong> ___________________</div><div><strong>CONTRACT No.</strong> __________________</div><hr><div><label>Basement</label></div><div><label>Bathroom</label></div></div>
  </div>
  <table class='form-grid'>
    <tr><td class='label'>CUSTOMER NAME</td><td colspan='3'>${quote.customer_name || ''}</td></tr>
    <tr><td class='label'>INSTALLATION ADDRESS</td><td colspan='3'>${address}</td></tr>
    <tr><td class='label'>PHONE</td><td>${quote.customer_phone || ''}</td><td class='label'>EMAIL</td><td>${quote.customer_email || ''}</td></tr>
    <tr><td class='label'>CONSULTANT/CONTRACTOR NAME</td><td>${quote.sales_rep_name || ''}</td><td class='label'>COMPANY NAME</td><td>Tricoast Renovations Ltd.</td></tr>
    <tr><td class='label'>PHONE No.</td><td>O:905-669-7298 C:416-886-7447</td><td class='label'>STORE</td><td>${quote.store_name || ''}${quote.store_number ? ' #' + quote.store_number : ''}</td></tr>
  </table>
  <div class='section-title'>DESCRIPTION OF MATERIALS AND WORK TO BE PERFORMED</div>
  <div class='description-box'>${serviceDescHtml}</div>
  <div class='payment-row'>
    <div class='payment-block'><span class='payment-label'>Price quoted will be valid for 30 days</span>COMMENCEMENT DATE<br><span class='note'>Note: Subject to receipt of all necessary permits.</span></div>
    <div class='payment-block'><span class='payment-label'>PRODUCTS AND SERVICES</span><br>SUB TOTAL ${formatCurrency(subtotal)}<br>GST / HST ${formatCurrency(taxAmount)}<br><br><strong>TOTAL ${formatCurrency(total)}</strong></div>
  </div>
  <table class='totals-table'>
    <tr><th>PAID ON SIGNING<br>Payment #1 – 40%</th><th>PAID ON JOB START<br>Payment #2 – 40%</th><th>PAID ON COMPLETION<br>Payment #3 – 20%</th><th class='right'>TOTAL PAYABLE</th></tr>
    <tr><td>${formatCurrency(payment1)}</td><td>${formatCurrency(payment2)}</td><td>${formatCurrency(payment3)}</td><td>${formatCurrency(total)}</td></tr>
  </table>
  <div class='signature-area'>
    <p class='note'>By signing this contract, you agree to allow Home Depot to charge the Total Payable to your account per the terms above.</p>
    <div class='sig-row'>
      <div class='sig-block'>CUSTOMER SIGNATURE<br><div class='line'></div>DATE SIGNED<br><div class='line'></div></div>
      <div class='sig-block'>SERVICE PROVIDER SIGNATURE<br><div class='line'></div>DATE SIGNED<br><div class='line'></div></div>
    </div>
  </div>
</div>
<div class='page page2'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 2 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'><img class='logo' src='${logoUrl}' alt='Logo' /></div>
    <div class='title-block'>PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS<small>SOLD, FURNISHED AND INSTALLED BY AN AUTHORIZED CONTRACTOR OF<br>HOME DEPOT OF CANADA INC. ('HOME DEPOT').</small></div>
    <div class='top-right-box'><div><strong>HD STORE No.</strong> ___________________</div><div><strong>CONTRACT No.</strong> __________________</div></div>
  </div>
  <div style='display: flex; justify-content: space-between; width: 100%; padding-bottom: 8px;'>
    <div style='width: 48%; border: 1px solid #000; padding: 8px;'><strong>CUSTOMER NAME</strong><br>${quote.customer_name || ''}</div>
    <div style='width: 48%; border: 1px solid #000; padding: 8px;'><strong>INSTALLATION ADDRESS</strong><br>${address}</div>
  </div>
  <div class='section-title'>DESCRIPTION OF PRODUCTS AND SERVICES TO BE PROVIDED:</div>
  <table class='products-table'>
    <tr><th style='width:70px;'>QTY.</th><th style='width:150px;'>SKU / MODEL #</th><th>DESCRIPTION</th><th style='width:140px;'>ALLOWANCE</th></tr>
    ${materialRowsHtml || '<tr><td colspan="4" style="text-align:center;color:#888;">No materials listed.</td></tr>'}
  </table>
  <div class='section-title'>ADDITIONAL INFORMATION</div>
  <div style='border:1px solid #000;height:200px;'></div>
  <div class='note' style='margin-top:10px;'>Customer Initials: By initialing, you agree that you have read and accepted all Terms and Conditions.</div>
  <div class='initials-row'>
    <div class='initials-cell'>INITIALS/DATE<br>______________________</div>
    <div class='initials-cell'>INITIALS/DATE<br>______________________</div>
  </div>
</div>
<div class='page page3'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 3 OF 4</div>
  <div class='page3-header'>
    <div class='logo-box'><img class='logo' src='${logoUrl}' alt='Logo' /></div>
    <div class='page3-title'>PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS<small>TERMS AND CONDITIONS</small></div>
    <div class='page3-sig'><br><br>SIGNATURE: __________________<br><br>DATE: __________________</div>
  </div>
  <div class='terms-box'>
    <h4>Authorization.</h4><p>"You" means the customer set forth on this Proposal and Agreement for Installation and any attached or incorporated documents (collectively, the "Agreement"). You authorize Home Depot or its agents: (1) to arrange for an independent contractor, licenced where required by law (the "Service Provider") to provide the installation of goods and services specified in this Agreement (the "Installation"); (2) to inspect the Installation; and (3) to pay the balance due, if any, to the Service Provider when the Installation is complete, from monies paid by You to Home Depot.</p>
    <h4>Installation Information.</h4><p>You acknowledge that Home Depot will not install the goods listed in this Agreement, but will arrange for the Installation to be performed by the Service Provider. The Installation is limited to the description of work in this Agreement.</p>
    <h4>Responsibilities of Service Provider.</h4><p>The Service Provider will complete the Installation in a workmanlike manner and in accordance with all applicable laws, codes and ordinances.</p>
    <h4>Your Responsibilities.</h4><p>You agree to pay Home Depot for the Installation according to the terms of the order. You agree to give the Service Provider access to work areas during working hours.</p>
    <h4>Warranty and Handling.</h4><p>Home Depot warrants the workmanship of the Installation for one year from its completion date.</p>
    <h4>Payment.</h4><p>You are responsible for compliance with all of Home Depot's payment procedures.</p>
    <h4>Taxes.</h4><p>The Harmonized Sales / Goods and Services tax rate charged herein is based on information You provided to Home Depot.</p>
  </div>
</div>
<div class='page page3'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 4 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'><img class='logo' src='${logoUrl}' alt='Logo' /></div>
    <div class='title-block'>PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS<small>YOUR RIGHTS UNDER THE CONSUMER PROTECTION ACT, 2002</small></div>
    <div class='top-right-box'><div><strong>HD STORE No.</strong> ___________________</div><div><strong>CONTRACT No.</strong> __________________</div></div>
  </div>
  <div class='terms-box' style='background:#fff; border:1px solid #000; padding:10px 12px; font-size:9px; line-height:1.4;'>
    <p>You may cancel this agreement at any time during the period that ends <strong>ten (10) days</strong> after the day You receive a written copy of the agreement.</p>
    <h4>Returns.</h4><p>Special order returns are subject to a 25% restocking charge.</p>
    <h4>Mediation.</h4><p>If Your transaction is valued over $10,000.00, You agree before taking legal action to participate in non-binding mediation.</p>
    <h4>Entire Agreement and Governing Law.</h4><p>This Agreement shall be governed by the law of the province where the Installation is to take place.</p>
  </div>
  <div class='sig-row' style='margin-top:24px;'>
    <div class='sig-block'>CUSTOMER SIGNATURE<br><div class='line'></div>DATE SIGNED<br><div class='line'></div></div>
    <div class='sig-block'>SERVICE PROVIDER SIGNATURE<br><div class='line'></div>DATE SIGNED<br><div class='line'></div></div>
  </div>
  <div class='footer' style='position:absolute; bottom:10px; width:95%;'>WHITE – HOME DEPOT&nbsp;&nbsp;&nbsp;&nbsp;YELLOW – CUSTOMER ACCEPTANCE</div>
</div>
</body>
</html>`;
  };

  const sendContract = async (recipients, verbiage) => {
    setSendingContract(true);
    setShowContractDialog(false);
    try {
      const contractHtml = buildContractHTML();
      // Upload contract HTML as a file attachment
      const contractFile = new File([new Blob([contractHtml], { type: 'text/html' })], `contract-${quote.quote_number}.html`, { type: 'text/html' });
      const { file_url: contractUrl } = await base44.integrations.Core.UploadFile({ file: contractFile });

      await base44.functions.invoke('sendEmail', {
        to: recipients,
        subject: `Contract for Signing – ${quote.renovation_type} Renovation – ${quote.quote_number}`,
        body: verbiage.replace(/\n/g, '<br/>'),
        attachment_url: contractUrl,
        attachment_name: `contract-${quote.quote_number}.html`,
      });
      await base44.entities.Quote.update(id, { status: 'Sent' });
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
    const printWindow = window.open('', '_blank');
    printWindow.document.write(buildScopeHTML());
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 250);
  };

  const handleGeneratePDFLink = () => {
    // Open the dialog immediately; the link will be generated when user hits Send
    setShowPDFDialog(true);
  };

  const handleSendPDFEmail = async (recipients, verbiage) => {
    setSendingPDFLink(true);
    setShowPDFDialog(false);
    try {
      // Upload HTML from frontend (UploadFile only works in browser context)
      const htmlContent = buildScopeHTML();
      const htmlFile = new File(
        [new Blob([htmlContent], { type: 'text/html' })],
        `quote-${quote.quote_number}.html`,
        { type: 'text/html' }
      );
      const { file_url: link } = await base44.integrations.Core.UploadFile({ file: htmlFile });

      await base44.functions.invoke('sendEmail', {
        to: recipients,
        subject: `Your Quote from Tri Coast Renovations — ${quote.quote_number}`,
        body: `
          ${verbiage.replace(/\n/g, '<br/>')}
          <br/><br/>
          <a href="${link}" style="display:inline-block;padding:10px 16px;background:#F26522;color:white;text-decoration:none;border-radius:4px;font-weight:600">View Your Quote</a>
        `,
      });
      await base44.entities.Quote.update(id, { status: 'Sent' });
      toast.success(`Quote sent to ${recipients.join(', ')}`);
    } catch (error) {
      toast.error('Failed to send: ' + error.message);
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
          <Button variant="outline" onClick={handleGeneratePDFLink} className="gap-2">
            <Download className="w-4 h-4" /> Send PDF Link
          </Button>
          <Button variant="outline" onClick={() => setShowContractDialog(true)} disabled={sendingContract} className="gap-2">
            {sendingContract ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSignature className="w-4 h-4" />}
            {sendingContract ? 'Sending...' : 'Send Contract'}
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

      <SendEmailDialog
        open={showPDFDialog}
        onClose={() => setShowPDFDialog(false)}
        onSend={handleSendPDFEmail}
        sending={sendingPDFLink}
        title="Send Quote Link to Customer"
        primaryEmail={quote.customer_email}
        type="quote"
        quoteData={quote}
      />
    </div>
  );
}