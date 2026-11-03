import express from 'express';
import crypto from 'node:crypto';
import { config } from '../config/env.js';
import { storage } from '../data/storage.js';
import { metaWhatsAppAdapter } from '../services/metaWhatsApp.js';
import { flowEngine } from '../chatbot/flowEngine.js';

const router = express.Router();

// In-memory set for deduplicating incoming WhatsApp message IDs
const processedMessageIds = new Set();

/**
 * GET /webhook
 * Meta WhatsApp Cloud API Verification Endpoint
 * When configuring a webhook in Meta Developer Dashboard, Meta sends a GET request
 * with hub.mode, hub.verify_token, and hub.challenge.
 */
router.get('/', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode && token) {
    if (mode === 'subscribe' && token === config.meta.verifyToken) {
      storage.logWebhookEvent({
        method: 'GET',
        headers: req.headers,
        body: req.query,
        status: 200,
        details: 'Meta Webhook verification challenge succeeded'
      });
      console.log('[Webhook] Meta verification succeeded.');
      return res.status(200).send(challenge);
    } else {
      storage.logWebhookEvent({
        method: 'GET',
        headers: req.headers,
        body: req.query,
        status: 403,
        details: 'Meta Webhook verification failed: verify token mismatch'
      });
      console.warn('[Webhook] Verification token mismatch.');
      return res.status(403).json({ error: 'Verification token mismatch or invalid mode' });
    }
  }

  storage.logWebhookEvent({
    method: 'GET',
    headers: req.headers,
    body: req.query,
    status: 400,
    details: 'Meta Webhook verification failed: missing query parameters'
  });
  return res.status(400).json({ error: 'Missing hub.mode or hub.verify_token query parameters' });
});

/**
 * POST /webhook
 * Meta WhatsApp Cloud API Event Notification Endpoint
 * Receives incoming customer messages, parses payload, feeds into the flow engine,
 * logs event, and dispatches outbound response.
 */
router.post('/', async (req, res) => {
  const payload = req.body;

  // 1. Signature Verification (enforced only when META_APP_SECRET is configured)
  if (config.meta.hasAppSecret()) {
    const signature = req.headers['x-hub-signature-256'];
    if (!signature || !signature.startsWith('sha256=')) {
      const rejectLog = storage.logWebhookEvent({
        method: 'POST',
        headers: req.headers,
        body: payload,
        status: 401,
        details: 'Rejected: Missing or malformed X-Hub-Signature-256 header'
      });
      return res.status(401).json({
        error: 'Missing or malformed X-Hub-Signature-256 header',
        logId: rejectLog.id
      });
    }

    const rawPayload = req.rawBody || Buffer.from(JSON.stringify(payload || {}));
    const expectedHash = crypto
      .createHmac('sha256', config.meta.appSecret)
      .update(rawPayload)
      .digest('hex');
    const expectedSignature = `sha256=${expectedHash}`;

    const sigBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expectedSignature);

    if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
      const rejectLog = storage.logWebhookEvent({
        method: 'POST',
        headers: req.headers,
        body: payload,
        status: 401,
        details: 'Rejected: Invalid X-Hub-Signature-256 signature mismatch'
      });
      return res.status(401).json({
        error: 'Invalid webhook signature',
        logId: rejectLog.id
      });
    }
  }

  // 2. Log incoming raw event for Webhook Inspector
  const logEntry = storage.logWebhookEvent({
    method: 'POST',
    headers: req.headers,
    body: payload,
    status: 200,
    details: 'Incoming webhook message event'
  });

  // 3. Validate payload exists
  if (!payload || (typeof payload === 'object' && Object.keys(payload).length === 0)) {
    logEntry.status = 400;
    logEntry.details = 'Invalid webhook payload: request body is empty';
    storage.persist();
    return res.status(400).json({
      error: 'Invalid webhook payload: request body is empty',
      logId: logEntry.id
    });
  }

  // 4. Parse incoming webhook using Meta adapter
  const parsed = metaWhatsAppAdapter.parseIncomingWebhook(payload);

  if (!parsed) {
    // If it's a Meta status update (sent/delivered/read receipt), acknowledge with 200 OK
    if (payload.object === 'whatsapp_business_account') {
      return res.status(200).json({ status: 'ignored_status_update' });
    }

    logEntry.status = 400;
    logEntry.details = 'Invalid webhook payload: unable to extract sender or message text';
    storage.persist();
    return res.status(400).json({
      error: 'Invalid webhook payload: unable to extract sender or message text',
      logId: logEntry.id
    });
  }

  try {
    const { senderPhone, messageText, customerName, messageId } = parsed;

    // 5. Message Deduplication (prevent duplicate processing on webhook retries)
    if (messageId) {
      if (processedMessageIds.has(messageId)) {
        return res.status(200).json({
          status: 'ignored_duplicate',
          message: `Message ${messageId} already processed`,
          logId: logEntry.id
        });
      }
      processedMessageIds.add(messageId);
      // Retain sliding window of latest 500 message IDs
      if (processedMessageIds.size > 500) {
        const oldestId = processedMessageIds.values().next().value;
        processedMessageIds.delete(oldestId);
      }
    }

    // 6. Pass message to Chatbot Flow Engine
    const botResponse = await flowEngine.processMessage(senderPhone, messageText, {
      name: customerName,
      messageId
    });

    // 7. Dispatch message back to user via WhatsApp adapter
    const outboundResult = await metaWhatsAppAdapter.sendTextMessage(senderPhone, botResponse.reply);

    // 8. Return response
    return res.status(200).json({
      status: 'success',
      sender: senderPhone,
      receivedMessage: messageText,
      reply: botResponse.reply,
      state: botResponse.state,
      orderId: botResponse.orderId || null,
      outboundResult,
      logId: logEntry.id
    });
  } catch (error) {
    console.error('[Webhook] Processing error:', error);
    logEntry.status = 500;
    logEntry.details = `Webhook processing error: ${error.message}`;
    storage.persist();
    return res.status(500).json({
      error: 'Internal server error while processing webhook message',
      details: error.message,
      logId: logEntry.id
    });
  }
});

export default router;
