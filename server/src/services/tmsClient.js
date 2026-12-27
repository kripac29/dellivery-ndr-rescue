
const BASE_URL =
  (process.env.TMS_BASE_URL || 'https://d2fx6o52qv8n2b.cloudfront.net').replace(/\/+$/, '');

const API_KEY = process.env.TMS_API_KEY;

const MIN_REQUEST_INTERVAL = 2100;
let lastRequestTime = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForRateLimit() {
  const now = Date.now();
  const wait = MIN_REQUEST_INTERVAL - (now - lastRequestTime);

  if (wait > 0) await sleep(wait);

  lastRequestTime = Date.now();
}

async function request(path, options = {}) {
  if (!API_KEY) {
    throw new Error('TMS_API_KEY is not configured');
  }

  const {
    method = 'GET',
    body,
    idempotencyKey
  } = options;

  const headers = {
    Authorization: `Bearer ${API_KEY}`,
    'Content-Type': 'application/json'
  };

  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  for (let attempt = 0; attempt < 4; attempt++) {
    await waitForRateLimit();

    try {
      const response = await fetch(`${BASE_URL}${path}`, {
        method,
        headers,
        ...(body !== undefined
          ? { body: JSON.stringify(body) }
          : {})
      });

      if (response.status === 429) {
        const retryAfter = Number(
          response.headers.get('Retry-After') || 2
        );

        await sleep(retryAfter * 1000);
        continue;
      }

      if (response.status >= 500 && attempt < 3) {
        await sleep(1000 * (2 ** attempt));
        continue;
      }

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data?.error?.message ||
          `TMS request failed: ${response.status}`
        );
      }

      return data;
    } catch (error) {
      if (attempt === 3) throw error;

      // Retry network errors, but not application/HTTP errors.
      if (error.message.startsWith('TMS request failed:')) {
        throw error;
      }

      await sleep(1000 * (2 ** attempt));
    }
  }

  throw new Error('TMS request failed after retries');
}

export const tmsClient = {
  async getNdrs(status = 'open') {
    const results = [];
    let page = 1;

    while (true) {
      const data = await request(
        `/v1/ndr?status=${status}&page=${page}&per_page=50`
      );

      const events = data.ndrs || data.events || data.data || [];
      results.push(...events);

      if (!data.next_page) break;

      page = data.next_page;
    }

    return results;
  },

  getNdrByAwb(awb) {
    return request(`/v1/ndr?awb=${encodeURIComponent(awb)}`);
  },

  getShipment(awb) {
    return request(`/v1/shipments/${encodeURIComponent(awb)}`);
  },

  scheduleReattempt(awb, details, idempotencyKey) {
    return request(
      `/v1/shipments/${encodeURIComponent(awb)}/reattempt`,
      {
        method: 'POST',
        body: details,
        idempotencyKey
      }
    );
  },

  updateAddress(awb, details, idempotencyKey) {
    return request(
      `/v1/shipments/${encodeURIComponent(awb)}/address`,
      {
        method: 'POST',
        body: details,
        idempotencyKey
      }
    );
  },

  switchToPrepaid(awb, idempotencyKey) {
    return request(
      `/v1/shipments/${encodeURIComponent(awb)}/payment-mode`,
      {
        method: 'POST',
        body: { mode: 'prepaid' },
        idempotencyKey
      }
    );
  },

  confirmRto(awb, reason, idempotencyKey) {
    return request(
      `/v1/shipments/${encodeURIComponent(awb)}/rto`,
      {
        method: 'POST',
        body: { reason },
        idempotencyKey
      }
    );
  },

  optOut(awb, idempotencyKey) {
    return request(
      `/v1/shipments/${encodeURIComponent(awb)}/opt-out`,
      {
        method: 'POST',
        body: {},
        idempotencyKey
      }
    );
  },

  checkPincode(pincode) {
    return request(`/v1/pincodes/${encodeURIComponent(pincode)}`);
  },

  registerWebhook(url) {
    return request('/v1/webhooks', {
      method: 'POST',
      body: { url },
      idempotencyKey: `webhook-${url}`
    });
  }
};
