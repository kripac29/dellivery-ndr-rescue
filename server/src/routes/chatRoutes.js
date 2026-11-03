import express from 'express';
import { storage } from '../data/storage.js';
import { flowEngine } from '../chatbot/flowEngine.js';
import { messageTemplates } from '../chatbot/messageTemplates.js';

const router = express.Router();

/**
 * POST /api/chat/message
 * Sends a message in the WhatsApp simulator
 */
router.post('/message', async (req, res) => {
  const { sessionId, message } = req.body;

  if (!sessionId || typeof sessionId !== 'string') {
    return res.status(400).json({ error: 'sessionId is required' });
  }

  if (typeof message !== 'string' || message.trim() === '') {
    return res.status(400).json({ error: 'message text is required' });
  }

  try {
    const result = await flowEngine.processMessage(sessionId, message);
    const session = storage.getSession(sessionId);

    return res.json({
      reply: result.reply,
      state: result.state,
      orderId: result.orderId || null,
      history: session.history || []
    });
  } catch (error) {
    console.error('[ChatAPI] Error:', error);
    return res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/chat/session/:sessionId
 * Retrieves existing conversation session details
 */
router.get('/session/:sessionId', (req, res) => {
  const { sessionId } = req.params;
  const session = storage.getSession(sessionId);

  // If this is a brand new session with no history, greet automatically
  if (!session.history || session.history.length === 0) {
    const greeting = messageTemplates.greeting();
    session.history = [{
      sender: 'bot',
      text: greeting,
      timestamp: new Date().toISOString()
    }];
    storage.saveSession(sessionId, session);
  }

  return res.json(session);
});

/**
 * POST /api/chat/reset
 * Resets the session and provides a fresh greeting
 */
router.post('/reset', (req, res) => {
  const { sessionId } = req.body;
  if (!sessionId) {
    return res.status(400).json({ error: 'sessionId is required' });
  }

  const session = storage.resetSession(sessionId);
  const greeting = messageTemplates.greeting();
  session.history = [{
    sender: 'bot',
    text: greeting,
    timestamp: new Date().toISOString()
  }];
  storage.saveSession(sessionId, session);

  return res.json({
    message: 'Session reset successfully',
    reply: greeting,
    session
  });
});

export default router;
