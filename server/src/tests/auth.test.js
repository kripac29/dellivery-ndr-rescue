import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import app, { createCorsOptions } from '../app.js';
import { authService } from '../services/authService.js';
import { config, validateProductionConfig, DEV_DEFAULT_JWT_SECRET } from '../config/env.js';
import { storage } from '../data/storage.js';

/**
 * In-memory HTTP dispatcher for Express app testing (zero TCP socket binding)
 */
async function executeRequest(method, urlPath, body = null, customHeaders = {}) {
  return new Promise((resolve, reject) => {
    try {
      const urlObj = new URL(urlPath, 'http://localhost');
      const clientIp = customHeaders['x-forwarded-for'] || '127.0.0.1';
      const reqHeaders = {
        'content-type': 'application/json',
        'x-forwarded-for': clientIp,
        ...customHeaders
      };

      const req = {
        method: method.toUpperCase(),
        url: urlPath,
        originalUrl: urlPath,
        path: urlObj.pathname,
        ip: clientIp,
        socket: { remoteAddress: clientIp },
        query: Object.fromEntries(urlObj.searchParams),
        headers: reqHeaders,
        body: body || {},
        rawBody: body ? Buffer.from(JSON.stringify(body)) : Buffer.from(''),
        get(headerName) {
          return reqHeaders[headerName.toLowerCase()];
        }
      };

      let statusCode = 200;
      let responseData = null;
      const responseHeaders = {};

      const res = {
        statusCode: 200,
        setHeader(name, val) {
          responseHeaders[name.toLowerCase()] = val;
          return this;
        },
        getHeader(name) {
          return responseHeaders[name.toLowerCase()];
        },
        status(code) {
          statusCode = code;
          this.statusCode = code;
          return this;
        },
        json(data) {
          responseData = data;
          resolve({ status: statusCode, body: responseData, headers: responseHeaders });
          return this;
        },
        send(data) {
          try {
            responseData = JSON.parse(data);
          } catch {
            responseData = data;
          }
          resolve({ status: statusCode, body: responseData, headers: responseHeaders });
          return this;
        },
        end() {
          resolve({ status: statusCode, body: responseData, headers: responseHeaders });
          return this;
        }
      };

      app.handle(req, res, (err) => {
        if (err) reject(err);
        else resolve({ status: statusCode, body: responseData, headers: responseHeaders });
      });
    } catch (err) {
      reject(err);
    }
  });
}

