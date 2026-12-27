import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGeminiIntentService } from '../services/geminiIntent.js';

function createService(responses) {
  const requests = [];
  const warnings = [];
  const service = createGeminiIntentService({
    getApiKey: () => 'test-api-key',
    createClient: () => ({
      models: {
        generateContent: async (request) => {
          requests.push(request);
          const response = responses.shift();
          if (response instanceof Error) throw response;
          return response;
        }
      }
    }),
    warn: (message) => warnings.push(message)
  });

  return { service, requests, warnings };
}

test('normalizes clear Hinglish, Hindi, and Tamil intent using constrained Gemini output', async () => {
  const { service } = createService([
    { text: '{"intent":"accept","value":""}' },
    { text: '{"intent":"reject","value":""}' },
    { text: '{"intent":"date","value":"2026-12-28"}' },
    { text: '{"intent":"slot","value":"evening"}' }
  ]);

  assert.equal(await service.normalizeMessage({
    text: 'haan kar do yaar',
    state: 'awaiting_confirmation',
    language: 'hinglish',
    today: '2026-12-27'
  }), 'yes');
  assert.equal(await service.normalizeMessage({
    text: 'नहीं चाहिए',
    state: 'awaiting_confirmation',
    language: 'hi',
    today: '2026-12-27'
  }), 'no');
  assert.equal(await service.normalizeMessage({
    text: 'நாளைக்கு',
    state: 'awaiting_date',
    language: 'ta',
    today: '2026-12-27'
  }), '2026-12-28');
  assert.equal(await service.normalizeMessage({
    text: 'சாயங்காலம்',
    state: 'awaiting_slot',
    language: 'ta',
    today: '2026-12-27'
  }), 'evening');
});

test('rejects invalid, malformed, and state-incompatible Gemini output', async () => {
  const { service, warnings } = createService([
    { text: '{"intent":"execute_tms","value":"success"}' },
    { text: 'not json' },
    { text: '{"intent":"slot","value":"evening"}' }
  ]);

  const input = {
    text: 'maybe',
    state: 'awaiting_confirmation',
    language: 'en',
    today: '2026-12-27'
  };
  assert.equal(await service.normalizeMessage(input), null);
  assert.equal(await service.normalizeMessage(input), null);
  assert.equal(await service.normalizeMessage(input), null);
  assert.equal(warnings.length, 2);
});

test('falls back when the Gemini request fails and redacts customer identifiers', async () => {
  const { service, requests, warnings } = createService([
    new Error('request timed out')
  ]);

  const result = await service.normalizeMessage({
    text: 'haan kar do Ramesh, call +91 98765 43210 or mail me@example.com about DLV10001',
    state: 'awaiting_confirmation',
    language: 'hinglish',
    today: '2026-12-27',
    customerName: 'Ramesh'
  });

  assert.equal(result, null);
  assert.equal(warnings.length, 1);
  assert.match(requests[0].contents, /haan kar do/);
  assert.doesNotMatch(requests[0].contents, /Ramesh|98765|me@example\.com|DLV10001/);
  assert.equal(requests[0].model, 'gemini-3.5-flash-lite');
  assert.equal(requests[0].config.responseMimeType, 'application/json');
});
