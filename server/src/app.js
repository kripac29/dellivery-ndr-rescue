import express from 'express';
import cors from 'cors';
import webhookRoutes from './routes/webhookRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import productRoutes from './routes/productRoutes.js';
import inspectorRoutes from './routes/inspectorRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import { requireAdminAuth } from './middleware/auth.js';
import { storage } from './data/storage.js';
import { config } from './config/env.js';

const app = express();

// Trust reverse proxy (e.g., Render) for accurate client IP in rate limiters
app.set('trust proxy', 1);

// Initialize storage engine & seed products if first run
storage.init();

/**
 * Creates environment-aware CORS options.
 * In production: Strictly enforces FRONTEND_URL and allows server-to-server/Meta requests.
 * In development: Permits all local origins.
 */
export function createCorsOptions(envConfig = config) {
  return {
    origin: (origin, callback) => {
      // Development mode: Allow all origins
      if (!envConfig.isProduction) {
        return callback(null, true);
      }

      // Production server-to-server or webhook calls (no Origin header)
      if (!origin) {
        return callback(null, true);
      }

      const configuredFrontend = envConfig.frontendUrl ? envConfig.frontendUrl.replace(/\/$/, '') : '';
      const cleanOrigin = origin.replace(/\/$/, '');

      if (configuredFrontend && cleanOrigin === configuredFrontend) {
        return callback(null, true);
      }

      // Reject non-matching origins in production
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Hub-Signature-256'],
    credentials: false
  };
}

// Middleware
app.use(cors(createCorsOptions(config)));
app.use(express.json({
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ extended: true }));

// Health Check Endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'WA.Shop API',
    integrations: {
      metaWhatsApp: {
        configured: config.meta.isLiveConfigured(),
        mode: config.meta.isLiveConfigured() ? 'LIVE' : 'SIMULATION'
      },
      googleSheets: {
        configured: config.googleSheets.isConfigured(),
        mode: config.googleSheets.isConfigured() ? 'LIVE' : 'LOCAL_FALLBACK'
      }
    }
  });
});

// Public Routes
app.use('/webhook', webhookRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/products', productRoutes);
app.use('/api/admin', adminRoutes);

// Protected Admin Routes (require Bearer JWT token)
app.use('/api/orders', requireAdminAuth, orderRoutes);
app.use('/api/webhooks', requireAdminAuth, inspectorRoutes);

// 404 Handler
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[App Error]', err);
  res.status(500).json({
    error: 'Internal Server Error',
    message: err.message
  });
});

export default app;
