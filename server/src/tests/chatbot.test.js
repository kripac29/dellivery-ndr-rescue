import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { storage } from '../data/storage.js';
import { flowEngine } from '../chatbot/flowEngine.js';
import { STATES } from '../chatbot/stateMachine.js';
import { config } from '../config/env.js';
import webhookRouter from '../routes/webhookRoutes.js';

describe('WA.Shop Chatbot Engine & Webhook Test Suite', () => {
  beforeEach(() => {
    // Reset database to initial seed state before each test
    storage.resetAll();
    config.meta.appSecret = ''; // Ensure default simulation mode for tests
  });

  // -------------------------------------------------------------
  // Test A: Product Selection
  // -------------------------------------------------------------
  test('a. Product selection: selects valid product and transitions to AWAITING_QUANTITY', async () => {
    const sessionId = `test_session_${Date.now()}_a`;

    // 1. Initial greeting
    const greetRes = await flowEngine.processMessage(sessionId, 'hi');
    assert.equal(greetRes.state, STATES.GREETING);

    // 2. Request catalog
    const catalogRes = await flowEngine.processMessage(sessionId, '1');
    assert.equal(catalogRes.state, STATES.AWAITING_PRODUCT);
    assert.match(catalogRes.reply, /WA\.Shop Product Catalog/i);

    // 3. Select Product #1
    const selectRes = await flowEngine.processMessage(sessionId, '1');
    assert.equal(selectRes.state, STATES.AWAITING_QUANTITY);
    assert.match(selectRes.reply, /Aura Pro Wireless Earbuds/i);
    assert.match(selectRes.reply, /How many would you like to order\?/i);
  });

  test('a2. Product selection: handles invalid product number gracefully', async () => {
    const sessionId = `test_session_${Date.now()}_a2`;
    await flowEngine.processMessage(sessionId, '1'); // View catalog

    const invalidRes = await flowEngine.processMessage(sessionId, '999');
    assert.equal(invalidRes.state, STATES.AWAITING_PRODUCT);
    assert.match(invalidRes.reply, /Item "\*999\*" not recognized/i);
  });

  // -------------------------------------------------------------
  // Test B: Valid and Invalid Quantity
  // -------------------------------------------------------------
  test('b. Valid and invalid quantity: rejects 0, negatives, letters, and excess stock', async () => {
    const sessionId = `test_session_${Date.now()}_b`;
    await flowEngine.processMessage(sessionId, '1'); // Catalog
    await flowEngine.processMessage(sessionId, '1'); // Select product 1 (stock: 25)

    // Test zero
    const zeroRes = await flowEngine.processMessage(sessionId, '0');
    assert.equal(zeroRes.state, STATES.AWAITING_QUANTITY);
    assert.match(zeroRes.reply, /valid whole number greater than 0/i);

    // Test negative
    const negRes = await flowEngine.processMessage(sessionId, '-3');
    assert.equal(negRes.state, STATES.AWAITING_QUANTITY);

    // Test non-numeric
    const textRes = await flowEngine.processMessage(sessionId, 'five');
    assert.equal(textRes.state, STATES.AWAITING_QUANTITY);

    // Test excess stock (> 25)
    const excessRes = await flowEngine.processMessage(sessionId, '100');
    assert.equal(excessRes.state, STATES.AWAITING_QUANTITY);
    assert.match(excessRes.reply, /only have \d+ unit\(s\) available/i);

    // Test valid quantity: 2
    const validRes = await flowEngine.processMessage(sessionId, '2');
    assert.equal(validRes.state, STATES.AWAITING_NAME);
    assert.match(validRes.reply, /Please enter your Full Name/i);
  });

  // -------------------------------------------------------------
  // Test C: Missing / Invalid Customer Information
  // -------------------------------------------------------------
  test('c. Missing customer info: validates name, phone, and address before confirmation', async () => {
    const sessionId = `test_session_${Date.now()}_c`;
    await flowEngine.processMessage(sessionId, '1'); // Catalog
    await flowEngine.processMessage(sessionId, '1'); // Select Product
    await flowEngine.processMessage(sessionId, '1'); // Quantity = 1

    // 1. Invalid Name: Single character or numbers only
    const badNameRes = await flowEngine.processMessage(sessionId, 'A');
    assert.equal(badNameRes.state, STATES.AWAITING_NAME);
    assert.match(badNameRes.reply, /minimum 2 characters/i);

    // Valid Name
    const goodNameRes = await flowEngine.processMessage(sessionId, 'Jane Doe');
    assert.equal(goodNameRes.state, STATES.AWAITING_PHONE);

    // 2. Invalid Phone: letters or too short
    const badPhoneRes = await flowEngine.processMessage(sessionId, '123');
    assert.equal(badPhoneRes.state, STATES.AWAITING_PHONE);
    assert.match(badPhoneRes.reply, /valid phone number/i);

    // Valid Phone
    const goodPhoneRes = await flowEngine.processMessage(sessionId, '+14155552671');
    assert.equal(goodPhoneRes.state, STATES.AWAITING_ADDRESS);

    // 3. Invalid Address: too short
    const badAddrRes = await flowEngine.processMessage(sessionId, 'NYC');
    assert.equal(badAddrRes.state, STATES.AWAITING_ADDRESS);
    assert.match(badAddrRes.reply, /at least 5 characters/i);

    // Valid Address -> leads to confirmation summary
    const goodAddrRes = await flowEngine.processMessage(sessionId, '742 Evergreen Terrace, Springfield');
    assert.equal(goodAddrRes.state, STATES.AWAITING_CONFIRMATION);
    assert.match(goodAddrRes.reply, /ORDER SUMMARY & CONFIRMATION/i);

    // Confirm that NO order exists in storage yet!
    const orders = storage.getOrders();
    assert.equal(orders.length, 0, 'No order should be created before explicit confirmation');
  });

  // -------------------------------------------------------------
  // Test D: Order Confirmation
  // -------------------------------------------------------------
  test('d. Order confirmation: places order only upon explicit confirmation and creates order ID', async () => {
    const sessionId = `test_session_${Date.now()}_d`;
    const initialProduct = storage.getProductById('prod_1');
    const initialStock = initialProduct.stock;

    await flowEngine.processMessage(sessionId, '1'); // Catalog
    await flowEngine.processMessage(sessionId, '1'); // Select Product 1
    await flowEngine.processMessage(sessionId, '2'); // Qty 2
    await flowEngine.processMessage(sessionId, 'Alice Wonderland');
    await flowEngine.processMessage(sessionId, '+19876543210');
    await flowEngine.processMessage(sessionId, '123 Baker Street, London');

    // Confirm order
    const confirmRes = await flowEngine.processMessage(sessionId, 'CONFIRM');
    assert.equal(confirmRes.state, STATES.ORDER_PLACED);
    assert.match(confirmRes.reply, /ORDER CONFIRMED!/i);
    assert.ok(confirmRes.orderId, 'Should return orderId');
    assert.match(confirmRes.orderId, /^WA-\d{4,6}$/);

    // Verify order in database
    const order = storage.getOrderById(confirmRes.orderId);
    assert.ok(order, 'Order must be persisted in database');
    assert.equal(order.customer.name, 'Alice Wonderland');
    assert.equal(order.quantity, 2);
    assert.equal(order.status, 'PENDING');

    // Verify stock was decremented
    const updatedProduct = storage.getProductById('prod_1');
    assert.equal(updatedProduct.stock, initialStock - 2);
  });

  // -------------------------------------------------------------
  // Test E: Order Cancellation
  // -------------------------------------------------------------
  test('e. Order cancellation: discards draft and creates no order', async () => {
    const sessionId = `test_session_${Date.now()}_e`;
    await flowEngine.processMessage(sessionId, '1'); // Catalog
    await flowEngine.processMessage(sessionId, '1'); // Select Product 1
    await flowEngine.processMessage(sessionId, '1'); // Qty 1
    await flowEngine.processMessage(sessionId, 'Bob Smith');
    await flowEngine.processMessage(sessionId, '+12345678901');
    await flowEngine.processMessage(sessionId, '456 Elm Street, Dallas');

    // User explicitly cancels
    const cancelRes = await flowEngine.processMessage(sessionId, 'CANCEL');
    assert.equal(cancelRes.state, STATES.GREETING);
    assert.match(cancelRes.reply, /Order Cancelled/i);

    // Verify database has no orders
    const orders = storage.getOrders();
    assert.equal(orders.length, 0, 'Cancelled order must not be saved to orders');
  });

  // -------------------------------------------------------------
  // Test F: Duplicate Confirmation Protection (Idempotency)
  // -------------------------------------------------------------
  test('f. Duplicate confirmation: prevents duplicate order creation on repeated confirm', async () => {
    const sessionId = `test_session_${Date.now()}_f`;
    const initialProduct = storage.getProductById('prod_1');
    const initialStock = initialProduct.stock;

    await flowEngine.processMessage(sessionId, '1'); // Catalog
    await flowEngine.processMessage(sessionId, '1'); // Select Product 1
    await flowEngine.processMessage(sessionId, '1'); // Qty 1
    await flowEngine.processMessage(sessionId, 'Charlie Brown');
    await flowEngine.processMessage(sessionId, '+11223344556');
    await flowEngine.processMessage(sessionId, '789 Pine Road, Seattle');

    // First confirmation
    const firstConfirm = await flowEngine.processMessage(sessionId, 'CONFIRM');
    assert.equal(firstConfirm.state, STATES.ORDER_PLACED);
    const firstOrderId = firstConfirm.orderId;

    // Simulate duplicate confirm command via storage idempotency key test
    const idempotencyKey = `idemp_${sessionId}_prod_1_1_+11223344556`;
    const duplicateAttempt = storage.createOrder({
      productId: 'prod_1',
      quantity: 1,
      customer: {
        name: 'Charlie Brown',
        phone: '+11223344556',
        address: '789 Pine Road, Seattle'
      }
    }, idempotencyKey);

    assert.equal(duplicateAttempt.isDuplicate, true, 'Second attempt must be flagged as duplicate');
    assert.equal(duplicateAttempt.order.id, firstOrderId, 'Must return the original order ID');

    // Total orders count must still be exactly 1
    const orders = storage.getOrders();
    assert.equal(orders.length, 1);

    // Stock must have only decremented once
    const updatedProduct = storage.getProductById('prod_1');
    assert.equal(updatedProduct.stock, initialStock - 1);
  });

  // -------------------------------------------------------------
  // Test G: Unknown Order ID
  // -------------------------------------------------------------
  test('g. Unknown order ID: returns friendly not-found message', async () => {
    const sessionId = `test_session_${Date.now()}_g`;
    const res = await flowEngine.processMessage(sessionId, 'STATUS WA-999999');
    assert.match(res.reply, /was not found in our system/i);
    assert.match(res.reply, /WA-999999/);
  });

  // -------------------------------------------------------------
  // Test H: Invalid Webhook Payload
  // -------------------------------------------------------------
  test('h. Invalid webhook payload: returns 400 for empty or unparseable payloads', async () => {
    // 1. Empty body
    const emptyRes = await executeWebhookRequest('POST', '/webhook', {});
    assert.equal(emptyRes.status, 400);
    assert.match(emptyRes.body.error, /empty/i);

    // 2. Malformed body without sender or text
    const malformedRes = await executeWebhookRequest('POST', '/webhook', { unknown_field: 123 });
    assert.equal(malformedRes.status, 400);
    assert.match(malformedRes.body.error, /unable to extract/i);
  });

  // -------------------------------------------------------------
  // Test I: Webhook Verification
  // -------------------------------------------------------------
  test('i. Webhook verification: returns challenge for valid token, 403 for invalid', async () => {
    // 1. Valid token
    const validRes = await executeWebhookRequest('GET', '/webhook?hub.mode=subscribe&hub.verify_token=wa_shop_verify_secret_token_123&hub.challenge=test_challenge_abc');
    assert.equal(validRes.status, 200);
    assert.equal(validRes.rawText, 'test_challenge_abc');

    // 2. Invalid token
    const invalidRes = await executeWebhookRequest('GET', '/webhook?hub.mode=subscribe&hub.verify_token=WRONG_TOKEN&hub.challenge=test_challenge_abc');
    assert.equal(invalidRes.status, 403);
    assert.match(invalidRes.body.error, /mismatch/i);

    // 3. Missing query params
    const missingRes = await executeWebhookRequest('GET', '/webhook');
    assert.equal(missingRes.status, 400);
  });

  // -------------------------------------------------------------
  // Test J: Valid Meta WhatsApp Cloud API Webhook Ingestion
  // -------------------------------------------------------------
  test('j. Valid Meta Webhook Ingestion: parses standard Meta payload structure correctly', async () => {
    const metaPayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'meta_biz_001',
          changes: [
            {
              value: {
                messaging_product: 'whatsapp',
                contacts: [{ profile: { name: 'Peter Parker' } }],
                messages: [
                  {
                    from: '14155557788',
                    id: `wamid_test_${Date.now()}`,
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    text: { body: '1' },
                    type: 'text'
                  }
                ]
              },
              field: 'messages'
            }
          ]
        }
      ]
    };

    const res = await executeWebhookRequest('POST', '/webhook', metaPayload);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'success');
    assert.equal(res.body.sender, '14155557788');
    assert.match(res.body.reply, /WA\.Shop Product Catalog/i);
    assert.equal(res.body.state, STATES.AWAITING_PRODUCT);
  });

  // -------------------------------------------------------------
  // Test K: Meta Interactive Button Replies
  // -------------------------------------------------------------
  test('k. Meta Interactive Button: extracts button_reply.id seamlessly', async () => {
    const interactivePayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'meta_biz_002',
          changes: [
            {
              value: {
                messaging_product: 'whatsapp',
                contacts: [{ profile: { name: 'Tony Stark' } }],
                messages: [
                  {
                    from: '14155559900',
                    id: `wamid_btn_${Date.now()}`,
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    type: 'interactive',
                    interactive: {
                      type: 'button_reply',
                      button_reply: {
                        id: '1',
                        title: 'Aura Pro Wireless Earbuds'
                      }
                    }
                  }
                ]
              },
              field: 'messages'
            }
          ]
        }
      ]
    };

    const res = await executeWebhookRequest('POST', '/webhook', interactivePayload);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'success');
    assert.match(res.body.reply, /WA\.Shop Product Catalog/i);
  });

  // -------------------------------------------------------------
  // Test L: Meta Webhook HMAC Signature Validation
  // -------------------------------------------------------------
  test('l. Meta Signature Validation: enforces X-Hub-Signature-256 when META_APP_SECRET is set', async () => {
    config.meta.appSecret = 'super_secret_test_key_456';

    const testPayload = {
      sender: '1234567890',
      message: 'hi'
    };

    // 1. Missing signature header -> 401
    const missingSigRes = await executeWebhookRequest('POST', '/webhook', testPayload);
    assert.equal(missingSigRes.status, 401);
    assert.match(missingSigRes.body.error, /missing or malformed/i);

    // 2. Invalid signature header -> 401
    const invalidSigRes = await executeWebhookRequest('POST', '/webhook', testPayload, {
      'x-hub-signature-256': 'sha256=invalid_hex_string_1234567890abcdef1234567890abcdef'
    });
    assert.equal(invalidSigRes.status, 401);
    assert.match(invalidSigRes.body.error, /invalid webhook signature/i);

    // 3. Valid HMAC-SHA256 signature -> 200
    const rawBodyBuffer = Buffer.from(JSON.stringify(testPayload));
    const validHash = crypto.createHmac('sha256', config.meta.appSecret).update(rawBodyBuffer).digest('hex');
    const validSigRes = await executeWebhookRequest('POST', '/webhook', testPayload, {
      'x-hub-signature-256': `sha256=${validHash}`
    });
    assert.equal(validSigRes.status, 200);
    assert.equal(validSigRes.body.status, 'success');
  });

  // -------------------------------------------------------------
  // Test M: Out-of-Stock Fallback Gracefully Catches Error
  // -------------------------------------------------------------
  test('m. Out-of-stock handling: falls back to catalog when stock runs out before confirmation', async () => {
    const sessionId = `test_session_${Date.now()}_m`;
    await flowEngine.processMessage(sessionId, '1'); // Catalog
    await flowEngine.processMessage(sessionId, '4'); // Select Keyboard (stock: 8)
    await flowEngine.processMessage(sessionId, '5'); // Qty: 5
    await flowEngine.processMessage(sessionId, 'Natasha Romanoff');
    await flowEngine.processMessage(sessionId, '+12345678901');
    await flowEngine.processMessage(sessionId, '100 Broadway, NY');

    // Simulate inventory being depleted by another concurrent order
    const keyboard = storage.getProductById('prod_4');
    keyboard.stock = 2; // only 2 left now, but user requested 5
    storage.persist();

    // Now user confirms
    const confirmRes = await flowEngine.processMessage(sessionId, 'CONFIRM');
    // Must NOT crash or return unhandled error; must gracefully transition to AWAITING_PRODUCT
    assert.equal(confirmRes.state, STATES.AWAITING_PRODUCT);
    assert.match(confirmRes.reply, /Inventory Notice/i);
    assert.match(confirmRes.reply, /WA\.Shop Product Catalog/i);

    // Ensure 0 orders created
    assert.equal(storage.getOrders().length, 0);
  });

  // -------------------------------------------------------------
  // Test N: Cancellation Inventory Restoration
  // -------------------------------------------------------------
  test('n. Inventory restoration: restores stock once upon order cancellation', async () => {
    const initialProduct = storage.getProductById('prod_1');
    const initialStock = initialProduct.stock; // 25

    // Place an order of quantity 3
    const orderData = {
      productId: 'prod_1',
      quantity: 3,
      customer: {
        name: 'Steve Rogers',
        phone: '+14155551234',
        address: '569 Leaman Place, Brooklyn'
      }
    };
    const { order } = storage.createOrder(orderData);
    assert.equal(storage.getProductById('prod_1').stock, initialStock - 3); // 22

    // Admin updates order status to CANCELLED
    const cancelledOrder = storage.updateOrderStatus(order.id, 'CANCELLED');
    assert.equal(cancelledOrder.status, 'CANCELLED');
    assert.equal(cancelledOrder.stockRestored, true);
    // Stock should be restored back to initialStock
    assert.equal(storage.getProductById('prod_1').stock, initialStock); // 25

    // Idempotency: Cancelling the order again must NOT restore stock a second time!
    storage.updateOrderStatus(order.id, 'CANCELLED');
    assert.equal(storage.getProductById('prod_1').stock, initialStock); // Still 25, not 28!
  });

  // -------------------------------------------------------------
  // Test O: Webhook Message Deduplication
  // -------------------------------------------------------------
  test('o. Webhook deduplication: ignores retried message with identical messageId', async () => {
    const messageId = `wamid_dedup_test_${Date.now()}`;
    const payload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'meta_biz_003',
          changes: [
            {
              value: {
                messaging_product: 'whatsapp',
                contacts: [{ profile: { name: 'Clint Barton' } }],
                messages: [
                  {
                    from: '14155550011',
                    id: messageId,
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    text: { body: '1' },
                    type: 'text'
                  }
                ]
              },
              field: 'messages'
            }
          ]
        }
      ]
    };

    // First delivery -> processed
    const firstRes = await executeWebhookRequest('POST', '/webhook', payload);
    assert.equal(firstRes.status, 200);
    assert.equal(firstRes.body.status, 'success');

    // Second delivery (retry) -> ignored
    const secondRes = await executeWebhookRequest('POST', '/webhook', payload);
    assert.equal(secondRes.status, 200);
    assert.equal(secondRes.body.status, 'ignored_duplicate');
  });
});

