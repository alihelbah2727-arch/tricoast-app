import React from 'react';
import { Button } from '@/components/ui/button';
import { FileText } from 'lucide-react';
import { formatCurrency, CONSTRUCTION_ORDER } from '@/lib/quoteUtils';
import { format } from 'date-fns';

export default function ContractPDF({ quote, services, materials, report }) {
  const generatePDF = () => {
    const validMaterials = materials.filter(m => m.material);
    const validServices = services.filter(s => s.line_item_name);

    const subtotal = quote.subtotal || 0;
    const taxAmount = quote.tax_amount || 0;
    const total = quote.total || 0;
    const taxRate = quote.tax_rate || 13;
    const payment1 = total * 0.40;
    const payment2 = total * 0.40;
    const payment3 = total * 0.20;
    const quoteDate = quote.quote_date ? format(new Date(quote.quote_date), 'MMMM d, yyyy') : '';
    const address = quote.customer_address || '';
    const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png';

    // Service descriptions HTML for Page 1
    const serviceDescHtml = validServices
      .map(s => `${s.line_item_name}${s.description ? ' – ' + s.description : ''}<br>`)
      .join('');

    // Materials table rows for Page 2
    const materialRowsHtml = validMaterials.map((m, i) => {
      const qty = m.quantity || 1;
      const sku = m.sku || '';
      const matName = m.material || '';
      const unitPrice = m.unit_price || 0;
      const allowance = m.material_allowance || 0;
      const priceValue = unitPrice > 0 ? formatCurrency(unitPrice * qty) + ' (Unit Price)' : formatCurrency(allowance * qty) + ' (Allowance)';
      return `<tr><td>${qty}</td><td>${sku}</td><td><strong>${matName}</strong></td><td>${priceValue}</td></tr>`;
    }).join('');



    const printWindow = window.open('', '_blank');
    printWindow.document.write(`<!DOCTYPE html>
<html>
<head>
<meta charset='utf-8'>
<title>Home Services Proposal and Agreement</title>
<style>
  body {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 11px;
    margin: 0;
  }
  .page {
    width: 850px;
    margin: 0px;
    background: #ffffff;
    border: 1px solid #000;
    padding: 8px 14px;
    box-sizing: border-box;
  }
  .page1 {
    min-height: 1050px;
    height: auto;
    overflow: visible;
    position: relative;
    padding-bottom: 12px;
  }
  .page2 {
    min-height: auto;
    height: auto;
    page-break-after: always;
    page-break-before: always;
  }
  .page3 {
    min-height: 1050px;
    height: auto;
    page-break-before: always;
    position: relative;
  }
  .logo {
    height: 40px;
    max-width: 85px;
    object-fit: contain;
  }
  .header-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 10px;
  }
  .logo-box {
    border: 1px solid #000;
    padding: 4px 5px;
    font-weight: bold;
    font-size: 13px;
    text-align: center;
  }
  .logo-box div:first-child {
    font-size: 16px;
  }
  .title-block {
    text-align: center;
    flex: 1;
    font-weight: bold;
    font-size: 14px;
  }
  .title-block small {
    display: block;
    font-weight: normal;
    font-size: 10px;
    margin-top: 4px;
  }
  .top-right-box {
    border: 1px solid #000;
    padding: 2px 4px;
    font-size: 8px;
    min-width: 190px;
  }
  .top-right-box div {
    margin-bottom: 2px;
  }
  .small-label {
    font-size: 9px;
  }
  table.form-grid {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 6px;
  }
  table.form-grid td {
    border: 1px solid #000;
    padding: 3px 4px;
    vertical-align: top;
  }
  table.form-grid td.label {
    width: 22%;
    background: #f5f5f5;
    font-weight: bold;
  }
  .section-title {
    font-weight: bold;
    margin: 10px 0 4px 0;
    font-size: 11px;
  }
  .description-box {
    border: 1px solid #000;
    min-height: 60px;
    height: auto;
    padding: 4px;
    white-space: normal;
    word-wrap: break-word;
    overflow-wrap: break-word;
    overflow: visible;
  }
  .payment-row {
    display: flex;
    margin-top: 6px;
  }
  .payment-block {
    flex: 1;
    border: 1px solid #000;
    padding: 4px;
    font-size: 10px;
  }
  .payment-block + .payment-block {
    border-left: none;
  }
  .payment-label {
    font-weight: bold;
    display: block;
    margin-bottom: 3px;
  }
  .totals-table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 4px;
    margin-bottom: 4px;
  }
  .totals-table th,
  .totals-table td {
    border: 1px solid #000;
    padding: 3px 4px;
    font-size: 10px;
  }
  .totals-table th {
    background: #f5f5f5;
    text-align: left;
  }
  .right {
    text-align: right;
  }
  .note {
    font-size: 9px;
  }
  .signature-area {
    margin-top: 8px;
    font-size: 10px;
  }
  .sig-row {
    display: flex;
    justify-content: space-between;
    margin-top: 4px;
  }
  .sig-block {
    width: 48%;
  }
  .line {
    border-bottom: 1px solid #000;
    height: 6px;
    margin-top: 1px;
    margin-bottom: 2px;
  }
  .footer {
    font-size: 8px;
    margin-top: 16px;
    text-align: center;
  }
  .products-table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 12px;
    margin-bottom: 12px;
  }
  .products-table th,
  .products-table td {
    border: 1px solid #000;
    padding: 3px 4px;
    font-size: 10px;
  }
  .products-table th {
    background: #f5f5f5;
  }
  .initials-row {
    display: flex;
    justify-content: flex-end;
    margin-top: 18px;
    font-size: 10px;
  }
  .initials-cell {
    text-align: center;
    width: 130px;
  }
  .page3-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 8px;
    position: relative;
  }
  .page3-title {
    text-align: center;
    flex: 1;
    font-weight: bold;
    font-size: 14px;
  }
  .page3-title small {
    display: block;
    font-weight: normal;
    font-size: 10px;
  }
  .page3-sig {
    position: absolute;
    right: 0;
    top: 0;
    font-size: 10px;
    min-width: 180px;
  }
  .terms-box {
    background: #fff8d0;
    padding: 10px 12px;
    font-size: 9px;
    line-height: 1.3;
  }
  .terms-box h4 {
    margin: 6px 0 3px 0;
    font-size: 10px;
    text-transform: uppercase;
  }
  .terms-box p {
    margin: 3px 0;
  }
  @media print {
    @page { margin: 0.4in; size: letter; }
  }
</style>
</head>
<body>

<!-- PAGE 1 -->
<div class='page page1'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 1 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'>
      <img class='logo' src='${logoUrl}' alt='Logo' />
    </div>
    <div class='title-block'>
      PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS
      <small>SOLD, FURNISHED AND INSTALLED BY AN AUTHORIZED CONTRACTOR OF<br>HOME DEPOT OF CANADA INC. ('HOME DEPOT').</small>
    </div>
    <div class='top-right-box'>
      <div><strong>HD STORE No.</strong> ___________________</div>
      <div><strong>CONTRACT No.</strong> __________________</div>
      <hr>
      <div><label><input type='checkbox'> Basement</label></div>
      <div><label><input type='checkbox'> Bathroom</label></div>
    </div>
  </div>

  <table class='form-grid'>
    <tr>
      <td class='label'>CUSTOMER NAME</td>
      <td colspan='3'>${quote.customer_name || ''}</td>
    </tr>
    <tr>
      <td class='label'>INSTALLATION ADDRESS</td>
      <td colspan='3'>${address || ''}</td>
    </tr>
    <tr>
      <td class='label'>PHONE</td>
      <td>${quote.customer_phone || ''}</td>
      <td class='label'>EMAIL</td>
      <td>${quote.customer_email || ''}</td>
    </tr>
    <tr>
      <td class='label'>CONSULTANT/CONTRACTOR NAME</td>
      <td>${quote.sales_rep_name || ''}</td>
      <td class='label'>COMPANY NAME</td>
      <td>Tricoast Renovations Ltd.</td>
    </tr>
    <tr>
      <td class='label'>PHONE No.</td>
      <td>O:905-669-7298 C:416-886-7447</td>
      <td class='label'>STORE</td>
      <td>${quote.store_name || ''}${quote.store_number ? ' #' + quote.store_number : ''}</td>
    </tr>
  </table>

  <div class='section-title'>DESCRIPTION OF MATERIALS AND WORK TO BE PERFORMED</div>
  <div class='description-box'>${serviceDescHtml}</div>

  <div class='payment-row'>
    <div class='payment-block'>
      <span class='payment-label'>Price quoted will be valid for 30 days</span>
      COMMENCEMENT DATE<br><span class='note'>Note: Subject to receipt of all necessary permits.</span>
    </div>
    <div class='payment-block'>
      <span class='payment-label'>PRODUCTS AND SERVICES</span><br>
      SUB TOTAL ${formatCurrency(subtotal)}<br>
      GST / HST ${formatCurrency(taxAmount)}<br><br>
      <strong>TOTAL ${formatCurrency(total)}</strong>
    </div>
  </div>

  <table class='totals-table'>
    <tr>
      <th>PAID ON SIGNING<br>Payment #1 – 40%</th>
      <th>PAID ON JOB START<br>Payment #2 – 40%</th>
      <th>PAID ON COMPLETION<br>Payment #3 – 20%</th>
      <th class='right'>TOTAL PAYABLE</th>
    </tr>
    <tr>
      <td>${formatCurrency(payment1)}</td>
      <td>${formatCurrency(payment2)}</td>
      <td>${formatCurrency(payment3)}</td>
      <td>${formatCurrency(total)}</td>
    </tr>
  </table>

  <div class='signature-area'>
    <p class='note'>By signing this contract, you agree to allow Home Depot to charge the Total Payable to your account per the terms above.</p>
    <div class='sig-row'>
      <div class='sig-block'>
        CUSTOMER SIGNATURE<br><div class='line'></div>
        DATE SIGNED<br><div class='line'></div>
      </div>
      <div class='sig-block'>
        SERVICE PROVIDER SIGNATURE<br><div class='line'></div>
        DATE SIGNED<br><div class='line'></div>
      </div>
    </div>
  </div>
</div>

<!-- PAGE 2 -->
<div class='page page2'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 2 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'>
      <img class='logo' src='${logoUrl}' alt='Logo' />
    </div>
    <div class='title-block'>
      PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS
      <small>SOLD, FURNISHED AND INSTALLED BY AN AUTHORIZED CONTRACTOR OF<br>HOME DEPOT OF CANADA INC. ('HOME DEPOT').</small>
    </div>
    <div class='top-right-box'>
      <div><strong>HD STORE No.</strong> ___________________</div>
      <div><strong>CONTRACT No.</strong> __________________</div>
    </div>
  </div>

  <div style='display: flex; justify-content: space-between; width: 100%; padding-bottom: 8px;'>
    <div style='width: 48%; border: 1px solid #000; padding: 8px;'>
      <strong>CUSTOMER NAME</strong><br>${quote.customer_name || ''}
    </div>
    <div style='width: 48%; border: 1px solid #000; padding: 8px;'>
      <strong>INSTALLATION ADDRESS</strong><br>${address || ''}
    </div>
  </div>

  <div class='section-title'>DESCRIPTION OF PRODUCTS AND SERVICES TO BE PROVIDED:</div>
  <table class='products-table'>
    <tr>
      <th style='width:70px;'>QTY.</th>
      <th style='width:150px;'>SKU / MODEL #</th>
      <th>DESCRIPTION</th>
      <th style='width:140px;'>ALLOWANCE</th>
    </tr>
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

<!-- PAGE 3 -->
<div class='page page3'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 3 OF 4</div>
  <div class='page3-header'>
    <div class='logo-box'>
      <img class='logo' src='${logoUrl}' alt='Logo' />
    </div>
    <div class='page3-title'>
      PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS
      <small>TERMS AND CONDITIONS</small>
    </div>
    <div class='page3-sig'><br><br>
      SIGNATURE: __________________<br><br>
      DATE: __________________
    </div>
  </div>

  <div class='terms-box'>
    <h4>Authorization.</h4>
    <p>You authorize Home Depot: (1) to arrange for an independent contractor, licensed where required by law (the "Service Provider") to provide the installation of goods and services specified in this Agreement (the "Installation"); (2) to inspect the Installation; and (3) to pay the balance due to the Service Provider when the Installation is complete.</p>

    <h4>Installation Information.</h4>
    <p>You acknowledge that Home Depot will not install the goods, but will arrange for the Installation to be performed by the Service Provider. The Installation is limited to the description of work in this Agreement. It does not include any changes to Your electrical, gas, or plumbing systems unless specifically noted. Home Depot is not responsible for any delays caused by unavailability of materials, weather, or changes requested by You.</p>

    <h4>Responsibilities of Service Provider.</h4>
    <p>The Service Provider will complete the Installation in a workmanlike manner and in accordance with all applicable laws, codes and ordinances. The Service Provider's responsibility is limited to the Installation warranty described below.</p>

    <h4>Your Responsibilities.</h4>
    <p>You agree to pay Home Depot for the Installation according to the terms of this order. You must give the Service Provider access to work areas during working hours. You agree not to allow unattended minors in work areas while the Service Provider is present. Pets must be kept under control and away from work areas.</p>

    <h4>Warranty and Handling.</h4>
    <p>Home Depot warrants the workmanship of the Installation for one year from its completion date. This warranty does not cover damage caused by improper use, abuse or neglect. Products are covered by the manufacturer's warranty.</p>

    <h4>Payment.</h4>
    <p>You are responsible for compliance with all payment procedures. The Service Provider is not obligated to commence the Installation until this Agreement has been signed by both parties. Payment is due upon completion of the Installation and inspection.</p>

    <h4>Governing Law.</h4>
    <p>This Agreement shall be governed by the law of the province where the Installation is to take place.</p>
  </div>
</div>

<!-- PAGE 4 -->
<div class='page page3'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 4 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'>
      <img class='logo' src='${logoUrl}' alt='Logo' />
    </div>
    <div class='title-block'>
      PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS
      <small>YOUR RIGHTS UNDER THE CONSUMER PROTECTION ACT, 2002</small>
    </div>
    <div class='top-right-box'>
      <div><strong>HD STORE No.</strong> ___________________</div>
      <div><strong>CONTRACT No.</strong> __________________</div>
    </div>
  </div>

  <div class='terms-box' style='background:#fff; border:1px solid #000; padding:10px 12px; font-size:9px; line-height:1.4;'>
    <p>You may cancel this agreement at any time during the period that ends <strong>ten (10) days</strong> after the day You receive a written copy of the agreement. You do not need to give the supplier a reason for canceling during this 10-day period.</p>

    <p>If the supplier does not make delivery within 30 days after the delivery date specified in this agreement, You may cancel this agreement at any time before delivery. You lose the right to cancel if, after the 30-day period has expired, You agree to accept delivery.</p>

    <p>To cancel this agreement, You must give notice of cancellation to the supplier at the address set out in the agreement, by means that allows You to prove the date on which You gave notice.</p>

    <h4>Returns.</h4>
    <p>Special order returns are subject to a 25% restocking charge. Custom made products are non-returnable. A copy of this Proposal and Agreement must be presented to Home Depot at the time of any returns.</p>

    <h4>Mediation.</h4>
    <p>If Your transaction is valued over $10,000.00, You agree before taking legal action to participate in non-binding mediation using a professional mediation service acceptable to You and Home Depot.</p>

    <h4>Entire Agreement and Governing Law.</h4>
    <p>This Agreement constitutes the entire Agreement and supersedes all prior negotiations. Once signed, no changes shall be valid unless made in writing and signed by both parties. This Agreement shall be governed by the law of the province where the Installation is to take place.</p>
  </div>

  <div class='sig-row' style='margin-top:24px;'>
    <div class='sig-block'>
      CUSTOMER SIGNATURE<br><div class='line'></div>
      DATE SIGNED<br><div class='line'></div>
    </div>
    <div class='sig-block'>
      SERVICE PROVIDER SIGNATURE<br><div class='line'></div>
      DATE SIGNED<br><div class='line'></div>
    </div>
  </div>

  <div class='footer' style='position:absolute; bottom:10px; width:95%;'>
    WHITE – HOME DEPOT&nbsp;&nbsp;&nbsp;&nbsp;YELLOW – CUSTOMER ACCEPTANCE
  </div>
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