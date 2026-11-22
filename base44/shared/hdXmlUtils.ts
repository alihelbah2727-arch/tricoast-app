/**
 * Shared Home Depot XML Integration Utilities
 * Used by all HD interface backend functions.
 */

// ─── XML PARSER ─────────────────────────────────────────────────────────────
// Lightweight regex-based XML parser (no external deps needed in Deno)
export function parseXml(xml: string): Record<string, any> {
  const result: Record<string, any> = {};

  // Strip XML declaration and comments
  const clean = xml
    .replace(/<\?xml[^?]*\?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();

  function parseNode(str: string): any {
    str = str.trim();

    // If no tags, return text content
    if (!str.startsWith('<')) return decodeXmlEntities(str);

    const obj: Record<string, any> = {};

    // Match all child elements
    const tagRegex = /<([A-Za-z0-9_:.-]+)([^>]*)>([\s\S]*?)<\/\1>|<([A-Za-z0-9_:.-]+)([^\/]*?)\/>/g;
    let match;
    let hasChildren = false;

    while ((match = tagRegex.exec(str)) !== null) {
      hasChildren = true;
      const tagName = (match[1] || match[4]).split(':').pop()!; // strip namespace prefix
      const inner = match[3] !== undefined ? match[3].trim() : '';
      const attrs = parseAttrs(match[2] || match[5] || '');

      let value: any;
      if (inner === '') {
        value = attrs && Object.keys(attrs).length > 0 ? attrs : '';
      } else if (inner.includes('<')) {
        value = parseNode(inner);
        if (attrs && Object.keys(attrs).length > 0) {
          value = { ...attrs, ...value };
        }
      } else {
        value = decodeXmlEntities(inner);
        if (attrs && Object.keys(attrs).length > 0) {
          value = { _text: value, ...attrs };
        }
      }

      // Handle repeated tags → array
      if (obj[tagName] !== undefined) {
        if (!Array.isArray(obj[tagName])) obj[tagName] = [obj[tagName]];
        obj[tagName].push(value);
      } else {
        obj[tagName] = value;
      }
    }

    return hasChildren ? obj : decodeXmlEntities(str.replace(/<[^>]+>/g, ''));
  }

  function parseAttrs(attrsStr: string): Record<string, string> {
    const attrs: Record<string, string> = {};
    const attrRegex = /([A-Za-z0-9_:.-]+)=["']([^"']*)["']/g;
    let m;
    while ((m = attrRegex.exec(attrsStr)) !== null) {
      attrs[m[1]] = m[2];
    }
    return attrs;
  }

  function decodeXmlEntities(str: string): string {
    return str
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .trim();
  }

  try {
    // Find root element
    const rootMatch = clean.match(/^<([A-Za-z0-9_:.-]+)[^>]*>([\s\S]*)<\/[A-Za-z0-9_:.-]+>$/);
    if (!rootMatch) throw new Error('No root element found');
    const rootTag = rootMatch[1].split(':').pop()!;
    result[rootTag] = parseNode(clean);
    return result;
  } catch (e) {
    throw new Error(`XML parse error: ${(e as Error).message}`);
  }
}

// ─── XML BUILDER ─────────────────────────────────────────────────────────────
export function buildXml(obj: Record<string, any>, rootTag: string, indent = 0): string {
  const pad = '  '.repeat(indent);
  const lines: string[] = [];

  if (indent === 0) {
    lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  }

  for (const [key, val] of Object.entries(obj)) {
    if (val === null || val === undefined) continue;
    if (typeof val === 'object' && !Array.isArray(val)) {
      lines.push(`${pad}<${key}>`);
      lines.push(buildXml(val, key, indent + 1).split('\n').filter(l => !l.startsWith('<?xml')).join('\n'));
      lines.push(`${pad}</${key}>`);
    } else if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'object') {
          lines.push(`${pad}<${key}>`);
          lines.push(buildXml(item, key, indent + 1).split('\n').filter(l => !l.startsWith('<?xml')).join('\n'));
          lines.push(`${pad}</${key}>`);
        } else {
          lines.push(`${pad}<${key}>${encodeXmlEntities(String(item))}</${key}>`);
        }
      }
    } else {
      lines.push(`${pad}<${key}>${encodeXmlEntities(String(val))}</${key}>`);
    }
  }

  return lines.join('\n');
}

