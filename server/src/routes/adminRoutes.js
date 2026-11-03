import express from 'express';
import rateLimit from 'express-rate-limit';
import { authService } from '../services/authService.js';
import { requireAdminAuth } from '../middleware/auth.js';

const router = express.Router();

/**
 * In-memory rate limiter for Admin Login attempts.
 * Limits each client IP to 5 attempts per 15-minute window.
 *
 * ARCHITECTURAL LIMITATION (Render Single-Instance vs. Clustered Deployments):
 * This rate limiter utilizes an in-memory store suitable for standard single-instance
 * Render web service deployments. If the service is horizontally scaled across multiple
 * instances, each instance maintains an isolated memory counter. For multi-instance
 * production clustering, a distributed store (such as Redis with rate-limit-redis)
 * should be integrated.
 */
export const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 attempts per window per IP
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: {
    error: 'Too Many Requests',
    message: 'Too many login attempts. Please try again after 15 minutes.'
  }
});

/**
 * POST /api/admin/login
 * Validates admin credentials and issues a signed Bearer JWT
 * Protected with IP-based rate limiting (5 attempts per 15 min).
 */
router.post('/login', adminLoginLimiter, (req, res) => {
  const { username, password } = req.body || {};

  if (!username || !password) {
    return res.status(400).json({
      error: 'Bad Request',
      message: 'Both username and password are required.'
    });
  }

  const authResult = authService.authenticate(username, password);
  if (!authResult) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Invalid username or password.'
    });
  }

  return res.json({
    success: true,
    message: 'Admin authentication successful',
    token: authResult.token,
    user: authResult.user
  });
});

/**
 * GET /api/admin/me
 * Checks the validity of the current admin session
 */
router.get('/me', requireAdminAuth, (req, res) => {
  return res.json({
    authenticated: true,
    user: {
      username: req.admin.username,
      role: req.admin.role,
      exp: req.admin.exp
    }
  });
});

/**
 * POST /api/admin/logout
 * Acknowledges admin logout
 */
router.post('/logout', (req, res) => {
  return res.json({
    success: true,
    message: 'Logged out successfully.'
  });
});

export default router;
