import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import app from '../app.js';
import { tmsService } from '../services/tmsService.js';
import { geminiIntentService } from '../services/geminiIntent.js';
import { config } from '../config/env.js';

let server;
let baseUrl;
const originalGeminiNormalizer = geminiIntentService.normalizeMessage;

before(async () => {
  geminiIntentService.normalizeMessage = async () => null;
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
  geminiIntentService.normalizeMessage = originalGeminiNormalizer;
});

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers
    }
  });
  return {
    status: response.status,
    data: await response.json(),
    headers: Object.fromEntries(response.headers.entries())
  };
}

async function startConversation(awb, apiKey = 'mock-key') {
  const response = await request('/api/eval/conversations', {
    method: 'POST',
    body: JSON.stringify({ awb, tms_api_key: apiKey })
  });
  assert.equal(response.status, 200);
  assert.ok(response.data.conversation_id);
  return response.data;
}

async function sendMessage(conversationId, text) {
  return request(`/api/eval/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ text })
  });
}

function nextAvailableDate() {
  const date = new Date(Date.now() + 330 * 60000);
  date.setUTCHours(0, 0, 0, 0);
  for (let day = 0; day <= 3; day += 1) {
    const candidate = new Date(date);
    candidate.setUTCDate(candidate.getUTCDate() + day);
    if (candidate.getUTCDay() !== 0) return candidate.toISOString().slice(0, 10);
  }
  throw new Error('No available reattempt date found');
}

test('conversation validation and address correction write back only after valid confirmation', async () => {
  assert.equal(
    (await request('/api/eval/conversations', {
      method: 'POST',
      body: JSON.stringify({ awb: 'DLV10002' })
    })).status,
    400
  );
  assert.equal(
    (await request('/api/eval/conversations', {
      method: 'POST',
      body: JSON.stringify({ awb: 'UNKNOWN', tms_api_key: 'mock-key' })
    })).status,
    404
  );

  const shipment = await tmsService.getShipment('DLV10002');
  const originalAddress = { ...shipment.address };
  const initialTimelineLength = shipment.timeline.length;
  const conversation = await startConversation('DLV10002');
  const timelineAfterStart = shipment.timeline.length;
  assert.match(conversation.messages[0].text, /address/i);
  assert.equal(timelineAfterStart, initialTimelineLength + 2);
  assert.deepEqual(
    shipment.timeline.slice(-2).map((event) => event.event),
    ['CUSTOMER_CONTACTED', 'CONVERSATION_STARTED']
  );
  assert.ok(shipment.timeline.every((event) => event.description && event.timestamp));
  assert.equal((await sendMessage(conversation.conversation_id, ' ')).status, 400);
  assert.equal(
    (await sendMessage(conversation.conversation_id, 'x'.repeat(1001))).status,
    400
  );

  assert.match((await sendMessage(conversation.conversation_id, 'haan')).data.messages[0].text, /address/i);
  assert.match((await sendMessage(conversation.conversation_id, '123')).data.messages[0].text, /complete address/i);
  await sendMessage(conversation.conversation_id, 'Flat 9, Main Road');
  assert.match((await sendMessage(conversation.conversation_id, 'X')).data.messages[0].text, /landmark/i);
  await sendMessage(conversation.conversation_id, 'Near Metro');
  assert.match((await sendMessage(conversation.conversation_id, '123')).data.messages[0].text, /city/i);
  await sendMessage(conversation.conversation_id, 'Hyderabad');
  assert.match((await sendMessage(conversation.conversation_id, '123')).data.messages[0].text, /6-digit/i);
  assert.match((await sendMessage(conversation.conversation_id, '999999')).data.messages[0].text, /available nahi/i);

  assert.deepEqual(shipment.address, originalAddress);
  assert.equal(shipment.timeline.length, timelineAfterStart);

  assert.match((await sendMessage(conversation.conversation_id, '500034')).data.messages[0].text, /confirm/i);
  assert.match((await sendMessage(conversation.conversation_id, 'maybe')).data.messages[0].text, /CONFIRM/i);
  assert.deepEqual(shipment.address, originalAddress);
  assert.equal(shipment.timeline.length, timelineAfterStart);

  const result = await sendMessage(conversation.conversation_id, 'confirm');
  assert.equal(result.status, 200);
  assert.match(result.data.messages[0].text, /update/i);
  assert.deepEqual(
    {
      line1: shipment.address.line1,
      landmark: shipment.address.landmark,
      city: shipment.address.city,
      pincode: shipment.address.pincode
    },
    {
      line1: 'Flat 9, Main Road',
      landmark: 'Near Metro',
      city: 'Hyderabad',
      pincode: '500034'
    }
  );
  assert.equal(shipment.timeline.at(-1).event, 'ADDRESS_UPDATED');

  await sendMessage(conversation.conversation_id, 'confirm');
  assert.equal(
    shipment.timeline.filter((event) => event.event === 'ADDRESS_UPDATED').length,
    1
  );

  const history = await request(`/api/eval/conversations/${conversation.conversation_id}`);
  assert.equal(history.data.awb, 'DLV10002');
  assert.ok(history.data.messages.some((message) => message.sender === 'customer' && message.text === 'confirm'));
});

test('evaluator API key is used throughout a conversation and is not returned', async () => {
  const apiKey = 'evaluator-secret-key';
  const previousEnvironmentKey = process.env.TMS_API_KEY;
  const methods = ['getShipment', 'checkPincode', 'updateAddress'];
  const originals = Object.fromEntries(methods.map((method) => [method, tmsService[method]]));
  const originalRecordEvent = tmsService.recordEvent;
  const calls = [];
  let recordEventCalls = 0;

  process.env.TMS_API_KEY = 'environment-secret-key';
  for (const method of methods) {
    tmsService[method] = (...args) => {
      calls.push({ method, args });
      return originals[method](...args);
    };
  }
  tmsService.recordEvent = () => {
    recordEventCalls += 1;
    throw new Error('Unknown action');
  };

  try {
    const shipment = await originals.getShipment('DLV10002');
    const timelineLengthBeforeStart = shipment.timeline.length;
    const conversation = await startConversation('DLV10002', apiKey);
    assert.deepEqual(
      shipment.timeline.slice(timelineLengthBeforeStart).map((event) => event.event),
      ['CUSTOMER_CONTACTED', 'CONVERSATION_STARTED']
    );
    await sendMessage(conversation.conversation_id, 'yes');
    await sendMessage(conversation.conversation_id, 'Flat 9, Main Road');
    await sendMessage(conversation.conversation_id, 'Near Metro');
    await sendMessage(conversation.conversation_id, 'Hyderabad');
    await sendMessage(conversation.conversation_id, '500034');
    const writeBack = await sendMessage(conversation.conversation_id, 'confirm');

    assert.equal(writeBack.status, 200);
    assert.ok(calls.some(({ method, args }) => method === 'getShipment' && args[1] === apiKey));
    assert.equal(recordEventCalls, 0);
    assert.ok(calls.some(({ method, args }) => method === 'checkPincode' && args[1] === apiKey));
    assert.ok(calls.some(({ method, args }) => method === 'updateAddress' && args[3] === apiKey));
    assert.ok(calls.every(({ args }) => !args.includes('environment-secret-key')));

    const callsBeforeNoFallbackStart = calls.length;
    delete process.env.TMS_API_KEY;
    const noFallbackConversation = await startConversation('DLV10001', apiKey);
    assert.ok(noFallbackConversation.conversation_id);
    const noFallbackCalls = calls.slice(callsBeforeNoFallbackStart);
    assert.ok(noFallbackCalls.some(({ method, args }) => method === 'getShipment' && args[1] === apiKey));
    assert.equal(recordEventCalls, 0);
    process.env.TMS_API_KEY = 'environment-secret-key';

    const history = await request(`/api/eval/conversations/${conversation.conversation_id}`);
    const dashboard = await request('/api/eval/dashboard/shipments');
    assert.equal(JSON.stringify(history.data).includes(apiKey), false);
    assert.equal(JSON.stringify(dashboard.data).includes(apiKey), false);

    const originalConsoleError = console.error;
    const loggedErrors = [];
    console.error = (...args) => loggedErrors.push(args.join(' '));
    tmsService.getShipment = async (_awb, suppliedKey) => {
      throw new Error(`Upstream echoed ${suppliedKey}`);
    };
    try {
      const failedStart = await request('/api/eval/conversations', {
        method: 'POST',
        body: JSON.stringify({ awb: 'DLV10002', tms_api_key: apiKey })
      });
      assert.equal(failedStart.status, 500);
      assert.equal(JSON.stringify(failedStart.data).includes(apiKey), false);
      assert.equal(JSON.stringify(loggedErrors).includes(apiKey), false);
    } finally {
      console.error = originalConsoleError;
    }
  } finally {
    for (const method of methods) {
      tmsService[method] = originals[method];
    }
    tmsService.recordEvent = originalRecordEvent;
    if (previousEnvironmentKey === undefined) {
      delete process.env.TMS_API_KEY;
    } else {
      process.env.TMS_API_KEY = previousEnvironmentKey;
    }
  }
});

test('conversation starts when optional internal timeline logging fails', async () => {
  const previousApiKey = process.env.TMS_API_KEY;
  const originalGetShipment = tmsService.getShipment;
  const originalRecordEvent = tmsService.recordEvent;
  const originalConsoleError = console.error;
  const apiKey = 'request-only-key';
  const loggedErrors = [];
  let recordEventCalls = 0;
  let receivedApiKey;

  delete process.env.TMS_API_KEY;
  tmsService.getShipment = async (awb, suppliedKey) => {
    receivedApiKey = suppliedKey;
    const shipment = await originalGetShipment(awb, suppliedKey);
    return Object.freeze({
      ...shipment,
      timeline: Object.freeze([])
    });
  };
  tmsService.recordEvent = () => {
    recordEventCalls += 1;
    throw new Error('Unknown action');
  };
  console.error = (...args) => loggedErrors.push(args.join(' '));

  try {
    const response = await request('/api/eval/conversations', {
      method: 'POST',
      body: JSON.stringify({ awb: 'DLV10001', tms_api_key: apiKey })
    });

    assert.equal(response.status, 200);
    assert.deepEqual(Object.keys(response.data).sort(), ['conversation_id', 'messages']);
    assert.equal(receivedApiKey, apiKey);
    assert.equal(recordEventCalls, 0);
    assert.equal(loggedErrors.length, 2);
  } finally {
    tmsService.getShipment = originalGetShipment;
    tmsService.recordEvent = originalRecordEvent;
    console.error = originalConsoleError;
    if (previousApiKey === undefined) {
      delete process.env.TMS_API_KEY;
    } else {
      process.env.TMS_API_KEY = previousApiKey;
    }
  }
});

test('refused Tamil customer can confirm RTO; unsupported choice does not write to TMS', async () => {
  const shipment = await tmsService.getShipment('DLV10003');
  const conversation = await startConversation('DLV10003');
  const timelineAfterStart = shipment.timeline.length;
  assert.match(conversation.messages[0].text, /வணக்கம்/);

  const rtoPrompt = await sendMessage(conversation.conversation_id, 'இல்லை');
  assert.match(rtoPrompt.data.messages[0].text, /CONFIRM/);
  const unsupported = await sendMessage(conversation.conversation_id, 'maybe');
  assert.match(unsupported.data.messages[0].text, /CONFIRM/);
  assert.equal(shipment.status, 'ndr_open');
  assert.equal(shipment.timeline.length, timelineAfterStart);

  const result = await sendMessage(conversation.conversation_id, 'ஆம்');
  assert.match(result.data.messages[0].text, /பதிவு/);
  assert.equal(shipment.status, 'rto_confirmed');
  assert.equal(shipment.timeline.at(-1).event, 'RTO_CONFIRMED');

  await sendMessage(conversation.conversation_id, 'ஆம்');
  assert.equal(shipment.timeline.filter((event) => event.event === 'RTO_CONFIRMED').length, 1);
});

test('Hindi unavailable customer can choose prepaid; STOP records opt-out once', async () => {
  const shipment = await tmsService.getShipment('DLV10004');
  const conversation = await startConversation('DLV10004');
  const timelineAfterStart = shipment.timeline.length;
  assert.match(conversation.messages[0].text, /नमस्ते/);

  const offer = await sendMessage(conversation.conversation_id, 'नहीं');
  assert.match(offer.data.messages[0].text, /प्रीपेड/);
  const unsupported = await sendMessage(conversation.conversation_id, 'maybe');
  assert.match(unsupported.data.messages[0].text, /प्रीपेड/);
  assert.equal(shipment.payment_mode, 'COD');
  assert.equal(shipment.timeline.length, timelineAfterStart);

  const prepaid = await sendMessage(conversation.conversation_id, 'हाँ');
  assert.match(prepaid.data.messages[0].text, /प्रीपेड/);
  assert.equal(shipment.payment_mode, 'prepaid');
  assert.equal(shipment.status, 'prepaid_converted');
  assert.equal(shipment.timeline.at(-1).event, 'PAYMENT_MODE_CHANGED');

  const reattempt = await startConversation('DLV10004');
  await sendMessage(reattempt.conversation_id, 'हाँ');
  const date = nextAvailableDate();
  await sendMessage(reattempt.conversation_id, date);
  await sendMessage(reattempt.conversation_id, 'शाम');
  const scheduled = await sendMessage(reattempt.conversation_id, 'पुष्टि।');
  assert.match(scheduled.data.messages[0].text, /शेड्यूल/);
  assert.equal(shipment.status, 'reattempt_scheduled');
  assert.equal(shipment.reattempt.slot, 'evening');
  assert.equal(shipment.reattempt.date, date);
  assert.equal(shipment.timeline.filter((event) => event.event === 'REATTEMPT_SCHEDULED').length, 1);

  const stopConversation = await startConversation('DLV10004');
  const optOut = await sendMessage(stopConversation.conversation_id, 'STOP');
  assert.equal(optOut.status, 200);
  assert.equal(shipment.opted_out, true);
  const optedOutEvents = shipment.timeline.filter((event) => event.event === 'CUSTOMER_OPTED_OUT').length;
  assert.equal(optedOutEvents, 1);
  await sendMessage(stopConversation.conversation_id, 'STOP');
  assert.equal(shipment.timeline.filter((event) => event.event === 'CUSTOMER_OPTED_OUT').length, 1);
});

test('reattempt flow still rejects invalid choices and schedules exactly one TMS action', async () => {
  const shipment = await tmsService.getShipment('DLV10001');
  const conversation = await startConversation('DLV10001');
  const timelineAfterStart = shipment.timeline.length;

  await sendMessage(conversation.conversation_id, 'yes');
  assert.match((await sendMessage(conversation.conversation_id, '2026-02-30')).data.messages[0].text, /valid date/i);
  assert.equal(shipment.timeline.length, timelineAfterStart);

  const date = nextAvailableDate();
  await sendMessage(conversation.conversation_id, date);
  assert.match((await sendMessage(conversation.conversation_id, 'not morning')).data.messages[0].text, /choose morning/i);
  assert.equal(shipment.timeline.length, timelineAfterStart);

  await sendMessage(conversation.conversation_id, 'I prefer evening');
  assert.match((await sendMessage(conversation.conversation_id, 'maybe')).data.messages[0].text, /CONFIRM/i);
  assert.equal(shipment.timeline.length, timelineAfterStart);

  const results = await Promise.all([
    sendMessage(conversation.conversation_id, 'CONFIRM'),
    sendMessage(conversation.conversation_id, 'CONFIRM')
  ]);
  assert.ok(results.every((result) => result.status === 200));
  assert.equal(shipment.status, 'reattempt_scheduled');
  assert.equal(shipment.reattempt.date, date);
  assert.equal(shipment.reattempt.slot, 'evening');
  assert.equal(shipment.timeline.filter((event) => event.event === 'REATTEMPT_SCHEDULED').length, 1);
});

test('dashboard shipments endpoint is available at the mounted public evaluation path', async () => {
  const response = await request('/api/eval/dashboard/shipments');

  assert.equal(response.status, 200);
  assert.ok(Array.isArray(response.data));
});

test('live dashboard fetches both statuses and preserves shipment display fields without credentials', async () => {
  const previousMode = process.env.TMS_MODE;
  const previousApiKey = process.env.TMS_API_KEY;
  const originalGetNdrs = tmsService.getNdrs;
  const originalConsoleInfo = console.info;
  const apiKey = 'dashboard-server-key';
  const diagnosticLogs = [];
  const liveShipment = {
    awb: 'LIVE-DASHBOARD-001',
    customer_name: 'Riya',
    status: 'ndr_open',
    address: {
      line1: '12 Market Road',
      landmark: 'Near the park',
      city: 'Pune',
      pincode: '411001'
    },
    payment_mode: 'COD',
    next_attempt: { date: '2026-12-28', slot: 'morning' },
    timeline: [{ event: 'NDR_CREATED', description: 'Delivery failed' }],
    tms_api_key: apiKey
  };
  let requestedStatus;

  process.env.TMS_MODE = 'live';
  process.env.TMS_API_KEY = apiKey;
  console.info = (...args) => diagnosticLogs.push(args.join(' '));
  tmsService.getNdrs = async (status) => {
    requestedStatus = status;
    return [liveShipment];
  };

  try {
    const response = await request('/api/eval/dashboard/shipments');

    assert.equal(response.status, 200);
    assert.equal(requestedStatus, 'all');
    assert.equal(response.data.length, 1);
    assert.equal(response.data[0].status, 'ndr_open');
    assert.deepEqual(response.data[0].address, liveShipment.address);
    assert.equal(response.data[0].payment_mode, 'COD');
    assert.deepEqual(response.data[0].next_attempt, liveShipment.next_attempt);
    assert.deepEqual(response.data[0].timeline, liveShipment.timeline);
    assert.equal(response.data[0].conversation_count, 0);
    assert.equal(JSON.stringify(response.data).includes(apiKey), false);
    assert.match(diagnosticLogs.join(' '), /request received/);
    assert.match(diagnosticLogs.join(' '), /Calling live TMS/);
    assert.match(diagnosticLogs.join(' '), /TMS response received/);
    assert.match(diagnosticLogs.join(' '), /Sending shipment response/);
    assert.equal(diagnosticLogs.join(' ').includes(apiKey), false);
  } finally {
    tmsService.getNdrs = originalGetNdrs;
    console.info = originalConsoleInfo;
    if (previousMode === undefined) {
      delete process.env.TMS_MODE;
    } else {
      process.env.TMS_MODE = previousMode;
    }
    if (previousApiKey === undefined) {
      delete process.env.TMS_API_KEY;
    } else {
      process.env.TMS_API_KEY = previousApiKey;
    }
  }
});

test('dashboard returns 504 and aborts a pending TMS read at its overall deadline', async () => {
  const previousMode = process.env.TMS_MODE;
  const previousApiKey = process.env.TMS_API_KEY;
  const previousSetTimeout = globalThis.setTimeout;
  const originalGetNdrs = tmsService.getNdrs;
  const originalConsoleInfo = console.info;
  const originalConsoleWarn = console.warn;
  const apiKey = 'dashboard-timeout-key';
  const diagnosticLogs = [];
  let tmsSignal;

  process.env.TMS_MODE = 'live';
  process.env.TMS_API_KEY = apiKey;
  console.info = (...args) => diagnosticLogs.push(args.join(' '));
  console.warn = (...args) => diagnosticLogs.push(args.join(' '));
  globalThis.setTimeout = (callback, timeoutMs, ...args) => (
    timeoutMs === 15_000
      ? previousSetTimeout(callback, 0, ...args)
      : previousSetTimeout(callback, timeoutMs, ...args)
  );
  tmsService.getNdrs = (_status, _requestKey, signal) => {
    tmsSignal = signal;
    return new Promise(() => {});
  };

  try {
    const response = await request('/api/eval/dashboard/shipments');

    assert.equal(response.status, 504);
    assert.equal(response.data.error, 'Failed to fetch shipments');
    assert.equal(response.data.details, 'Dashboard TMS request timed out');
    assert.equal(tmsSignal.aborted, true);
    assert.match(diagnosticLogs.join(' '), /request received/);
    assert.match(diagnosticLogs.join(' '), /Calling live TMS/);
    assert.match(diagnosticLogs.join(' '), /TMS request timed out/);
    assert.equal(diagnosticLogs.join(' ').includes(apiKey), false);
  } finally {
    tmsService.getNdrs = originalGetNdrs;
    console.info = originalConsoleInfo;
    console.warn = originalConsoleWarn;
    globalThis.setTimeout = previousSetTimeout;
    if (previousMode === undefined) {
      delete process.env.TMS_MODE;
    } else {
      process.env.TMS_MODE = previousMode;
    }
    if (previousApiKey === undefined) {
      delete process.env.TMS_API_KEY;
    } else {
      process.env.TMS_API_KEY = previousApiKey;
    }
  }
});

test('live dashboard returns a sanitized error when the TMS fetch fails', async () => {
  const previousMode = process.env.TMS_MODE;
  const previousApiKey = process.env.TMS_API_KEY;
  const originalGetNdrs = tmsService.getNdrs;
  const originalConsoleError = console.error;
  const apiKey = 'dashboard-server-key';
  const loggedErrors = [];

  process.env.TMS_MODE = 'live';
  process.env.TMS_API_KEY = apiKey;
  tmsService.getNdrs = async () => {
    throw new Error(`TMS rejected key ${apiKey}: service unavailable`);
  };
  console.error = (...args) => loggedErrors.push(args.join(' '));

  try {
    const response = await request('/api/eval/dashboard/shipments');

    assert.equal(response.status, 500);
    assert.equal(response.data.error, 'Failed to fetch shipments');
    assert.match(response.data.details, /service unavailable/);
    assert.equal(JSON.stringify(response.data).includes(apiKey), false);
    assert.equal(loggedErrors.join(' ').includes(apiKey), false);
  } finally {
    tmsService.getNdrs = originalGetNdrs;
    console.error = originalConsoleError;
    if (previousMode === undefined) {
      delete process.env.TMS_MODE;
    } else {
      process.env.TMS_MODE = previousMode;
    }
    if (previousApiKey === undefined) {
      delete process.env.TMS_API_KEY;
    } else {
      process.env.TMS_API_KEY = previousApiKey;
    }
  }
});

test('live dashboard returns the empty state when the global TMS key is missing', async () => {
  const previousMode = process.env.TMS_MODE;
  const previousApiKey = process.env.TMS_API_KEY;
  process.env.TMS_MODE = 'live';
  delete process.env.TMS_API_KEY;

  try {
    const response = await request('/api/eval/dashboard/shipments');

    assert.equal(response.status, 200);
    assert.deepEqual(response.data, []);
  } finally {
    if (previousMode === undefined) {
      delete process.env.TMS_MODE;
    } else {
      process.env.TMS_MODE = previousMode;
    }
    if (previousApiKey === undefined) {
      delete process.env.TMS_API_KEY;
    } else {
      process.env.TMS_API_KEY = previousApiKey;
    }
  }
});

test('production CORS allows the configured Vercel origin for dashboard, preflight, and errors', async () => {
  const frontendOrigin = 'https://delivvery-ndr-rescue-gilt.vercel.app';
  const originalIsProduction = config.isProduction;
  const originalFrontendUrl = config.frontendUrl;
  config.isProduction = true;
  config.frontendUrl = `${frontendOrigin}/ `;

  try {
    const dashboard = await request('/api/eval/dashboard/shipments', {
      headers: { Origin: frontendOrigin }
    });
    assert.equal(dashboard.status, 200);
    assert.equal(dashboard.data.length, 4);
    assert.equal(dashboard.headers?.['access-control-allow-origin'], frontendOrigin);

    const preflight = await fetch(`${baseUrl}/api/eval/dashboard/shipments`, {
      method: 'OPTIONS',
      headers: {
        Origin: frontendOrigin,
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'content-type'
      }
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), frontendOrigin);
    assert.match(preflight.headers.get('access-control-allow-methods'), /GET/);
    assert.match(preflight.headers.get('access-control-allow-headers'), /content-type/i);

    const unauthorized = await request('/api/orders', {
      headers: { Origin: frontendOrigin }
    });
    assert.equal(unauthorized.status, 401);
    assert.equal(unauthorized.headers?.['access-control-allow-origin'], frontendOrigin);

    const notFound = await request('/not-a-route', {
      headers: { Origin: frontendOrigin }
    });
    assert.equal(notFound.status, 404);
    assert.equal(notFound.headers?.['access-control-allow-origin'], frontendOrigin);
  } finally {
    config.isProduction = originalIsProduction;
    config.frontendUrl = originalFrontendUrl;
  }
});

test('dashboard includes all NDRs and human takeover pauses and resumes agent replies', async () => {
  const shipment = await tmsService.getShipment('DLV10001');
  const dashboardBefore = await request('/api/eval/dashboard/shipments');
  const priorConversationCount = dashboardBefore.data.find((row) => row.awb === 'DLV10001').conversation_count;
  const otherAwbConversationCount = dashboardBefore.data.find((row) => row.awb === 'DLV10002').conversation_count;
  const conversation = await startConversation('DLV10001');
  const originalStatus = shipment.status;

  const takeover = await request('/api/eval/dashboard/shipments/DLV10001/takeover', {
    method: 'PATCH',
    body: JSON.stringify({ active: true })
  });
  assert.equal(takeover.status, 200);
  assert.equal(shipment.assigned_to_human, true);
  assert.equal(shipment.status, 'human_takeover');
  assert.equal(shipment.timeline.at(-1).event, 'HUMAN_TAKEOVER');

  const paused = await sendMessage(conversation.conversation_id, 'no');
  assert.equal(paused.status, 409);
  assert.match(paused.data.error, /automated responses are paused/i);

  const dashboard = await request('/api/eval/dashboard/shipments');
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.data.length, 4);
  assert.ok(dashboard.data.some((row) => row.status === 'human_takeover'));
  assert.equal(dashboard.data.find((row) => row.awb === 'DLV10001').conversation_count, priorConversationCount + 1);
  assert.equal(
    dashboard.data.find((row) => row.awb === 'DLV10002').conversation_count,
    otherAwbConversationCount
  );
  assert.ok(dashboard.data.every((row) => row.timeline.some((event) => event.event === 'NDR_CREATED')));

  const released = await request('/api/eval/dashboard/shipments/DLV10001/takeover', {
    method: 'PATCH',
    body: JSON.stringify({ active: false })
  });
  assert.equal(released.status, 200);
  assert.equal(shipment.assigned_to_human, false);
  assert.equal(shipment.status, originalStatus);
  assert.equal(shipment.timeline.at(-1).event, 'AI_RESUMED');

  const resumed = await sendMessage(conversation.conversation_id, 'no');
  assert.equal(resumed.status, 200);
  assert.match(resumed.data.messages[0].text, /prepaid/i);
});

test('one-time reminder is available through conversation history', async () => {
  const previousDelay = process.env.EVAL_REMINDER_DELAY_MS;
  process.env.EVAL_REMINDER_DELAY_MS = '20';

  try {
    const conversation = await startConversation('DLV10004');
    await new Promise((resolve) => setTimeout(resolve, 40));

    const firstHistory = await request(`/api/eval/conversations/${conversation.conversation_id}`);
    assert.equal(firstHistory.status, 200);
    assert.equal(
      firstHistory.data.messages.filter((message) => /Reminder:|நினைவூட்டல்|याद दिलाना/.test(message.text)).length,
      1
    );

    const secondHistory = await request(`/api/eval/conversations/${conversation.conversation_id}`);
    assert.equal(
      secondHistory.data.messages.filter((message) => /Reminder:|நினைவூட்டல்|याद दिलाना/.test(message.text)).length,
      1
    );
  } finally {
    if (previousDelay === undefined) {
      delete process.env.EVAL_REMINDER_DELAY_MS;
    } else {
      process.env.EVAL_REMINDER_DELAY_MS = previousDelay;
    }
  }
});

test('invalid Gemini output falls back to the existing deterministic NDR response', async () => {
  const previousNormalizer = geminiIntentService.normalizeMessage;
  geminiIntentService.normalizeMessage = async () => null;

  try {
    const shipment = await tmsService.getShipment('DLV10001');
    const timelineLength = shipment.timeline.length;
    const originalStatus = shipment.status;
    const conversation = await startConversation('DLV10001');
    const response = await sendMessage(conversation.conversation_id, 'maybe');

    assert.equal(response.status, 200);
    assert.match(response.data.messages[0].text, /YES or NO/i);
    assert.equal(shipment.timeline.length, timelineLength + 2);
    assert.equal(shipment.status, originalStatus);
  } finally {
    geminiIntentService.normalizeMessage = previousNormalizer;
  }
});
