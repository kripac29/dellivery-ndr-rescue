import { config } from '../config/env.js';

/**
 * Meta WhatsApp Cloud API Adapter
 * Handles parsing incoming webhook payloads and dispatching outbound text messages.
 * Operates in SIMULATION mode when live credentials are not provided.
 */
class MetaWhatsAppAdapter {
  constructor() {
    this.graphApiVersion = 'v21.0';
  }

  /**
   * Check if live Meta WhatsApp credentials are provided
   */
  isConfigured() {
    return config.meta.isLiveConfigured();
  }

  /**
   * Parses and validates incoming webhook payload from Meta WhatsApp Cloud API
   * Also supports simplified direct JSON payloads for simulation & testing.
   *
   * @param {Object} payload Webhook request body
   * @returns {{ senderPhone: string, messageText: string, customerName?: string, messageId?: string, isMetaFormat: boolean } | null}
   */
  parseIncomingWebhook(payload) {
    if (!payload || typeof payload !== 'object') {
      return null;
    }

    // 1. Standard Meta Cloud API Webhook Format
    if (payload.object === 'whatsapp_business_account' && Array.isArray(payload.entry)) {
      try {
        const entry = payload.entry[0];
        const changes = entry?.changes?.[0];
        const value = changes?.value;

        // Verify messaging product
        if (value?.messaging_product !== 'whatsapp') {
          return null;
        }

        const messages = value?.messages;
        if (!Array.isArray(messages) || messages.length === 0) {
          // May be a delivery status update (sent, delivered, read), not a user message
          return null;
        }

        const firstMsg = messages[0];
        const senderPhone = firstMsg.from;
        const messageId = firstMsg.id;
        let messageText = '';

        // Handle various WhatsApp message payload types
        const msgType = firstMsg.type || 'text';
        if (msgType === 'text') {
          messageText = firstMsg.text?.body || '';
        } else if (msgType === 'interactive') {
          const interactive = firstMsg.interactive || {};
          if (interactive.type === 'button_reply') {
            messageText = interactive.button_reply?.id || interactive.button_reply?.title || '';
          } else if (interactive.type === 'list_reply') {
            messageText = interactive.list_reply?.id || interactive.list_reply?.title || '';
          }
        } else if (msgType === 'button') {
          messageText = firstMsg.button?.payload || firstMsg.button?.text || '';
        }

        // If no recognizable text or payload was extracted
        if (!messageText || typeof messageText !== 'string') {
          return null;
        }

        // Extract contact name if provided
        const contact = value?.contacts?.[0];
        const customerName = contact?.profile?.name || '';

        return {
          senderPhone,
          messageText: messageText.trim(),
          customerName,
          messageId,
          type: msgType,
          isMetaFormat: true
        };
      } catch (err) {
        console.error('[MetaWhatsAppAdapter] Error parsing Meta format:', err.message);
        return null;
      }
    }

    // 2. Direct / Simulated Webhook Format for local development and testing
    // Accepts: { "sender": "1234567890", "message": "1" } or { "from": "...", "body": "..." }
    const sender = payload.sender || payload.from || payload.phone;
    const text = payload.message || payload.text || payload.body;
    const name = payload.name || payload.customerName || '';

    if (sender && typeof text === 'string') {
      return {
        senderPhone: String(sender).trim(),
        messageText: text.trim(),
        customerName: name.trim(),
        messageId: payload.messageId || `sim_${Date.now()}`,
        isMetaFormat: false
      };
    }

    // Unrecognized or invalid payload
    return null;
  }

  /**
   * Dispatches an outbound WhatsApp text message
   * @param {string} toPhone Recipient phone number (E.164 format or standard digits)
   * @param {string} text Message content
   * @returns {Promise<{ success: boolean, mode: 'LIVE' | 'SIMULATED', response?: any, error?: string }>}
   */
  async sendTextMessage(toPhone, text) {
    if (!this.isConfigured()) {
      // In simulation mode: log clearly without pretending to reach Meta servers
      return {
        success: true,
        mode: 'SIMULATED',
        details: 'Meta credentials not configured. Message simulated in local environment.'
      };
    }

    try {
      const url = `https://graph.facebook.com/${this.graphApiVersion}/${config.meta.phoneNumberId}/messages`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${config.meta.accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: toPhone.replace(/\D/g, ''),
          type: 'text',
          text: {
            preview_url: false,
            body: text
          }
        })
      });

      const data = await response.json();

      if (!response.ok) {
        return {
          success: false,
          mode: 'LIVE',
          error: data.error?.message || `HTTP ${response.status} from Meta API`
        };
      }

      return {
        success: true,
        mode: 'LIVE',
        response: data
      };
    } catch (error) {
      return {
        success: false,
        mode: 'LIVE',
        error: error.message
      };
    }
  }
}

export const metaWhatsAppAdapter = new MetaWhatsAppAdapter();