function encodeXmlEntities(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ─── AUTH MIDDLEWARE ──────────────────────────────────────────────────────────
export function validateApiKey(req: Request): { ok: boolean; error?: string } {
  const authHeader = req.headers.get('Authorization') || '';
  const apiKey = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader;
  const validKey = Deno.env.get('HD_API_KEY') || Deno.env.get('HD_API_Key') || '';

  if (!validKey) return { ok: false, error: 'Server misconfiguration: API key not set' };
  if (!apiKey || apiKey !== validKey) return { ok: false, error: 'Unauthorized: invalid API key' };
  return { ok: true };
}

// ─── RATE LIMITER (in-memory, per Deno instance) ─────────────────────────────
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 60; // requests per window
const RATE_WINDOW_MS = 60_000; // 1 minute

export function checkRateLimit(ip: string): { ok: boolean; error?: string } {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { ok: true };
  }

  if (entry.count >= RATE_LIMIT) {
    return { ok: false, error: `Rate limit exceeded: ${RATE_LIMIT} requests/minute` };
  }

  entry.count++;
  return { ok: true };
}

// ─── HELPERS ─────────────────────────────────────────────────────────────────
export function getSourceIp(req: Request): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    req.headers.get('x-real-ip') ||
    'unknown';
}

export function getIdempotencyKey(req: Request, fallback: string): string {
  return req.headers.get('Idempotency-Key') ||
    req.headers.get('X-Idempotency-Key') ||
    fallback;
}

export function safeGet(obj: any, ...path: string[]): string {
  let cur = obj;
  for (const key of path) {
    if (cur == null || typeof cur !== 'object') return '';
    cur = cur[key];
  }
  return typeof cur === 'string' ? cur : (cur?._text ?? String(cur ?? ''));
}

// ─── ACKNOWLEDGEMENT XML BUILDERS ────────────────────────────────────────────
export function buildLeadAck(hdLeadId: string, status: 'Success' | 'Failure', message: string, compassLeadId = ''): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<MI_LeadCreateSAM_oa_OB_ACK>
  <Header>
    <InterfaceName>MI_LeadCreateSAM_oa_OB</InterfaceName>
    <AckTimestamp>${new Date().toISOString()}</AckTimestamp>
    <Status>${status}</Status>
  </Header>
  <Body>
    <HDLeadID>${encodeXmlEntities(hdLeadId)}</HDLeadID>
    <CompassLeadID>${encodeXmlEntities(compassLeadId)}</CompassLeadID>
    <Message>${encodeXmlEntities(message)}</Message>
  </Body>
</MI_LeadCreateSAM_oa_OB_ACK>`;
}

export function buildStatusAck(hdLeadId: string, status: 'Success' | 'Failure', message: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<MI_LeadStatusSAM_oa_OB_ACK>
  <Header>
    <InterfaceName>MI_LeadStatusSAM_oa_OB</InterfaceName>
    <AckTimestamp>${new Date().toISOString()}</AckTimestamp>
    <Status>${status}</Status>
  </Header>
  <Body>
    <HDLeadID>${encodeXmlEntities(hdLeadId)}</HDLeadID>
    <Message>${encodeXmlEntities(message)}</Message>
  </Body>
</MI_LeadStatusSAM_oa_OB_ACK>`;
}

export function buildSfiAck(hdOrderId: string, status: 'Success' | 'Failure', message: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<MI_SFIOrderCreateStatus_oa_OB_ACK>
  <Header>
    <InterfaceName>MI_SFIOrderCreateStatus_oa_OB</InterfaceName>
    <AckTimestamp>${new Date().toISOString()}</AckTimestamp>
    <Status>${status}</Status>
  </Header>
  <Body>
    <HDOrderID>${encodeXmlEntities(hdOrderId)}</HDOrderID>
    <Message>${encodeXmlEntities(message)}</Message>
  </Body>
</MI_SFIOrderCreateStatus_oa_OB_ACK>`;
}

export function buildSurveyAck(status: 'Success' | 'Failure', processedCount: number, message: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<MI_SurveyQuestionnaireSAM_oa_OB_ACK>
  <Header>
    <InterfaceName>MI_SurveyQuestionnaireSAM_oa_OB</InterfaceName>
    <AckTimestamp>${new Date().toISOString()}</AckTimestamp>
    <Status>${status}</Status>
  </Header>
  <Body>
    <ProcessedCount>${processedCount}</ProcessedCount>
    <Message>${encodeXmlEntities(message)}</Message>
  </Body>
</MI_SurveyQuestionnaireSAM_oa_OB_ACK>`;
}

export function buildErrorAck(interfaceName: string, errorMessage: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<IntegrationError>
  <Header>
    <InterfaceName>${encodeXmlEntities(interfaceName)}</InterfaceName>
    <AckTimestamp>${new Date().toISOString()}</AckTimestamp>
    <Status>Failure</Status>
  </Header>
  <Body>
    <Message>${encodeXmlEntities(errorMessage)}</Message>
  </Body>
</IntegrationError>`;
}