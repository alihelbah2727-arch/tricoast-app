/**
 * MI_SFIOrderCreate_oa_IB — Outbound SFI Order stub
 * Interface: MI_SFIOrderCreate_oa_IB (Outbound)
 *
 * STUB — Endpoint URL not yet received from Home Depot.
 *
 * When invoked, this function will:
 *  1. Load the HDIntegrationConfig for MI_SFIOrderCreate_oa_IB
 *  2. Build the XML payload from a Compass OS SFI/MaterialOrder
 *  3. POST the XML to the configured HD endpoint
 *  4. Log the request/response
 *  5. Retry on failure up to max_retries
 *
 * Call this function with: { order_id: string }
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildXml, buildErrorAck, safeGet } from '../../shared/hdXmlUtils.ts';

const INTERFACE = 'MI_SFIOrderCreate_oa_IB';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const startMs = Date.now();
  let logId: string | null = null;

  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const body = await req.json();
    const orderId: string = body?.order_id;
    if (!orderId) {
      return Response.json({ error: 'Missing order_id' }, { status: 400 });
    }

    // ── LOAD CONFIGURATION ───────────────────────────────────────────────────
    const configs = await base44.asServiceRole.entities.HDIntegrationConfig.filter({
      interface_name: INTERFACE,
    });
    const config = configs[0];

    if (!config || !config.is_active) {
      console.warn(`[${INTERFACE}] Not active or not configured — order ${orderId} queued for later`);
      const logEntry = await base44.asServiceRole.entities.HDIntegrationLog.create({
        interface_name: INTERFACE,
        direction: 'Outbound',
        processing_status: 'Queued',
        source_ip: 'internal',
        error_message: config ? 'Interface not active — endpoint not configured yet' : 'No config found — HD endpoint URL required',
        parsed_json: JSON.stringify({ order_id: orderId }),
      });

      return Response.json({
        status: 'queued',
        message: 'SFI outbound interface is not yet active. Configure the HD endpoint URL in HDIntegrationConfig to enable.',
        log_id: logEntry.id,
      });
    }

    // ── LOAD ORDER ───────────────────────────────────────────────────────────
    const orders = await base44.asServiceRole.entities.MaterialOrder.filter({ id: orderId });
    if (orders.length === 0) {
      return Response.json({ error: `Order not found: ${orderId}` }, { status: 404 });
    }
    const order = orders[0];

    // Load line items
    const lineItems = await base44.asServiceRole.entities.MaterialLineItem.filter({ material_order_id: orderId });

    // Load associated quote for lead/customer info
    let quote: any = null;
    if (order.quote_id) {
      const quotes = await base44.asServiceRole.entities.Quote.filter({ id: order.quote_id }).catch(() => []);
      quote = quotes[0] || null;
    }

    // ── BUILD XML PAYLOAD ────────────────────────────────────────────────────
    const xmlPayload = buildSfiOrderXml(order, lineItems, quote);

    // ── INITIAL LOG ──────────────────────────────────────────────────────────
    const logEntry = await base44.asServiceRole.entities.HDIntegrationLog.create({
      interface_name: INTERFACE,
      direction: 'Outbound',
      processing_status: 'Queued',
      raw_xml: xmlPayload.substring(0, 16000),
      parsed_json: JSON.stringify({ order_id: orderId, quote_id: order.quote_id }),
      source_ip: 'internal',
    });
    logId = logEntry.id;

    // ── SEND WITH RETRY ──────────────────────────────────────────────────────
    const maxRetries = config.max_retries || 3;
    const retryDelaySec = config.retry_delay_seconds || 30;
    const timeoutMs = (config.timeout_seconds || 30) * 1000;

    let lastError = '';
    let retryCount = 0;
    let responseXml = '';
    let httpStatus = 0;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (attempt > 0) {
        retryCount = attempt;
        console.log(`[${INTERFACE}] Retry ${attempt}/${maxRetries} for order ${orderId}`);
        await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
          processing_status: 'Retrying', retry_count: attempt,
        });
        await new Promise(r => setTimeout(r, retryDelaySec * 1000));
      }

      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);

        const response = await fetch(config.endpoint_url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/xml',
            'Authorization': `Bearer ${Deno.env.get('HD_API_Key') || ''}`,
            'X-Interface-Name': INTERFACE,
          },
          body: xmlPayload,
          signal: controller.signal,
        });

        clearTimeout(timeout);
        httpStatus = response.status;
        responseXml = await response.text();

        if (response.ok) {
          await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
            processing_status: 'Processed', http_status: httpStatus,
            parsed_json: JSON.stringify({ order_id: orderId, response: responseXml.substring(0, 2000) }),
            retry_count: retryCount, duration_ms: Date.now() - startMs,
          });
          console.log(`[${INTERFACE}] Order ${orderId} sent successfully in ${Date.now() - startMs}ms`);
          return Response.json({ status: 'success', http_status: httpStatus, log_id: logId });
        }

        lastError = `HTTP ${httpStatus}: ${responseXml.substring(0, 500)}`;
        console.error(`[${INTERFACE}] Attempt ${attempt + 1} failed: ${lastError}`);

      } catch (fetchErr: any) {
        lastError = fetchErr.message;
        console.error(`[${INTERFACE}] Fetch error on attempt ${attempt + 1}:`, fetchErr);
      }
    }

    // All retries exhausted
    await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
      processing_status: 'Failed', http_status: httpStatus || 0,
      error_message: lastError, retry_count: retryCount, duration_ms: Date.now() - startMs,
    });

    return Response.json({
      status: 'failed',
      error: lastError,
      retries: retryCount,
      log_id: logId,
    }, { status: 502 });

  } catch (error: any) {
    console.error(`[${INTERFACE}] Unhandled error:`, error);
    if (logId) {
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Failed', http_status: 500,
        error_message: error.message, duration_ms: Date.now() - startMs,
      }).catch(() => {});
    }
    return Response.json({ error: error.message }, { status: 500 });
  }
});

function buildSfiOrderXml(order: any, lineItems: any[], quote: any): string {
  const lines = lineItems.map((item: any) => ({
    LineItemID: item.id,
    SKU: item.sku || '',
    Material: item.material || '',
    Quantity: item.quantity || 1,
    UnitPrice: item.unit_price || 0,
    Description: item.description || '',
    Vendor: item.vendor_name || '',
  }));

  return `<?xml version="1.0" encoding="UTF-8"?>
<MI_SFIOrderCreate_oa_IB>
  <Header>
    <InterfaceName>MI_SFIOrderCreate_oa_IB</InterfaceName>
    <Timestamp>${new Date().toISOString()}</Timestamp>
    <Environment>${Deno.env.get('HD_ENVIRONMENT') || 'Sandbox'}</Environment>
  </Header>
  <Body>
    <SFIOrder>
      <CompassOrderID>${order.id}</CompassOrderID>
      <HDLeadID>${quote?.booking_id || ''}</HDLeadID>
      <QuoteNumber>${quote?.quote_number || ''}</QuoteNumber>
      <CustomerName>${quote?.customer_name || ''}</CustomerName>
      <CustomerAddress>${quote?.customer_address || ''}</CustomerAddress>
      <StoreNumber>${quote?.store_number || ''}</StoreNumber>
      <OrderDate>${order.created_date || new Date().toISOString()}</OrderDate>
      <LineItems>
        ${lines.map(l => `<LineItem>
          <LineItemID>${l.LineItemID}</LineItemID>
          <SKU>${l.SKU}</SKU>
          <Material>${l.Material}</Material>
          <Quantity>${l.Quantity}</Quantity>
          <UnitPrice>${l.UnitPrice}</UnitPrice>
          <Description>${l.Description}</Description>
          <Vendor>${l.Vendor}</Vendor>
        </LineItem>`).join('\n        ')}
      </LineItems>
    </SFIOrder>
  </Body>
</MI_SFIOrderCreate_oa_IB>`;
}