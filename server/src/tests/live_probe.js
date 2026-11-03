/**
 * live_probe.js  — Runtime integration probe for WA.Shop
 * -------------------------------------------------------
 * Starts the Express app on an ephemeral port, then:
 *   1. Checks /api/health (reports Google Sheets config status)
 *   2. Runs a full chat conversation flow → order creation via /api/chat/message
 *   3. Calls the Google Sheets appendOrder() directly and reports the real API result
 *   4. Checks spreadsheet ID (masked)
 *
 * Usage:  node --experimental-vm-modules src/tests/live_probe.js
 *         (or plain: node src/tests/live_probe.js)
 *
 * NEVER prints credentials, private keys, tokens, or full IDs.
 */

import app from '../app.js';
import { config } from '../config/env.js';
import { googleSheetsService } from '../services/googleSheets.js';
import { authService } from '../services/authService.js';

// ── helpers ──────────────────────────────────────────────────────────────────
function maskId(id) {
  if (!id || id.length < 8) return '(empty)';
  return id.slice(0, 4) + '****' + id.slice(-4);
}

function pass(msg) { console.log(`  ✅  ${msg}`); }
function fail(msg) { console.log(`  ❌  ${msg}`); }
function info(msg) { console.log(`  ℹ️   ${msg}`); }
function sep()     { console.log('─'.repeat(60)); }

// ── start server on random port ───────────────────────────────────────────────
const server = app.listen(0);          // 0 = OS assigns free port
const { port } = server.address();
const BASE = `http://localhost:${port}`;

console.log('');
console.log('══════════════════════════════════════════════════════════');
console.log('  WA.Shop Live Runtime Probe');
console.log('══════════════════════════════════════════════════════════');
info(`Ephemeral server started on port ${port}`);

// ── give Express one tick to settle ──────────────────────────────────────────
await new Promise(r => setTimeout(r, 80));

let overallFail = false;

// ─────────────────────────────────────────────────────────────────────────────
// STEP 1 — /api/health
// ─────────────────────────────────────────────────────────────────────────────
sep();
console.log('STEP 1 — Health Endpoint (/api/health)');
sep();

const healthRes = await fetch(`${BASE}/api/health`);
const health    = await healthRes.json();

info(`HTTP status  : ${healthRes.status}`);
info(`Service      : ${health.service}`);
info(`Timestamp    : ${health.timestamp}`);

