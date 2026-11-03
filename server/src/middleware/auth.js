import { authService } from '../services/authService.js';

/**
 * Express middleware to enforce admin authentication on sensitive endpoints
 * Expects header: "Authorization: Bearer <signed-token>"
 */
export function requireAdminAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Admin authentication required. Please provide a valid Bearer token.'
    });
  }

  const token = authHeader.slice(7).trim();
  try {
    const decoded = authService.verifyToken(token);
    req.admin = decoded;
    next();
  } catch (err) {
    const isExpired = err.message === 'TOKEN_EXPIRED';
    return res.status(401).json({
      error: 'Unauthorized',
      message: isExpired ? 'Session expired. Please log in again.' : 'Invalid or malformed authentication token.'
    });
  }
}