/**
 * Pure in-memory dispatcher for testing webhook routes without TCP port binding
 */
async function executeWebhookRequest(method, urlPath, body = null, customHeaders = {}) {
  return new Promise(async (resolve, reject) => {
    try {
      const urlObj = new URL(urlPath, 'http://localhost');
      const query = Object.fromEntries(urlObj.searchParams);

      const req = {
        method: method.toUpperCase(),
        query,
        body: body || {},
        headers: { 'content-type': 'application/json', ...customHeaders },
        rawBody: body ? Buffer.from(JSON.stringify(body)) : Buffer.from('')
      };

      let statusCode = 200;
      let responseData = null;
      let rawText = '';

      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        json(data) {
          responseData = data;
          rawText = JSON.stringify(data);
          resolve({ status: statusCode, body: responseData, rawText });
          return this;
        },
        send(data) {
          rawText = String(data);
          try {
            responseData = JSON.parse(data);
          } catch {
            responseData = data;
          }
          resolve({ status: statusCode, body: responseData, rawText });
          return this;
        }
      };

      if (method.toUpperCase() === 'GET') {
        const getLayer = webhookRouter.stack.find(l => l.route?.methods?.get);
        await getLayer.route.stack[0].handle(req, res);
      } else {
        const postLayer = webhookRouter.stack.find(l => l.route?.methods?.post);
        await postLayer.route.stack[0].handle(req, res);
      }
    } catch (err) {
      reject(err);
    }
  });
}
