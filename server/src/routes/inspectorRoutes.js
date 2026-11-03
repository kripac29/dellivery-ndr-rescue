import express from 'express';
import { storage } from '../data/storage.js';

const router = express.Router();

/**
 * GET /api/webhooks/events
 * Returns recent webhook events for the inspector dashboard
 */
router.get('/events', (req, res) => {
  const limit = parseInt(req.query.limit, 10) || 50;
  const events = storage.getWebhookEvents(limit);
  return res.json({ events, count: events.length });
});

/**
 * DELETE /api/webhooks/events
 * Clears webhook event history
 */
router.delete('/events', (req, res) => {
  storage.clearWebhookEvents();
  return res.json({ message: 'Webhook event logs cleared' });
});

export default router;
