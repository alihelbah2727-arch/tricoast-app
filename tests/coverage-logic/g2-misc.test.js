/**
 * Coverage: base44/shared/pdfEmail.ts, publishedVersion.ts, whatsNewSync.ts, dataIntegrity.ts,
 * userSignature.ts, retryWithBackoff.ts.
 * Findings: S20 (no-op escape helpers) — confirmed at pdfEmail.ts:5-7 too: escapeHtml
 * returns its input unchanged.
 * CURRENT BEHAVIOUR pending owner decision: userSignature.ts captions every user's uploaded
 * "signature image" as "FinanceIt — Financing program QR" (alt text and label), whatever
 * the picture actually is.
 * CURRENT BEHAVIOUR: dataIntegrity.readEntityComplete documents "complete:false if
 * rate-limited before the end" but in fact throws after 5 attempts; complete is only
 * false when the entity does not exist.
 *
 * Plain English: helpers used by the PDF / email senders, the "What's New" feed, the
 * data-integrity investigation and the rate-limit retry wrapper. Each test feeds a concrete
 * input (an email body, a 429 error with "Retry after 3 seconds", a stored signature) and
 * checks the exact output.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createFakeBase44, activate, deactivate } from '../harness/index.js';
import { escapeHtml, toBase64, htmlToPdfBase64, fetchFileAsBase64 } from '../../base44/shared/pdfEmail.ts';
import { PUBLISHED_HOSTS, fetchPublishedBuild, isPublishedHost } from '../../base44/shared/publishedVersion.ts';
import { summaryFromMessage, syncWhatsNewFromUpdateLogs } from '../../base44/shared/whatsNewSync.ts';
import * as di from '../../base44/shared/dataIntegrity.ts';
import { buildPublicQuoteUrl, getUserSignatureHtml, PUBLIC_APP_BASE } from '../../base44/shared/userSignature.ts';
import { retryWithBackoff } from '../../base44/shared/retryWithBackoff.ts';

let env;
function setup(opts = {}) { env = createFakeBase44(opts); activate(env); return env; }
afterEach(() => { deactivate(); vi.useRealTimers(); });

describe('pdfEmail', () => {
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S20 (pdfEmail.ts:6): escapeHtml must escape <, > and &', () => {
    expect(escapeHtml('<b>A & B</b>')).toBe('&lt;b&gt;A &amp; B&lt;/b&gt;');
  });
  it('pins today (S20): escapeHtml is a no-op', () => {
    expect(escapeHtml('<script>x</script> & y')).toBe('<script>x</script> & y');
    expect(escapeHtml(undefined)).toBe('');
  });

  it('toBase64 matches Node for small and >8 KB (chunked) inputs', () => {
    expect(toBase64(new Uint8Array([]))).toBe('');
    expect(toBase64(new TextEncoder().encode('Tri Coast'))).toBe('VHJpIENvYXN0');
    const big = new Uint8Array(20000).map((_, i) => i % 256);
    expect(toBase64(big)).toBe(Buffer.from(big).toString('base64'));
  });

  it('htmlToPdfBase64 posts to DocRaptor with the key and returns base64 PDF bytes', async () => {
    setup({ secrets: { DOCRAPTOR_API_KEY: 'dr-key' } });
    expect(await htmlToPdfBase64('<p>Hi</p>')).toBe(Buffer.from('%PDF-1.4 fake').toString('base64'));
    const [call] = env.fetch.calls(/docraptor/);
    expect(call.json).toEqual({ user_credentials: 'dr-key', doc: { document_content: '<p>Hi</p>', type: 'pdf', test: false, prince_options: { media: 'print' } } });
  });

  it('htmlToPdfBase64 throws the DocRaptor error text', async () => {
    setup({ fetch: [{ match: /docraptor/, respond: () => ({ status: 401, body: 'bad key' }) }] });
    await expect(htmlToPdfBase64('x')).rejects.toThrow('DocRaptor error: bad key');
  });

  it('fetchFileAsBase64: bytes on 200, null on 404 or a network error', async () => {
    setup({ fetch: [
      { match: /ok\.test/, respond: () => ({ body: 'abc', headers: { 'content-type': 'application/octet-stream' } }) },
      { match: /missing\.test/, respond: () => ({ status: 404, body: '' }) },
      { match: /down\.test/, respond: () => new Error('ECONNREFUSED') },
    ] });
    expect(await fetchFileAsBase64('https://ok.test/f')).toBe('YWJj');
    expect(await fetchFileAsBase64('https://missing.test/f')).toBeNull();
    expect(await fetchFileAsBase64('https://down.test/f')).toBeNull();
  });
});

describe('publishedVersion', () => {
  it('isPublishedHost is case-insensitive and exact', () => {
    expect(PUBLISHED_HOSTS).toEqual(['tricoast-os.base44.app', 'tricoast-os.com', 'www.tricoast-os.com']);
    expect(isPublishedHost('TriCoast-OS.com')).toBe(true);
    expect(isPublishedHost('preview--tricoast-os.base44.app')).toBe(false);
    expect(isPublishedHost(null)).toBe(false);
  });

  it('reads the build hash from the first origin that serves it', async () => {
    setup({ fetch: [
      { match: 'https://tricoast-os.base44.app/', respond: () => ({ status: 503, body: '' }) },
      { match: 'https://tricoast-os.com/', respond: () => ({ body: '<script type="module" src="/assets/index-AbC_12-x.js"></script>', headers: { 'content-type': 'text/html' } }) },
    ] });
    expect(await fetchPublishedBuild()).toEqual({ version: 'index-AbC_12-x', origin: 'https://tricoast-os.com' });
    expect(env.fetch.calls()[0].headers['cache-control']).toBe('no-cache');
  });

  it('null when no origin serves a build marker or the network fails', async () => {
    setup({ fetch: [
      { match: 'https://tricoast-os.base44.app/', respond: () => new Error('down') },
      { match: 'https://tricoast-os.com/', respond: () => ({ body: '<html>no script</html>', headers: { 'content-type': 'text/html' } }) },
    ] });
    expect(await fetchPublishedBuild()).toBeNull();
  });
});

describe("whatsNewSync", () => {
  it('summaryFromMessage strips tags, decodes entities and drops the greeting', () => {
    expect(summaryFromMessage('<p>Hi team,</p><p>Quotes now show &ldquo;HST&rdquo; &amp; GST&nbsp;separately&hellip;</p>'))
      .toBe('Quotes now show "HST" & GST separately...');
    expect(summaryFromMessage('Hello everyone! New &#8364; field &mdash; done&#39;s')).toBe("New € field - done's");
    expect(summaryFromMessage('')).toBe('');
    expect(summaryFromMessage('<br/>')).toBe('');
    expect(summaryFromMessage('Hi team,')).toBe('Hi team,'); // greeting only -> keep the text
  });

  it('long bodies are cut at a word boundary under 180 characters with "..."', () => {
    const words = Array.from({ length: 60 }, (_, i) => 'word' + i).join(' ');
    const s = summaryFromMessage(words);
    expect(s.endsWith('...')).toBe(true);
    expect(s.length).toBeLessThanOrEqual(183);
    expect(words.startsWith(s.slice(0, -3))).toBe(true);
    const noSpaces = 'x'.repeat(400);
    expect(summaryFromMessage(noSpaces)).toBe('x'.repeat(180) + '...');
  });

  it('mirrors each new update log once, with role targeting and a trimmed title', async () => {
    setup({ data: {
      SystemUpdateLog: [
        { id: 'u1', subject: 'Release &amp; fixes', message: '<p>Hi team, payments page is faster.</p>', sent_at: '2026-11-20T10:00:00Z', target_audience: 'roles', target_roles: ['finance', '', 'admin'], sent_by_email: 'dev@example.test' },
        { id: 'u2', subject: 'S'.repeat(130), message: 'x', sent_at: '2026-11-19T10:00:00Z', target_audience: 'all', target_roles: ['finance'] },
        { id: 'u3', subject: '', sent_at: '2026-11-18T10:00:00Z' },
        { id: 'u4', subject: 'Old', sent_at: '2026-11-01T10:00:00Z' },
      ],
      WhatsNewFeature: [{ source: 'update_log', source_id: 'u4' }, { source: 'manual', source_id: 'u1' }],
    } });
    const out = await syncWhatsNewFromUpdateLogs(env.client.asServiceRole);
    expect(out).toMatchObject({ scanned: 3, created: 2 });
    const rows = (await env.store.find('WhatsNewFeature', { query: { source_id: 'u1' } })).filter((r) => r.source === 'update_log');
    // CURRENT BEHAVIOUR (cosmetic): the greeting regex is greedy, so with a first sentence under 40 chars it
    // swallows the whole sentence, finds nothing left and falls back to the text WITH the greeting.
    expect(rows[0]).toMatchObject({ title: 'Release & fixes', description: 'Hi team, payments page is faster.', visible_roles: ['finance', 'admin'], created_by_email: 'dev@example.test', is_active: true, published_at: '2026-11-20T10:00:00Z' });
    const u2 = (await env.store.find('WhatsNewFeature', { query: { source_id: 'u2' } }))[0];
    expect(u2.title).toBe('S'.repeat(119) + '...');
    expect(u2.visible_roles).toEqual([]);
    expect((await syncWhatsNewFromUpdateLogs(env.client.asServiceRole)).created).toBe(0);
  });

  it('accepts paged list results', async () => {
    const admin = { entities: {
      SystemUpdateLog: { list: async () => ({ items: [{ id: 'a', subject: 'A', sent_at: 't' }] }) },
      WhatsNewFeature: { list: async () => ({ items: [] }), create: async (d) => ({ id: 'n', ...d }) },
    } };
    expect(await syncWhatsNewFromUpdateLogs(admin, { limit: 5 })).toEqual({ scanned: 1, created: 1, entries: [{ id: 'n', title: 'A', published_at: 't' }] });
  });
});

describe('dataIntegrity', () => {
  it('constants and small helpers', () => {
    expect(di.ACTIVE_QUOTE_STATUSES).toEqual(['New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full']);
    expect(['App entity Quote traffic volume limit exceeded', 'Rate limit', 'ratelimit', '429', 'Too Many Requests', 'request timed out', 'temporarily unavailable']
      .every(di.isThrottle)).toBe(true);
    expect(di.isThrottle('404 not found')).toBe(false);
    expect(di.normalize('  Foo ')).toBe('foo');
    expect(di.normalize(null)).toBe('');
    expect(di.nowIso()).toMatch(/Z$/);
  });

  it.each([
    [{ status: 'Sold' }, true],
    [{ status: 'Sold Paid in Full', is_active: true }, true],
    [{ status: 'Sold', is_active: false }, false],
    [{ status: 'Sold', is_deleted: true }, false],
    [{ status: 'Cancelled' }, false],
    [{ status: 'sold' }, false],
    [null, false],
  ])('activeQuote(%j) = %s', (q, expected) => {
    expect(di.activeQuote(q)).toBe(expected);
  });

  it('readEntityComplete pages with the cursor until has_more is false', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    setup({ data: { Lead: Array.from({ length: 1200 }, (_, i) => ({ id: 'L' + i })) } });
    const p = di.readEntityComplete(env.client, 'Lead');
    await vi.runAllTimersAsync();
    const out = await p;
    expect(out.complete).toBe(true);
    expect(out.records).toHaveLength(1200);
    expect(env.log.filter((e) => e.op === 'list')).toHaveLength(3);
  });

  it('array results end the read; an unknown entity is incomplete', async () => {
    const base44 = { asServiceRole: { entities: { X: { list: async () => [{ id: 1 }, { id: 2 }] } } } };
    expect(await di.readEntityComplete(base44, 'X')).toEqual({ records: [{ id: 1 }, { id: 2 }], complete: true });
    expect(await di.readEntityComplete(base44, 'Missing')).toEqual({ records: [], complete: false });
  });

  it('retries a throttled page with backoff, then succeeds', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    let n = 0;
    const base44 = { asServiceRole: { entities: { X: { list: async () => { n += 1; if (n < 3) throw new Error('429 Too Many Requests'); return { items: [{ id: 'a' }], has_more: false }; } } } } };
    const p = di.readEntityComplete(base44, 'X');
    await vi.runAllTimersAsync();
    expect(await p).toEqual({ records: [{ id: 'a' }], complete: true });
    expect(n).toBe(3);
  });

  it('CURRENT BEHAVIOUR: after 5 failed attempts it throws instead of returning complete:false', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    let n = 0;
    const base44 = { asServiceRole: { entities: { X: { list: async () => { n += 1; throw new Error('traffic volume limit'); } } } } };
    const p = di.readEntityComplete(base44, 'X');
    const assertion = expect(p).rejects.toThrow('traffic volume limit');
    await vi.runAllTimersAsync();
    await assertion;
    expect(n).toBe(5);
  });
});

describe('retryWithBackoff', () => {
  it('returns the first success without waiting', async () => {
    expect(await retryWithBackoff(async () => 42)).toBe(42);
  });

  it('honours "Retry after N seconds" from the error detail', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    let n = 0;
    const err = Object.assign(new Error('App entity traffic volume limit exceeded'), { response: { data: { detail: 'Retry after 3 seconds' } } });
    const p = retryWithBackoff(async () => { n += 1; if (n === 1) throw err; return 'ok'; });
    await vi.advanceTimersByTimeAsync(2999);
    expect(n).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await p).toBe('ok');
    expect(n).toBe(2);
  });

  it('linear backoff (base x attempt, capped at 10 s) and gives up after maxRetries', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    let n = 0;
    const p = retryWithBackoff(async () => { n += 1; throw new Error('429'); }, { maxRetries: 2, baseDelayMs: 6000 });
    const assertion = expect(p).rejects.toThrow('429');
    await vi.advanceTimersByTimeAsync(6000); // first wait 6 s
    expect(n).toBe(2);
    await vi.advanceTimersByTimeAsync(9999); // second wait min(12 s, 10 s)
    expect(n).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
    expect(n).toBe(3);
  });

  it('a non-rate-limit error is thrown immediately; string rejections are understood', async () => {
    let n = 0;
    await expect(retryWithBackoff(async () => { n += 1; throw new Error('404 not found'); })).rejects.toThrow('404 not found');
    expect(n).toBe(1);
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    let m = 0;
    const p = retryWithBackoff(async () => { m += 1; if (m === 1) throw 'Too many requests'; return 'ok'; }, { baseDelayMs: 10 });
    await vi.runAllTimersAsync();
    expect(await p).toBe('ok');
  });
});

describe('userSignature', () => {
  it('buildPublicQuoteUrl with and without a version token', () => {
    expect(PUBLIC_APP_BASE).toBe('https://tricoast-os.base44.app');
    expect(buildPublicQuoteUrl('q1')).toBe('https://tricoast-os.base44.app/public-quote/q1');
    expect(buildPublicQuoteUrl('q1', 'v2tok')).toBe('https://tricoast-os.base44.app/public-quote/q1/v2tok');
    expect(buildPublicQuoteUrl('q1', null)).toBe('https://tricoast-os.base44.app/public-quote/q1');
  });

  it('nothing saved and no QR -> empty string', async () => {
    setup();
    expect(await getUserSignatureHtml(env.client, 'nobody@example.test', '')).toBe('');
    expect(await getUserSignatureHtml(env.client, null)).toBe('');
  });

  it('fetches the stored signature file; falls back to the legacy html field', async () => {
    setup({
      data: { EmailSignature: [{ user_email: 'rep@example.test', email: 'rep@example.test', signature_html_url: 'https://files.test/sig.html', signature_html: '<p>legacy</p>' }] },
      fetch: [{ match: 'https://files.test/sig.html', respond: () => ({ body: '<p>Test Rep — Tri Coast</p>', headers: { 'content-type': 'text/html' } }) }],
    });
    expect(await getUserSignatureHtml(env.client, 'rep@example.test', 'Hello')).toBe('<p>Test Rep — Tri Coast</p>');
    env.fetch.on('https://files.test/sig.html', () => ({ status: 404, body: '' }));
    expect(await getUserSignatureHtml(env.client, 'rep@example.test', 'Hello')).toBe('<p>legacy</p>');
    env.fetch.on('https://files.test/sig.html', () => new Error('offline'));
    expect(await getUserSignatureHtml(env.client, 'rep@example.test', 'Hello')).toBe('<p>legacy</p>');
  });

  it('does not append the signature (or image) again when the body already contains its marker', async () => {
    setup({
      data: { EmailSignature: [{ user_email: 'rep@example.test', email: 'Rep@Example.test', signature_html: '<p>sig</p>' }] },
      users: [{ email: 'rep@example.test', role: 'user', signature_image_url: 'https://files.test/fin.png' }],
    });
    expect(await getUserSignatureHtml(env.client, 'rep@example.test', '...call me, rep@example.test')).toBe('');
  });

  it('CURRENT BEHAVIOUR — pending owner decision: any signature image is captioned "FinanceIt financing program"', async () => {
    setup({
      data: { EmailSignature: [{ user_email: 'rep@example.test', email: 'rep@example.test', signature_html: '<p>sig</p>' }] },
      users: [{ email: 'rep@example.test', role: 'user', signature_image_url: 'https://files.test/logo.png' }],
    });
    const html = await getUserSignatureHtml(env.client, 'rep@example.test', 'Body');
    expect(html.startsWith('<p>sig</p><div style="margin-top:16px;">')).toBe(true);
    expect(html).toContain('src="https://files.test/logo.png" alt="FinanceIt financing program QR"');
    expect(html).toContain('<strong style="color:#1a1a1a;">FinanceIt</strong><br/>Financing program');
  });

  it('image only (no saved signature), and image skipped when the body already includes it', async () => {
    setup({ users: [{ email: 'rep@example.test', role: 'user', signature_image_url: 'https://files.test/Fin.png' }] });
    const html = await getUserSignatureHtml(env.client, 'rep@example.test', '');
    expect(html.startsWith('<div style="margin-top:16px;">')).toBe(true);
    expect(await getUserSignatureHtml(env.client, 'rep@example.test', '<img src="https://files.test/fin.png">')).toBe('');
  });

  it('appends an uploaded QR PNG for the public quote, even when the signature is already in the body', async () => {
    setup({ data: { EmailSignature: [{ user_email: 'rep@example.test', email: 'rep@example.test', signature_html: '<p>sig</p>' }] } });
    const html = await getUserSignatureHtml(env.client, 'rep@example.test', 'rep@example.test', buildPublicQuoteUrl('q1'));
    expect(html).toMatch(/^<div style="margin-top:14px;">/);
    expect(html).toMatch(/<img src="https:\/\/fake-files\.test\/[^"]+\/qr\.png" alt="Scan to view your estimate" width="92"/);
    const upload = env.log.find((e) => e.endpoint === 'UploadPublicFile');
    expect(upload.args.file.type).toBe('image/png');
    expect(upload.args.file.size).toBeGreaterThan(0);
    deactivate();
    setup({ data: { EmailSignature: [{ user_email: 'rep@example.test', email: 'x@example.test', signature_html: '<p>sig</p>' }] } });
    const both = await getUserSignatureHtml(env.client, 'rep@example.test', '', 'https://q.test');
    expect(both.startsWith('<p>sig</p><div style="margin-top:14px;">')).toBe(true);
  });

  it('a failing QR upload or lookups are ignored', async () => {
    setup({ integrations: { UploadPublicFile: () => { throw new Error('quota'); } } });
    expect(await getUserSignatureHtml(env.client, null, '', 'https://q.test')).toBe('');
    const broken = { asServiceRole: { entities: { EmailSignature: { filter: async () => { throw new Error('x'); } }, User: { filter: async () => { throw new Error('y'); } } } } };
    expect(await getUserSignatureHtml(broken, 'a@example.test')).toBe('');
  });
});
