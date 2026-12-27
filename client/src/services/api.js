/**
 * Centralized API service for WA.Shop frontend
 * Supports dynamic production API base URL (Vercel -> Render cross-domain)
 * and secure Bearer token authentication for admin endpoints.
 */

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const ADMIN_TOKEN_KEY = 'wa_shop_admin_token';

export function apiUrl(path) {
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

// --- Auth Token Utilities ---
export function getAdminToken() {
  return localStorage.getItem(ADMIN_TOKEN_KEY);
}

export function setAdminToken(token) {
  if (token) {
    localStorage.setItem(ADMIN_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
  }
}

export function removeAdminToken() {
  localStorage.removeItem(ADMIN_TOKEN_KEY);
}

function getAuthHeaders() {
  const token = getAdminToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function handleAuthResponse(res) {
  if (res.status === 401) {
    removeAdminToken();
    window.dispatchEvent(new CustomEvent('auth:unauthorized'));
    throw new Error('UNAUTHORIZED');
  }
}

// --- Admin Authentication APIs ---
export async function loginAdmin(username, password) {
  const res = await fetch(`${API_BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || 'Authentication failed');
  }

  if (data.token) {
    setAdminToken(data.token);
  }
  return data;
}

export async function logoutAdmin() {
  const token = getAdminToken();
  if (token) {
    try {
      await fetch(`${API_BASE}/api/admin/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() }
      });
    } catch {
      // Ignore network failures on logout
    }
  }
  removeAdminToken();
}

export async function getAdminProfile() {
  const token = getAdminToken();
  if (!token) return null;

  try {
    const res = await fetch(`${API_BASE}/api/admin/me`, {
      headers: { ...getAuthHeaders() }
    });
    if (!res.ok) {
      removeAdminToken();
      return null;
    }
    const data = await res.json();
    return data.user || null;
  } catch {
    return null;
  }
}

// --- Public Customer Chatbot & Catalog APIs ---
export async function sendChatMessage(sessionId, message) {
  const res = await fetch(`${API_BASE}/api/chat/message`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, message })
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function getChatSession(sessionId) {
  const res = await fetch(`${API_BASE}/api/chat/session/${sessionId}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function resetChatSession(sessionId) {
  const res = await fetch(`${API_BASE}/api/chat/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId })
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function getProducts() {
  const res = await fetch(`${API_BASE}/api/products`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// --- Protected Admin Dashboard APIs ---
export async function getOrders(status = 'ALL', search = '') {
  const params = new URLSearchParams();
  if (status && status !== 'ALL') params.append('status', status);
  if (search && search.trim() !== '') params.append('search', search.trim());

  const res = await fetch(`${API_BASE}/api/orders?${params.toString()}`, {
    headers: { ...getAuthHeaders() }
  });

  handleAuthResponse(res);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function getOrderStats() {
  const res = await fetch(`${API_BASE}/api/orders/stats`, {
    headers: { ...getAuthHeaders() }
  });

  handleAuthResponse(res);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function updateOrderStatus(orderId, status) {
  const res = await fetch(`${API_BASE}/api/orders/${orderId}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders()
    },
    body: JSON.stringify({ status })
  });

  handleAuthResponse(res);
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function getWebhookEvents(limit = 50) {
  const res = await fetch(`${API_BASE}/api/webhooks/events?limit=${limit}`, {
    headers: { ...getAuthHeaders() }
  });

  handleAuthResponse(res);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function clearWebhookEvents() {
  const res = await fetch(`${API_BASE}/api/webhooks/events`, {
    method: 'DELETE',
    headers: { ...getAuthHeaders() }
  });

  handleAuthResponse(res);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// --- Webhook Testing & Health APIs ---
export async function triggerWebhookPayload(payload) {
  const res = await fetch(`${API_BASE}/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

export async function verifyWebhookToken(token, challenge = 'test_challenge_123') {
  const res = await fetch(
    `${API_BASE}/webhook?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(token)}&hub.challenge=${encodeURIComponent(challenge)}`
  );
  const text = await res.text();
  return { status: res.status, ok: res.ok, text };
}

export async function checkServerHealth() {
  const res = await fetch(`${API_BASE}/api/health`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
