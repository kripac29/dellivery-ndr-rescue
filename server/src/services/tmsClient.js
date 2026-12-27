
const configuredBaseUrl = process.env.TMS_BASE_URL?.trim();
const BASE_URL =
  (configuredBaseUrl || 'https://d2fx6o52qv8n2b.cloudfront.net').replace(/\/+$/, '');
const BASE_URL_SOURCE = configuredBaseUrl ? 'environment' : 'default';
const LOG_SAFE_BASE_URL = (() => {
  try {
    const url = new URL(BASE_URL);
    const hasBasePath = url.pathname.replace(/\/+$/, '') !== '';
    return `${url.origin}${hasBasePath ? ' [path-configured]' : ''}`;
  } catch {
    return 'invalid';
  }
})();

const MIN_REQUEST_INTERVAL = 2100;
const REQUEST_TIMEOUT_MS = 10_000;
let lastRequestTime = 0;

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) {
    reject(signal.reason || new Error('TMS request aborted'));
    return;
  }

  const onAbort = () => {
    clearTimeout(timer);
    reject(signal.reason || new Error('TMS request aborted'));
  };
  const timer = setTimeout(() => {
    signal?.removeEventListener('abort', onAbort);
    resolve();
  }, ms);

  signal?.addEventListener('abort', onAbort, { once: true });
  if (signal?.aborted) onAbort();
});

async function waitForRateLimit(signal) {
  const now = Date.now();
  const wait = MIN_REQUEST_INTERVAL - (now - lastRequestTime);

  if (wait > 0) await sleep(wait, signal);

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
    idempotencyKey,
    signal: requestSignal,
    ndrPage
  } = options;

  const headers = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json'
  };

  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  for (let attempt = 0; attempt < 4; attempt++) {
    if (requestSignal?.aborted) {
      throw requestSignal.reason || new Error('TMS request aborted');
    }

    await waitForRateLimit(requestSignal);
    if (requestSignal?.aborted) {
      throw requestSignal.reason || new Error('TMS request aborted');
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort(new DOMException('TMS request timed out', 'TimeoutError'));
    }, REQUEST_TIMEOUT_MS);
    const abortFromRequest = () => controller.abort(requestSignal.reason);
    requestSignal?.addEventListener('abort', abortFromRequest, { once: true });
    if (requestSignal?.aborted) abortFromRequest();
    let retryDelay = 0;
    const attemptStartedAt = performance.now();

    if (ndrPage) {
      console.info(
        `[TMS] NDR request id=${ndrPage.requestId || 'unassigned'} ` +
        `base=${LOG_SAFE_BASE_URL} base_source=${BASE_URL_SOURCE} status=${ndrPage.status} ` +
        `page=${ndrPage.page} per_page=${ndrPage.perPage} attempt=${attempt + 1}/4 ` +
        `retry_count=${attempt} auth_header=Bearer [REDACTED]`
      );
    }

    try {
      const response = await fetch(`${BASE_URL}${path}`, {
        method,
        headers,
        signal: controller.signal,
        ...(body !== undefined
          ? { body: JSON.stringify(body) }
          : {})
      });

      if (ndrPage) {
        console.info(
          `[TMS] NDR response id=${ndrPage.requestId || 'unassigned'} ` +
          `status=${ndrPage.status} page=${ndrPage.page} ` +
          `attempt=${attempt + 1}/4 http_status=${response.status} ` +
          `elapsed_ms=${Math.round(performance.now() - attemptStartedAt)}`
        );
      }

      if (response.status === 429) {
        retryDelay = Number(response.headers.get('Retry-After') || 2) * 1000;
        if (ndrPage) {
          console.warn(
            `[TMS] NDR retry id=${ndrPage.requestId || 'unassigned'} ` +
            `status=${ndrPage.status} page=${ndrPage.page} ` +
            `retry_count=${attempt + 1} reason=429 retry_after_ms=${retryDelay}`
          );
        }
      } else if (response.status >= 500 && attempt < 3) {
        retryDelay = 1000 * (2 ** attempt);
        if (ndrPage) {
          console.warn(
            `[TMS] NDR retry id=${ndrPage.requestId || 'unassigned'} ` +
            `status=${ndrPage.status} page=${ndrPage.page} ` +
            `retry_count=${attempt + 1} reason=5xx delay_ms=${retryDelay}`
          );
        }
      } else {
        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          const error = new Error(
            data?.error?.message || `TMS request failed: ${response.status}`
          );
          error.code = 'TMS_HTTP_ERROR';
          throw error;
        }

        return data;
      }
    } catch (error) {
      if (ndrPage) {
        console.warn(
          `[TMS] NDR attempt failed id=${ndrPage.requestId || 'unassigned'} ` +
          `status=${ndrPage.status} page=${ndrPage.page} ` +
          `attempt=${attempt + 1}/4 retry_count=${attempt} ` +
          `error_type=${error?.name || 'Error'} ` +
          `elapsed_ms=${Math.round(performance.now() - attemptStartedAt)}`
        );
      }
      if (requestSignal?.aborted) {
        throw requestSignal.reason || error;
      }
      if (error?.code === 'TMS_HTTP_ERROR') throw error;
      if (attempt === 3) {
        if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
          throw new Error(`TMS request timed out after ${REQUEST_TIMEOUT_MS}ms`);
        }
        throw error;
      }

      // Retry network errors, but not application/HTTP errors.
      retryDelay = 1000 * (2 ** attempt);
    } finally {
      clearTimeout(timeoutId);
      requestSignal?.removeEventListener('abort', abortFromRequest);
    }

    if (retryDelay > 0) await sleep(retryDelay, requestSignal);
  }

  throw new Error('TMS request failed after retries');
}

async function getNdrsForStatus(status, apiKey, signal, requestId) {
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
      {
        apiKey,
        signal,
        ndrPage: { requestId, status, page, perPage: 50 }
      }
    );

    const eventsSource = data?.ndrs !== undefined
      ? 'ndrs'
      : data?.events !== undefined
        ? 'events'
        : data?.data !== undefined
          ? 'data'
          : 'missing';
    const events = data?.ndrs ?? data?.events ?? data?.data;
    if (!Array.isArray(events)) {
      console.error(
        `[TMS] NDR invalid response id=${requestId || 'unassigned'} ` +
        `status=${status} page=${page} event_list_field=${eventsSource}`
      );
      throw new Error('TMS returned an invalid NDR page');
    }
    results.push(...events);
    const nextPageForLog = data?.next_page === null
      ? 'null'
      : Number.isSafeInteger(Number(data?.next_page))
        ? String(Number(data?.next_page))
        : data?.next_page === undefined
          ? 'missing'
          : 'invalid';
    console.info(
      `[TMS] NDR page parsed id=${requestId || 'unassigned'} ` +
      `status=${status} page=${page} count=${events.length} ` +
      `next_page=${nextPageForLog}`
    );

    if (data?.next_page === null) break;
    if (data?.next_page === undefined) {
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
  async getNdrs(status = 'open', apiKey, signal, requestId) {
    const results = [];

    const statuses = status === 'all' ? ['open', 'closed'] : [status];
    for (const ndrStatus of statuses) {
      results.push(...await getNdrsForStatus(ndrStatus, apiKey, signal, requestId));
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
