import { config } from '../config/env.js';
import crypto from 'node:crypto';

/**
 * Modular Google Sheets Integration Service
 * Appends confirmed orders to a Google Spreadsheet.
 * If credentials are not provided or API request fails, returns an explicit NOT_CONFIGURED status
 * with local fallback and NEVER reports success without verified API confirmation.
 */
class GoogleSheetsService {
  constructor() {
    this.configured = config.googleSheets.isConfigured();
  }

  /**
   * Check if Google Sheets API credentials are valid and present
   */
  isConfigured() {
    return config.googleSheets.isConfigured();
  }

  /**
   * Appends an order to the Google Sheet
   * @param {Object} order The confirmed order object
   * @returns {Promise<{ success: boolean, status: string, message: string, row?: Array, fallback: boolean }>}
   */
  async appendOrder(order) {
    if (!this.isConfigured()) {
      return {
        success: false,
        status: 'NOT_CONFIGURED',
        message: 'Google Sheets integration is NOT_CONFIGURED. Order stored in local persistent database.',
        fallback: true
      };
    }

    try {
      const rowData = [
        order.id,
        new Date(order.createdAt).toISOString(),
        order.customer.name,
        order.customer.phone,
        order.customer.address,
        order.product.name,
        order.quantity,
        order.total,
        order.status
      ];

      // Attempt live Google Sheets API append using Service Account JWT
      const accessToken = await this.getServiceAccountAccessToken();
      if (!accessToken) {
        return {
          success: false,
          status: 'NOT_CONFIGURED',
          message: 'Unable to authenticate with Google Sheets API. Order stored in local database.',
          fallback: true
        };
      }

      const spreadsheetId = encodeURIComponent(config.googleSheets.sheetId);
      const range = encodeURIComponent('Sheet1!A:I');
      const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED`;

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          values: [rowData]
        })
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        return {
          success: false,
          status: 'API_ERROR',
          message: `Google Sheets API rejected request (HTTP ${response.status}): ${errorData.error?.message || 'Unknown error'}`,
          fallback: true
        };
      }

      const result = await response.json();
      return {
        success: true,
        status: 'SYNCED',
        message: `Order ${order.id} successfully recorded in Google Sheets.`,
        row: rowData,
        details: result,
        fallback: false
      };
    } catch (error) {
      console.error('[GoogleSheets] Append error:', error.message);
      return {
        success: false,
        status: 'NOT_CONFIGURED',
        message: `Google Sheets API call failed: ${error.message}. Order preserved in local storage.`,
        fallback: true
      };
    }
  }

  /**
   * Updates the status of an existing order in Google Sheets (Column I)
   * Finds the order row(s) by matching Column A (Order ID)
   * Never appends a new row; only modifies Column I for the matching row(s).
   * @param {string} orderId Order ID to find in Column A
   * @param {string} newStatus New status to write to Column I
   * @returns {Promise<{ success: boolean, status: string, message: string, updatedRows?: Array<number>, fallback: boolean }>}
   */
  async updateOrderStatus(orderId, newStatus) {
    if (!this.isConfigured()) {
      return {
        success: false,
        status: 'NOT_CONFIGURED',
        message: 'Google Sheets integration is NOT_CONFIGURED.',
        fallback: true
      };
    }

    if (!orderId || !newStatus) {
      return {
        success: false,
        status: 'INVALID_PARAMS',
        message: 'Order ID and new status are required.',
        fallback: true
      };
    }

    try {
      const accessToken = await this.getServiceAccountAccessToken();
      if (!accessToken) {
        return {
          success: false,
          status: 'NOT_CONFIGURED',
          message: 'Unable to authenticate with Google Sheets API.',
          fallback: true
        };
      }

      const spreadsheetId = encodeURIComponent(config.googleSheets.sheetId);
      const columnARange = encodeURIComponent('Sheet1!A:A');
      const getUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${columnARange}`;

      const getResponse = await fetch(getUrl, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        }
      });

      if (!getResponse.ok) {
        const errorData = await getResponse.json().catch(() => ({}));
        return {
          success: false,
          status: 'API_ERROR',
          message: `Google Sheets API rejected search request (HTTP ${getResponse.status}): ${errorData.error?.message || 'Unknown error'}`,
          fallback: true
        };
      }

      const data = await getResponse.json();
      const rows = data.values || [];
      const targetId = String(orderId).trim().toUpperCase();
      const matchingRowNumbers = [];

      for (let i = 0; i < rows.length; i++) {
        const cellVal = rows[i] && rows[i][0] ? String(rows[i][0]).trim().toUpperCase() : '';
        if (cellVal === targetId) {
          matchingRowNumbers.push(i + 1); // 1-indexed for Sheets
        }
      }

      if (matchingRowNumbers.length === 0) {
        return {
          success: false,
          status: 'NOT_FOUND',
          message: `Order ID ${orderId} not found in Google Sheets.`,
          fallback: true
        };
      }

      const formattedStatus = String(newStatus).trim().toUpperCase();
      const updateData = matchingRowNumbers.map(rowNum => ({
        range: `Sheet1!I${rowNum}`,
        values: [[ formattedStatus ]]
      }));

      const updateUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`;
      const updateResponse = await fetch(updateUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: updateData
        })
      });

      if (!updateResponse.ok) {
        const errorData = await updateResponse.json().catch(() => ({}));
        return {
          success: false,
          status: 'API_ERROR',
          message: `Google Sheets API rejected update request (HTTP ${updateResponse.status}): ${errorData.error?.message || 'Unknown error'}`,
          fallback: true
        };
      }

      const updateResult = await updateResponse.json();
      return {
        success: true,
        status: 'SYNCED',
        message: `Order ${orderId} status successfully updated to ${formattedStatus} in Google Sheets.`,
        updatedRows: matchingRowNumbers,
        details: updateResult,
        fallback: false
      };
    } catch (error) {
      console.error('[GoogleSheets] Update error:', error.message);
      return {
        success: false,
        status: 'API_ERROR',
        message: `Google Sheets API update failed: ${error.message}.`,
        fallback: true
      };
    }
  }

  /**
   * Generates a Google OAuth2 Access Token using Service Account credentials
   */
  async getServiceAccountAccessToken() {
    try {
      const now = Math.floor(Date.now() / 1000);
      const header = { alg: 'RS256', typ: 'JWT' };
      const claimSet = {
        iss: config.googleSheets.serviceAccountEmail,
        scope: 'https://www.googleapis.com/auth/spreadsheets',
        aud: 'https://oauth2.googleapis.com/token',
        exp: now + 3600,
        iat: now
      };

      const base64Url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
      const unsignedToken = `${base64Url(header)}.${base64Url(claimSet)}`;

      const signer = crypto.createSign('RSA-SHA256');
      signer.update(unsignedToken);
      signer.end();
      const signature = signer.sign(config.googleSheets.privateKey, 'base64url');
      const assertion = `${unsignedToken}.${signature}`;

      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion
        })
      });

      if (!res.ok) return null;
      const data = await res.json();
      return data.access_token || null;
    } catch {
      return null;
    }
  }
}

export const googleSheetsService = new GoogleSheetsService();
