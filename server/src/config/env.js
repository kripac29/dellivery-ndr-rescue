import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 1. Load server/.env if it exists
const serverEnvPath = path.resolve(__dirname, '../../.env');
if (fs.existsSync(serverEnvPath)) {
  dotenv.config({ path: serverEnvPath });
}

// 2. Fall back / complement with root .env if it exists
const rootEnvPath = path.resolve(__dirname, '../../../.env');
if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}

export const isProduction = process.env.NODE_ENV === 'production';
export const DEV_DEFAULT_JWT_SECRET = 'wa_shop_jwt_secret_dev_key_default_98765';

/**
 * Validates production environment configuration.
 * Fails safely with clear errors if required production variables are missing,
 * empty, or insecure. Never prints secret values.
 *
 * @param {NodeJS.ProcessEnv} [env=process.env]
 * @returns {{ valid: boolean }}
 */
export function validateProductionConfig(env = process.env) {
  if (env.NODE_ENV !== 'production') {
    return { valid: true };
  }

  const errors = [];

  if (!env.ADMIN_USERNAME || env.ADMIN_USERNAME.trim() === '') {
    errors.push('ADMIN_USERNAME is required in production.');
  }

  if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.trim() === '') {
    errors.push('ADMIN_PASSWORD is required in production.');
  }

  if (!env.ADMIN_JWT_SECRET || env.ADMIN_JWT_SECRET.trim() === '') {
    errors.push('ADMIN_JWT_SECRET is required in production.');
  } else if (env.ADMIN_JWT_SECRET === DEV_DEFAULT_JWT_SECRET) {
    errors.push('ADMIN_JWT_SECRET must not use the known development fallback secret in production.');
  }

  if (!env.FRONTEND_URL || env.FRONTEND_URL.trim() === '') {
    errors.push('FRONTEND_URL is required in production for CORS restriction.');
  }

  if (errors.length > 0) {
    const errorMsg = `[FATAL] Production Configuration Error:\n- ${errors.join('\n- ')}`;
    throw new Error(errorMsg);
  }

  return { valid: true };
}

// Validate immediately when executed in production
if (isProduction) {
  validateProductionConfig(process.env);
}

export const config = {
  isProduction,
  port: parseInt(process.env.PORT, 10) || 5000,
  frontendUrl: process.env.FRONTEND_URL || '',
  meta: {
    verifyToken: process.env.META_VERIFY_TOKEN || 'wa_shop_verify_secret_token_123',
    appSecret: process.env.META_APP_SECRET || '',
    accessToken: process.env.META_ACCESS_TOKEN || '',
    phoneNumberId: process.env.META_PHONE_NUMBER_ID || '',
    // Helper to check if live Meta WhatsApp integration is configured
    isLiveConfigured() {
      return Boolean(this.accessToken && this.phoneNumberId);
    },
    // Helper to check if signature verification should be enforced
    hasAppSecret() {
      return Boolean(this.appSecret);
    }
  },
  googleSheets: {
    serviceAccountEmail: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '',
    privateKey: process.env.GOOGLE_PRIVATE_KEY ? process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n') : '',
    sheetId: process.env.GOOGLE_SHEET_ID || '',
    // Helper to check if Google Sheets integration is configured
    isConfigured() {
      return Boolean(this.serviceAccountEmail && this.privateKey && this.sheetId);
    }
  },
  admin: {
    username: process.env.ADMIN_USERNAME || (isProduction ? '' : 'admin'),
    password: process.env.ADMIN_PASSWORD || (isProduction ? '' : 'admin123'),
    jwtSecret: process.env.ADMIN_JWT_SECRET || (isProduction ? '' : DEV_DEFAULT_JWT_SECRET)
  }
};
