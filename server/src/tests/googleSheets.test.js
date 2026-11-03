import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { googleSheetsService } from '../services/googleSheets.js';
import { config } from '../config/env.js';
import { storage } from '../data/storage.js';
import orderRouter from '../routes/orderRoutes.js';

/**
 * Pure in-memory dispatcher for testing order routes without TCP port binding
 */
async function executeOrderRequest(method, urlPath, body = {}) {
  return new Promise((resolve, reject) => {
    try {
      const req = {
        method: method.toUpperCase(),
        url: urlPath,
        body,
        headers: { 'content-type': 'application/json' }
      };

      let statusCode = 200;
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        json(data) {
          resolve({ status: statusCode, body: data });
          return this;
        }
      };

      orderRouter(req, res, (err) => {
        if (err) reject(err);
        else resolve({ status: statusCode, body: null });
      });
    } catch (err) {
      reject(err);
    }
  });
}

describe('Google Sheets Order Status Synchronization Tests', () => {
  let originalFetch;
  let originalConfig;
  let originalUpdateOrderStatus;

  beforeEach(() => {
    storage.resetAll();
    originalFetch = globalThis.fetch;
    originalUpdateOrderStatus = googleSheetsService.updateOrderStatus;
    originalConfig = {
      email: config.googleSheets.serviceAccountEmail,
      key: config.googleSheets.privateKey,
      sheetId: config.googleSheets.sheetId
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    googleSheetsService.updateOrderStatus = originalUpdateOrderStatus;
    config.googleSheets.serviceAccountEmail = originalConfig.email;
    config.googleSheets.privateKey = originalConfig.key;
    config.googleSheets.sheetId = originalConfig.sheetId;
  });

  // 1. Not configured check
  test('1. Status sync returns NOT_CONFIGURED when credentials are missing', async () => {
    config.googleSheets.serviceAccountEmail = '';
    const result = await googleSheetsService.updateOrderStatus('WA-1001', 'DELIVERED');
    assert.equal(result.success, false);
    assert.equal(result.status, 'NOT_CONFIGURED');
    assert.equal(result.fallback, true);
  });

  // 2. Successful status sync (PENDING -> DELIVERED)
  test('2. Successful status sync: updates ONLY Column I for matching row', async () => {
    config.googleSheets.serviceAccountEmail = 'service-account@test.iam.gserviceaccount.com';
    config.googleSheets.privateKey = 'dummy-key';
    config.googleSheets.sheetId = 'test-spreadsheet-id-123';

    // Mock token generation
    googleSheetsService.getServiceAccountAccessToken = async () => 'mock-access-token';

    const recordedRequests = [];
    globalThis.fetch = async (url, options) => {
      recordedRequests.push({ url: String(url), options });

      // GET Column A
      if (options?.method === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            range: 'Sheet1!A1:A4',
            values: [
              ['Order ID'],
              ['WA-1001'],
              ['WA-1002'],
              ['WA-1003']
            ]
          })
        };
      }

      // POST batchUpdate
      if (options?.method === 'POST') {
        const body = JSON.parse(options.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            totalUpdatedRows: body.data.length,
            totalUpdatedColumns: 1,
            totalUpdatedCells: body.data.length
          })
        };
      }

      return { ok: false, status: 404, json: async () => ({}) };
    };

    const result = await googleSheetsService.updateOrderStatus('WA-1001', 'DELIVERED');

    assert.equal(result.success, true);
    assert.equal(result.status, 'SYNCED');
    assert.deepEqual(result.updatedRows, [2]);

    // Verify batchUpdate payload
    const postReq = recordedRequests.find(r => r.options.method === 'POST');
    assert.ok(postReq, 'Must send batchUpdate request');
    const updateBody = JSON.parse(postReq.options.body);
    assert.equal(updateBody.valueInputOption, 'USER_ENTERED');
    assert.deepEqual(updateBody.data, [
      { range: 'Sheet1!I2', values: [['DELIVERED']] }
    ]);
  });

  // 3. Order ID not found in sheet
  test('3. Missing Order ID: returns NOT_FOUND when order is not in Column A', async () => {
    config.googleSheets.serviceAccountEmail = 'service-account@test.iam.gserviceaccount.com';
    config.googleSheets.privateKey = 'dummy-key';
    config.googleSheets.sheetId = 'test-spreadsheet-id-123';
    googleSheetsService.getServiceAccountAccessToken = async () => 'mock-access-token';

    globalThis.fetch = async (url, options) => {
      if (options?.method === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            range: 'Sheet1!A1:A3',
            values: [
              ['Order ID'],
              ['WA-1001'],
              ['WA-1002']
            ]
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    };

    const result = await googleSheetsService.updateOrderStatus('WA-9999', 'DELIVERED');
    assert.equal(result.success, false);
    assert.equal(result.status, 'NOT_FOUND');
    assert.equal(result.fallback, true);
    assert.match(result.message, /not found in Google Sheets/i);
  });

  // 4. Duplicate matching rows
  test('4. Duplicate matching rows: updates Column I for all rows with identical Order ID', async () => {
    config.googleSheets.serviceAccountEmail = 'service-account@test.iam.gserviceaccount.com';
    config.googleSheets.privateKey = 'dummy-key';
    config.googleSheets.sheetId = 'test-spreadsheet-id-123';
    googleSheetsService.getServiceAccountAccessToken = async () => 'mock-access-token';

    let batchUpdateData = null;
    globalThis.fetch = async (url, options) => {
      if (options?.method === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            range: 'Sheet1!A1:A5',
            values: [
              ['Order ID'],
              ['WA-8628'], // Row 2
              ['WA-8628'], // Row 3 (duplicate from prior test)
              ['WA-8055']  // Row 4
            ]
          })
        };
      }
      if (options?.method === 'POST') {
        batchUpdateData = JSON.parse(options.body).data;
        return {
          ok: true,
          status: 200,
          json: async () => ({ totalUpdatedRows: 2 })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    };

    const result = await googleSheetsService.updateOrderStatus('WA-8628', 'SHIPPED');
    assert.equal(result.success, true);
    assert.equal(result.status, 'SYNCED');
    assert.deepEqual(result.updatedRows, [2, 3]);

    assert.deepEqual(batchUpdateData, [
      { range: 'Sheet1!I2', values: [['SHIPPED']] },
      { range: 'Sheet1!I3', values: [['SHIPPED']] }
    ]);
  });

  // 5. Google Sheets API failure
  test('5. API failure: gracefully handles API error without throwing unhandled rejection', async () => {
    config.googleSheets.serviceAccountEmail = 'service-account@test.iam.gserviceaccount.com';
    config.googleSheets.privateKey = 'dummy-key';
    config.googleSheets.sheetId = 'test-spreadsheet-id-123';
    googleSheetsService.getServiceAccountAccessToken = async () => 'mock-access-token';

    globalThis.fetch = async (url, options) => {
      if (options?.method === 'GET') {
        return {
          ok: false,
          status: 500,
          json: async () => ({ error: { message: 'Internal Google Server Error' } })
        };
      }
      return { ok: false, status: 500, json: async () => ({}) };
    };

    const result = await googleSheetsService.updateOrderStatus('WA-1001', 'DELIVERED');
    assert.equal(result.success, false);
    assert.equal(result.status, 'API_ERROR');
    assert.equal(result.fallback, true);
    assert.match(result.message, /HTTP 500/i);
  });

  // 6. PATCH /api/orders/:id/status integration resilience
  test('6. PATCH /api/orders/:id/status updates local storage and returns sheetsSync even if Google Sheets fails', async () => {
    const created = storage.createOrder({
      productId: 'prod_1',
      quantity: 1,
      customer: {
        name: 'Test Customer',
        phone: '1234567890',
        address: '123 Test Street'
      }
    });

    const orderId = created.order.id;
    assert.equal(created.order.status, 'PENDING');

    // Simulate Google Sheets returning an error
    googleSheetsService.updateOrderStatus = async () => ({
      success: false,
      status: 'API_ERROR',
      message: 'Simulated network disconnect',
      fallback: true
    });

    const res = await executeOrderRequest('PATCH', `/${orderId}/status`, { status: 'DELIVERED' });

    assert.equal(res.status, 200);
    assert.equal(res.body.order.status, 'DELIVERED');
    assert.equal(res.body.sheetsSync.status, 'API_ERROR');

    // Verify local storage was persisted
    const storedOrder = storage.getOrderById(orderId);
    assert.equal(storedOrder.status, 'DELIVERED');
  });

  // 7. Cancellation inventory restoration preserved
  test('7. Cancellation preserves inventory restoration during status update', async () => {
    const initialProduct = storage.getProductById('prod_1');
    const initialStock = initialProduct.stock;

    const created = storage.createOrder({
      productId: 'prod_1',
      quantity: 2,
      customer: {
        name: 'Stock Test',
        phone: '9999999999',
        address: '456 Restock Ave'
      }
    });

    const orderId = created.order.id;
    assert.equal(storage.getProductById('prod_1').stock, initialStock - 2);

    googleSheetsService.updateOrderStatus = async () => ({
      success: true,
      status: 'SYNCED',
      fallback: false
    });

    const res = await executeOrderRequest('PATCH', `/${orderId}/status`, { status: 'CANCELLED' });

    assert.equal(res.status, 200);
    assert.equal(res.body.order.status, 'CANCELLED');
    assert.equal(res.body.order.stockRestored, true);

    // Verify stock restored
    assert.equal(storage.getProductById('prod_1').stock, initialStock);
  });
});
