// Stage 1 browser check (Playwright + installed Microsoft Edge) against a running
// `npm run dev:local`: log in, dashboard, leads list, quote editor, and optionally
// change one service line's quantity, save, and confirm the value in Postgres.
//
//   node server/scripts/verifyLocal.mjs <email> <steps> [quoteId] [lineName] [qty]
//   steps: comma list of dashboard,leads,quote,edit
//   e.g. node server/scripts/verifyLocal.mjs rep1@example.com dashboard,leads,quote,edit <id> "Test debris disposal bin" 3
//
// Screenshots and console/network issues go to VERIFY_OUT (default .local-verify/).
import fs from 'node:fs';
import { chromium } from 'playwright';
import path from 'node:path';
import { getConfigValue, getDatabaseUrl, REPO_ROOT } from '../config.js';
import pg from 'pg';

const OUT = process.env.VERIFY_OUT || path.join(REPO_ROOT, '.local-verify');
fs.mkdirSync(OUT, { recursive: true });
const APP = 'http://127.0.0.1:5173';
const PW = getConfigValue('DEV_LOGIN_PASSWORD');
const who = process.argv[2] || 'admin@example.com';
const tag = who.split('@')[0].replace(/\W/g, '_');
const steps = (process.argv[3] || 'dashboard,leads,quote').split(',');
const quoteId = process.argv[4];

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const issues = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push(`[console.${m.type()}] ${m.text().slice(0, 400)}`); });
page.on('pageerror', (e) => issues.push(`[pageerror] ${String(e.stack || e).slice(0, 600)}`));
page.on('requestfailed', (r) => issues.push(`[requestfailed] ${r.method()} ${r.url()} ${r.failure()?.errorText}`));
page.on('response', (r) => { if (r.status() >= 400) issues.push(`[http ${r.status()}] ${r.request().method()} ${r.url()}`); });

const shot = async (name) => { await page.screenshot({ path: `${OUT}/${tag}-${name}.png`, fullPage: false }); console.log('screenshot', `${OUT}/${tag}-${name}.png`); };
const settle = async (ms = 2500) => { await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(ms); };

page.setDefaultNavigationTimeout(180000);
await page.goto(`${APP}/login`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#email', { timeout: 180000 });
await shot('00-login');
await page.fill('#email', who);
await page.fill('#password', PW);
await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 120000 }), page.click('button[type=submit]')]);
await settle(4000);
console.log('after login url', page.url());

if (steps.includes('dashboard')) {
  if (!page.url().endsWith('/')) await page.goto(`${APP}/`);
  await settle(5000);
  await shot('01-dashboard');
  console.log('dashboard text sample:', (await page.locator('main').innerText().catch(() => '')).slice(0, 300).replace(/\s+/g, ' '));
}
if (steps.includes('leads')) {
  await page.goto(`${APP}/leads`);
  await settle(5000);
  await shot('02-leads');
  console.log('leads visible "Test Customer":', await page.getByText(/Test Customer \d+/).count());
}
if (steps.includes('quote') && quoteId) {
  await page.goto(`${APP}/quote/${quoteId}`);
  await page.getByText(/TEST-Q-\d{4}/).first().waitFor({ timeout: 180000 }).catch((e) => console.log('quote text not found', e.message));
  await settle(4000);
  await shot('03-quote');
  fs.writeFileSync(`${OUT}/${tag}-quote-dom.html`, await page.content());

  if (steps.includes('edit')) {
    const lineName = process.argv[5] || 'Test debris disposal bin';
    const newQty = process.argv[6] || '3';
    const pool = new pg.Pool({ connectionString: getDatabaseUrl() });
    const dbLine = async () => (await pool.query(
      `SELECT id, data->>'quantity' AS quantity, data->>'total_price' AS total_price FROM records
       WHERE entity = 'ServiceLineItem' AND data->>'quote_id' = $1 AND data->>'line_item_name' = $2`, [quoteId, lineName])).rows;
    const dbQuote = async () => (await pool.query(`SELECT data->>'total' AS total, data->>'subtotal' AS subtotal, data->>'status' AS status FROM records WHERE entity = 'Quote' AND id = $1`, [quoteId])).rows[0];
    const lineCount = async () => Number((await pool.query(`SELECT count(*) FROM records WHERE entity = 'ServiceLineItem' AND data->>'quote_id' = $1`, [quoteId])).rows[0].count);
    const before = { line: await dbLine(), quote: await dbQuote(), lines: await lineCount() };
    console.log('DB before:', JSON.stringify(before));
    const qty = page.locator(`xpath=//button[@aria-label="Line item"][contains(., "${lineName}")]/ancestor::*[.//input[@inputmode="decimal"]][1]//input[@inputmode="decimal"]`).first();
    await qty.click({ clickCount: 3 });
    await qty.fill(newQty);
    await qty.press('Tab');
    await page.waitForTimeout(800);
    await shot('04-quote-edited');
    const saveResp = page.waitForResponse((r) => r.url().includes('/functions/saveQuoteLineItems'), { timeout: 60000 });
    await page.getByRole('button', { name: /Save Quote/ }).first().click();
    const resp = await saveResp.catch((e) => { console.log('no saveQuoteLineItems response:', e.message); return null; });
    if (resp) console.log('saveQuoteLineItems status', resp.status());
    await settle(3000);
    await shot('05-quote-saved');
    const after = { line: await dbLine(), quote: await dbQuote(), lines: await lineCount() };
    console.log('DB after:', JSON.stringify(after));
    console.log(after.line.length === 1 && after.line[0].quantity === newQty ? `PASS: ${lineName} quantity is ${newQty} in Postgres` : 'FAIL: quantity not saved as expected');
    await pool.end();
  }
}
fs.writeFileSync(`${OUT}/${tag}-issues.txt`, issues.join('\n'));
console.log(`issues: ${issues.length} (see ${OUT}/${tag}-issues.txt)`);
await browser.close();
