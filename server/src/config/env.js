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

export const config = {
  port: parseInt(process.env.PORT, 10) || 5000,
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
  }
};
