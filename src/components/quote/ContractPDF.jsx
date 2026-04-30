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
  /* Digital Signature Page */
  .sig-page {
    page-break-before: always;
    min-height: 1050px;
    padding: 40px 50px;
    box-sizing: border-box;
    font-family: Arial, Helvetica, sans-serif;
  }
  .sig-page-title {
    text-align: center;
    font-size: 16px;
    font-weight: bold;
    margin-bottom: 6px;
  }
  .sig-page-sub {
    text-align: center;
    font-size: 10px;
    color: #555;
    margin-bottom: 30px;
  }
  .sig-info-table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 30px;
    font-size: 11px;
  }
  .sig-info-table td {
    padding: 6px 10px;
    border: 1px solid #ccc;
  }
  .sig-info-table td:first-child {
    background: #f5f5f5;
    font-weight: bold;
    width: 30%;
  }
  .sig-canvas-section {
    border: 2px solid #333;
    border-radius: 6px;
    padding: 16px;
    margin-bottom: 24px;
  }
  .sig-canvas-label {
    font-size: 11px;
    font-weight: bold;
    margin-bottom: 8px;
    color: #333;
  }
  .sig-canvas-wrapper {
    position: relative;
    border: 1px dashed #999;
    border-radius: 4px;
    background: #fafafa;
  }
  canvas#sigCanvas {
    display: block;
    cursor: crosshair;
    width: 100%;
    height: 160px;
  }
  .sig-canvas-hint {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    font-size: 13px;
    color: #bbb;
    pointer-events: none;
  }
  .sig-btns {
    display: flex;
    gap: 10px;
    margin-top: 10px;
  }
  .sig-btn {
    padding: 6px 16px;
    border: none;
    border-radius: 4px;
    font-size: 11px;
    cursor: pointer;
    font-family: Arial, sans-serif;
  }
  .sig-btn-clear { background: #eee; color: #333; }
  .sig-btn-accept { background: #1B2A4A; color: white; }
  .sig-accepted-box {
    display: none;
    border: 2px solid #16a34a;
    border-radius: 6px;
    padding: 12px 16px;
    margin-bottom: 24px;
    background: #f0fdf4;
    font-size: 11px;
    color: #166534;
  }
  .sig-accepted-box img {
    max-height: 80px;
    border: 1px solid #ccc;
    border-radius: 4px;
    margin-top: 8px;
    background: white;
  }
  .sig-date-field {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 24px;
    font-size: 11px;
  }
  .sig-date-field input {
    border: 1px solid #999;
    border-radius: 4px;
    padding: 4px 8px;
    font-size: 11px;
    font-family: Arial;
  }
  .sig-agree-text {
    font-size: 10px;
    color: #555;
    line-height: 1.5;
    border-top: 1px solid #ddd;
    padding-top: 16px;
  }
  @media print {
    .sig-btns, #sigCanvas, .sig-canvas-hint, .sig-canvas-wrapper { display: none !important; }
    .sig-page { page-break-before: always; }
    @page { margin: 0.4in; size: letter; }
  }
</style>
</head>
<body>

<!-- PAGE 1 -->
<div class='page page1'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 1 OF 5</div>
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
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 2 OF 5</div>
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
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 3 OF 5</div>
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
    <p>"You" means the customer set forth on this Proposal and Agreement for Installation and any attached or incorporated documents (collectively, the "Agreement"). You authorize Home Depot or its agents: (1) to arrange for an independent contractor, licenced where required by law (the "Service Provider") to provide the installation of goods and services specified in this Agreement (the "Installation"); (2) to inspect the Installation; and (3) to pay the balance due, if any, to the Service Provider when the Installation is complete, from monies paid by You to Home Depot.</p>

    <h4>Installation Information.</h4>
    <p>You acknowledge that Home Depot will not install the goods listed in this Agreement, but will arrange for the Installation to be performed by the Service Provider. The Installation is limited to the description of work in this Agreement. It does not include any changes to Your electrical, gas, or plumbing systems unless specifically noted. Home Depot does not provide, or arrange for, any architectural or engineering services, nor provide or arrange for structural changes to any dwelling. You understand that the expected delivery date in this Agreement is an approximate date and is subject to change. Home Depot and the Service Provider are not responsible for any delays in the Installation caused by unavailability of materials, manufacturer's delay, the funding of any home improvement loans, changes or alterations in the work requested by You or required by applicable law, or resulting from incorrect information or measurements supplied by You. Your failure to do those things required of You under this Agreement, Your acts of negligence, acts of God, weather, fire, strikes, war, governmental regulations or any causes beyond the control of Home Depot or the Service Provider. If You have claims against Home Depot or Service Provider for problems or defects arising out of this Agreement or the Installation, You agree to give Home Depot written notice within ten (10) days of their first occurrence or Your first being aware of such problem or defect.</p>

    <h4>Responsibilities of Service Provider.</h4>
    <p>The Service Provider will complete the Installation in a workmanlike manner and in accordance with all applicable laws, codes and ordinances. However, the Service Provider is under no obligation to begin or complete the Installation if it cannot be performed in accordance with applicable laws, codes or ordinances. The Service Provider may, at Your request, perform additional work to comply with applicable laws, codes and ordinances, subject to Your and Home Depot's prior written approval and for an additional fee to be paid to Home Depot. You agree that Home Depot has no responsibility for any injuries or damages caused to You, directly or indirectly by the Service Provider or the Installation. The manufacturer of the goods is responsible for problems with the goods themselves. The Service Provider's responsibility is limited to the Installation warranty described below (see "Warranty" section). Home Depot will help You with any claims You may have against the Service Provider.</p>

    <h4>Your Responsibilities.</h4>
    <p>You agree to pay Home Depot for the Installation according to the terms of the order. (If a credit transaction, payments will be automatically charged to Your account consistent with Your province's law.) If Your property is subject to any covenants and/or other restrictions that may affect the Installation, You agree to let Home Depot know about them before the Installation. You agree to give the Service Provider access to work areas during working hours and to make drinking water and sanitary facilities available to the Service Provider or pay the rental costs. You agree to provide power to, and, as applicable, climate control in, work areas. You agree not to allow unattended minors or any persons under eighteen years of age on Your property or in or near work areas while the Service Provider is present. Pets must be kept under control and away from work areas. Permits posted by the Service Provider must be displayed at all times. You agree not to ask Home Depot or the Service Provider to perform work without a permit, if one is required. You agree that if You or anyone You control interferes with or delays the Installation, You may be subject to storage fees or other resulting charges. You agree any claims against Home Depot or the Service Provider for problems or defects regarding the Installation must be made to Home Depot in writing within ten (10) days of the date You first became aware of them. You agree not to assign or transfer this Agreement. You assume the risk and the full liability of assisting Home Depot or the Service Provider with any work You performed in connection with the delivery of materials or with the Installation.</p>

    <h4>Construction or Mechanic's Liens.</h4>
    <p>If You make all payments as required under this Agreement, no lien or other security interest will be placed against Your property by Home Depot. If a security interest is placed on Your property by another party, it creates a mortgage, lien or other claim against Your property to secure payment and may cause a loss of Your property if You fail to pay. In such a case, You may want to consult a lawyer about Your rights to discharge any security interest.</p>

    <h4>Changes.</h4>
    <p>Any changes to the Installation's original scope will require You, Home Depot and the Service Provider to first sign a Change Order that will become part of this Agreement. Any Change Order must: (i) be clear in its scope; (ii) specify any additional payment(s) You will have to make; and (iii) specify any change in the anticipated finish date. Hidden conditions that could not have been reasonably determined at time of inspection at Your property, or conditions differing from what You represented, may entitle Home Depot to discontinue the Installation without further obligation to You or ask for a Change Order. If You decide not to make any requested changes, You or Home Depot may terminate this Agreement as set forth below.</p>

    <h4>Warranty and Handling.</h4>
    <p>Home Depot warrants the workmanship of the Installation for one year from its completion date. Home Depot will repair, at no charge to You, any defects due to faulty workmanship appearing during the one year period. Home Depot's warranty does not cover damage caused by improper use, improper cleaning, abuse or neglect. Products and materials are covered exclusively by the manufacturer's warranty, if any. Home Depot will help You with warranty claims against manufacturers. These are the only warranties provided by Home Depot and the Service Provider. Any others, either expressly stated or implied, are not valid.</p>

    <h4>Payment.</h4>
    <p>You are responsible for compliance with all of Home Depot's payment procedures. If paying on Home Depot Consumer Card, Your available credit may be reviewed 72 hours prior to the Installation. If Your available credit is insufficient at that time, You will be called prior to the Installation starting, to establish alternative payment procedures. The Service Provider is not obligated to commence the Installation until this Agreement has been signed by both parties. It is Your obligation to provide payment to Home Depot upon completion of the Installation and inspection.</p>

    <h4>Costs and Expenses.</h4>
    <p>If Home Depot incurs any costs or expenses to enforce any of its rights under this Agreement or to collect any amounts due, You agree to reimburse Home Depot for all such costs and expenses, including legal fees on a substantial indemnity basis.</p>

    <h4>Taxes.</h4>
    <p>The Harmonized Sales / Goods and Services tax rate charged herein is based on information You provided to Home Depot. Should such information change, You shall reimburse Home Depot for any additional taxes due to the appropriate governmental authority due to the aforementioned change.</p>
  </div>
</div>

<!-- PAGE 4 -->
<div class='page page3'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 4 OF 5</div>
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

    <p>If the supplier does not make delivery within 30 days after the delivery date specified in this agreement or if the supplier does not begin performance on his, her or its obligations within 30 days after the commencement specified in this agreement, You may cancel this agreement at any time before delivery or commencement of performance. You lose the right to cancel if, after the 30-day period has expired, You agree to accept delivery or authorize commencement of performance.</p>

    <p>If the delivery date or commencement date is not specified in this agreement and the supplier does not deliver or commence performance within 30 days after the date this agreement is entered into, You may cancel this agreement at any time before delivery or commencement of performance. You lose the right to cancel if, after the 30-day period has expired, You agree to accept delivery or authorize commencement of performance.</p>

    <p>In addition, there are other grounds that allow You to cancel this agreement. You may also have other rights, duties and remedies at law. For more information, You may contact the Ministry of Consumer and Business Services.</p>

    <p>To cancel this agreement, You must give notice of cancellation to the supplier, at the address set out in the agreement, by means that allows You to prove the date on which You gave notice. If no address is set out in the agreement, use any address of the supplier that is on record with the Government of Ontario or the Government of Canada or is known to You.</p>

    <p>However, if You cancel this agreement after having solicited the goods or services from the supplier and having requested that delivery be made or performance be commenced within ten (10) days after the date this agreement is entered into, the supplier is entitled to reasonable compensation for the goods and services that You received before the earlier of the 11th day after the date this agreement was entered into and the date on which You gave notice of cancellation, except goods that can be repossessed by or returned to the supplier.</p>

    <p>If the supplier requests in writing repossession of any goods that came into Your possession under the agreement, You must return the goods to the supplier's address, or allow one of the following persons to repossess the goods at Your address: the supplier, or a person designated in writing by the supplier.</p>

    <p>If You cancel this agreement, You must take reasonable care of any goods that came into Your possession under the agreement until one of the following happens: (i) the supplier repossesses the goods; (ii) the supplier has been given a reasonable opportunity to repossess the goods and twenty-one (21) days have passed since the agreement was cancelled; (iii) You return the goods; or (iv) the supplier directs You in writing to destroy the goods and You do so in accordance with the supplier's instructions.</p>

    <h4>Returns.</h4>
    <p>Special order returns are subject to a 25% restocking charge. Custom made products such as cabinetry, countertops, flooring, roofing, windows, doors and window treatments are non-returnable and their purchase price cannot be refunded. A copy of this Proposal and Agreement must be presented to Home Depot at the time of any and all returns.</p>

    <h4>Mediation.</h4>
    <p>If Your transaction is valued over 10,000.00, You agree before taking legal action to participate in non-binding mediation using a professional mediation service acceptable to You and Home Depot. Mediation should take about half a day. Home Depot will pay for the service.</p>

    <h4>Entire Agreement and Governing Law.</h4>
    <p>This Agreement constitutes the entire Agreement for the purchase of the goods and services listed and it supersedes all prior negotiations or representations. Once You and Home Depot have signed the Agreement, no changes or modifications of any term and/or condition contained herein or on Customer's purchase order shall be valid or binding on either party unless made separately in writing on a second Agreement, dated and signed by an authorized representative of each party, and attached hereto.</p>

    <p>This Agreement shall be governed by the law of the province where the Installation is to take place.</p>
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

<!-- PAGE 5: Digital Signature -->
<div class='sig-page'>
  <div style='text-align:center; margin-bottom:20px;'>
    <img src='${logoUrl}' alt='Logo' style='height:50px;'/>
  </div>
  <div class='sig-page-title'>CUSTOMER SIGNATURE PAGE</div>
  <div class='sig-page-sub'>Please sign below to confirm your acceptance of the Proposal and Agreement for Interior Renovations</div>

  <table class='sig-info-table'>
    <tr><td>Customer Name</td><td>${quote.customer_name || ''}</td></tr>
    <tr><td>Installation Address</td><td>${quote.customer_address || ''}</td></tr>
    <tr><td>Quote / Contract No.</td><td>${quote.quote_number || ''}</td></tr>
    <tr><td>Renovation Type</td><td>${quote.renovation_type || ''}</td></tr>
    <tr><td>Total Amount</td><td>${formatCurrency(total)}</td></tr>
  </table>

  <div class='sig-canvas-section'>
    <div class='sig-canvas-label'>CUSTOMER SIGNATURE</div>
    <div class='sig-canvas-wrapper' id='canvasWrapper'>
      <canvas id='sigCanvas' width='750' height='160'></canvas>
      <div class='sig-canvas-hint' id='canvasHint'>Sign here with your mouse or finger</div>
    </div>
    <div class='sig-btns'>
      <button class='sig-btn sig-btn-clear' onclick='clearSig()'>Clear</button>
      <button class='sig-btn sig-btn-accept' onclick='acceptSig()'>Accept Signature</button>
    </div>
  </div>

  <div class='sig-accepted-box' id='acceptedBox'>
    <strong>✓ Signature Accepted</strong><br/>
    <img id='sigPreview' src='' alt='Signature'/>
  </div>

  <div class='sig-date-field'>
    <label style='font-weight:bold;'>Date Signed:</label>
    <input type='date' id='sigDate' value='${new Date().toISOString().slice(0,10)}'/>
  </div>

  <div class='sig-agree-text'>
    By signing above, I confirm that I have read, understood, and agree to all terms and conditions set out in this Proposal and Agreement for Interior Renovations, including the payment schedule and scope of work described herein.
  </div>

  <div style='margin-top:24px; text-align:center;'>
    <button id='sendContractBtn' class='sig-btn sig-btn-accept' onclick='sendSignedContract()' style='display:none; padding:10px 28px; font-size:13px;'>
      ✓ Submit Signed Contract
    </button>
  </div>
</div>

<script>
  (function() {
    var canvas = document.getElementById('sigCanvas');
    var ctx = canvas ? canvas.getContext('2d') : null;
    var drawing = false;
    var hasSig = false;

    function getPos(e, canvas) {
      var rect = canvas.getBoundingClientRect();
      var scaleX = canvas.width / rect.width;
      var scaleY = canvas.height / rect.height;
      if (e.touches) {
        return {
          x: (e.touches[0].clientX - rect.left) * scaleX,
          y: (e.touches[0].clientY - rect.top) * scaleY
        };
      }
      return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
      };
    }

    if (canvas && ctx) {
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      function startDraw(e) {
        e.preventDefault();
        drawing = true;
        var pos = getPos(e, canvas);
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y);
        document.getElementById('canvasHint').style.display = 'none';
      }
      function draw(e) {
        if (!drawing) return;
        e.preventDefault();
        var pos = getPos(e, canvas);
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
        hasSig = true;
      }
      function stopDraw(e) { drawing = false; }

      canvas.addEventListener('mousedown', startDraw);
      canvas.addEventListener('mousemove', draw);
      canvas.addEventListener('mouseup', stopDraw);
      canvas.addEventListener('mouseleave', stopDraw);
      canvas.addEventListener('touchstart', startDraw, { passive: false });
      canvas.addEventListener('touchmove', draw, { passive: false });
      canvas.addEventListener('touchend', stopDraw);
    }

    window.clearSig = function() {
      if (!canvas || !ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      hasSig = false;
      document.getElementById('canvasHint').style.display = '';
      document.getElementById('acceptedBox').style.display = 'none';
    };

    window.acceptSig = function() {
      if (!hasSig) { alert('Please draw your signature first.'); return; }
      var dataUrl = canvas.toDataURL('image/png');
      var box = document.getElementById('acceptedBox');
      document.getElementById('sigPreview').src = dataUrl;
      box.style.display = 'block';
      document.querySelector('.sig-canvas-section').style.display = 'none';
      document.getElementById('sendContractBtn').style.display = 'inline-block';
    };

    window.sendSignedContract = function() {
      var dataUrl = document.getElementById('sigPreview').src;
      var dateSigned = document.getElementById('sigDate').value;
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage({ type: 'SIGNATURE_READY', signatureDataUrl: dataUrl, dateSigned: dateSigned }, '*');
        window.close();
      } else {
        alert('Could not send signature back. Please keep the original window open.');
      }
    };
  })();
</script>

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