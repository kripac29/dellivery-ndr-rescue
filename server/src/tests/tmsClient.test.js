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
    await tmsClient.setHumanTakeover('DLV10001', true, 'takeover-key', apiKey);
    await tmsClient.checkPincode('500034', apiKey);
    await tmsClient.registerWebhook('https://example.test/webhook', apiKey);
    process.env.TMS_API_KEY = 'environment-api-key';
    await tmsClient.getShipment('DLV10001');

    assert.equal(requests.length, 12);
    assert.ok(requests.slice(0, 11).every(
      ({ options }) => options.headers.Authorization === `Bearer ${apiKey}`
    ));
    assert.equal(requests[11].options.headers.Authorization, 'Bearer environment-api-key');
    assert.deepEqual(
      requests.slice(3, 8).map(({ options }) => options.headers['Idempotency-Key']),
      ['reattempt-key', 'address-key', 'prepaid-key', 'rto-key', 'optout-key']
    );
    assert.ok(requests.slice(3, 8).every(({ options }) => options.method === 'POST'));
    assert.equal(tmsClient.recordEvent, undefined);
    assert.ok(requests.every(({ url }) => !url.endsWith('/events')));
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
