import crypto from 'node:crypto';
import { config } from '../config/env.js';

/**
 * Hardened Authentication Service for WA.Shop Admin Dashboard
 * Uses standard HMAC-SHA256 signed JWT tokens generated via native node:crypto.
 * Fully compatible with cross-domain SPA architectures (Vercel frontend + Render backend).
 */
class AuthService {
  /**
   * Generates a signed HMAC-SHA256 JWT for the admin
   * @param {Object} [customPayload] Additional payload properties
   * @returns {string} Signed JWT token string
   */
  generateToken(customPayload = {}) {
    const header = {
      alg: 'HS256',
      typ: 'JWT'
    };

    const now = Math.floor(Date.now() / 1000);
    const payload = {
      sub: config.admin.username,
      username: config.admin.username,
      role: 'admin',
      iat: now,
      exp: now + (24 * 60 * 60), // 24 hours expiration
      ...customPayload
    };

    const base64Url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
    const headerEncoded = base64Url(header);
    const payloadEncoded = base64Url(payload);
    const dataToSign = `${headerEncoded}.${payloadEncoded}`;

    const hmac = crypto.createHmac('sha256', config.admin.jwtSecret);
    hmac.update(dataToSign);
    const signature = hmac.digest('base64url');

    return `${dataToSign}.${signature}`;
  }

  /**
   * Verifies an HMAC-SHA256 JWT token using hardened header and payload checks,
   * expiration validation, and timing-safe signature comparison.
   *
   * @param {string} token
   * @returns {Object} Decoded token payload
   */
  verifyToken(token) {
    if (!token || typeof token !== 'string') {
      throw new Error('TOKEN_MISSING');
    }

    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new Error('TOKEN_MALFORMED');
    }

    const [headerB64, payloadB64, signature] = parts;
    if (!headerB64 || !payloadB64 || !signature) {
      throw new Error('TOKEN_MALFORMED');
    }

    // 1. Explicitly decode and validate the JWT header
    let header;
    try {
      header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    } catch {
      throw new Error('INVALID_HEADER');
    }

    if (!header || typeof header !== 'object') {
      throw new Error('INVALID_HEADER');
    }

    if (header.alg !== 'HS256' || header.typ !== 'JWT') {
      throw new Error('INVALID_ALGORITHM');
    }

    // 2. Timing-safe HMAC-SHA256 Signature Verification
    const dataToVerify = `${headerB64}.${payloadB64}`;
    const hmac = crypto.createHmac('sha256', config.admin.jwtSecret);
    hmac.update(dataToVerify);
    const expectedSig = hmac.digest('base64url');

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new Error('INVALID_SIGNATURE');
    }

    // 3. Decode and validate Payload
    let payload;
    try {
      payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    } catch {
      throw new Error('INVALID_PAYLOAD');
    }

    if (!payload || typeof payload !== 'object') {
      throw new Error('INVALID_PAYLOAD');
    }

    // 4. Require valid numeric expiration claim (exp <= current time rejected)
    if (typeof payload.exp !== 'number' || Number.isNaN(payload.exp)) {
      throw new Error('INVALID_EXPIRATION');
    }

    const now = Math.floor(Date.now() / 1000);
    if (payload.exp <= now) {
      throw new Error('TOKEN_EXPIRED');
    }

    return payload;
  }

  /**
   * Authenticates admin credentials using timing-safe string comparison
   * @param {string} username
   * @param {string} password
   * @returns {{ token: string, user: { username: string } } | null}
   */
  authenticate(username, password) {
    if (!username || !password) return null;

    const expectedUser = config.admin.username;
    const expectedPass = config.admin.password;

    if (!expectedUser || !expectedPass) {
      return null;
    }

    const userMatch = this.safeCompare(String(username).trim(), expectedUser);
    const passMatch = this.safeCompare(String(password), expectedPass);

    if (!userMatch || !passMatch) {
      return null;
    }

    const token = this.generateToken({ username: expectedUser });
    return {
      token,
      user: { username: expectedUser }
    };
  }

  /**
   * Timing-safe string comparison to prevent timing leak attacks
   */
  safeCompare(a, b) {
    const bufA = Buffer.from(String(a));
    const bufB = Buffer.from(String(b));
    if (bufA.length !== bufB.length) {
      crypto.timingSafeEqual(bufA, bufA);
      return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
  }
}

export const authService = new AuthService();