describe('Admin Authentication & Protected Routes Test Suite', () => {
  beforeEach(() => {
    storage.resetAll();
    config.admin.username = 'testadmin';
    config.admin.password = 'testpass123';
  });

  // 1. Successful Login
  test('1. Successful login: returns 200, signed token, and user profile', async () => {
    const res = await executeRequest('POST', '/api/admin/login', {
      username: 'testadmin',
      password: 'testpass123'
    }, { 'x-forwarded-for': '10.0.0.1' });

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.token, 'Must return a signed JWT token');
    assert.equal(res.body.user.username, 'testadmin');

    const decoded = authService.verifyToken(res.body.token);
    assert.equal(decoded.username, 'testadmin');
    assert.equal(decoded.role, 'admin');
  });

  // 2. Invalid Login Credentials
  test('2. Invalid login: returns 401 for incorrect password or username', async () => {
    const wrongPass = await executeRequest('POST', '/api/admin/login', {
      username: 'testadmin',
      password: 'wrong_password'
    }, { 'x-forwarded-for': '10.0.0.2' });
    assert.equal(wrongPass.status, 401);
    assert.equal(wrongPass.body.error, 'Unauthorized');

    const wrongUser = await executeRequest('POST', '/api/admin/login', {
      username: 'nonexistent_user',
      password: 'testpass123'
    }, { 'x-forwarded-for': '10.0.0.3' });
    assert.equal(wrongUser.status, 401);
  });

  // 3. Missing Credentials
  test('3. Missing credentials: returns 400 when username or password omitted', async () => {
    const res = await executeRequest('POST', '/api/admin/login', {
      username: 'testadmin'
    }, { 'x-forwarded-for': '10.0.0.4' });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /required/i);
  });

  // 4. Unauthenticated Access to Protected Order Endpoints
  test('4. Unauthenticated access: rejects GET /api/orders with 401 Unauthorized', async () => {
    const noToken = await executeRequest('GET', '/api/orders');
    assert.equal(noToken.status, 401);
    assert.equal(noToken.body.error, 'Unauthorized');
    assert.match(noToken.body.message, /Admin authentication required/i);

    const badToken = await executeRequest('GET', '/api/orders', null, {
      authorization: 'Bearer invalid.token.payload'
    });
    assert.equal(badToken.status, 401);

    const expiredToken = authService.generateToken({ exp: Math.floor(Date.now() / 1000) - 3600 });
    const expiredRes = await executeRequest('GET', '/api/orders', null, {
      authorization: `Bearer ${expiredToken}`
    });
    assert.equal(expiredRes.status, 401);
    assert.match(expiredRes.body.message, /expired/i);
  });

  // 5. Authenticated Access to Protected Order Endpoints
  test('5. Authenticated access: allows GET /api/orders with valid Bearer token', async () => {
    const validToken = authService.generateToken();
    const res = await executeRequest('GET', '/api/orders', null, {
      authorization: `Bearer ${validToken}`
    });

    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.orders));
  });

  // 6. Protection on Webhook Inspector Endpoints
  test('6. Webhook Inspector protection: rejects unauthenticated and allows authenticated access', async () => {
    const unauth = await executeRequest('GET', '/api/webhooks/events');
    assert.equal(unauth.status, 401);

    const validToken = authService.generateToken();
    const authRes = await executeRequest('GET', '/api/webhooks/events', null, {
      authorization: `Bearer ${validToken}`
    });
    assert.equal(authRes.status, 200);
    assert.ok(Array.isArray(authRes.body.events));
  });

  // 7. Public Customer Endpoints Remain Open
  test('7. Public endpoints: Customer simulator, catalog, and health check remain accessible without token', async () => {
    const chatRes = await executeRequest('POST', '/api/chat/message', {
      sessionId: 'public_customer_session',
      message: 'hi'
    });
    assert.equal(chatRes.status, 200);
    assert.equal(chatRes.body.state, 'GREETING');

    const prodRes = await executeRequest('GET', '/api/products');
    assert.equal(prodRes.status, 200);
    assert.ok(Array.isArray(prodRes.body));

    const healthRes = await executeRequest('GET', '/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.body.status, 'ok');
  });

  // 8. Admin Session Verification (GET /api/admin/me)
  test('8. Admin session check: GET /api/admin/me returns admin profile when valid', async () => {
    const validToken = authService.generateToken();
    const res = await executeRequest('GET', '/api/admin/me', null, {
      authorization: `Bearer ${validToken}`
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.authenticated, true);
    assert.equal(res.body.user.username, 'testadmin');
    assert.equal(res.body.user.role, 'admin');
  });

  // 9. Admin Logout
  test('9. Admin logout: POST /api/admin/logout returns 200 confirmation', async () => {
    const res = await executeRequest('POST', '/api/admin/logout');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
  });
});

