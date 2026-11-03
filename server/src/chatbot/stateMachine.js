/**
 * Finite State Machine (FSM) definition for WA.Shop WhatsApp conversation flow.
 */

export const STATES = {
  GREETING: 'GREETING',
  AWAITING_PRODUCT: 'AWAITING_PRODUCT',
  AWAITING_QUANTITY: 'AWAITING_QUANTITY',
  AWAITING_NAME: 'AWAITING_NAME',
  AWAITING_PHONE: 'AWAITING_PHONE',
  AWAITING_ADDRESS: 'AWAITING_ADDRESS',
  AWAITING_CONFIRMATION: 'AWAITING_CONFIRMATION',
  AWAITING_STATUS_ID: 'AWAITING_STATUS_ID',
  ORDER_PLACED: 'ORDER_PLACED'
};

// Valid input keywords for global actions
export const KEYWORDS = {
  RESTART: ['restart', 'reset', 'start', 'hi', 'hello', 'hey', 'menu', 'home'],
  CATALOG: ['catalog', 'catalogue', 'products', 'shop', 'items'],
  STATUS: ['status', 'track', 'order'],
  SUPPORT: ['support', 'help', 'agent', 'contact'],
  CONFIRM: ['confirm', 'yes', 'y', '1', 'ok', 'sure', 'place order'],
  CANCEL: ['cancel', 'abort', 'discard', 'no', 'stop']
};

/**
 * Validates customer name
 * @param {string} name
 * @returns {boolean}
 */
export function isValidName(name) {
  if (!name || typeof name !== 'string') return false;
  const clean = name.trim();
  return clean.length >= 2 && !/^\d+$/.test(clean);
}

/**
 * Validates customer phone number
 * Accepts formats: +1234567890, 123-456-7890, 9876543210
 * @param {string} phone
 * @returns {boolean}
 */
export function isValidPhone(phone) {
  if (!phone || typeof phone !== 'string') return false;
  const digitsOnly = phone.replace(/\D/g, '');
  return digitsOnly.length >= 7 && digitsOnly.length <= 15;
}

/**
 * Validates customer delivery address
 * @param {string} address
 * @returns {boolean}
 */
export function isValidAddress(address) {
  if (!address || typeof address !== 'string') return false;
  const clean = address.trim();
  return clean.length >= 5;
}

/**
 * Validates integer quantity against available stock
 * @param {string|number} input
 * @param {number} stock
 * @returns {{ valid: boolean, quantity?: number, error?: string }}
 */
export function validateQuantity(input, stock) {
  const parsed = parseInt(String(input).trim(), 10);
  if (isNaN(parsed) || parsed <= 0 || String(parsed) !== String(input).trim()) {
    return {
      valid: false,
      error: 'Please enter a valid whole number greater than 0.'
    };
  }

  if (parsed > stock) {
    return {
      valid: false,
      error: `Sorry, we only have ${stock} unit(s) available in stock. Please enter a quantity up to ${stock}.`
    };
  }

  return { valid: true, quantity: parsed };
}
