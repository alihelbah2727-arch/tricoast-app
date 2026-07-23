/**
 * POST /api/v1/home-depot/sfi/status
 * Interface: MI_SFIOrderCreateStatus_oa_OB (Inbound)
 *
 * Receives XML SFI Order status updates from Home Depot.
 * Matches MaterialOrder records, updates THD Order Number, status, and timestamps.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import {
  parseXml, validateApiKey, checkRateLimit, getSourceIp, getIdempotencyKey,
  safeGet, buildSfiAck, buildErrorAck
} from '../../shared/hdXmlUtils.ts';

const INTERFACE = 'MI_SFIOrderCreateStatus_oa_OB';

const SFI_STATUS_MAP: Record<string, string> = {
  'CREATED': 'Created',
  'CONFIRMED': 'Confirmed',
  'INPROGRESS': 'In Progress',
  'IN_PROGRESS': 'In Progress',
  'SHIPPED': 'Shipped',
  'DELIVERED': 'Delivered',
  'COMPLETED': 'Completed',
  'CANCELLED': 'Cancelled',
  'CANCELED': 'Cancelled',
  'FAILED': 'Failed',
  'ON_HOLD': 'On Hold',
};

Deno.serve(async (req) => {
  const startMs = Date.now();
  const base44 = createClientFromRequest(req);
  const sourceIp = getSourceIp(req);
  let logId: string | null = null;
  let rawXml = '';

  if (req.method !== 'POST') {
    return new Response(buildErrorAck(INTERFACE, 'Method not allowed'), {
      status: 405, headers: { 'Content-Type': 'application/xml' }
    });
  }

  const auth = validateApiKey(req);
  if (!auth.ok) {
    return new Response(buildErrorAck(INTERFACE, auth.error!), {
      status: 401, headers: { 'Content-Type': 'application/xml' }
    });
  }

  const rateCheck = checkRateLimit(sourceIp);
  if (!rateCheck.ok) {
    return new Response(buildErrorAck(INTERFACE, rateCheck.error!), {
      status: 429, headers: { 'Content-Type': 'application/xml' }
    });
  }

  try {
    rawXml = await req.text();
    if (!rawXml?.trim()) throw new Error('Empty request body');

    let parsed: any;
    try {
      parsed = parseXml(rawXml);
    } catch (e) {
      return new Response(buildErrorAck(INTERFACE, `Invalid XML: ${(e as Error).message}`), {
        status: 400, headers: { 'Content-Type': 'application/xml' }
      });
    }

    // Navigate payload
    const root = parsed['MI_SFIOrderCreateStatus_oa_OB'] || parsed['SFIOrderStatus'] || parsed;
    const header = root['Header'] || root['header'] || {};
    const body = root['Body'] || root['body'] || root;
    const orderData = body['SFIOrder'] || body['Order'] || body;

    const hdOrderId = safeGet(orderData, 'HDOrderID') || safeGet(orderData, 'OrderID') || safeGet(header, 'OrderID');
    const thdOrderNumber = safeGet(orderData, 'THDOrderNumber') || safeGet(orderData, 'OrderNumber');
    const compassOrderId = safeGet(orderData, 'CompassOrderID') || safeGet(orderData, 'ExternalOrderID');
    const rawStatus = safeGet(orderData, 'Status') || safeGet(orderData, 'OrderStatus');
    const statusTimestamp = safeGet(orderData, 'StatusDate') || safeGet(orderData, 'Timestamp') || new Date().toISOString();
    const errorCode = safeGet(orderData, 'ErrorCode');
    const errorMessage = safeGet(orderData, 'ErrorMessage');
    const hdLeadId = safeGet(orderData, 'HDLeadID') || safeGet(header, 'LeadID');

    const idempotencyKey = getIdempotencyKey(req, `${hdOrderId}-${rawStatus}-${statusTimestamp}`);

    // Initial log
    const logEntry = await base44.asServiceRole.entities.HDIntegrationLog.create({
      interface_name: INTERFACE,
      direction: 'Inbound',
      processing_status: 'Received',
      raw_xml: rawXml.substring(0, 16000),
      parsed_json: JSON.stringify(parsed).substring(0, 8000),
      source_ip: sourceIp,
      hd_lead_id: hdLeadId,
      idempotency_key: idempotencyKey,
    });
    logId = logEntry.id;

    // Validate
    if (!hdOrderId && !compassOrderId) {
      const err = 'Missing HDOrderID or CompassOrderID';
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Failed', http_status: 400, error_message: err,
        duration_ms: Date.now() - startMs,
      });
      return new Response(buildSfiAck(hdOrderId || '', 'Failure', err), {
        status: 400, headers: { 'Content-Type': 'application/xml' }
      });
    }

    if (!rawStatus) {
      const err = 'Missing Status field';
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Failed', http_status: 400, error_message: err,
        duration_ms: Date.now() - startMs,
      });
      return new Response(buildSfiAck(hdOrderId || '', 'Failure', err), {
        status: 400, headers: { 'Content-Type': 'application/xml' }
      });
    }

    await base44.asServiceRole.entities.HDIntegrationLog.update(logId, { processing_status: 'Validated' });

    // Idempotency check
    const dupeLogs = await base44.asServiceRole.entities.HDIntegrationLog.filter({
      idempotency_key: idempotencyKey, processing_status: 'Processed',
    });
    if (dupeLogs.some((l: any) => l.id !== logId)) {
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Duplicate', http_status: 200, duration_ms: Date.now() - startMs,
      });
      return new Response(buildSfiAck(hdOrderId || '', 'Success', 'Duplicate — already processed'), {
        status: 200, headers: { 'Content-Type': 'application/xml' }
      });
    }

    // Find MaterialOrder — try by compassOrderId first, then by hd_lead connection
    let order: any = null;
    if (compassOrderId) {
      const orders = await base44.asServiceRole.entities.MaterialOrder.filter({ id: compassOrderId }).catch(() => []);
      if (orders.length > 0) order = orders[0];
    }

    const mappedStatus = SFI_STATUS_MAP[rawStatus.trim().toUpperCase()] || rawStatus.trim();
    const updatePayload: Record<string, any> = {};

    if (thdOrderNumber) updatePayload['thd_order_number'] = thdOrderNumber;
    if (mappedStatus) updatePayload['status'] = mappedStatus;
    if (statusTimestamp) updatePayload['status_updated_at'] = statusTimestamp;
    if (errorCode) updatePayload['error_code'] = errorCode;
    if (errorMessage) updatePayload['error_details'] = errorMessage;

    if (order) {
      await base44.asServiceRole.entities.MaterialOrder.update(order.id, updatePayload);
      console.log(`[${INTERFACE}] Order ${order.id} → status: ${mappedStatus}, THD#: ${thdOrderNumber}`);
    } else {
      // Log but still acknowledge — HD should not retry indefinitely for missing orders
      console.warn(`[${INTERFACE}] Order not found: hdOrderId=${hdOrderId}, compassId=${compassOrderId}. Storing update in log only.`);
    }

    await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
      processing_status: 'Processed', http_status: 200,
      internal_lead_id: order?.id || '',
      duration_ms: Date.now() - startMs,
      ...(order ? {} : { error_message: `Order not found (hdOrderId: ${hdOrderId}) — status logged only` }),
    });

    return new Response(buildSfiAck(hdOrderId || '', 'Success', `SFI status processed: ${mappedStatus}`), {
      status: 200, headers: { 'Content-Type': 'application/xml' }
    });

  } catch (error: any) {
    console.error(`[${INTERFACE}] Unhandled error:`, error);
    if (logId) {
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Failed', http_status: 500,
        error_message: error.message, duration_ms: Date.now() - startMs,
      }).catch(() => {});
    }
    return new Response(buildErrorAck(INTERFACE, error.message), {
      status: 500, headers: { 'Content-Type': 'application/xml' }
    });
  }
});