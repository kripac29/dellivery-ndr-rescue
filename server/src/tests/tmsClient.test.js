import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmsClient } from '../services/tmsClient.js';

test('live TMS methods use an optional request key while retaining environment fallback', async () => {
  const previousApiKey = process.env.TMS_API_KEY;
  const previousFetch = globalThis.fetch;
  const previousNow = Date.now;
  const apiKey = 'evaluator-request-key';
  const requests = [];
  let now = 1_000_000;

  process.env.TMS_API_KEY = '';
  Date.now = () => {
    const current = now;
    now += 5000;
    return current;
  };
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => ({ ndrs: [], next_page: null, success: true, serviceable: true })
    };
  };

  try {
    await tmsClient.getNdrs('all', apiKey);
    await tmsClient.getNdrByAwb('DLV10001', apiKey);
    await tmsClient.getShipment('DLV10001', apiKey);
    await tmsClient.scheduleReattempt('DLV10001', { date: '2026-12-28' }, 'reattempt-key', apiKey);
    await tmsClient.updateAddress('DLV10001', { pincode: '500034' }, 'address-key', apiKey);
    await tmsClient.switchToPrepaid('DLV10001', 'prepaid-key', apiKey);
    await tmsClient.confirmRto('DLV10001', 'customer request', 'rto-key', apiKey);
    await tmsClient.optOut('DLV10001', 'optout-key', apiKey);
    await tmsClient.recordEvent('DLV10001', 'CUSTOMER_CONTACTED', {}, 'event-key', apiKey);
    await tmsClient.setHumanTakeover('DLV10001', true, 'takeover-key', apiKey);
    await tmsClient.checkPincode('500034', apiKey);
    await tmsClient.registerWebhook('https://example.test/webhook', apiKey);
    process.env.TMS_API_KEY = 'environment-api-key';
    await tmsClient.getShipment('DLV10001');

    assert.equal(requests.length, 13);
    assert.ok(requests.slice(0, 12).every(
      ({ options }) => options.headers.Authorization === `Bearer ${apiKey}`
    ));
    assert.equal(requests[12].options.headers.Authorization, 'Bearer environment-api-key');
    assert.equal(requests[4].options.headers['Idempotency-Key'], 'address-key');
    assert.equal(requests[8].options.headers['Idempotency-Key'], 'event-key');
    assert.equal(requests[8].options.method, 'POST');
    assert.ok(requests[8].url.endsWith('/v1/shipments/DLV10001/events'));
  } finally {
    if (previousApiKey === undefined) {
      delete process.env.TMS_API_KEY;
    } else {
      process.env.TMS_API_KEY = previousApiKey;
    }
    globalThis.fetch = previousFetch;
    Date.now = previousNow;
  }
});