const gs = health.integrations?.googleSheets;
if (gs) {
  info(`googleSheets.configured : ${gs.configured}`);
  info(`googleSheets.mode       : ${gs.mode}`);
  if (gs.configured && gs.mode === 'LIVE') {
    pass('Health endpoint reports Google Sheets LIVE and configured=true');
  } else {
    fail(`Health endpoint reports configured=${gs.configured}, mode=${gs.mode}`);
    overallFail = true;
  }
} else {
  fail('googleSheets key missing from health response');
  overallFail = true;
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 2 — Spreadsheet ID check (masked)
// ─────────────────────────────────────────────────────────────────────────────
sep();
console.log('STEP 2 — Spreadsheet ID (masked)');
sep();

const rawSheetId = config.googleSheets.sheetId;
info(`GOOGLE_SHEET_ID present  : ${Boolean(rawSheetId)}`);
info(`GOOGLE_SHEET_ID length   : ${rawSheetId.length}`);
info(`GOOGLE_SHEET_ID (masked) : ${maskId(rawSheetId)}`);

if (rawSheetId.length >= 10) {
  pass('Spreadsheet ID is present');
} else {
  fail('Spreadsheet ID is empty or too short');
  overallFail = true;
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 3 — Full chat → order flow via /api/chat/message
// ─────────────────────────────────────────────────────────────────────────────
sep();
console.log('STEP 3 — Full Chat → Order Flow');
sep();

const SESSION = `probe-${Date.now()}`;

async function chat(message) {
  const r = await fetch(`${BASE}/api/chat/message`, {
    method : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body   : JSON.stringify({ sessionId: SESSION, message })
  });
  return r.json();
}

const steps = [
  ['hi'                                             , 'Greeting'],
  ['1'                                              , 'View Catalog'],
  ['1'                                              , 'Select Product #1'],
  ['1'                                              , 'Quantity = 1'],
  ['Probe Customer'                                 , 'Customer Name'],
  ['+919000000001'                                  , 'Phone'],
  ['123 Probe Street, Test City, 000001'            , 'Address'],
  ['CONFIRM'                                        , 'Confirm Order'],
];

let orderId = null;

for (const [msg, label] of steps) {
  const res = await chat(msg);
  if (res.error) {
    fail(`[${label}] Error: ${res.error}`);
    overallFail = true;
    continue;
  }
  info(`[${label}] state=${res.state} | orderId=${res.orderId ?? 'null'}`);
  if (res.orderId) orderId = res.orderId;
}

if (orderId) {
  pass(`Order created with ID: ${orderId}`);
} else {
  fail('No orderId returned — order was NOT created');
  overallFail = true;
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 4 — Verify order via /api/orders
// ─────────────────────────────────────────────────────────────────────────────
sep();
console.log('STEP 4 — Verify order via /api/orders');
sep();

const adminToken = authService.generateToken();
const ordersRes = await fetch(`${BASE}/api/orders`, {
  headers: { 'Authorization': `Bearer ${adminToken}` }
});
const ordersData = await ordersRes.json();
const orders = ordersData.orders ?? ordersData;
const found = Array.isArray(orders) && orders.find(o => o.id === orderId);

if (found) {
  info(`Order ${orderId} found in storage`);
  info(`  customer : ${found.customer?.name ?? 'N/A'}`);
  info(`  product  : ${found.product?.name ?? 'N/A'}`);
  info(`  total    : $${found.total}`);
  info(`  status   : ${found.status}`);
  pass('Order is persisted in local storage');
} else {
  fail(`Order ${orderId} NOT found in /api/orders`);
  overallFail = true;
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 5 — Call googleSheetsService.appendOrder() directly with real order
// ─────────────────────────────────────────────────────────────────────────────
sep();
console.log('STEP 5 — Google Sheets Live API Append Test');
sep();

if (!googleSheetsService.isConfigured()) {
  fail('googleSheetsService.isConfigured() returned false — credentials not loaded');
  info('Check that GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, GOOGLE_SHEET_ID are set in server/.env');
  overallFail = true;
} else {
  info('googleSheetsService.isConfigured() = true → attempting live API append...');

  // Use the found order, or build a minimal test payload
  const orderPayload = found ?? {
    id        : orderId ?? 'PROBE-0001',
    createdAt : new Date().toISOString(),
    customer  : { name: 'Probe Customer', phone: '+919000000001', address: '123 Probe Street' },
    product   : { name: 'Aura Pro Wireless Earbuds' },
    quantity  : 1,
    total     : 49.99,
    status    : 'PENDING'
  };

  const sheetsResult = await googleSheetsService.appendOrder(orderPayload);

  info(`Sheets result.status   : ${sheetsResult.status}`);
  info(`Sheets result.success  : ${sheetsResult.success}`);
  info(`Sheets result.fallback : ${sheetsResult.fallback}`);
  info(`Sheets result.message  : ${sheetsResult.message}`);

  if (sheetsResult.details) {
    // Real API response — show safe subset only
    const d = sheetsResult.details;
    info(`Sheets API updatedRange: ${d.updates?.updatedRange ?? d.tableRange ?? '(see details)'}`);
    info(`Sheets API updatedRows : ${d.updates?.updatedRows ?? 'N/A'}`);
    info(`Sheets API updatedCols : ${d.updates?.updatedColumns ?? 'N/A'}`);
  }

  if (sheetsResult.success && sheetsResult.status === 'SYNCED') {
    pass('Google Sheets API confirmed append — row written to live spreadsheet');
    pass(`Order ${orderPayload.id} is now visible in your Google Sheet`);
  } else if (sheetsResult.status === 'NOT_CONFIGURED') {
    fail('Google Sheets returned NOT_CONFIGURED at runtime (credentials missing or not loaded)');
    overallFail = true;
  } else if (sheetsResult.status === 'API_ERROR') {
    fail(`Google Sheets API call failed: ${sheetsResult.message}`);
    overallFail = true;
  } else {
    fail(`Unexpected result: ${JSON.stringify(sheetsResult)}`);
    overallFail = true;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// FINAL SUMMARY
// ─────────────────────────────────────────────────────────────────────────────
sep();
console.log('PROBE COMPLETE');
sep();
if (overallFail) {
  console.log('  ⚠️  One or more checks FAILED — review ❌ lines above for exact blockers.');
} else {
  console.log('  🎉  All checks PASSED — Google Sheets live integration confirmed.');
}
console.log('');

server.close();