describe('Security Fixes: Hardened JWT, Production Config, Rate Limiting & CORS', () => {
  // 10. Production Configuration Validation & Dev Fallbacks
  test('10. Production credential safety: rejects missing credentials or dev secret in production', () => {
    // Non-production allows missing vars
    const devCheck = validateProductionConfig({ NODE_ENV: 'development' });
    assert.equal(devCheck.valid, true);

    // Production with missing username
    assert.throws(() => {
      validateProductionConfig({
        NODE_ENV: 'production',
        ADMIN_PASSWORD: 'secretpassword',
        ADMIN_JWT_SECRET: 'high-entropy-prod-secret',
        FRONTEND_URL: 'https://wa-shop.vercel.app'
      });
    }, /ADMIN_USERNAME is required in production/i);

    // Production with default dev JWT secret
    assert.throws(() => {
      validateProductionConfig({
        NODE_ENV: 'production',
        ADMIN_USERNAME: 'prodadmin',
        ADMIN_PASSWORD: 'secretpassword',
        ADMIN_JWT_SECRET: DEV_DEFAULT_JWT_SECRET,
        FRONTEND_URL: 'https://wa-shop.vercel.app'
      });
    }, /must not use the known development fallback secret in production/i);

    // Production missing FRONTEND_URL
    assert.throws(() => {
      validateProductionConfig({
        NODE_ENV: 'production',
        ADMIN_USERNAME: 'prodadmin',
        ADMIN_PASSWORD: 'secretpassword',
        ADMIN_JWT_SECRET: 'super-secure-production-jwt-key'
      });
    }, /FRONTEND_URL is required in production/i);

    // Production valid config
    const validProd = validateProductionConfig({
      NODE_ENV: 'production',
      ADMIN_USERNAME: 'prodadmin',
      ADMIN_PASSWORD: 'secretpassword',
      ADMIN_JWT_SECRET: 'super-secure-production-jwt-key',
      FRONTEND_URL: 'https://wa-shop.vercel.app'
    });
    assert.equal(validProd.valid, true);

    const liveTmsWithoutEnvironmentKey = validateProductionConfig({
      NODE_ENV: 'production',
      ADMIN_USERNAME: 'prodadmin',
      ADMIN_PASSWORD: 'secretpassword',
      ADMIN_JWT_SECRET: 'super-secure-production-jwt-key',
      FRONTEND_URL: 'https://wa-shop.vercel.app',
      TMS_MODE: 'live'
    });
    assert.equal(liveTmsWithoutEnvironmentKey.valid, true);

    const liveTmsWithEmptyEnvironmentKey = validateProductionConfig({
      NODE_ENV: 'production',
      ADMIN_USERNAME: 'prodadmin',
      ADMIN_PASSWORD: 'secretpassword',
      ADMIN_JWT_SECRET: 'super-secure-production-jwt-key',
      FRONTEND_URL: 'https://wa-shop.vercel.app',
      TMS_MODE: 'live',
      TMS_API_KEY: ''
    });
    assert.equal(liveTmsWithEmptyEnvironmentKey.valid, true);

    assert.throws(() => validateProductionConfig({
      NODE_ENV: 'production',
      ADMIN_USERNAME: 'prodadmin',
      ADMIN_PASSWORD: 'secretpassword',
      ADMIN_JWT_SECRET: 'super-secure-production-jwt-key',
      FRONTEND_URL: 'https://wa-shop.vercel.app',
      TMS_MODE: 'invalid'
    }), /TMS_MODE must be either/i);

    assert.throws(() => validateProductionConfig({
      NODE_ENV: 'production',
      ADMIN_USERNAME: 'prodadmin',
      ADMIN_PASSWORD: 'secretpassword',
      ADMIN_JWT_SECRET: 'super-secure-production-jwt-key',
      FRONTEND_URL: 'https://wa-shop.vercel.app',
      TMS_BASE_URL: 'not-a-url'
    }), /TMS_BASE_URL must be a valid absolute URL/i);

    assert.throws(() => validateProductionConfig({
      NODE_ENV: 'production',
      ADMIN_USERNAME: 'prodadmin',
      ADMIN_PASSWORD: 'secretpassword',
      ADMIN_JWT_SECRET: 'super-secure-production-jwt-key',
      FRONTEND_URL: 'https://wa-shop.vercel.app',
      META_APP_SECRET: 'configured'
    }), /META_VERIFY_TOKEN is required/i);

    const validLiveTms = validateProductionConfig({
      NODE_ENV: 'production',
      ADMIN_USERNAME: 'prodadmin',
      ADMIN_PASSWORD: 'secretpassword',
      ADMIN_JWT_SECRET: 'super-secure-production-jwt-key',
      FRONTEND_URL: 'https://wa-shop.vercel.app',
      TMS_MODE: 'live',
      TMS_API_KEY: 'test-only-tms-key',
      TMS_BASE_URL: 'https://tms.example'
    });
    assert.equal(validLiveTms.valid, true);
  });

  // 11. Rate Limiting on /api/admin/login
  test('11. Rate limiting: enforces maximum 5 attempts per IP and returns HTTP 429', async () => {
    const testIp = '198.51.100.42';

    // 5 attempts should not return 429
    for (let i = 0; i < 5; i++) {
      const res = await executeRequest('POST', '/api/admin/login', {
        username: 'testadmin',
        password: 'wrong_password'
      }, { 'x-forwarded-for': testIp });
      assert.equal(res.status, 401, `Attempt ${i + 1} should be 401`);
    }

    // 6th attempt from the same IP must trigger rate limiter (429)
    const rateLimitedRes = await executeRequest('POST', '/api/admin/login', {
      username: 'testadmin',
      password: 'testpass123'
    }, { 'x-forwarded-for': testIp });

    assert.equal(rateLimitedRes.status, 429);
    assert.equal(rateLimitedRes.body.error, 'Too Many Requests');
    assert.match(rateLimitedRes.body.message, /Too many login attempts/i);
  });

  // 12. CORS Configuration
  test('12. CORS: allows all origins in development and restricts to FRONTEND_URL in production', (t, done) => {
    // Development mode
    const devCors = createCorsOptions({ isProduction: false, frontendUrl: '' });
    devCors.origin('https://random-site.com', (err, allow) => {
      assert.equal(err, null);
      assert.equal(allow, true);
    });

    // Production mode - matched origin
    const prodCors = createCorsOptions({
      isProduction: true,
      frontendUrl: 'https://wa-shop.vercel.app'
    });

    prodCors.origin('https://wa-shop.vercel.app', (err, allow) => {
      assert.equal(err, null);
      assert.equal(allow, true);
    });

    // Production mode - server-to-server or Meta webhook without origin
    prodCors.origin(undefined, (err, allow) => {
      assert.equal(err, null);
      assert.equal(allow, true);
    });

    // Production mode - untrusted foreign origin
    prodCors.origin('https://malicious-site.com', (err, allow) => {
      assert.equal(err, null);
      assert.equal(allow, false, 'Untrusted origin should be denied in production');
      done();
    });
  });

  // 13. JWT Hardening: Altered Signatures
  test('13. JWT Hardening: rejects altered or forged signatures', () => {
    const validToken = authService.generateToken();
    const parts = validToken.split('.');
    // Alter signature by changing last character
    const tamperedSig = parts[2].slice(0, -1) + (parts[2].endsWith('a') ? 'b' : 'a');
    const tamperedToken = `${parts[0]}.${parts[1]}.${tamperedSig}`;

    assert.throws(() => {
      authService.verifyToken(tamperedToken);
    }, /INVALID_SIGNATURE/);
  });

  // 14. JWT Hardening: Wrong Algorithm in Header
  test('14. JWT Hardening: rejects wrong algorithms (none, RS256) or invalid headers', () => {
    const base64Url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');

    // Test 'none' algorithm
    const noneHeader = base64Url({ alg: 'none', typ: 'JWT' });
    const payload = base64Url({ sub: 'admin', exp: Math.floor(Date.now() / 1000) + 3600 });
    const noneToken = `${noneHeader}.${payload}.fakesignature`;

    assert.throws(() => {
      authService.verifyToken(noneToken);
    }, /INVALID_ALGORITHM/);

    // Test 'RS256' algorithm
    const rsHeader = base64Url({ alg: 'RS256', typ: 'JWT' });
    const rsToken = `${rsHeader}.${payload}.fakesignature`;

    assert.throws(() => {
      authService.verifyToken(rsToken);
    }, /INVALID_ALGORITHM/);
  });

  // 15. JWT Hardening: Missing or Invalid Expiration
  test('15. JWT Hardening: rejects tokens with missing or non-numeric expiration', () => {
    const base64Url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
    const header = base64Url({ alg: 'HS256', typ: 'JWT' });

    // Missing exp
    const payloadNoExp = base64Url({ sub: 'admin', username: 'admin' });
    const dataNoExp = `${header}.${payloadNoExp}`;
    const hmacNoExp = crypto.createHmac('sha256', config.admin.jwtSecret).update(dataNoExp).digest('base64url');
    const tokenNoExp = `${dataNoExp}.${hmacNoExp}`;

    assert.throws(() => {
      authService.verifyToken(tokenNoExp);
    }, /INVALID_EXPIRATION/);

    // String exp instead of number
    const payloadStrExp = base64Url({ sub: 'admin', exp: 'tomorrow' });
    const dataStrExp = `${header}.${payloadStrExp}`;
    const hmacStrExp = crypto.createHmac('sha256', config.admin.jwtSecret).update(dataStrExp).digest('base64url');
    const tokenStrExp = `${dataStrExp}.${hmacStrExp}`;

    assert.throws(() => {
      authService.verifyToken(tokenStrExp);
    }, /INVALID_EXPIRATION/);
  });

  // 16. JWT Hardening: Expired Tokens (exp <= current time)
  test('16. JWT Hardening: rejects expired tokens', () => {
    const expiredToken = authService.generateToken({ exp: Math.floor(Date.now() / 1000) - 10 });
    assert.throws(() => {
      authService.verifyToken(expiredToken);
    }, /TOKEN_EXPIRED/);
  });
});
