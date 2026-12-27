
const BASE_URL =
  (process.env.TMS_BASE_URL || 'https://d2fx6o52qv8n2b.cloudfront.net').replace(/\/+$/, '');

const MIN_REQUEST_INTERVAL = 2100;
const REQUEST_TIMEOUT_MS = 10_000;
let lastRequestTime = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForRateLimit() {
  const now = Date.now();
  const wait = MIN_REQUEST_INTERVAL - (now - lastRequestTime);

  if (wait > 0) await sleep(wait);

  lastRequestTime = Date.now();
}

async function request(path, options = {}) {
  const apiKey = options.apiKey ?? process.env.TMS_API_KEY;
  if (!apiKey) {
    throw new Error('TMS_API_KEY is not configured');
  }

  const {
    method = 'GET',
    body,
    idempotencyKey
  } = options;

  const headers = {
    Authorization: `Bearer ${apiKey}`,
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
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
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
      if (attempt === 3) {
        if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
          throw new Error(`TMS request timed out after ${REQUEST_TIMEOUT_MS}ms`);
        }
        throw error;
      }

      // Retry network errors, but not application/HTTP errors.
      const errorMessage = error?.message || String(error);
      if (errorMessage.startsWith('TMS request failed:')) {
        throw error;
      }

      await sleep(1000 * (2 ** attempt));
    }
  }

  throw new Error('TMS request failed after retries');
}

async function getNdrsForStatus(status, apiKey) {
  const results = [];
  const requestedPages = new Set();
  let page = 1;

  while (true) {
    if (requestedPages.has(page)) {
      throw new Error(`TMS returned a repeated NDR page for status "${status}"`);
    }
    requestedPages.add(page);

    const data = await request(
      `/v1/ndr?status=${encodeURIComponent(status)}&page=${page}&per_page=50`,
      { apiKey }
    );

    const events = data.ndrs ?? data.events ?? data.data;
    if (!Array.isArray(events)) {
      throw new Error('TMS returned an invalid NDR page');
    }
    results.push(...events);

    if (data.next_page === null) break;
    if (data.next_page === undefined) {
      throw new Error('TMS NDR page is missing next_page');
    }

    const nextPage = Number(data.next_page);
    if (!Number.isSafeInteger(nextPage) || nextPage < 1) {
      throw new Error('TMS returned an invalid next_page');
    }
    if (requestedPages.has(nextPage)) {
      throw new Error(`TMS returned a repeated NDR page for status "${status}"`);
    }

    page = nextPage;
  }

  return results;
}

export const tmsClient = {
  async getNdrs(status = 'open', apiKey) {
    const results = [];

    const statuses = status === 'all' ? ['open', 'closed'] : [status];
    for (const ndrStatus of statuses) {
      results.push(...await getNdrsForStatus(ndrStatus, apiKey));
    }

    return results;
  },

  getNdrByAwb(awb, apiKey) {
    return request(`/v1/ndr?awb=${encodeURIComponent(awb)}`, { apiKey });
  },

  getShipment(awb, apiKey) {
    return request(`/v1/shipments/${encodeURIComponent(awb)}`, { apiKey });
  },

  scheduleReattempt(awb, details, idempotencyKey, apiKey) {
    return request(
      `/v1/shipments/${encodeURIComponent(awb)}/reattempt`,
      {
        method: 'POST',
        body: details,
        idempotencyKey,
        apiKey
      }
    );
  },

  updateAddress(awb, details, idempotencyKey, apiKey) {
    return request(
      `/v1/shipments/${encodeURIComponent(awb)}/address`,
      {
        method: 'POST',
        body: details,
        idempotencyKey,
        apiKey
      }
    );
  },

  switchToPrepaid(awb, idempotencyKey, apiKey) {
    return request(
      `/v1/shipments/${encodeURIComponent(awb)}/payment-mode`,
      {
        method: 'POST',
        body: { mode: 'prepaid' },
        idempotencyKey,
        apiKey
      }
    );
  },

  confirmRto(awb, reason, idempotencyKey, apiKey) {
    return request(
      `/v1/shipments/${encodeURIComponent(awb)}/rto`,
      {
        method: 'POST',
        body: { reason },
        idempotencyKey,
        apiKey
      }
    );
  },

  optOut(awb, idempotencyKey, apiKey) {
    return request(
      `/v1/shipments/${encodeURIComponent(awb)}/opt-out`,
      {
        method: 'POST',
        body: {},
        idempotencyKey,
        apiKey
      }
    );
  },

  setHumanTakeover(awb, active, idempotencyKey, apiKey) {
    return request(
      `/v1/shipments/${encodeURIComponent(awb)}/takeover`,
      {
        method: 'PATCH',
        body: { active },
        idempotencyKey,
        apiKey
      }
    );
  },

  checkPincode(pincode, apiKey) {
    return request(`/v1/pincodes/${encodeURIComponent(pincode)}`, { apiKey });
  },

  registerWebhook(url, apiKey) {
    return request('/v1/webhooks', {
      method: 'POST',
      body: { url },
      idempotencyKey: `webhook-${url}`,
      apiKey
    });
  }
};
