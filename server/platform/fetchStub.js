// Network guard: replaces globalThis.fetch while a fake Base44 env is active, so
// no test can reach Resend, Vapi, Stripe, DocRaptor, Microsoft Graph, S3, ... Every
// request is recorded (url, method, headers, parsed body) and answered by the
// first matching responder, falling back to per-host defaults below.

const DEFAULT_RESPONDERS = [
  { match: /api\.resend\.com\/emails\/batch/, respond: (req) => ({ json: { data: (req.json || []).map((_, i) => ({ id: `fake-email-${i}` })) } }) },
  { match: /api\.resend\.com\/emails/, respond: () => ({ json: { id: 'fake-email-id' } }) },
  { match: /api\.vapi\.ai\/call/, respond: () => ({ json: { id: 'fake-vapi-call-id', status: 'queued' } }) },
  { match: /api\.vapi\.ai\/assistant/, respond: () => ({ json: { id: 'fake-assistant', model: { messages: [] } } }) },
  { match: /docraptor\.com/, respond: () => ({ body: '%PDF-1.4 fake', headers: { 'content-type': 'application/pdf' } }) },
  { match: /api\.stripe\.com/, respond: () => ({ json: { id: 'fake-stripe-object' } }) },
];

function toMatcher(match) {
  if (typeof match === 'function') return match;
  if (match instanceof RegExp) return (req) => match.test(req.url);
  return (req) => req.url.startsWith(String(match)) || req.url.includes(String(match));
}

async function readBody(body) {
  if (body == null) return { text: undefined, json: undefined };
  let text;
  if (typeof body === 'string') text = body;
  else if (body instanceof URLSearchParams) text = body.toString();
  else if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) text = `<binary ${body.byteLength} bytes>`;
  else if (typeof FormData !== 'undefined' && body instanceof FormData) text = '<form-data>';
  else if (typeof Blob !== 'undefined' && body instanceof Blob) text = `<blob ${body.size} bytes>`;
  else text = String(body);
  let json;
  try { json = JSON.parse(text); } catch { json = undefined; }
  return { text, json };
}

function buildResponse(spec) {
  if (spec instanceof Response) return spec;
  const s = spec || {};
  const status = s.status ?? 200;
  const headers = new Headers(s.headers || {});
  let body = s.body;
  if (s.json !== undefined) {
    body = JSON.stringify(s.json);
    if (!headers.has('content-type')) headers.set('content-type', 'application/json');
  }
  if (body === undefined) {
    body = '{}';
    if (!headers.has('content-type')) headers.set('content-type', 'application/json');
  }
  return new Response(status === 204 ? null : body, { status, headers });
}

export function createFetchStub({ record, responders = [] } = {}) {
  const custom = [...responders].map((r) => ({ test: toMatcher(r.match), respond: r.respond }));
  const defaults = DEFAULT_RESPONDERS.map((r) => ({ test: toMatcher(r.match), respond: r.respond }));
  const calls = [];

  async function fakeFetch(input, init = {}) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const headers = Object.fromEntries(new Headers(init.headers || (input instanceof Request ? input.headers : {})).entries());
    const rawBody = init.body ?? (input instanceof Request && method !== 'GET' ? await input.clone().text() : undefined);
    const { text, json } = await readBody(rawBody);
    const req = { url, method, headers, body: text, json };
    calls.push(req);
    const entry = record({ type: 'fetch', ...req });
    const responder = custom.find((r) => r.test(req)) || defaults.find((r) => r.test(req));
    let spec;
    if (!responder) {
      spec = { json: {} };
      entry.unmatched = true;
    } else {
      spec = typeof responder.respond === 'function' ? await responder.respond(req) : responder.respond;
    }
    if (spec instanceof Error) throw spec;
    if (spec?.throw) throw (spec.throw instanceof Error ? spec.throw : new TypeError(String(spec.throw)));
    const res = buildResponse(spec);
    entry.status = res.status;
    return res;
  }

  fakeFetch.calls = (match) => (match ? calls.filter(toMatcher(match)) : [...calls]);
  /** Add a responder that wins over earlier ones: respond(req) -> { status, json | body, headers } | Response | Error */
  fakeFetch.on = (match, respond) => { custom.unshift({ test: toMatcher(match), respond }); };
  return fakeFetch;
}
